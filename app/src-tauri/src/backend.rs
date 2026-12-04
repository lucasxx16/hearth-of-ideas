use std::collections::HashMap;
use std::io::{Read,Write};
use std::net::{SocketAddr,TcpStream};
use std::path::PathBuf;
use std::process::{Child,Command,Stdio};
use std::sync::{Arc,Mutex,atomic::{AtomicBool,Ordering}};
use std::time::{Duration,Instant};
use serde_json::{json,Value};
use tauri::ipc::Channel;
use tauri::{AppHandle,Manager};

const PROBE_TIMEOUT:Duration=Duration::from_millis(1800);
const CONNECT_TIMEOUT:Duration=Duration::from_secs(90);
const MAX_JSON:usize=2*1024*1024;
const MAX_LINE:usize=1024*1024;

#[derive(Clone,Copy,Debug,PartialEq,Eq)]
pub enum BackendId{Ollama,LlamaCpp,KoboldCpp,LmStudio}
impl BackendId{
    fn parse(value:&str)->Result<Self,String>{
        match value{
            "ollama"=>Ok(Self::Ollama),
            "llama.cpp"=>Ok(Self::LlamaCpp),
            "koboldcpp"=>Ok(Self::KoboldCpp),
            "lmstudio"=>Ok(Self::LmStudio),
            _=>Err("unknown_backend".into()),
        }
    }
    fn key(self)->&'static str{
        match self{BackendId::Ollama=>"ollama",BackendId::LlamaCpp=>"llama.cpp",BackendId::KoboldCpp=>"koboldcpp",BackendId::LmStudio=>"lmstudio"}
    }
}
#[derive(Clone)]
struct Config{
    id:BackendId,
    port:u16,
    models_path:&'static str,
    chat_path:&'static str,
    token:Option<String>,
}
fn env_port(name:&str,fallback:u16)->Result<u16,String>{
    match std::env::var(name){
        Err(_)=>Ok(fallback),
        Ok(raw) if raw.is_empty()=>Ok(fallback),
        Ok(raw)=>{
            let port=raw.parse::<u16>().map_err(|_| "invalid_port".to_string())?;
            if port<1024{return Err("invalid_port".into());}
            Ok(port)
        }
    }
}
fn config(id:BackendId)->Result<Config,String>{
    Ok(match id{
        BackendId::Ollama=>Config{id,port:env_port("HEARTH_OLLAMA_PORT",11434)?,models_path:"/api/tags",chat_path:"/api/chat",token:None},
        BackendId::LlamaCpp=>Config{id,port:env_port("HEARTH_LLAMA_PORT",8080)?,models_path:"/v1/models",chat_path:"/v1/chat/completions",token:None},
        BackendId::KoboldCpp=>Config{id,port:env_port("HEARTH_KOBOLD_PORT",5001)?,models_path:"/v1/models",chat_path:"/v1/chat/completions",token:None},
        BackendId::LmStudio=>Config{id,port:env_port("HEARTH_LMS_PORT",1234)?,models_path:"/api/v1/models",chat_path:"/v1/chat/completions",token:std::env::var("HEARTH_LMS_TOKEN").ok().filter(|t|!t.is_empty())},
    })
}
#[derive(Clone,serde::Serialize)]
pub struct ConnectReply{pub models:Vec<String>,pub connection:String}
#[derive(Clone,serde::Serialize)]
#[serde(tag="type",rename_all="camelCase")]
pub enum ChatEvent{
    Delta{text:String},
    Done{reason:String},
    Error{code:String},
}
#[derive(Clone)]
struct Session{models:Vec<String>}
#[derive(Default)]
struct Inner{
    children:HashMap<String,ChildEntry>,
    sessions:HashMap<String,Session>,
    chats:HashMap<String,Arc<AtomicBool>>,
}
struct ChildEntry{child:Child,one_shot:bool}
#[derive(Clone,Default)]
pub struct BackendShared{inner:Arc<Mutex<Inner>>,launch:Arc<Mutex<()>>}
impl BackendShared{
    fn lock(&self)->std::sync::MutexGuard<'_,Inner>{self.inner.lock().unwrap_or_else(|e|e.into_inner())}
}

#[derive(Debug,Clone,Copy,PartialEq,Eq)]
enum HttpFault{Unavailable,Auth,NotFound,Busy,Upstream,Invalid}
impl HttpFault{
    fn code(self)->&'static str{
        match self{Self::Unavailable=>"backend_unavailable",Self::Auth=>"backend_auth",Self::NotFound=>"not_found",Self::Busy=>"backend_busy",Self::Upstream=>"upstream_error",Self::Invalid=>"invalid_upstream"}
    }
}
fn retryable(code:&str)->bool{matches!(code,"backend_unavailable"|"backend_busy")}

fn request_head(port:u16,method:&str,path:&str,token:Option<&str>,body:Option<&str>)->String{
    let mut head=format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nAccept: application/json\r\nAccept-Encoding: identity\r\n");
    if let Some(token)=token{head.push_str("Authorization: Bearer ");head.push_str(token);head.push_str("\r\n");}
    if let Some(body)=body{
        head.push_str("Content-Type: application/json\r\n");
        head.push_str(&format!("Content-Length: {}\r\n",body.as_bytes().len()));
    }
    head.push_str("\r\n");
    if let Some(body)=body{head.push_str(body);}
    head
}
fn status_of(head:&str)->Option<u16>{
    let line=head.lines().next()?;
    let mut parts=line.split_whitespace();
    let proto=parts.next()?;
    if !proto.starts_with("HTTP/"){return None;}
    parts.next()?.parse().ok()
}
fn header_end(buf:&[u8])->Option<usize>{
    if let Some(at)=buf.windows(4).position(|w|w==b"\r\n\r\n"){return Some(at+4);}
    buf.windows(2).position(|w|w==b"\n\n").map(|at|at+2)
}
struct ResponseHead{status:u16,chunked:bool,content_length:Option<usize>}
fn parse_head(head:&str)->Option<ResponseHead>{
    let status=status_of(head)?;
    let mut chunked=false;
    let mut content_length=None;
    for line in head.lines().skip(1){
        let Some((name,value))=line.split_once(':')else{continue;};
        let name=name.trim().to_ascii_lowercase();
        let value=value.trim();
        if name=="transfer-encoding"&&value.to_ascii_lowercase().contains("chunked"){chunked=true;}
        if name=="content-length"{content_length=value.parse::<usize>().ok();}
    }
    Some(ResponseHead{status,chunked,content_length})
}
enum ChunkState{Size,Data(usize),DataEnd,Trailers,Done}
struct BodyDecoder{
    chunked:bool,
    content_length:Option<usize>,
    raw:Vec<u8>,
    decoded:Vec<u8>,
    line_start:usize,
    chunk:ChunkState,
    finished:bool,
}
impl BodyDecoder{
    fn new(chunked:bool,content_length:Option<usize>)->Self{
        Self{chunked,content_length,raw:Vec::new(),decoded:Vec::new(),line_start:0,chunk:ChunkState::Size,finished:false}
    }
    fn push(&mut self,bytes:&[u8])->Result<(),HttpFault>{
        if !self.chunked{
            self.decoded.extend_from_slice(bytes);
            if self.content_length.is_some_and(|length|self.decoded.len()>=length){self.finished=true;}
            return Ok(());
        }
        self.raw.extend_from_slice(bytes);
        loop{
            match self.chunk{
                ChunkState::Size=>{
                    let Some(at)=self.raw.iter().position(|b|*b==b'\n')else{return Ok(());};
                    if at>128{return Err(HttpFault::Invalid);}
                    let line=String::from_utf8_lossy(&self.raw[..at]).trim().to_string();
                    self.raw.drain(..=at);
                    let size_text=line.split(';').next().unwrap_or("").trim();
                    let size=usize::from_str_radix(size_text,16).map_err(|_|HttpFault::Invalid)?;
                    self.chunk=if size==0{ChunkState::Trailers}else{ChunkState::Data(size)};
                }
                ChunkState::Data(remaining)=>{
                    if self.raw.is_empty(){return Ok(());}
                    let take=remaining.min(self.raw.len());
                    self.decoded.extend_from_slice(&self.raw[..take]);
                    self.raw.drain(..take);
                    self.chunk=if take==remaining{ChunkState::DataEnd}else{ChunkState::Data(remaining-take)};
                }
                ChunkState::DataEnd=>{
                    if self.raw.len()<2{return Ok(());}
                    if &self.raw[..2]!=b"\r\n"{return Err(HttpFault::Invalid);}
                    self.raw.drain(..2);
                    self.chunk=ChunkState::Size;
                }
                ChunkState::Trailers=>{
                    if let Some(at)=self.raw.windows(2).position(|w|w==b"\r\n"){
                        self.raw.drain(..at+2);
                        if at==0{self.chunk=ChunkState::Done;self.finished=true;}
                    }else{return Ok(());}
                }
                ChunkState::Done=>return Ok(()),
            }
        }
    }
    fn next_line(&mut self)->Option<Result<String,HttpFault>>{
        if self.line_start>=self.decoded.len(){return None;}
        let rest=&self.decoded[self.line_start..];
        let at=rest.iter().position(|b|*b==b'\n')?;
        if at>MAX_LINE{return Some(Err(HttpFault::Invalid));}
        let line=String::from_utf8_lossy(&rest[..at]).trim_end_matches('\r').to_string();
        self.line_start+=at+1;
        Some(Ok(line))
    }
    fn tail(&mut self)->Option<String>{
        if self.line_start>=self.decoded.len(){return None;}
        let line=String::from_utf8_lossy(&self.decoded[self.line_start..]).trim_end_matches('\r').to_string();
        self.line_start=self.decoded.len();
        Some(line)
    }
}
fn http_request(
    config:&Config,
    method:&str,
    path:&str,
    body:Option<&str>,
    timeout:Duration,
    cancel:Option<&AtomicBool>,
    mut on_line:impl FnMut(&str)->Result<(),HttpFault>,
)->Result<(),HttpFault>{
    let address=SocketAddr::from(([127,0,0,1],config.port));
    let mut stream=TcpStream::connect_timeout(&address,Duration::from_millis(1800)).map_err(|_|HttpFault::Unavailable)?;
    stream.set_read_timeout(Some(Duration::from_millis(400))).map_err(|_|HttpFault::Unavailable)?;
    stream.set_write_timeout(Some(Duration::from_secs(5))).map_err(|_|HttpFault::Unavailable)?;
    let request=request_head(config.port,method,path,config.token.as_deref(),body);
    stream.write_all(request.as_bytes()).map_err(|_|HttpFault::Unavailable)?;
    let deadline=Instant::now()+timeout;
    let mut wire=Vec::new();
    let mut head:Option<ResponseHead>=None;
    let mut decoder=BodyDecoder::new(false,None);
    let mut chunk=[0u8;16*1024];
    let mut body_bytes=0usize;
    loop{
        if cancel.is_some_and(|flag|flag.load(Ordering::Relaxed)){return Err(HttpFault::Upstream);}
        match stream.read(&mut chunk){
            Ok(0)=>break,
            Ok(n)=>{
                let mut slice=&chunk[..n];
                if head.is_none(){
                    wire.extend_from_slice(slice);
                    if let Some(at)=header_end(&wire){
                        if at>16*1024{return Err(HttpFault::Invalid);}
                        let text=String::from_utf8_lossy(&wire[..at]).to_string();
                        let parsed=parse_head(&text).ok_or(HttpFault::Invalid)?;
                        if parsed.status==401||parsed.status==403{return Err(HttpFault::Auth);}
                        if parsed.status==404{return Err(HttpFault::NotFound);}
                        if parsed.status==503{return Err(HttpFault::Busy);}
                        if !(200..300).contains(&parsed.status){return Err(HttpFault::Upstream);}
                        decoder=BodyDecoder::new(parsed.chunked,parsed.content_length);
                        slice=&wire[at..];
                        head=Some(parsed);
                    }else{
                        if wire.len()>16*1024{return Err(HttpFault::Invalid);}
                        if Instant::now()>=deadline{return Err(HttpFault::Unavailable);}
                        continue;
                    }
                }
                body_bytes+=slice.len();
                if body_bytes>MAX_JSON&&method=="GET"{return Err(HttpFault::Invalid);}
                decoder.push(slice)?;
                while let Some(line)=decoder.next_line(){on_line(&line?)?;}
                if decoder.finished{break;}
            }
            Err(error) if matches!(error.kind(),std::io::ErrorKind::WouldBlock|std::io::ErrorKind::TimedOut)=>{
                if Instant::now()>=deadline{return Err(HttpFault::Unavailable);}
            }
            Err(_)=>return Err(HttpFault::Unavailable),
        }
        if Instant::now()>=deadline&&head.is_none(){return Err(HttpFault::Unavailable);}
    }
    if head.is_none(){return Err(HttpFault::Invalid);}
    while let Some(line)=decoder.next_line(){on_line(&line?)?;}
    if let Some(line)=decoder.tail(){if !line.is_empty(){on_line(&line)?;}}
    Ok(())
}

fn parse_model_list(config:&Config,body:&str,lmstudio_v1:bool)->Result<Vec<String>,HttpFault>{
    let value:Value=serde_json::from_str(body).map_err(|_|HttpFault::Invalid)?;
    let found=if config.id==BackendId::Ollama||lmstudio_v1{value.get("models").and_then(Value::as_array)}else{value.get("data").and_then(Value::as_array)};
    let items=found.ok_or(HttpFault::Invalid)?;
    let mut ids=Vec::new();
    for item in items{
        if lmstudio_v1&&!matches!(item.get("type").and_then(Value::as_str),Some("llm"|"vlm")){continue;}
        let id=if config.id==BackendId::Ollama{
            item.get("model").and_then(Value::as_str).or_else(||item.get("name").and_then(Value::as_str))
        }else if lmstudio_v1{item.get("key").and_then(Value::as_str)}else{item.get("id").and_then(Value::as_str)};
        let Some(id)=id else{continue;};
        if id.is_empty()||id.len()>192||id.chars().any(|c|c.is_control()){continue;}
        if config.id==BackendId::Ollama{
            let family=item.get("details").and_then(|d|d.get("family")).and_then(Value::as_str).unwrap_or("");
            let remote=item.get("remote_host").is_some()||item.get("remote_model").is_some();
            let cloud=family.to_lowercase().contains("cloud")||family.to_lowercase().contains("remote")||remote||id.to_lowercase().ends_with("-cloud")||id.to_lowercase().ends_with(":cloud");
            let size=item.get("size").and_then(Value::as_f64).unwrap_or(0.0);
            if cloud||!size.is_finite()||size<=0.0{continue;}
        }
        if !ids.iter().any(|existing|existing==id){ids.push(id.to_string());}
        if ids.len()>=100{break;}
    }
    Ok(ids)
}
fn list_models_at(config:&Config,path:&str,timeout:Duration,lmstudio_v1:bool)->Result<Vec<String>,HttpFault>{
    let mut body=String::new();
    http_request(config,"GET",path,None,timeout,None,|line|{
        body.push_str(line);
        body.push('\n');
        if body.len()>MAX_JSON{return Err(HttpFault::Invalid);}
        Ok(())
    })?;
    parse_model_list(config,&body,lmstudio_v1)
}
fn list_models(config:&Config,timeout:Duration)->Result<Vec<String>,HttpFault>{
    match list_models_at(config,config.models_path,timeout,config.id==BackendId::LmStudio){
        Err(HttpFault::NotFound) if config.id==BackendId::LmStudio=>list_models_at(config,"/api/v0/models",timeout,false),
        other=>other,
    }
}
fn occupied(port:u16)->Result<bool,HttpFault>{
    let address=SocketAddr::from(([127,0,0,1],port));
    match TcpStream::connect_timeout(&address,Duration::from_millis(900)){
        Ok(_)=>Ok(true),
        Err(error) if error.kind()==std::io::ErrorKind::ConnectionRefused=>Ok(false),
        Err(error) if matches!(error.kind(),std::io::ErrorKind::WouldBlock|std::io::ErrorKind::TimedOut)=>Ok(false),
        Err(_)=>Err(HttpFault::Unavailable),
    }
}
struct LaunchSpec{file:String,args:Vec<String>,one_shot:bool,env:Vec<(String,String)>}
fn model_path(name:&str)->Result<PathBuf,String>{
    let raw=std::env::var(name).map_err(|_| "model_path_required".to_string())?;
    let path=PathBuf::from(raw);
    if !path.is_absolute()||!path.is_file()||path.extension().and_then(|e|e.to_str()).is_none_or(|e|!e.eq_ignore_ascii_case("gguf")){
        return Err("model_path_required".into());
    }
    Ok(path)
}
fn launch_spec(config:&Config)->Result<LaunchSpec,String>{
    let bind="127.0.0.1".to_string();
    let port=config.port.to_string();
    match config.id{
        BackendId::Ollama=>Ok(LaunchSpec{
            file:std::env::var("HEARTH_OLLAMA_BIN").unwrap_or_else(|_| "ollama".into()),
            args:vec!["serve".into()],one_shot:false,
            env:vec![("OLLAMA_HOST".into(),format!("{bind}:{port}")),("OLLAMA_NO_CLOUD".into(),"1".into())],
        }),
        BackendId::LmStudio=>{
            let Some(file)=std::env::var("HEARTH_LMS_BIN").ok().filter(|v|!v.is_empty())else{return Err("launcher_required".into());};
            Ok(LaunchSpec{file,args:vec!["server".into(),"start".into(),"--bind".into(),bind,"--port".into(),port],one_shot:true,env:vec![]})
        }
        BackendId::LlamaCpp|BackendId::KoboldCpp=>{
            let llama=config.id==BackendId::LlamaCpp;
            let model=model_path(if llama{"HEARTH_LLAMA_MODEL"}else{"HEARTH_KOBOLD_MODEL"})?;
            let file=std::env::var(if llama{"HEARTH_LLAMA_BIN"}else{"HEARTH_KOBOLD_BIN"}).unwrap_or_else(|_|if llama{"llama-server".into()}else{"koboldcpp".into()});
            let mut args=vec!["--host".into(),bind,"--port".into(),port,"--model".into(),model.to_string_lossy().to_string()];
            if llama{
                let alias=model.file_stem().and_then(|s|s.to_str()).unwrap_or("hearth-local");
                args.extend(["--ctx-size".into(),"2048".into(),"--alias".into(),alias.into()]);
            }else{args.extend(["--skiplauncher".into(),"--contextsize".into(),"2048".into(),"--quiet".into()]);}
            Ok(LaunchSpec{file,args,one_shot:false,env:vec![]})
        }
    }
}
fn spawn(spec:&LaunchSpec)->Result<Child,String>{
    let mut command=Command::new(&spec.file);
    command.args(&spec.args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    for (key,value) in &spec.env{command.env(key,value);}
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command.spawn().map_err(|error|if error.kind()==std::io::ErrorKind::NotFound{"executable_missing".into()}else{"launch_failed".into()})
}
fn forget_if_exited(shared:&BackendShared,key:&str){
    let mut inner=shared.lock();
    let exited=inner.children.get_mut(key).is_some_and(|entry|entry.child.try_wait().ok().flatten().is_some());
    if exited{inner.children.remove(key);}
}
fn child_alive(shared:&BackendShared,key:&str)->bool{
    forget_if_exited(shared,key);
    shared.lock().children.contains_key(key)
}

fn connect_blocking(shared:&BackendShared,id:BackendId)->Result<ConnectReply,String>{
    let _guard=shared.launch.lock().unwrap_or_else(|e|e.into_inner());
    let config=config(id)?;
    let key=id.key().to_string();
    let mut started=false;
    match list_models(&config,PROBE_TIMEOUT){
        Ok(models)=>{
            let connection=if child_alive(shared,&key){"managed"}else{"reused"};
            shared.lock().sessions.insert(key,Session{models:models.clone()});
            return Ok(ConnectReply{models,connection:connection.into()});
        }
        Err(error)=>{
            let code=error.code();
            if !retryable(code){return Err(code.into());}
        }
    }
    if !child_alive(shared,&key){
        if occupied(config.port).map_err(|e|e.code().to_string())?{return Err("port_in_use".into());}
        let spec=launch_spec(&config)?;
        let child=spawn(&spec)?;
        started=true;
        shared.lock().children.insert(key.clone(),ChildEntry{child,one_shot:spec.one_shot});
    }
    let deadline=Instant::now()+CONNECT_TIMEOUT;
    loop{
        let mut exit=None;
        {
            let mut inner=shared.lock();
            if let Some(entry)=inner.children.get_mut(&key){
                if let Ok(Some(status))=entry.child.try_wait(){exit=Some((status.success(),entry.one_shot));}
            }
        }
        if let Some((success,one_shot))=exit{
            if !(one_shot&&success){
                shared.lock().children.remove(&key);
                if started{return Err("launch_failed".into());}
            }
        }
        match list_models(&config,PROBE_TIMEOUT){
            Ok(models)=>{
                let connection=if started{if shared.lock().children.get(&key).is_some_and(|e|e.one_shot){"started_service"}else{"started"}}else{"managed"};
                shared.lock().sessions.insert(key,Session{models:models.clone()});
                return Ok(ConnectReply{models,connection:connection.into()});
            }
            Err(error)=>{
                let code=error.code();
                if !retryable(code)&&code!="backend_unavailable"{
                    if started{
                        let removed=shared.lock().children.remove(&key);
                        if let Some(mut entry)=removed{let _=entry.child.kill();}
                    }
                    return Err(code.into());
                }
            }
        }
        if Instant::now()>=deadline{
            if started{
                let removed=shared.lock().children.remove(&key);
                if let Some(mut entry)=removed{let _=entry.child.kill();}
            }
            return Err("launch_timeout".into());
        }
        std::thread::sleep(Duration::from_millis(450));
    }
}

#[tauri::command]
pub async fn backend_connect(app:AppHandle,backend:String)->Result<ConnectReply,String>{
    let id=BackendId::parse(&backend)?;
    let shared=app.state::<BackendShared>().inner().clone();
    tauri::async_runtime::spawn_blocking(move||connect_blocking(&shared,id)).await.map_err(|_| "launch_failed".to_string())?
}

#[derive(serde::Deserialize)]
pub struct LocalTurn {user:String,assistant:String}
fn chat_body(id:BackendId,model:&str,prompt:&str,history:&[LocalTurn])->String{
    let mut messages=Vec::new();
    for turn in history {
        messages.push(json!({"role":"user","content":turn.user}));
        messages.push(json!({"role":"assistant","content":turn.assistant}));
    }
    messages.push(json!({"role":"user","content":prompt}));
    if id==BackendId::Ollama{
        json!({"model":model,"messages":messages,"stream":true,"think":false,"options":{"num_predict":256,"temperature":0.2}}).to_string()
    }else{
        json!({"model":model,"messages":messages,"stream":true,"max_tokens":256,"temperature":0.2}).to_string()
    }
}
struct ChatParse{data:Vec<String>,finished:bool,reason:String}
trait ChatSink{fn emit(&self,event:ChatEvent);}
impl ChatSink for Channel<ChatEvent>{fn emit(&self,event:ChatEvent){let _=self.send(event);}}
struct StdoutSink;
impl ChatSink for StdoutSink{
    fn emit(&self,event:ChatEvent){
        if let Ok(line)=serde_json::to_string(&event){println!("{line}");}
    }
}
fn openai_line(state:&mut ChatParse,line:&str,sink:&dyn ChatSink)->Result<(),HttpFault>{
    if line.is_empty(){
        if !state.data.is_empty(){
            let payload=state.data.join("\n");
            state.data.clear();
            if payload.trim()=="[DONE]"{state.finished=true;return Ok(());}
            let value:Value=serde_json::from_str(&payload).map_err(|_|HttpFault::Invalid)?;
            if value.get("error").is_some(){return Err(HttpFault::Upstream);}
            if let Some(choice)=value.get("choices").and_then(Value::as_array).and_then(|c|c.first()){
                if let Some(text)=choice.get("delta").and_then(|d|d.get("content")).and_then(Value::as_str){
                    if !text.is_empty(){sink.emit(ChatEvent::Delta{text:text.into()});}
                }
                if let Some(found)=choice.get("finish_reason").and_then(Value::as_str){state.reason=found.into();}
            }
        }
        return Ok(());
    }
    if let Some(field)=line.strip_prefix("data:").map(|v|v.strip_prefix(' ').unwrap_or(v)){state.data.push(field.to_string());}
    Ok(())
}
fn chat_blocking(config:&Config,model:&str,prompt:&str,history:&[LocalTurn],cancel:Arc<AtomicBool>,sink:&dyn ChatSink)->Result<(),String>{
    let body=chat_body(config.id,model,prompt,history);
    let mut state=ChatParse{data:Vec::new(),finished:false,reason:"stop".into()};
    let result=http_request(config,"POST",config.chat_path,Some(&body),Duration::from_secs(300),Some(&cancel),|line|{
        if config.id==BackendId::Ollama{
            if line.trim().is_empty(){return Ok(());}
            let value:Value=serde_json::from_str(line).map_err(|_|HttpFault::Invalid)?;
            if value.get("error").is_some(){return Err(HttpFault::Upstream);}
            if let Some(text)=value.get("message").and_then(|m|m.get("content")).and_then(Value::as_str){
                if !text.is_empty(){sink.emit(ChatEvent::Delta{text:text.into()});}
            }
            if value.get("done").and_then(Value::as_bool)==Some(true){
                state.finished=true;
                state.reason=value.get("done_reason").and_then(Value::as_str).unwrap_or("stop").into();
            }
            Ok(())
        }else{openai_line(&mut state,line,sink)}
    });
    if cancel.load(Ordering::Relaxed){sink.emit(ChatEvent::Error{code:"cancelled".into()});return Ok(());}
    if let Err(error)=result{
        sink.emit(ChatEvent::Error{code:error.code().into()});
        return Ok(());
    }
    if config.id!=BackendId::Ollama&&!state.data.is_empty(){
        let payload=state.data.join("\n");
        if payload.trim()=="[DONE]"{state.finished=true;}
    }
    if !state.finished{
        sink.emit(ChatEvent::Error{code:"truncated_stream".into()});
        return Ok(());
    }
    sink.emit(ChatEvent::Done{reason:if state.reason=="length"{"length".into()}else{"stop".into()}});
    Ok(())
}
        #[tauri::command]
pub async fn backend_chat_start(app:AppHandle,request_id:String,backend:String,model:String,prompt:String,history:Option<Vec<LocalTurn>>,on_event:Channel<ChatEvent>)->Result<(),String>{
    if request_id.is_empty()||request_id.len()>64||!request_id.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-".contains(&b)){return Err("invalid_request".into());}
    let id=BackendId::parse(&backend)?;
    let prompt=prompt.trim().to_string();
    if prompt.is_empty()||prompt.chars().count()>8000{return Err("invalid_request".into());}
    if model.is_empty()||model.len()>192||model.chars().any(|c|c.is_control()){return Err("invalid_request".into());}
    let history=history.unwrap_or_default();
    if history.len()>3||history.iter().any(|t|t.user.trim().is_empty()||t.assistant.trim().is_empty()||
        t.user.chars().count()>3000||t.assistant.chars().count()>3000){return Err("invalid_request".into());}
    let shared=app.state::<BackendShared>().inner().clone();
    let config=config(id)?;
    {
        let mut inner=shared.lock();
        let session=inner.sessions.get(id.key()).ok_or("not_connected")?;
        if !session.models.iter().any(|item|item==&model){return Err("model_unavailable".into());}
        if inner.chats.contains_key(&request_id){return Err("invalid_request".into());}
        inner.chats.insert(request_id.clone(),Arc::new(AtomicBool::new(false)));
    }
    let cancel=shared.lock().chats.get(&request_id).cloned().ok_or("invalid_request")?;
    let worker=shared.clone();
    let rid=request_id.clone();
    tauri::async_runtime::spawn_blocking(move||{
        let _=chat_blocking(&config,&model,&prompt,&history,cancel,&on_event);
        worker.lock().chats.remove(&rid);
    });
    Ok(())
}

#[tauri::command]
pub fn backend_chat_cancel(app:AppHandle,request_id:String)->Result<(),String>{
    if let Some(flag)=app.state::<BackendShared>().lock().chats.get(&request_id){flag.store(true,Ordering::Relaxed);}
    Ok(())
}

pub fn cli_connect(backend:&str)->Result<ConnectReply,String>{
    let id=BackendId::parse(backend)?;
    let shared=BackendShared::default();
    connect_blocking(&shared,id)
}
pub fn cli_chat(backend:&str,model:&str,prompt:&str)->Result<(),String>{
    let id=BackendId::parse(backend)?;
    let config=config(id)?;
    if model.is_empty()||model.len()>192{return Err("invalid_request".into());}
    if prompt.trim().is_empty()||prompt.chars().count()>8000{return Err("invalid_request".into());}
    chat_blocking(&config,model,prompt,&[],Arc::new(AtomicBool::new(false)),&StdoutSink)
}

pub fn shutdown(app:&AppHandle){
    let shared_state=app.state::<BackendShared>();
    let mut inner=shared_state.lock();
    for (_,mut entry) in inner.children.drain(){
        if !entry.one_shot{let _=entry.child.kill();}
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn parses_headers_and_statuses(){
        assert_eq!(status_of("HTTP/1.1 200 OK\r\n"),Some(200));
        assert_eq!(status_of("HTTP/1.0 401 Unauthorized\r\n"),Some(401));
        assert_eq!(status_of("garbage"),None);
        assert_eq!(header_end(b"a\r\n\r\nb"),Some(5));
    }
    #[test]
    fn validates_ports(){
        assert!(env_port("HEARTH_TEST_PORT_UNUSED",11434).is_ok());
    }
    #[test]
    fn ollama_body_limits_and_disables_thinking(){
        let body=chat_body(BackendId::Ollama,"qwen2.5:0.5b","hello",&[]);
        let value:Value=serde_json::from_str(&body).unwrap();
        assert_eq!(value["think"],false);
        assert_eq!(value["options"]["num_predict"],256);
        assert_eq!(value["messages"][0]["content"],"hello");
        assert!(body.contains("127.0.0.1")==false);
    }
    #[test]
    fn fixed_backend_ids_only(){
        assert!(BackendId::parse("ollama").is_ok());
        assert!(BackendId::parse("llama.cpp").is_ok());
        assert!(BackendId::parse("koboldcpp").is_ok());
        assert!(BackendId::parse("lmstudio").is_ok());
        assert!(BackendId::parse("powershell").is_err());
        assert!(BackendId::parse("http://evil").is_err());
    }
    #[test]
    fn decodes_identity_and_chunked_bodies(){
        let mut identity=BodyDecoder::new(false,Some(6));
        identity.push(b"hello\nworld").unwrap();
        assert_eq!(identity.next_line().unwrap().unwrap(),"hello");
        assert!(identity.next_line().is_none());
        assert_eq!(identity.tail().unwrap(),"world");
        assert!(identity.tail().is_none());
        let mut chunked=BodyDecoder::new(true,None);
        chunked.push(b"5\r\nhello\r\n6\r\n world\r\n0\r\n\r\n").unwrap();
        let mut lines=Vec::new();
        while let Some(line)=chunked.next_line(){lines.push(line.unwrap());}
        assert!(lines.is_empty());
        assert_eq!(chunked.tail().unwrap(),"hello world");
        assert!(chunked.finished);
        assert!(chunked.tail().is_none());
    }
    #[test]
    fn chunked_decoder_handles_split_frames_and_trailers(){
        let mut decoder=BodyDecoder::new(true,None);
        decoder.push(b"5\r\nhel").unwrap();
        assert!(decoder.next_line().is_none());
        decoder.push(b"lo\r\n4\r\n\nwor").unwrap();
        decoder.push(b"\r\n2\r\nld\r\n0\r\nX-Test: yes\r\n\r\n").unwrap();
        let mut lines=Vec::new();
        while let Some(line)=decoder.next_line(){lines.push(line.unwrap());}
        if let Some(tail)=decoder.tail(){lines.push(tail);}
        assert_eq!(lines,["hello","world"]);
        assert!(decoder.finished);
    }
    #[test]
    fn parses_lmstudio_v1_models_and_ollama_local_only(){
        let lms=config(BackendId::LmStudio).unwrap();
        let body=r#"{"models":[{"type":"llm","key":"qwen2.5-0.5b-instruct"},{"type":"embedding","key":"text-embedding"},{"type":"vlm","key":"vision-model"}]}"#;
        assert_eq!(parse_model_list(&lms,body,true).unwrap(),["qwen2.5-0.5b-instruct","vision-model"]);
        let ollama=config(BackendId::Ollama).unwrap();
        let body=r#"{"models":[{"model":"qwen2.5:0.5b","size":400000000,"details":{"family":"qwen2"}},{"model":"cloud-model:cloud","size":400000000,"details":{"family":"cloud"}},{"model":"remote","size":1,"remote_host":"https://example.com"}]}"#;
        assert_eq!(parse_model_list(&ollama,body,false).unwrap(),["qwen2.5:0.5b"]);
    }
    #[test]
    fn parses_http11_chunked_head(){
        let head=parse_head("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Type: application/x-ndjson\r\n\r\n").unwrap();
        assert_eq!(head.status,200);
        assert!(head.chunked);
        assert_eq!(head.content_length,None);
    }
    struct CollectSink(Arc<Mutex<Vec<ChatEvent>>>) ;
    impl ChatSink for CollectSink{
        fn emit(&self,event:ChatEvent){self.0.lock().unwrap().push(event);}
    }
    #[test]
    fn streams_chunked_ollama_response(){
        let listener=std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port=listener.local_addr().unwrap().port();
        let server=std::thread::spawn(move||{
            let (mut socket,_)=listener.accept().unwrap();
            let mut buffer=[0u8;4096];
            let _=socket.read(&mut buffer);
            let body="{\"message\":{\"content\":\"Hello\"},\"done\":false}\n{\"message\":{\"content\":\" local\"},\"done\":false}\n{\"message\":{\"content\":\"\"},\"done\":true,\"done_reason\":\"stop\"}\n";
            let mut response="HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Type: application/x-ndjson\r\n\r\n".to_string();
            for part in body.as_bytes().chunks(7){
                response.push_str(&format!("{:x}\r\n",part.len()));
                response.push_str(std::str::from_utf8(part).unwrap());
                response.push_str("\r\n");
            }
            response.push_str("0\r\n\r\n");
            socket.write_all(response.as_bytes()).unwrap();
        });
        let config=Config{id:BackendId::Ollama,port,models_path:"/api/tags",chat_path:"/api/chat",token:None};
        let events=Arc::new(Mutex::new(Vec::new()));
        chat_blocking(&config,"m","hi",&[],Arc::new(AtomicBool::new(false)),&CollectSink(events.clone())).unwrap();
        server.join().unwrap();
        let events=events.lock().unwrap();
        assert!(matches!(&events[0],ChatEvent::Delta{text} if text=="Hello"));
        assert!(matches!(&events[1],ChatEvent::Delta{text} if text==" local"));
        assert!(matches!(&events[2],ChatEvent::Done{reason} if reason=="stop"));
        assert_eq!(events.len(),3);
    }
    #[test]
    fn preserves_local_conversation_turn_order(){
        let body=chat_body(BackendId::Ollama,"local-model","Second",&[LocalTurn{user:"First".into(),assistant:"Reply".into()}]);
        let parsed:Value=serde_json::from_str(&body).unwrap();
        assert_eq!(parsed["messages"],json!([
            {"role":"user","content":"First"},{"role":"assistant","content":"Reply"},{"role":"user","content":"Second"}
        ]));
    }
    #[test]
    fn cancel_before_stream_reports_cancelled(){
        let config=Config{id:BackendId::Ollama,port:1,models_path:"/api/tags",chat_path:"/api/chat",token:None};
        let events=Arc::new(Mutex::new(Vec::new()));
        let cancel=Arc::new(AtomicBool::new(true));
        chat_blocking(&config,"m","hi",&[],cancel,&CollectSink(events.clone())).unwrap();
        let events=events.lock().unwrap();
        assert!(matches!(&events[0],ChatEvent::Error{code} if code=="cancelled"));
    }
}