use std::{fs, io::Read, path::{Path,PathBuf}, time::{SystemTime,UNIX_EPOCH}};
const LIMIT:u64=8192;
const MAX_FILES:usize=128;
#[derive(serde::Deserialize,serde::Serialize)]
pub struct Action {
    schema:u8,
    id:String,
    title:String,
    detail:Option<String>,
    url:String,
    app:Option<String>,
    #[serde(default)]
    kind:Option<String>,
    expires_at:Option<u64>,
    state:String,
    #[serde(default,skip_serializing)]
    window_key:Option<String>,
    #[serde(default,skip_deserializing)]
    returnable:bool,
    #[serde(default)]
    updated_at:Option<u64>,
}
fn inbox()->Option<PathBuf>{
    Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Hearth22").join("action-inbox"))
}
fn id_ok(id:&str)->bool{
    (1..=64).contains(&id.len())&&id.bytes().next().is_some_and(|x|x.is_ascii_alphanumeric())&&
    id.bytes().all(|x|x.is_ascii_alphanumeric()||b"-_".contains(&x))
}
fn approved_url(url:&str)->Option<tauri::Url>{
    if url.len()>2048||url.chars().any(|c|c.is_control()){return None}
    let parsed=tauri::Url::parse(url).ok()?;
    if parsed.scheme()!="https"||parsed.port().is_some()||!parsed.username().is_empty()||parsed.password().is_some(){return None}
    let path=parsed.path();
    let ok=match parsed.host_str(){
        Some("chatgpt.com")=>["/c/","/codex/","/g/","/scheduled/"].iter().any(|p|path.starts_with(p)&&path.len()>p.len())
            || path=="/dots"&&parsed.query_pairs().any(|(k,_)|k=="id"),
        Some("flow.google.com")=>path.starts_with("/project/")&&path.len()>"/project/".len(),
        _=>false,
    };
    ok.then_some(parsed)
}
fn no_reparse(meta:&fs::Metadata)->bool{
    #[cfg(windows)] {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0{return false}
    }
    !meta.file_type().is_symlink()
}
fn pi_key(key:&str)->bool{
    key.len()==32&&key.bytes().all(|x|x.is_ascii_digit()||(b'a'..=b'f').contains(&x))
}
fn read_receipt(path:&Path,now:u64,recent:bool)->Option<Action>{
    let id=path.file_stem()?.to_str()?;
    if !id_ok(id)||path.extension()?.to_str()? != "json"{return None}
    let meta=fs::symlink_metadata(path).ok()?;
    if !meta.is_file()||!no_reparse(&meta)||meta.len()>LIMIT{return None}
    let mut bytes=Vec::new();
    fs::File::open(path).ok()?.take(LIMIT+1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 > LIMIT{return None}
    let mut a:Action=serde_json::from_slice(&bytes).ok()?;
    if a.schema!=1||a.id!=id||a.title.trim().is_empty()||a.title.len()>420
       ||a.detail.as_ref().is_some_and(|x|x.len()>1600){return None}
    if !matches!(a.kind.as_deref(),Some("question"|"approval"|"error")) {a.kind=None;}
    let expired=a.expires_at.is_some_and(|x|x<=now);
    if recent {
        if a.app.as_deref()!=Some("pi")||!id.starts_with("pi-")||
           !a.updated_at.is_some_and(|t|t<=now+5_000&&now.saturating_sub(t)<=7*86_400_000){return None}
        if id.starts_with("pi-task-"){
            if !matches!(a.state.as_str(),"task_started"|"task_completed"|"task_failed"|"task_cancelled"|"task_unconfirmed"){return None}
            if a.state=="task_started"&&now.saturating_sub(a.updated_at.unwrap_or(0))>15_000{
                a.state="task_unconfirmed".into();
            }
        }else{
            if a.state=="pending"&&expired{a.state="disconnected".into();}
            if !matches!(a.state.as_str(),"answered"|"cancelled"|"timed_out"|"disconnected"){return None}
        }
        a.title="Pi".into();a.detail=None;a.url.clear();a.window_key=None;
    }else if a.state!="pending"||expired{return None}
    if a.url.is_empty(){
        if !matches!(a.app.as_deref(),Some("claude-code"|"codex-cli"|"codex-desktop"|"cursor"|"kiro"|"pi"|"dsh"|"pytorch")){return None}
    }else{approved_url(&a.url)?;}
    a.returnable=!recent&&a.app.as_deref()==Some("pi")&&a.window_key.as_deref().is_some_and(pi_key);
    Some(a)
}
fn read_action(path:&Path,now:u64)->Option<Action>{read_receipt(path,now,false)}
fn epoch_ms()->u64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64}
fn is_inbox(dir:&Path)->bool{fs::symlink_metadata(dir).is_ok_and(|m|m.is_dir()&&no_reparse(&m))}
fn read_inbox_mode(dir:&Path,recent:bool)->Vec<Action>{
    if !is_inbox(dir){return vec![]}
    let Ok(files)=fs::read_dir(dir) else{return vec![]};
    let mut sorted=files.flatten().filter_map(|e|{
        let path=e.path();
        if path.extension()?.to_str()? != "json"||!id_ok(path.file_stem()?.to_str()?){return None}
        let m=e.metadata().ok()?.modified().unwrap_or(UNIX_EPOCH);
        Some((m,path))
    }).collect::<Vec<_>>();
    sorted.sort_unstable_by(|a,b|b.cmp(a));
    let now=epoch_ms();
    sorted.into_iter().filter_map(|(_,p)|read_receipt(&p,now,recent)).take(if recent{30}else{MAX_FILES}).collect()
}
pub fn read_inbox(dir:&Path)->Vec<Action>{read_inbox_mode(dir,false)}
pub fn read_history(dir:&Path)->Vec<Action>{read_inbox_mode(dir,true)}
#[cfg(windows)]
pub fn focus_action(dir:&Path,id:&str)->bool{
    if !is_inbox(dir)||!id_ok(id){return false}
    read_action(&dir.join(format!("{id}.json")),epoch_ms()).is_some_and(|a|
        a.returnable&&a.window_key.as_deref().is_some_and(|key|focus_registered_pi(dir,key)))
}
#[tauri::command]
pub fn read_hearth_actions(window:tauri::WebviewWindow)->Result<Vec<Action>,String>{
    if !matches!(window.label(),"wall-v7"|"popup-v7"|"entries-v7"){return Err("wrong action surface".into())}
    Ok(inbox().map_or_else(Vec::new,|dir|read_inbox(&dir)))
}
#[tauri::command]
pub fn read_hearth_action_history(window:tauri::WebviewWindow)->Result<Vec<Action>,String>{
    if window.label()!="popup-v7"{return Err("wrong history surface".into())}
    Ok(inbox().map_or_else(Vec::new,|dir|read_history(&dir)))
}
#[tauri::command]
pub fn open_hearth_action(window:tauri::WebviewWindow,id:String)->Result<(),String>{
    if !matches!(window.label(),"popup-v7"|"entries-v7")||!id_ok(&id){return Err("wrong action target".into())}
    let dir=inbox().filter(|p|is_inbox(p)).ok_or("action inbox unavailable")?;
    let action=read_action(&dir.join(format!("{id}.json")),epoch_ms()).ok_or("item already closed or invalid")?;
    open_verified_action(&dir, &action)
}
fn open_verified_action(_dir:&Path, action:&Action)->Result<(),String>{
    #[cfg(windows)]
    if action.returnable{
        return if focus_action(_dir,&action.id){Ok(())}else{Err("original Pi window unavailable".into())};
    }
    let url=approved_url(&action.url).ok_or("unsupported action link")?;
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        use std::ptr::null;
        let verb:Vec<u16>="open".encode_utf16().chain([0]).collect();
        let url:Vec<u16>=url.as_str().encode_utf16().chain([0]).collect();
        let result=unsafe{ShellExecuteW(std::ptr::null_mut(),verb.as_ptr(),url.as_ptr(),null(),null(),SW_SHOWNORMAL)};
        if (result as isize)<=32{return Err("could not open the browser".into())}
        Ok(())
    }
    #[cfg(not(windows))]
    { let _=url; Err("action opening is available on Windows".into()) }
}

#[derive(serde::Serialize,serde::Deserialize)]
pub struct PiMotion {
    schema:u8,id:String,phase:String,at:u64,expires_at:u64,
}
fn read_pi_motion(dir:&Path, now:u64)->Vec<PiMotion>{
    if !is_inbox(dir){return vec![];}
    let Ok(files)=fs::read_dir(dir) else{return vec![]};
    files.flatten().take(128).filter_map(|entry|{
        let path=entry.path();
        if path.extension()?.to_str()? != "json"{return None;}
        let id=path.file_stem()?.to_str()?;
        if !pi_key(id){return None;}
        let meta=fs::symlink_metadata(&path).ok()?;
        if !meta.is_file()||!no_reparse(&meta)||meta.len()>1024{return None;}
        let mut bytes=Vec::new();
        fs::File::open(&path).ok()?.take(1025).read_to_end(&mut bytes).ok()?;
        if bytes.len()>1024{return None;}
        let receipt:PiMotion=serde_json::from_slice(&bytes).ok()?;
        (receipt.schema==1&&receipt.id==id&&matches!(receipt.phase.as_str(),"idle"|"busy"|"done")
            &&receipt.expires_at>now&&receipt.expires_at<=now.saturating_add(16_000)
            &&receipt.at<=now.saturating_add(1500)&&receipt.at<receipt.expires_at).then_some(receipt)
    }).collect()
}

#[tauri::command]
pub fn read_hearth_pi_motion(window:tauri::WebviewWindow)->Result<Vec<PiMotion>,String>{
    if window.label()!="wall-v7"{return Err("wrong Pi motion surface".into());}
    Ok(inbox().and_then(|dir|dir.parent().map(|p|p.join("pi-motion"))).map_or_else(Vec::new,|p|read_pi_motion(&p,epoch_ms())))
}

#[cfg(windows)]
fn live_pi_targets(dir:&Path)->Vec<isize>{
    let Some(root)=dir.parent()else{return vec![]};
    let registry=root.join("pi-windows");
    if !is_inbox(&registry){return vec![]}
    let Ok(files)=fs::read_dir(registry)else{return vec![]};
    let mut targets=Vec::new();
    for file in files.flatten().take(128){
        let path=file.path();
        if path.extension().and_then(|v|v.to_str())!=Some("json"){continue}
        let Some(key)=path.file_stem().and_then(|v|v.to_str()).filter(|k|pi_key(k))else{continue};
        if !fs::symlink_metadata(&path).is_ok_and(|m|m.is_file()&&no_reparse(&m)&&m.len()<=8192){continue}
        if let Some(target)=registered_pi_target(dir,key){
            if !targets.contains(&target){targets.push(target)}
        }
    }
    targets
}

pub fn live_pi_window_count()->usize{
    #[cfg(windows)]
    {inbox().map_or(0,|dir|live_pi_targets(&dir).len())}
    #[cfg(not(windows))]
    {0}
}

pub fn focus_idle_pi()->Result<(),String>{
    #[cfg(windows)]{
        if let Some(dir)=inbox(){
            match live_pi_targets(&dir).as_slice(){
                [target] if focus_pi_target(*target)=>return Ok(()),
                [_,_,..]=>return Err("Multiple Pi sessions; select from the session room".into()),
                _=>{}
            }
        }
    }
    Err("Original Pi window unavailable".into())
}

#[cfg(windows)]
fn focus_registered_pi(inbox:&Path,key:&str)->bool{
    registered_pi_target(inbox,key).is_some_and(focus_pi_target)
}

#[cfg(windows)]
fn registered_pi_target(inbox:&Path,key:&str)->Option<isize>{
    use windows_sys::Win32::{Foundation::{BOOL,HWND,LPARAM,CloseHandle},System::Threading::{OpenProcess,QueryFullProcessImageNameW,PROCESS_QUERY_LIMITED_INFORMATION},
        UI::WindowsAndMessaging::{EnumWindows,GetClassNameW,GetWindowTextW,GetWindowThreadProcessId,IsWindowVisible}};
    let Some(root)=inbox.parent() else{return None};
    if !pi_key(key){return None}
    let registry=root.join("pi-windows");
    if !is_inbox(&registry){return None}
    let ticket=registry.join(format!("{key}.json"));
    if !fs::symlink_metadata(&ticket).is_ok_and(|m|m.is_file()&&no_reparse(&m)&&m.len()<8192){return None}
    let Ok(raw)=fs::read_to_string(ticket) else{return None};
    if serde_json::from_str::<serde_json::Value>(&raw).ok().and_then(|v|v.get("key").and_then(|x|x.as_str()).map(str::to_owned)).as_deref()!=Some(key){return None}
    struct Match {title:String, found:Vec<HWND>}
    unsafe extern "system" fn visit(w:HWND,arg:LPARAM)->BOOL{
        let ctx=&mut *(arg as *mut Match);
        if IsWindowVisible(w)==0{return 1}
        let mut title=[0u16;256];let n=GetWindowTextW(w,title.as_mut_ptr(),256);
        if n<=0{return 1}
        let title=String::from_utf16_lossy(&title[..n as usize]);
        if title!=ctx.title&&title.strip_suffix(" - Windows Terminal")!=Some(ctx.title.as_str()){return 1}
        let mut class=[0u16;128];let n=GetClassNameW(w,class.as_mut_ptr(),128);
        if n<=0||String::from_utf16_lossy(&class[..n as usize])!="CASCADIA_HOSTING_WINDOW_CLASS"{return 1}
        let mut pid=0;GetWindowThreadProcessId(w,&mut pid);
        let process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if process.is_null(){return 1}
        let mut image=[0u16;1024];let mut n=image.len() as u32;
        let ok=QueryFullProcessImageNameW(process,0,image.as_mut_ptr(),&mut n)!=0;
        CloseHandle(process);
        if ok {
            let name=String::from_utf16_lossy(&image[..n as usize]).to_ascii_lowercase();
            if name.contains(r"\windowsapps\microsoft.windowsterminal_")&&name.ends_with(r"\windowsterminal.exe"){ctx.found.push(w);}
        }
        1
    }
    let mut ctx=Match{title:format!("Hearth Pi {key}"),found:vec![]};
    unsafe {
        EnumWindows(Some(visit),&mut ctx as *mut Match as LPARAM);
        let [target]=ctx.found.as_slice() else{return None};
        Some(*target as isize)
    }
}

#[cfg(windows)]
fn focus_pi_target(target:isize)->bool{
    use windows_sys::Win32::{Foundation::HWND,UI::WindowsAndMessaging::{GetForegroundWindow,IsIconic,IsWindow,SetForegroundWindow,ShowWindowAsync,SW_RESTORE}};
    let target=target as HWND;
    unsafe {
        if IsWindow(target)==0{return false}
        if IsIconic(target)!=0{
            ShowWindowAsync(target,SW_RESTORE);
            for _ in 0..24{
                if IsIconic(target)==0{break;}
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
        }
        let mut focused=SetForegroundWindow(target)!=0;
        if !focused{
            std::thread::sleep(std::time::Duration::from_millis(60));
            focused=SetForegroundWindow(target)!=0;
        }
        focused||GetForegroundWindow()==target
    }
}


fn monitor_id_ok(app:&str)->bool{
    matches!(app,"claude-code"|"codex-cli"|"codex-desktop"|"cursor"|"kiro"|"pi"|"dsh"|"opencode-cli"|"pytorch"|"ollama")
}

#[cfg(windows)]
fn monitor_python()->Option<PathBuf>{
    let mut candidates=Vec::new();
    if let Some(local)=std::env::var_os("LOCALAPPDATA"){
        let base=PathBuf::from(local).join("Programs").join("Python");
        if let Ok(folder)=fs::read_dir(base){
            let mut paths=folder.flatten().filter(|e|e.file_name().to_string_lossy().starts_with("Python"))
                .map(|e|e.path().join("python.exe")).collect::<Vec<_>>();
            paths.sort_unstable_by(|a,b|b.cmp(a));candidates.extend(paths);
        }
    }
    let drive=std::env::var("SystemDrive").unwrap_or_else(|_|"C:".into());
    for name in ["Python314","Python313","Python312","Python311"]{
        candidates.push(PathBuf::from(format!(r"{}\{}\python.exe",drive,name)));
    }
    candidates.into_iter().find(|p|fs::symlink_metadata(p).is_ok_and(|m|m.is_file()&&no_reparse(&m)))
}

pub fn run_monitor_probe(app:String, target:String, launch:bool, test_root:Option<PathBuf>)->Result<serde_json::Value,String>{
    if !monitor_id_ok(&app)||(launch&&!matches!(app.as_str(),"claude-code"|"pi"|"dsh"|"opencode-cli")){return Err("unsupported monitor app".into())}
    let target=if target.trim().is_empty(){None}else{Some(approved_url(target.trim()).ok_or("invalid task link")?)};
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        let exe=std::env::current_exe().map_err(|_|"no application path")?;
        let folder=exe.parent().ok_or("no application folder")?;
        let script=folder.join("tools").join("hearth_monitor.py");
        if !fs::symlink_metadata(&script).is_ok_and(|m|m.is_file()&&no_reparse(&m)){return Err("monitor script missing".into())}
        let python=monitor_python().ok_or("Python not found")?;
        let mut cmd=std::process::Command::new(python);
        cmd.env("PYTHONIOENCODING","utf-8").arg(script).current_dir(folder).creation_flags(0x08000000);
        if let Some(path)=test_root{cmd.arg("--root").arg(path);}
        cmd.arg("start").arg(&app);
        if let Some(url)=target{cmd.arg("--target").arg(url.as_str());}
        if launch{cmd.arg("--launch");}
        let out=cmd.output().map_err(|_|"could not start monitor")?;
        if !out.status.success()||out.stdout.len()>65_536{return Err("monitor check failed".into())}
        let payload:serde_json::Value=serde_json::from_slice(&out.stdout).map_err(|_|"invalid monitor result")?;
        let state=payload.get("status").and_then(|x|x.as_str()).unwrap_or("blocked");
        if !matches!(state,"ready"|"partial"|"blocked"){return Err("invalid monitor state".into())}
        let version=payload.get("version").and_then(|x|x.as_str()).map(|x|x.chars().take(96).collect::<String>());
        let loaded_models = if app=="ollama" { payload.get("loaded_models").and_then(|x|x.as_u64()).filter(|x|*x<=1000) } else { None };
        let launchable = state=="ready" && matches!(app.as_str(),"claude-code"|"pi"|"dsh"|"opencode-cli") && payload.get("launchable").and_then(|x|x.as_bool()).unwrap_or(false);
        let started_pid=if launch { payload.get("started_pid").and_then(|x|x.as_u64()).filter(|x|*x>0&&*x<=u32::MAX as u64) }else{None};
        Ok(serde_json::json!({"status":state,"version":version,"loadedModels":loaded_models,"launchable":launchable,"startedPid":started_pid,"connection":payload.get("connection").and_then(|x|x.as_str())}))
    }
    #[cfg(not(windows))]
    { let _=(target,test_root);Err("monitor requires Windows".into()) }
}

#[tauri::command]
pub async fn probe_hearth_monitor(window:tauri::WebviewWindow,app:String,target:String,launch:bool)->Result<serde_json::Value,String>{
    if window.label()!="popup-v7"{return Err("wrong monitor surface".into())}
    tauri::async_runtime::spawn_blocking(move||run_monitor_probe(app,target,launch,None))
        .await.map_err(|_|"monitor worker failed".to_string())?
}

/// Routes only a uniquely identified, already validated source session.
fn unique_app_action<'a>(app:&str, entries:&'a[Action])->Result<Option<&'a Action>,()>{
    let mut matches=entries.iter().filter(|a|a.app.as_deref()==Some(app)&&(a.returnable||!a.url.is_empty()));
    let first=matches.next();
    if let Some(f)=first {
        if matches.any(|a| {
            if f.returnable || a.returnable { f.window_key!=a.window_key || f.returnable!=a.returnable }
            else { f.url!=a.url }
        }){return Err(());}
    }
    Ok(first)
}

#[cfg(windows)]
fn process_stamp(pid:u32)->Option<u64>{
    use windows_sys::Win32::{Foundation::{CloseHandle,FILETIME},System::Threading::{OpenProcess,GetProcessTimes,PROCESS_QUERY_LIMITED_INFORMATION,GetExitCodeProcess}};
    unsafe {
        let proc=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if proc.is_null(){return None;}
        let (mut created,mut exit,mut kernel,mut user):(FILETIME,FILETIME,FILETIME,FILETIME)=std::mem::zeroed();
        let mut code=0;
        let found=GetExitCodeProcess(proc,&mut code)!=0&&code==259&&GetProcessTimes(proc,&mut created,&mut exit,&mut kernel,&mut user)!=0;
        CloseHandle(proc);
        found.then_some(((created.dwHighDateTime as u64)<<32)|created.dwLowDateTime as u64)
    }
}

pub fn connect_dsh_port(check_only:bool)->Result<&'static str,String>{
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        let exe=std::env::current_exe().map_err(|_|"no application path")?;
        let folder=exe.parent().ok_or("no application folder")?;
        let script=folder.join("tools").join("hearth_monitor.py");
        if !fs::symlink_metadata(&script).is_ok_and(|m|m.is_file()&&no_reparse(&m)){return Err("monitor script missing".into())}
        let python=monitor_python().ok_or("Python not found")?;
        let out=std::process::Command::new(python).arg(script)
            .arg(if check_only{"dsh-check"}else{"dsh-connect"}).current_dir(folder)
            .creation_flags(0x08000000).output().map_err(|_|"DSH check failed")?;
        if !out.status.success()||out.stdout.len()>128{return Err("DSH check failed".into())}
        Ok(match String::from_utf8_lossy(&out.stdout).trim(){
            "dsh_reused"=>"dsh_reused","dsh_started"=>"dsh_started","dsh_port_busy"=>"dsh_port_busy",
            "session_pending"=>"session_pending","needs_manual"=>"needs_manual",_=>"unavailable",
        })
    }
    #[cfg(not(windows))]{let _=check_only;Ok("unavailable")}
}

#[tauri::command]
pub async fn connect_hearth_app(window:tauri::WebviewWindow,app:String)->Result<&'static str,String>{
    if window.label()!="popup-v7"||!monitor_id_ok(&app)||app=="ollama"{return Err("wrong app target".into());}
    tauri::async_runtime::spawn_blocking(move||{
      #[cfg(windows)] {
        use std::{collections::HashMap,sync::{Mutex,OnceLock},time::Instant};
        type Spawn=(Instant,Option<(u32,u64)>);
        static SPAWNS:OnceLock<Mutex<HashMap<String,Spawn>>>=OnceLock::new();
        let mut recent=SPAWNS.get_or_init(Default::default).lock().map_err(|_|"unavailable")?;
        if app=="dsh"{
            // After a slow launch, inspect only instead of starting another server.
            if recent.get(&app).is_some_and(|(at,_)|at.elapsed().as_secs()<20){
                let state=connect_dsh_port(true)?;
                if state!="dsh_reused"{return Ok("session_pending")}
            }
            let result=connect_dsh_port(false)?;
            if result=="session_pending"{recent.insert(app,(Instant::now(),None));}
            else{recent.remove(&app);}
            return Ok(result);
        }
        if let Some(dir)=inbox(){
            let mut items=read_inbox(&dir);
            if app=="pi" {
                items.retain(|a| a.app.as_deref()!=Some("pi")||!a.returnable||
                    a.window_key.as_deref().is_some_and(|key|registered_pi_target(&dir,key).is_some()));
            }
            match unique_app_action(&app,&items){
                Ok(Some(a))=>return Ok(if open_verified_action(&dir,a).is_ok(){"reused"}else{"needs_manual"}),
                Err(())=>return Ok("choose_session"),
                Ok(None)=>{}
            }
            if app=="pi"{
                match focus_idle_pi(){
                    Ok(())=>return Ok("reused"),
                    Err(e) if e.starts_with("Multiple Pi sessions")=>return Ok("choose_session"),
                    _=>{}
                }
                if let Some(root)=dir.parent(){
                    if !read_pi_motion(&root.join("pi-motion"),epoch_ms()).is_empty(){return Ok("needs_manual");}
                }
            }
        }
        if app=="opencode-cli"{
            if let Some((at,process))=recent.get(&app){
                if process.is_some_and(|(p,stamp)|process_stamp(p)==Some(stamp)){return Ok("opencode_open");}
                if process.is_none()&&at.elapsed().as_secs()<4{return Ok("session_pending");}
            }
            let response=run_monitor_probe(app.clone(),String::new(),true,None)?;
            let Some(pid)=response.get("startedPid").and_then(|v|v.as_u64()).map(|p|p as u32)else{return Ok("unavailable")};
            let state=match response.get("connection").and_then(|v|v.as_str()){
                Some("opencode_resumed")=>"opencode_resumed",Some("opencode_choose")=>"opencode_choose",Some("started")=>"started",
                _=>return Ok("unavailable"),
            };
            recent.insert(app,(Instant::now(),process_stamp(pid).map(|stamp|(pid,stamp))));
            return Ok(state);
        }
        if !matches!(app.as_str(),"pi"|"claude-code"){return Ok("needs_manual");}
        if let Some((at,process))=recent.get(&app){
            if at.elapsed().as_secs()<15{return Ok("session_pending");}
            if app!="pi"&&process.is_some_and(|(p,stamp)|process_stamp(p)==Some(stamp)){return Ok("needs_manual");}
        }
        match run_monitor_probe(app.clone(),String::new(),true,None){
            Ok(response) if response.get("status").and_then(|v|v.as_str())==Some("ready")=>{
                let Some(pid)=response.get("startedPid").and_then(|v|v.as_u64()).map(|v|v as u32)else{return Ok("unavailable")};
                recent.insert(app,(Instant::now(),process_stamp(pid).map(|stamp|(pid,stamp))));
                Ok("started")
            },
            _=>Ok("unavailable"),
        }
      }
      #[cfg(not(windows))]
      {let _=app;Ok("unavailable")}
    }).await.map_err(|_|"connection worker failed".to_owned())?
}

#[cfg(test)]
mod pi_motion_test{
    use super::*;
    fn action(id:&str,app:&str,url:&str)->Action{
        Action{schema:1,id:id.into(),title:"waiting".into(),detail:None,url:url.into(),app:Some(app.into()),kind:Some("question".into()),
               expires_at:None,state:"pending".into(),window_key:None,returnable:false,updated_at:None}
    }
    #[test]
    fn app_connect_reuses_only_a_unique_route(){
        let a=action("one","claude-code","https://chatgpt.com/c/example-one");
        let b=action("two","dsh","https://chatgpt.com/c/example-two");
        let c=action("three","claude-code","https://chatgpt.com/c/example-one");
        let mut rows=vec![a,b,c];
        assert_eq!(unique_app_action("claude-code",&rows).unwrap().unwrap().id,"one");
        assert_eq!(unique_app_action("dsh",&rows).unwrap().unwrap().id,"two");
        assert!(unique_app_action("pi",&rows).unwrap().is_none());
        rows.push(action("new","claude-code","https://chatgpt.com/c/different"));
        assert!(unique_app_action("claude-code",&rows).is_err());
    }
    #[test]
    fn rejects_expired_mismatched_and_future_receipts(){
        let dir=std::env::temp_dir().join(format!("hearth-pi-motion-{}-{}",std::process::id(),epoch_ms()));
        fs::create_dir(&dir).unwrap();
        let id="0123456789abcdef0123456789abcdef";
        let path=dir.join(format!("{id}.json"));
        let now=50_000;
        let write=|id:&str,phase:&str,at:u64,expires_at:u64|{
            fs::write(&path,serde_json::json!({"schema":1,"id":id,"phase":phase,"at":at,"expires_at":expires_at}).to_string()).unwrap();
        };
        write(id,"busy",now-7,now+10_000);assert_eq!(read_pi_motion(&dir,now).len(),1);
        write(id,"done",now,now);assert!(read_pi_motion(&dir,now).is_empty());
        write("0123456789abcdef0123456789abcdee","busy",now-7,now+10_000);assert!(read_pi_motion(&dir,now).is_empty());
        write(id,"busy",now+2000,now+10_000);assert!(read_pi_motion(&dir,now).is_empty());
        write(id,"mystery",now,now+10_000);assert!(read_pi_motion(&dir,now).is_empty());
        fs::remove_file(path).unwrap();fs::remove_dir(dir).unwrap();
    }
}
