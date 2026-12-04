//! Read the existing opt-in loopback cue protocol. Browser DOM/content never enters the desktop.
use crate::{get,signal,Shared,IMP};
use serde::Deserialize;
use std::{fs,io::{Read,Write},net::{SocketAddr,TcpStream},path::PathBuf,time::Duration};
use tauri::{AppHandle,Manager};

const DELAY:Duration=Duration::from_millis(1500);
const TIMEOUT:Duration=Duration::from_millis(900);
const MAX_BODY:u64=16384;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Handshake {v:u8,epoch:String,cursor:u32}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Batch {v:u8,epoch:String,cursor:u32,events:Vec<Cue>}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Cue{v:u8,seq:u32,kind:String,mode:String}
fn token_ok(x:&str)->bool{x.len()==43&&x.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'||b==b'_')}
fn epoch_ok(x:&str)->bool{
 x.len()==36&&x.bytes().enumerate().all(|(i,b)|if matches!(i,8|13|18|23){b==b'-'}else{b.is_ascii_hexdigit()})
}
fn key_path()->Option<PathBuf>{
 std::env::var_os("HEARTH_IMP_DESKTOP_TOKEN_FILE").map(PathBuf::from).or_else(||{
   Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("Hearth22").join("contract-imp.key"))
 })
}
fn read_key(path:&PathBuf)->Option<String>{
 let mut s=String::new();fs::File::open(path).ok()?.take(128).read_to_string(&mut s).ok()?;
 let t=s.trim();token_ok(t).then(||t.to_owned())
}
fn request<T:serde::de::DeserializeOwned>(endpoint:&str,key:&str)->Option<T>{
 let addr=SocketAddr::from(([127,0,0,1],18765));
 let mut tcp=TcpStream::connect_timeout(&addr,TIMEOUT).ok()?;
 tcp.set_read_timeout(Some(TIMEOUT)).ok()?;tcp.set_write_timeout(Some(TIMEOUT)).ok()?;
 write!(tcp,"GET {endpoint} HTTP/1.0\r\nHost: 127.0.0.1:18765\r\nAuthorization: Bearer {key}\r\nConnection: close\r\n\r\n").ok()?;
 let mut buf=Vec::new();tcp.take(MAX_BODY).read_to_end(&mut buf).ok()?;
 if !(buf.starts_with(b"HTTP/1.1 200 ")||buf.starts_with(b"HTTP/1.0 200 ")){return None}
 let i=buf.windows(4).position(|x|x==b"\r\n\r\n")?;
 serde_json::from_slice(&buf[i+4..]).ok()
}
fn attention(batch:&Batch,epoch:&str,previous:u32)->Option<bool>{
 if batch.v!=1||batch.epoch!=epoch||batch.cursor<previous||batch.cursor>2_147_483_646||batch.events.len()>8{return None}
 let mut cursor=previous;
 for e in &batch.events{
   if e.seq<=cursor||e.seq>batch.cursor||e.v!=1||e.kind!="attention"||!matches!(e.mode.as_str(),"live"|"mock"){return None}
   cursor=e.seq;
 }
 Some(!batch.events.is_empty())
}
pub fn start(app:AppHandle){
 let Some(path)=key_path() else{return};
 std::thread::spawn(move||{
   let mut last_key=None;
   let mut cursor:Option<(String,u32)>=None;
   loop{
    if get(&app,IMP).is_err(){return}
    let key=read_key(&path);
    if last_key!=key {cursor=None;last_key=key.clone();}
    if let Some(key)=key{
      if let Some((epoch,after))=&cursor{
        let next=request::<Batch>(&format!("/v1/desktop/events?epoch={epoch}&after={after}"),&key);
        match next.as_ref().and_then(|b|attention(b,epoch,*after).map(|play|(b,play))){
         Some((b,play))=>{
          cursor=Some((b.epoch.clone(),b.cursor));
          if play && app.state::<Shared>().lock().map(|d|!d.imp_hidden).unwrap_or(false){
           let _=signal(&app,IMP,"window.dispatchEvent(new Event('hearth:imp-attention'))");
          }
         }
         None=>cursor=None,
        }
      }else if let Some(h)=request::<Handshake>("/v1/desktop/handshake",&key){
        if h.v==1&&epoch_ok(&h.epoch)&&h.cursor<=2_147_483_646{cursor=Some((h.epoch,h.cursor));}
      }
    }
    std::thread::sleep(DELAY);
   }
 });
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test]fn only_ordered_fresh_attentions(){
  let e="aabbccdd-aabb-ccdd-aabb-ccddeeff0011";
  let mut b=Batch{v:1,epoch:e.into(),cursor:8,events:vec![Cue{v:1,seq:8,kind:"attention".into(),mode:"live".into()}]};
  assert_eq!(attention(&b,e,7),Some(true));
  assert_eq!(attention(&b,e,8),None);
  assert_eq!(attention(&b,"other",7),None);
  b.events.clear();assert_eq!(attention(&b,e,8),Some(false));
  assert!(epoch_ok(e));assert!(!token_ok("bad"));
 }
}
