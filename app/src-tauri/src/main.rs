#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::{AppHandle, Manager, State, WebviewWindow, WebviewWindowBuilder, WebviewUrl};
use std::sync::Mutex;
mod pytorch_reports;
mod hearth_actions;
mod backend;
#[cfg(any(target_os="windows",test))]
mod archive_pins;
#[cfg(target_os = "windows")]
mod imp_cues;
#[derive(serde::Deserialize, serde::Serialize, Clone, PartialEq, Eq)]
struct Region {id:String,x:i32,y:i32,w:i32,h:i32}
#[derive(Default)]
struct Desk {
    regions:Vec<Region>,
    authored_regions:Vec<Region>,
    regions_suspended:bool,
    wall:Vec<String>,
    current:Option<String>,
    panel_entry:Option<String>,
    in_archive:bool,
    exterior:bool,
    running:bool,
    managed:bool,
    manual:bool,
    imp_hidden:bool,
    imp_clickable:bool,
}
type Shared=Mutex<Desk>;
const WALL:&str="wall-v7";
const ENTRIES:&str="entries-v7";
const POPUP:&str="popup-v7";
const KEYS:&str="keys-v9";
const IMP:&str="imp-v10";
const WALL_EVENT:&str="window.dispatchEvent(new Event('hearth:wall-action'))";
const POPUP_EVENT:&str="window.dispatchEvent(new Event('hearth:panel-entry'))";
fn get(app:&AppHandle,label:&str)->Result<WebviewWindow,String>{
    app.get_webview_window(label).ok_or_else(||format!("missing {label}"))
}
fn signal(app:&AppHandle,label:&str,script:&str)->Result<(),String>{
    get(app,label)?.eval(script).map_err(|e|e.to_string())
}
fn scene_of(d:&Desk)->&'static str{if d.managed{"managed"}else if d.running{"run"}else if d.in_archive{"archive"}else if d.exterior{"exterior"}else{"main"}}
const FISH_ENTRIES: &[&str] = &["fish-pi","fish-claude-code","fish-codex-cli","fish-codex-desktop","fish-cursor","fish-kiro","fish-dsh","fish-pytorch","fish-deeplurk","fish-other"];
fn fish_entry(id:&str)->bool{FISH_ENTRIES.contains(&id)}
fn known_in(scene:&str,id:&str)->bool{
    match scene{
      "managed"=>matches!(id,"takeover"|"release"|"menu"),
      "run"=>matches!(id,"takeover"|"release"|"recall"|"abort"),
      "archive"=>matches!(id,"scrolls"|"rejected"|"chest"|"hall"|"sessions"),
      "exterior"=>id=="window-back",
      "main"=>matches!(id,"menu"|"focus"|"daybook"|"action-alert"|"archive"|"grok"|"window"|"fox"|"penguin"|"claude")||fish_entry(id),
      _=>false
    }
}
#[tauri::command]
fn set_entry_regions(window:WebviewWindow,state:State<Shared>,scene:String,entries:Vec<Region>)->Result<Vec<Region>,String>{
    if window.label()!=ENTRIES || entries.len()>if scene=="main"{10+FISH_ENTRIES.len()}else{5}{return Err("wrong entries".into());}
    let mut seen=std::collections::HashSet::new();
    if !entries.iter().all(|r|known_in(&scene,&r.id)&&seen.insert(&r.id)&&r.x>=0&&r.y>=0&&r.x<20000&&r.y<20000&&r.w>0&&r.w<2000&&r.h>0&&r.h<2000){
        return Err("invalid entry geometry".into());
    }
    let mut d=state.lock().map_err(|_|"desktop lock")?;
    if scene_of(&d)!=scene{return Ok(vec![]);}
    #[cfg(target_os="windows")]
    let (placed, layout_known)=match native::place_clear(&window,&scene,&entries,&d.authored_regions,&d.regions){
        Some(placed)=>(placed,true),
        None=>(vec![],false),
    };
    #[cfg(not(target_os="windows"))]
    let (placed, layout_known)=(entries.clone(),true);
    // Never install hit targets over an unverified Explorer layout. A transient
    // failure doesn't discard the last safe layout.
    #[cfg(target_os="windows")]
    if d.regions!=placed || d.regions_suspended!=!layout_known {native::apply_regions(&window,&placed)?;}
    d.regions_suspended=!layout_known;
    if layout_known {
        d.regions=placed.clone();
        d.authored_regions=entries;
    }
    Ok(placed)
}
fn reveal(app:&AppHandle,state:&Shared,id:&str)->Result<(),String>{
    let region={
       let mut d=state.lock().map_err(|_|"desktop lock")?;
       if d.current.as_deref()!=Some(id){return Ok(());}
       let r=d.regions.iter().find(|r|r.id==id).cloned().ok_or("entry geometry not mounted")?;
       d.panel_entry=Some(id.to_owned());
       r
    };
    let p=get(app,POPUP)?;
    #[cfg(target_os="windows")]
    native::open_at(&p,&get(app,ENTRIES)?,&region)?;
    signal(app,POPUP,POPUP_EVENT)
}
fn push(d:&mut Desk,action:&str){
    if d.wall.len()>64 {d.wall.clear();}
    d.wall.push(action.into());
}
fn broadcast_scene(app:&AppHandle)->Result<(),String>{
    #[cfg(target_os="windows")]
    native::apply_regions(&get(app,ENTRIES)?,&[])?;
    signal(app,ENTRIES,"window.dispatchEvent(new Event('hearth:scene'))")?;
    signal(app,WALL,WALL_EVENT)
}
#[tauri::command]
fn current_scene(window:WebviewWindow,state:State<Shared>)->Result<&'static str,String>{
    if window.label()!=ENTRIES{return Err("wrong layer".into());}
    Ok(scene_of(&*state.lock().map_err(|_|"desktop lock")?))
}
fn change_scene(app:&AppHandle,state:&Shared,to_archive:bool)->Result<(),String>{
    {
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if d.in_archive==to_archive{return Ok(());}
        d.in_archive=to_archive;
        d.current=None;
        d.panel_entry=None;
        d.regions.clear();d.authored_regions.clear();d.regions_suspended=false;
        push(&mut d,if to_archive {"archive"} else {"hall"});
    }
    hide_window(&get(app,POPUP)?)?;
    broadcast_scene(app)
}
fn change_exterior(app:&AppHandle,state:&Shared,open:bool)->Result<(),String>{
    // Keep historical render assets, but reject all exterior entry routes in this build.
    if open{return Err("exterior is disabled".into());}
    {
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if (open&&scene_of(&d)!="main")||(!open&&scene_of(&d)!="exterior"){return Ok(());}
        d.exterior=open;
        d.current=None;d.panel_entry=None;d.regions.clear();d.authored_regions.clear();d.regions_suspended=false;
        push(&mut d,if open{"window"}else{"window-back"});
    }
    hide_window(&get(app,POPUP)?)?;
    broadcast_scene(app)
}

fn start_run(app:&AppHandle,state:&Shared)->Result<(),String>{
    {
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if d.exterior||d.in_archive||d.running||d.managed{return Ok(());}
        d.running=true;d.manual=false;d.current=None;d.panel_entry=None;d.regions.clear();d.authored_regions.clear();d.regions_suspended=false;push(&mut d,"run");
    }
    hide_window(&get(app,POPUP)?)?;
    broadcast_scene(app)
}
fn command_run(app:&AppHandle,cmd:&str)->Result<(),String>{
    signal(app,WALL,&format!("window.dispatchEvent(new CustomEvent('hearth:run-command',{{detail:{cmd:?}}}))"))
}
fn end_keys(app:&AppHandle,state:&Shared)->Result<(),String>{
    let was_manual={
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        let was=d.manual;
        d.manual=false;
        was
    };
    if was_manual{command_run(app,"release")?;}
    let keys=get(app,KEYS)?;
    #[cfg(target_os="windows")]
    let restore=native::foreground_is(&keys);
    hide_window(&keys)?;
    #[cfg(target_os="windows")]
    if restore{native::restore_desktop();}
    Ok(())
}
fn take_keys(app:&AppHandle,state:&Shared)->Result<(),String>{
    let keys=get(app,KEYS)?;
    {
      let d=state.lock().map_err(|_|"desktop lock")?;
      if !(d.running||d.managed)||d.manual{return Ok(());}
    }
    keys.show().map_err(|e|e.to_string())?;
    keys.set_focus().map_err(|e|e.to_string())?;
    #[cfg(target_os="windows")]
    if !native::foreground_is(&keys){hide_window(&keys)?;return Err("desktop key focus unavailable".into());}
    state.lock().map_err(|_|"desktop lock")?.manual=true;
    command_run(app,"takeover")
}
fn finish_active_run(app:&AppHandle,state:&Shared,kind:&str)->Result<(),String>{
    if !matches!(kind,"normal"|"interrupted"){return Err("invalid return".into());}
    {
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if !d.running{return Ok(());}
        d.running=false;d.in_archive=false;d.current=None;d.panel_entry=None;d.regions.clear();d.authored_regions.clear();d.regions_suspended=false;
        push(&mut d,kind);
    }
    end_keys(app,state)?;
    broadcast_scene(app)
}
#[tauri::command]
fn set_managed_run(window:WebviewWindow,app:AppHandle,state:State<Shared>,active:bool)->Result<(),String>{
    if window.label()!=WALL{return Err("wrong window".into());}
    {
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if d.running || (active&&d.exterior) || d.managed==active{return Ok(());}
        d.managed=active;
        d.current=None;d.panel_entry=None;d.regions.clear();d.authored_regions.clear();d.regions_suspended=false;
    }
    if active{hide_window(&get(&app,POPUP)?)?;}else{end_keys(&app,&state)?;}
    broadcast_scene(&app)
}
#[tauri::command]
fn finish_run(window:WebviewWindow,app:AppHandle,state:State<Shared>,kind:String)->Result<(),String>{
    if window.label()!=WALL{return Err("wrong window".into());}
    finish_active_run(&app,&state,&kind)
}
#[tauri::command]
fn release_run(window:WebviewWindow,app:AppHandle,state:State<Shared>)->Result<(),String>{
    if !matches!(window.label(),KEYS|WALL){return Err("wrong window".into());}
    end_keys(&app,&state)
}
#[tauri::command]
fn run_key(window:WebviewWindow,app:AppHandle,state:State<Shared>,code:String,down:bool)->Result<(),String>{
    if window.label()!=KEYS||!matches!(code.as_str(),"ArrowLeft"|"ArrowRight"|"ArrowUp"|"ArrowDown"|"KeyA"|"KeyD"|"KeyW"|"KeyS"|"Space"|"KeyZ"|"KeyK"|"ShiftLeft"|"ShiftRight"|"KeyX"|"KeyJ"){return Err("wrong key".into());}
    #[cfg(target_os="windows")]
    if !native::foreground_is(&window){return Ok(());}
    let d=state.lock().map_err(|_|"desktop lock")?;
    if !(d.running||d.managed)||!d.manual{return Ok(());}
    drop(d);
    signal(&app,WALL,&format!("window.dispatchEvent(new CustomEvent('hearth:run-key',{{detail:{{code:{code:?},down:{down},repeat:false}}}}))"))
}
#[tauri::command]
fn open_idle_hearth_pi(window:WebviewWindow,state:State<Shared>)->Result<(),String>{
    if window.label()!=ENTRIES{return Err("wrong fish surface".into());}
    {
        let d=state.lock().map_err(|_|"desktop lock")?;
        if scene_of(&d)!="main"||d.regions_suspended||!d.regions.iter().any(|r|r.id=="fish-pi"){
            return Err("Pi fish is not mounted".into());
        }
    }
    hearth_actions::focus_idle_pi()
}

#[tauri::command]
fn open_entry(window:WebviewWindow,app:AppHandle,state:State<Shared>,id:String)->Result<(),String>{
    if window.label()!=ENTRIES{return Err("wrong entry".into());}
    {
       let d=state.lock().map_err(|_|"desktop lock")?;
       let allowed=known_in(scene_of(&d),&id);
       if !allowed || d.regions_suspended || !d.regions.iter().any(|r|r.id==id){return Err("entry not mounted".into());}
    }
    match id.as_str(){
       "window"=>return change_exterior(&app,&state,true),
       "window-back"=>return change_exterior(&app,&state,false),
       "hall"=>return change_scene(&app,&state,false),
       "archive"=>return change_scene(&app,&state,true),
       "run"=>return start_run(&app,&state),
       "grok"=>{let _=signal(&app,WALL,"window.dispatchEvent(new Event('hearth:grok-peek'))");},
       "takeover"=>return take_keys(&app,&state),
       "release"=>return end_keys(&app,&state),
       "menu"=>{
           let managed=state.lock().map_err(|_|"desktop lock")?.managed;
           if managed{end_keys(&app,&state)?;}
       },
       "recall"|"abort"=>{end_keys(&app,&state)?;return command_run(&app,&id);},
       _=>{}
    }
    let previous={
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if d.regions_suspended || !d.regions.iter().any(|r|r.id==id){return Err("entry not mounted".into());}
        let old=d.current.replace(id.clone());
        d.panel_entry=None;
        push(&mut d,&id);
        old
    };
    if id=="chest"&&previous.as_deref()!=Some("chest"){hide_window(&get(&app,POPUP)?)?;}
    signal(&app,WALL,WALL_EVENT)?;
    if id!="chest"{reveal(&app,&state,&id)?;}
    Ok(())
}
#[tauri::command]
fn take_wall(window:WebviewWindow,state:State<Shared>)->Result<Vec<String>,String>{
    if window.label()!=WALL{return Err("wrong wall".into());}
    Ok(std::mem::take(&mut state.lock().map_err(|_|"desktop lock")?.wall))
}
#[tauri::command]
fn chest_ready(window:WebviewWindow,app:AppHandle,state:State<Shared>)->Result<(),String>{
    if window.label()!=WALL{return Err("wrong wall".into());}
    reveal(&app,&state,"chest")
}
#[tauri::command]
fn take_panel_entry(window:WebviewWindow,state:State<Shared>)->Result<Option<String>,String>{
    if window.label()!=POPUP{return Err("wrong popup".into());}
    Ok(state.lock().map_err(|_|"desktop lock")?.panel_entry.take())
}
#[tauri::command]
fn panel_to_wall(window:WebviewWindow,app:AppHandle,state:State<Shared>,action:String)->Result<(),String>{
    if window.label()!=POPUP||!matches!(action.as_str(),"read"|"unread"|"stargaze"){return Err("wrong action".into());}
    if action=="stargaze"{
        let d=state.lock().map_err(|_|"desktop lock")?;
        if scene_of(&d)!="main"||d.current.as_deref()!=Some("grok"){return Err("not at the stargazing cushion".into());}
        drop(d);
        return change_exterior(&app,&state,true)
    }
    {
       let mut d=state.lock().map_err(|_|"desktop lock")?;
       if d.current.as_deref().is_none() || d.current.as_deref()==Some("chest"){return Ok(());}
       push(&mut d,&action);
    }
    signal(&app,WALL,WALL_EVENT)
}
fn hide_window(panel:&WebviewWindow)->Result<(),String>{
    #[cfg(target_os="windows")]
    {return native::hide_popup(panel);}
    #[cfg(not(target_os="windows"))]
    {panel.hide().map_err(|e|e.to_string())}
}
fn close_popup(app:&AppHandle,state:&Shared)->Result<(),String>{
    {
       let mut d=state.lock().map_err(|_|"desktop lock")?;
       d.current=None;d.panel_entry=None;push(&mut d,"close");
    }
    hide_window(&get(app,POPUP)?)?;
    signal(app,WALL,WALL_EVENT)
}
#[tauri::command]
fn hide_panel(window:WebviewWindow,app:AppHandle,state:State<Shared>)->Result<(),String>{
    if window.label()!=POPUP{return Err("wrong popup".into());}
    close_popup(&app,&state)
}
#[tauri::command]
fn imp_command(window:WebviewWindow,app:AppHandle,state:State<Shared>,action:String)->Result<bool,String>{
    if window.label()!=POPUP||!matches!(action.as_str(),"show"|"hide"|"left"|"right"|"status"){return Err("wrong imp control".into());}
    {
        let mut d=state.lock().map_err(|_|"desktop lock")?;
        if d.current.as_deref()!=Some("menu"){return Err("open desktop settings first".into());}
        if action=="status"{return Ok(!d.imp_hidden);}
        d.imp_hidden=action=="hide";
    }
    let pet=get(&app,IMP)?;
    if action=="hide"{
        let _=signal(&app,IMP,"window.dispatchEvent(new CustomEvent('hearth:imp-demo',{detail:'idle'}))");
        hide_window(&pet)?;
        return Ok(false);
    }
    #[cfg(target_os="windows")]
    native::position_imp(&pet,&get(&app,WALL)?);
    pet.show().map_err(|e|e.to_string())?;
    let clip=if action=="show"{"idle"}else{&action};
    signal(&app,IMP,&format!("window.dispatchEvent(new CustomEvent('hearth:imp-demo',{{detail:{clip:?}}}))"))?;
    Ok(true)
}
#[tauri::command]
fn set_imp_clickable(window:WebviewWindow,state:State<Shared>,active:bool)->Result<(),String>{
    if window.label()!=IMP{return Err("wrong imp source".into());}
    #[cfg(target_os="windows")]
    native::update_imp_input(&window,active)?;
    state.lock().map_err(|_|"desktop lock")?.imp_clickable=active;
    Ok(())
}
#[tauri::command]
fn imp_scene_attention(window:WebviewWindow,app:AppHandle,state:State<Shared>)->Result<(),String>{
    if window.label()!=WALL{return Err("wrong imp source".into());}
    if state.lock().map_err(|_|"desktop lock")?.imp_hidden{return Ok(());}
    signal(&app,IMP,"window.dispatchEvent(new Event('hearth:imp-attention'))")
}
#[tauri::command]
fn exit_desktop(window:WebviewWindow,app:AppHandle)->Result<(),String>{
    if window.label()!=POPUP{return Err("wrong popup".into());}
    app.exit(0);Ok(())
}

#[cfg(target_os = "windows")]
mod native {
    use super::*;
    use std::{ptr::null_mut, sync::{Arc, atomic::{AtomicBool, Ordering}}, time::Duration};
    use windows_sys::Win32::{Foundation::{GetLastError, SetLastError, HWND, LPARAM, POINT}, Graphics::Gdi::*, UI::WindowsAndMessaging::*};

    struct DesktopLayer { parent: HWND, below: HWND, raised: bool }
    fn z(s: &str) -> Vec<u16> { s.encode_utf16().chain(Some(0)).collect() }
    unsafe fn child(parent: HWND, after: HWND, name: &str) -> HWND {
        FindWindowExW(parent, after, z(name).as_ptr(), std::ptr::null())
    }
    unsafe extern "system" fn remember(hwnd: HWND, ptr: LPARAM) -> i32 {
        let list = &mut *(ptr as *mut Vec<HWND>);
        list.push(hwnd);
        1
    }

    unsafe fn wallpaper_host() -> Option<DesktopLayer> {
        let progman = FindWindowW(z("Progman").as_ptr(), null_mut());
        if !progman.is_null() && GetWindowLongPtrW(progman, GWL_EXSTYLE) & WS_EX_NOREDIRECTIONBITMAP as isize != 0 {
            let icons = child(progman, null_mut(), "SHELLDLL_DefView");
            let worker = if icons.is_null() { null_mut() } else { child(progman, icons, "WorkerW") };
            if worker.is_null() { return None; }
            return Some(DesktopLayer { parent: progman, below: icons, raised: true });
        }
        let mut list: Vec<HWND> = vec![];
        EnumWindows(Some(remember), &mut list as *mut _ as LPARAM);
        for w in list {
            if child(w, null_mut(), "SHELLDLL_DefView").is_null() { continue; }
            let worker = child(null_mut(), w, "WorkerW");
            if !worker.is_null() && child(worker, null_mut(), "SHELLDLL_DefView").is_null() {
                return Some(DesktopLayer { parent: worker, below: HWND_BOTTOM, raised: false });
            }
        }
        None
    }

    unsafe fn reparent(hwnd: HWND, parent: HWND) -> bool {
        if GetParent(hwnd) == parent { return true; }
        let old_style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let style = if parent.is_null() {
            (old_style & !(WS_CHILD as isize)) | WS_POPUP as isize
        } else {
            (old_style & !(WS_POPUP as isize)) | WS_CHILD as isize
        };
        SetWindowLongPtrW(hwnd, GWL_STYLE, style);
        SetLastError(0);
        SetParent(hwnd, parent);
        let err = GetLastError();
        if GetParent(hwnd) != parent {

            SetWindowLongPtrW(hwnd, GWL_STYLE, old_style);
            eprintln!("hearth desktop: parent verification failed; win32={err}");
            return false;
        }
        true
    }



    #[derive(Clone, Copy, PartialEq, Eq)]
    struct Geometry { parent: isize, below: isize, x:i32, y:i32, w:i32, h:i32 }

    pub fn start(app: AppHandle, wall: WebviewWindow, entries: WebviewWindow, pet: WebviewWindow) {
        let busy = Arc::new(AtomicBool::new(false));
        std::thread::spawn(move || {
            let mut geometry = None;
            let mut asked_explorer = false;
            loop {
                if !busy.swap(true, Ordering::AcqRel) {
                    let (w,e,i,latch) = (wall.clone(),entries.clone(),pet.clone(),busy.clone());
                    let root=app.clone();
                    let previous = geometry;
                    let request = !asked_explorer;
                    asked_explorer = true;
                    let (tx,rx) = std::sync::mpsc::sync_channel(1);
                    if app.run_on_main_thread(move || {
                        let next = attach(&w, previous, request);
                        if next != previous || !healthy(&e, next) { let _ = place_entries(&e, next); }
                        if position_imp(&i,&w){
                            let active=root.state::<Shared>().lock().map(|d|d.imp_clickable).unwrap_or(false);
                            let _=update_imp_input(&i,active);
                        }
                        let _ = tx.send(next);
                        latch.store(false, Ordering::Release);
                    }).is_err() { break; }
                    if let Ok(next) = rx.recv_timeout(Duration::from_millis(1600)) { geometry = next; }
                }
                // Only recover Explorer or geometry changes. No cursor polling, no focus-driven changes.
                std::thread::sleep(Duration::from_millis(1000));
            }
        });
    }

    fn attach(wall: &WebviewWindow, previous: Option<Geometry>, request: bool) -> Option<Geometry> {
        let wh = wall.hwnd().ok()?.0 as HWND;
        let monitor = wall.primary_monitor().ok()??;
        let size = monitor.size();
        let origin = monitor.position();
        unsafe {
            let mut layout = wallpaper_host();
            if layout.is_none() && request {
                let progman = FindWindowW(z("Progman").as_ptr(), null_mut());
                if !progman.is_null() {
                    let mut reply = 0usize;
                    SendMessageTimeoutW(progman, 0x052c, 0x0d, 1, SMTO_NORMAL, 1000, &mut reply);
                    layout = wallpaper_host();
                }
            }
            let Some(layout) = layout else {
                if IsWindowVisible(wh) != 0 { ShowWindow(wh, SW_HIDE); }
                return None;
            };
            let mut point = POINT {x:origin.x,y:origin.y};
            if ScreenToClient(layout.parent,&mut point) == 0 { return None; }
            let next = Geometry {parent:layout.parent as isize, below:layout.below as isize, x:point.x, y:point.y, w:size.width as i32, h:size.height as i32};
            let attaching = GetParent(wh)!=layout.parent || previous.map(|v|v.parent)!=Some(next.parent);
            if attaching {
                let style = GetWindowLongPtrW(wh,GWL_EXSTYLE) | WS_EX_NOACTIVATE as isize | WS_EX_TRANSPARENT as isize;
                SetWindowLongPtrW(wh,GWL_EXSTYLE,style | if layout.raised { WS_EX_LAYERED as isize } else { 0 });
                if layout.raised && SetLayeredWindowAttributes(wh,0,255,LWA_ALPHA)==0 { return None; }
                if !reparent(wh,layout.parent) { ShowWindow(wh,SW_HIDE); return None; }
                let _ = wall.set_ignore_cursor_events(true);
            }
            if attaching || previous != Some(next) || IsWindowVisible(wh)==0 {
                if SetWindowPos(wh,layout.below,next.x,next.y,next.w,next.h,SWP_NOACTIVATE|SWP_SHOWWINDOW)==0 { return None; }
            }
            Some(next)
        }
    }
    fn healthy(entry:&WebviewWindow, g:Option<Geometry>)->bool{
        let Ok(h)=entry.hwnd().map(|v|v.0 as HWND) else {return false};
        unsafe{ match g {
            None=>IsWindowVisible(h)==0,
            Some(n)=> {
                let host=wallpaper_host();
                if host.is_some_and(|z|z.raised) { GetParent(h)==n.parent as HWND && IsWindowVisible(h)!=0 }
                else { GetParent(h).is_null()&&IsWindowVisible(h)!=0 }
            }
        }}
    }

    fn place_entries(entry:&WebviewWindow, g:Option<Geometry>) -> Option<()> {
        let h=entry.hwnd().ok()?.0 as HWND;
        unsafe {
            let Some(n)=g else { ShowWindow(h,SW_HIDE);return None; };
            let host=wallpaper_host()?;
            let style=GetWindowLongPtrW(h,GWL_EXSTYLE)|WS_EX_NOACTIVATE as isize|WS_EX_TOOLWINDOW as isize;
            if host.raised {
                SetWindowLongPtrW(h,GWL_EXSTYLE,style|WS_EX_LAYERED as isize);
                if !reparent(h,host.parent) { return None; }
                if SetLayeredWindowAttributes(h,0,255,LWA_ALPHA)==0 { return None; }
                if SetWindowPos(h,HWND_TOP,n.x,n.y,n.w,n.h,SWP_NOACTIVATE|SWP_SHOWWINDOW)==0 {return None;}
            } else {
                if !reparent(h,null_mut()) {return None;}
                SetWindowLongPtrW(h,GWL_EXSTYLE,style);
                let origin=*entry.primary_monitor().ok()??.position();
                if SetWindowPos(h,HWND_TOPMOST,origin.x,origin.y,n.w,n.h,SWP_NOACTIVATE|SWP_SHOWWINDOW)==0 {return None;}
            }
        }
        Some(())
    }

    pub fn position_imp(pet:&WebviewWindow,wall:&WebviewWindow)->bool{
        let (Ok(h),Ok(w))=(pet.hwnd(),wall.hwnd()) else{return false;};
        let (h,w)=(h.0 as HWND,w.0 as HWND);
        unsafe{
            let m=MonitorFromWindow(w,MONITOR_DEFAULTTOPRIMARY);
            let mut info:MONITORINFO=std::mem::zeroed();
            info.cbSize=std::mem::size_of::<MONITORINFO>() as u32;
            let mut rect:windows_sys::Win32::Foundation::RECT=std::mem::zeroed();
            if GetMonitorInfoW(m,&mut info)==0||GetWindowRect(h,&mut rect)==0{return false;}
            let current=GetWindowLongPtrW(h,GWL_EXSTYLE);
            let style=(current|WS_EX_NOACTIVATE as isize|WS_EX_TOOLWINDOW as isize)&!(WS_EX_APPWINDOW as isize);
            if style!=current{SetWindowLongPtrW(h,GWL_EXSTYLE,style);}
            let dpi=pet.scale_factor().unwrap_or(1.0);
            let inset=(12.0*dpi).round() as i32;
            let width=((400.0*dpi).round() as i32).min(info.rcWork.right-info.rcWork.left-inset*2);
            let height=(width*9/16).max(1);
            let x=info.rcWork.right-width-inset;
            let y=info.rcWork.bottom-height-inset;
            if width>0&&(x!=rect.left||y!=rect.top||x+width!=rect.right||y+height!=rect.bottom){
                return SetWindowPos(h,HWND_TOPMOST,x,y,width,height,SWP_NOACTIVATE)!=0;
            }
        }
        false
    }

    pub fn update_imp_input(pet:&WebviewWindow,active:bool)->Result<(),String>{
        let h=pet.hwnd().map_err(|e|e.to_string())?.0 as HWND;
        if !active{
            // Disable input before restoring the full bounds for moving cels.
            pet.set_ignore_cursor_events(true).map_err(|e|e.to_string())?;
            unsafe { SetWindowRgn(h,null_mut(),1); }
            return Ok(());
        }
        let mut rect=unsafe{std::mem::zeroed()};
        if unsafe{GetClientRect(h,&mut rect)}==0{return Err("imp client bounds unavailable".into());}
        let (w,ht)=(rect.right-rect.left,rect.bottom-rect.top);
        if w<=0||ht<=0{return Err("imp client bounds empty".into());}
        // Atlas-coordinate union of the six sleeping cels, plus 2px breathing margin.
        // Limit the HWND region before enabling mouse input so blank overlay pixels
        // never steal unrelated desktop clicks. The WebView stays non-activating.
        let (l,t,r,b)=(288*w/512,101*ht/288,(435*w+511)/512,(241*ht+287)/288);
        apply_regions(pet,&[Region{id:"imp-sleep".into(),x:l,y:t,w:r-l,h:b-t}])?;
        pet.set_ignore_cursor_events(false).map_err(|e|e.to_string())
    }

    pub fn foreground_is(window:&WebviewWindow)->bool{
        window.hwnd().is_ok_and(|h|unsafe{GetForegroundWindow()==h.0 as HWND})
    }
    pub fn restore_desktop(){
        unsafe{
            let progman=FindWindowW(z("Progman").as_ptr(),null_mut());
            if !progman.is_null(){let _=SetForegroundWindow(progman);}
        }
    }
    unsafe fn icon_list()->Option<HWND>{
        let progman=FindWindowW(z("Progman").as_ptr(),null_mut());
        if !progman.is_null(){
            let view=child(progman,null_mut(),"SHELLDLL_DefView");
            if !view.is_null(){
                let l=child(view,null_mut(),"SysListView32");
                if !l.is_null(){return Some(l);}
            }
        }
        let mut roots:Vec<HWND>=vec![];
        EnumWindows(Some(remember),&mut roots as *mut _ as LPARAM);
        for w in roots{
            let view=child(w,null_mut(),"SHELLDLL_DefView");
            if !view.is_null(){
                let l=child(view,null_mut(),"SysListView32");
                if !l.is_null(){return Some(l);}
            }
        }
        None
    }
    type BoxPx=(i32,i32,i32,i32);
    unsafe fn icon_rects(origin:POINT)->Option<Vec<BoxPx>>{
        use windows::{core::Interface,Win32::{
            Foundation::HWND as WH,
            System::{Com::{CoInitializeEx,CoUninitialize,COINIT_APARTMENTTHREADED},Variant::VARIANT},
            UI::Accessibility::{AccessibleObjectFromWindow,IAccessible},
        }};
        let list=icon_list()?;
        if IsWindowVisible(list)==0{return Some(vec![]);}
        let mut list_count=0usize;
        // LVM_GETITEMCOUNT is scalar. MSAA can include a non-icon COM child
        // after the true list items (e.g. the multi-selection/tooltip surface).
        if SendMessageTimeoutW(list,0x1004,0,0,SMTO_ABORTIFHUNG,100,&mut list_count)==0||list_count>4000{return None;}
        if list_count==0{return Some(vec![]);}
        let init=CoInitializeEx(None,COINIT_APARTMENTTHREADED);
        struct Apartment(bool);
        impl Drop for Apartment{fn drop(&mut self){if self.0{unsafe{CoUninitialize();}}}}
        let _apartment=Apartment(init.is_ok());
        let mut ptr=null_mut();
        AccessibleObjectFromWindow(WH(list),0xfffffffcu32,&IAccessible::IID,&mut ptr).ok()?;
        if ptr.is_null(){return None;}
        let a=IAccessible::from_raw(ptr);
        if a.accChildCount().ok()?<list_count as i32{return None;}
        let mut icons=Vec::new();
        for i in 1..=list_count as i32 {
            let (mut x,mut y,mut w,mut h)=(0,0,0,0);
            a.accLocation(&mut x,&mut y,&mut w,&mut h,&VARIANT::from(i)).ok()?;
            if w>0&&h>0 {icons.push((x-origin.x-3,y-origin.y-3,x-origin.x+w+3,y-origin.y+h+3));}
        }
        Some(icons)
    }
    fn overlap(a:BoxPx,b:BoxPx)->bool{a.0<b.2&&a.2>b.0&&a.1<b.3&&a.3>b.1}
    pub fn place_clear(window:&WebviewWindow,scene:&str,entries:&[Region],old_authored:&[Region],old_placed:&[Region])->Option<Vec<Region>>{
        let h=window.hwnd().ok()?.0 as HWND;
        unsafe{
            let mut rect=std::mem::zeroed();
            if GetWindowRect(h,&mut rect)==0{return None;}
            let m=MonitorFromWindow(h,MONITOR_DEFAULTTONEAREST);
            let mut info:MONITORINFO=std::mem::zeroed();
            info.cbSize=std::mem::size_of::<MONITORINFO>() as u32;
            if GetMonitorInfoW(m,&mut info)==0{return None;}
            let work=info.rcWork;
            let box_w=work.right.min(rect.right)-rect.left;
            let box_h=work.bottom.min(rect.bottom)-rect.top;
            let min_x=(work.left-rect.left).max(0)+4;
            let min_y=(work.top-rect.top).max(0)+4;
            let icons=icon_rects(POINT{x:rect.left,y:rect.top})?;
            let mut busy=icons.clone();
            let mut result=vec![];
            let fixed=|e:&Region| (scene=="main" && (super::fish_entry(&e.id)||matches!(e.id.as_str(),"menu"|"focus"|"daybook"|"archive"|"action-alert"|"window"|"fox"|"penguin"|"claude"|"grok"))) ||
                (scene=="archive" && matches!(e.id.as_str(),"hall"|"scrolls"|"rejected"|"chest"|"sessions"));
            let pinned=|e:&Region| !fixed(e)&&matches!(e.id.as_str(),"scrolls"|"hall"|"archive"|"run"|"window-back");
            // Reserve navigation first. Search the nearest clear whole rectangle,
            // including gaps between grid locations. The exact same rectangle
            // moves the artwork and hit target; an Explorer icon always wins.
            for id in ["window-back","hall","scrolls","archive","run"] {
                let Some(e)=entries.iter().find(|e|e.id==id&&pinned(e)) else{continue;};
                let previous=old_authored.iter().find(|old|old.id==id).filter(|old|*old==e)
                    .and_then(|_|old_placed.iter().find(|old|old.id==id)).map(|p|(p.x,p.y));
                if let Some((x,y))=super::archive_pins::pick(
                    (e.x,e.y), (e.w,e.h), previous, (min_x,min_y,box_w,box_h), &busy,
                ){
                    busy.push((x,y,x+e.w,y+e.h));
                    result.push(Region{x,y,..e.clone()});
                }
            }
            // Authored room objects stay put. The window is an arch, not a
            // rectangle or a badge. Subtract every icon from every shape piece
            // so the free parts on both sides of an icon still work.
            for id in ["action-alert","window","menu","archive","daybook","focus","fox","penguin","claude","grok","hall","scrolls","rejected","chest","sessions"].into_iter().chain(super::FISH_ENTRIES.iter().copied()) {
                let Some(e)=entries.iter().find(|e|e.id==id&&fixed(e)) else{continue;};
                let bounds=(e.x,e.y,e.x+e.w,e.y+e.h);
                let shape=if id=="window" {super::archive_pins::window_arch(bounds)} else {vec![bounds]};
                let boxes=super::archive_pins::clear_fragments(&shape,(min_x,min_y,box_w,box_h),&busy);
                for (x,y,r,b) in boxes {
                    busy.push((x,y,r,b));
                    result.push(Region{x,y,w:r-x,h:b-y,..e.clone()});
                }
            }
            for e in entries.iter().filter(|e|!pinned(e)&&!fixed(e)) {
                let max_x=box_w-e.w-4;
                let max_y=box_h-e.h-4;
                if max_x<min_x||max_y<min_y{continue;}
                let x0=e.x.clamp(min_x,max_x);
                let y0=e.y.clamp(min_y,max_y);
                if e.id=="grok" {
                    // A character is not a movable badge. Give it only the
                    // free part of its authored bounds, never a desktop icon.
                    if let Some((x,y,r,b))=super::archive_pins::part_inside(
                        (e.x,e.y,e.x+e.w,e.y+e.h),(min_x,min_y,box_w,box_h),&busy,
                    ){
                        busy.push((x,y,r,b));
                        result.push(Region{x,y,w:r-x,h:b-y,..e.clone()});
                    }
                    continue;
                }
                let step=24;
                let max_ring=1+(box_w.max(box_h)/step);
                'rings: for ring in 0..=max_ring{
                    for dy in -ring..=ring{
                        let dx=ring-dy.abs();
                        for sx in [-dx,dx]{
                            let x=(x0+sx*step).clamp(min_x,max_x);
                            let y=(y0+dy*step).clamp(min_y,max_y);
                            let b=(x,y,x+e.w,y+e.h);
                            if busy.iter().any(|r|overlap(b,*r)){continue;}
                            busy.push(b);
                            result.push(Region{x,y,..e.clone()});
                            break 'rings;
                        }
                    }
                }
            }
            Some(result)
        }
    }

    pub fn apply_regions(window:&WebviewWindow, entries:&[Region])->Result<(),String>{
        let h=window.hwnd().map_err(|e|e.to_string())?.0 as HWND;
        unsafe{
            let union=CreateRectRgn(0,0,0,0);
            if union.is_null(){return Err("region allocation".into());}
            for r in entries{
                let piece=CreateRectRgn(r.x,r.y,r.x+r.w,r.y+r.h);
                if piece.is_null(){DeleteObject(union as _);return Err("entry allocation".into());}
                let _=CombineRgn(union,union,piece,RGN_OR);
                DeleteObject(piece as _);
            }
            if SetWindowRgn(h,union,1)==0{DeleteObject(union as _);return Err("input region failed".into());}
        }
        Ok(())
    }

    pub fn hide_popup(panel:&WebviewWindow)->Result<(),String>{
        // Keep Tao's tracked state and the actual HWND in sync. A previous
        // version showed the HWND directly, so hide() could become a no-op.
        let h=panel.hwnd().map_err(|e|e.to_string())?.0 as HWND;
        let result=panel.hide();
        unsafe{
            if IsWindowVisible(h)!=0 { ShowWindow(h,SW_HIDE); }
            if IsWindowVisible(h)!=0 {return Err("popup stayed visible after close".into());}
        }
        let _=result; // The actual window is already hidden.
        Ok(())
    }

    pub fn open_at(panel:&WebviewWindow, entry:&WebviewWindow, r:&Region)->Result<(),String>{
        let h=entry.hwnd().map_err(|e|e.to_string())?.0 as HWND;
        let p=panel.hwnd().map_err(|e|e.to_string())?.0 as HWND;
        unsafe{
            let mut point=POINT{x:r.x+r.w/2,y:r.y};
            if ClientToScreen(h,&mut point)==0{return Err("anchor conversion".into());}
            let m=MonitorFromWindow(h,MONITOR_DEFAULTTONEAREST);
            let mut info:MONITORINFO=std::mem::zeroed();
            info.cbSize=std::mem::size_of::<MONITORINFO>() as u32;
            if GetMonitorInfoW(m,&mut info)==0{return Err("monitor work area".into());}
            let a=info.rcWork;
            let scale=entry.scale_factor().unwrap_or(1.0);
            let (logical_w,logical_h)=if super::fish_entry(&r.id)||matches!(r.id.as_str(),"scrolls"|"rejected"|"chest"|"sessions"|"action-alert"){(496,523)}else{(374,395)};
            let w=((logical_w as f64*scale).round() as i32).min(a.right-a.left-16).max(1);
            let height=((logical_h as f64*scale).round() as i32).min(a.bottom-a.top-16).max(1);
            let x=(point.x-w/2).clamp(a.left+8,a.right-w-8);
            let y=if matches!(r.id.as_str(),"menu"|"focus") {point.y+r.h+10} else if point.y-height-9>=a.top+8 {point.y-height-9} else {point.y+r.h+9};
            let y=y.clamp(a.top+8,a.bottom-height-8);
            if SetWindowPos(p,HWND_TOPMOST,x,y,w,height,SWP_NOACTIVATE)==0{return Err("show anchored popup".into());}
        }
        panel.show().map_err(|e|e.to_string())?;
        panel.set_focus().map_err(|e|e.to_string())
    }
}


fn main(){
    if std::env::args().nth(1).as_deref()==Some("--inspect-pi-windows"){
        println!("{}",hearth_actions::live_pi_window_count());
        std::process::exit(0);
    }
    if std::env::args().nth(1).as_deref()==Some("--inspect-hearth-dsh"){
        match hearth_actions::connect_dsh_port(true){Ok(status)=>{println!("{status}");std::process::exit(0)},Err(_)=>std::process::exit(1)}
    }
    if std::env::args().nth(1).as_deref()==Some("--inspect-hearth-monitor"){
        let app=std::env::args().nth(2).unwrap_or_default();
        let Some(root)=std::env::args_os().nth(3) else{std::process::exit(2)};
        match hearth_actions::run_monitor_probe(app,String::new(),false,Some(root.into())){
            Ok(result)=>{println!("{result}");std::process::exit(0);}
            Err(error)=>{eprintln!("{error}");std::process::exit(1);}
        }
    }
    if matches!(std::env::args().nth(1).as_deref(),Some("--inspect-hearth-actions"|"--inspect-hearth-action-history")){
        let Some(inside)=std::env::args_os().nth(2) else {std::process::exit(2)};
        let tasks=if std::env::args().nth(1).as_deref()==Some("--inspect-hearth-action-history"){hearth_actions::read_history(std::path::Path::new(&inside))}else{hearth_actions::read_inbox(std::path::Path::new(&inside))};
        println!("{}",serde_json::to_string(&tasks).expect("serialize waiting actions"));
        std::process::exit(0);
    }
    if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--inspect-pytorch-inbox")){
        let Some(inside)=std::env::args_os().nth(2) else {std::process::exit(2)};
        let records=pytorch_reports::read_inbox(std::path::Path::new(&inside));
        println!("{}",serde_json::to_string(&records).expect("serialize local reports"));
        std::process::exit(if records.is_empty(){1}else{0});
    }
    if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--inspect-backend-connect")){
        let backend=std::env::args().nth(2).unwrap_or_default();
        match backend::cli_connect(&backend){
            Ok(reply)=>{println!("{}",serde_json::to_string(&reply).expect("serialize connect reply"));std::process::exit(0);}
            Err(error)=>{eprintln!("{error}");std::process::exit(1);}
        }
    }
    if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--inspect-backend-chat")){
        let backend=std::env::args().nth(2).unwrap_or_default();
        let model=std::env::args().nth(3).unwrap_or_default();
        let prompt=std::env::args().nth(4).unwrap_or_default();
        match backend::cli_chat(&backend,&model,&prompt){
            Ok(())=>std::process::exit(0),
            Err(error)=>{eprintln!("{error}");std::process::exit(1);}
        }
    }
    let context = tauri::generate_context!();
    if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--verify-window-assets")){
        use tauri::utils::assets::AssetKey;
        let expected=[("cliff-orbit-360.mp4",2318238,b"ftyp",4),
            ("cliff-orbit-first.webp",26428,b"WEBP",8),
            ("cliff-orbit-rest.webp",26256,b"WEBP",8)];
        for (name,length,magic,offset) in expected{
            let key=AssetKey::from(format!("assets/hearth-window/{name}"));
            if !context.assets().get(&key).is_some_and(|a|a.len()==length&&a.get(offset..offset+4)==Some(magic.as_slice())){
                std::process::exit(1);
            }
        }
        std::process::exit(0);
    }

    if std::env::args().nth(1).as_deref()==Some("--verify-h3-assets"){
        use tauri::utils::assets::AssetKey;
        let assets=context.assets();
        let manifest=assets.get(&AssetKey::from("assets/hearth-h3/sources.json"))
            .and_then(|bytes|serde_json::from_slice::<serde_json::Value>(&bytes).ok());
        let verified=manifest.is_some_and(|doc|{
            let Some(rows)=doc.get("files").and_then(|v|v.as_array())else{return false};
            if rows.len()<11{return false}
            let mut names=std::collections::HashSet::new();
            rows.iter().all(|row|{
                let Some(name)=row.get("file").and_then(|v|v.as_str())else{return false};
                let Some(size)=row.get("size").and_then(|v|v.as_u64())else{return false};
                if !names.insert(name)||!(name.starts_with("room-")||name.starts_with("wardrobe-"))
                    ||!name.strip_suffix(".webm").is_some_and(|stem|stem.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'-')){return false}
                assets.get(&AssetKey::from(format!("assets/hearth-h3/{name}")))
                    .is_some_and(|bytes|bytes.len() as u64==size&&bytes.starts_with(&[0x1a,0x45,0xdf,0xa3]))
            })
        });
        std::process::exit(if verified{0}else{1});
    }

    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--verify-fish-attention")) {
        use tauri::utils::assets::AssetKey;
        let expected = [("drop", 278536), ("flat", 233576), ("kneel", 325476),
            ("mark", 21298), ("push", 213798), ("stand", 297618)];
        let images_ok = expected.iter().all(|&(name, size)| {
            let key = AssetKey::from(format!("assets/characters/small-fish/attention-v2/{name}.webp"));
            context.assets().get(&key).is_some_and(|a| {
                a.len() == size && &a[0..4] == b"RIFF" && &a[8..12] == b"WEBP"
                    && u32::from_le_bytes(a[4..8].try_into().unwrap()) as usize + 8 == a.len()
            })
        });
        let app_ok = context.assets().iter().any(|(name, _)| {
            name.ends_with(".js") && context.assets().get(&AssetKey::from(name.as_ref())).is_some_and(|bytes| {
                [b"attention-v2/".as_slice(), b"data-fish-state".as_slice(), b"recovering".as_slice()]
                    .iter().all(|needle| bytes.windows(needle.len()).any(|w| w == *needle))
            })
        });
        std::process::exit(if images_ok && app_ok { 0 } else { 2 });
    }

    // Local release artifact smoke test: inspect the actual embedded data and
    // exit before creating a single WebView or touching the user's desktop.
    if std::env::args_os().nth(1).as_deref() == Some(std::ffi::OsStr::new("--verify-assets")) {
        use tauri::utils::assets::AssetKey;
        let expected = [(1236090usize, 0x66d17131b3c345eau64), (1293994usize, 0xdaa4daf10a84c71bu64)];
        let atlases_ok = expected.iter().enumerate().all(|(i, &(len, checksum))| {
            let key = AssetKey::from(format!("assets/characters/small-fish/pot-reaction/sheet-{i}.webp"));
            context.assets().get(&key).is_some_and(|a| {
                a.len() == len && &a[0..4] == b"RIFF" && &a[8..12] == b"WEBP"
                    && u32::from_le_bytes(a[4..8].try_into().unwrap()) as usize + 8 == a.len()
                    && a.iter().fold(0xcbf29ce484222325u64, |h, &b| (h ^ u64::from(b)).wrapping_mul(0x100000001b3)) == checksum
            })
        });
        let app_ok = context.assets().iter().any(|(name, _)| {
            name.ends_with(".js") && context.assets().get(&AssetKey::from(name.as_ref())).is_some_and(|bytes| bytes.windows(b"data-fish-pot-frame".len()).any(|w| w == b"data-fish-pot-frame"))
        });
        let weather = [("sun", 619430usize, 0x481f6a1b47ecbad2u64), ("storm", 611694usize, 0xe3432af0ba8da6a0u64), ("snow", 603384usize, 0xeb4a30d97d75c97bu64)];
        let weather_ok = weather.iter().all(|&(name,len,checksum)| {
            let key = AssetKey::from(format!("assets/rooms/weather-{name}.webp"));
            context.assets().get(&key).is_some_and(|a| a.len() == len && &a[0..4] == b"RIFF" && &a[8..12] == b"WEBP"
                && a.iter().fold(0xcbf29ce484222325u64, |h, &b| (h ^ u64::from(b)).wrapping_mul(0x100000001b3)) == checksum)
        });
        let latest_app = context.assets().iter().any(|(name, _)| {
            name.ends_with(".js") && context.assets().get(&AssetKey::from(name.as_ref())).is_some_and(|bytes| {
                [b"data-hall-weather".as_slice(),b"data-archive-edition".as_slice()]
                    .iter().all(|needle| bytes.windows(needle.len()).any(|w| w == *needle))
            })
        });
        std::process::exit(if atlases_ok && app_ok && weather_ok && latest_app { 0 } else { 2 });
    }

    tauri::Builder::default().manage(Shared::default()).manage(backend::BackendShared::default())
      .invoke_handler(tauri::generate_handler![pytorch_reports::read_pytorch_reports,hearth_actions::read_hearth_actions,hearth_actions::read_hearth_action_history,hearth_actions::read_hearth_pi_motion,hearth_actions::open_hearth_action,hearth_actions::probe_hearth_monitor,hearth_actions::connect_hearth_app,backend::backend_connect,backend::backend_chat_start,backend::backend_chat_cancel,set_entry_regions,open_idle_hearth_pi,open_entry,take_wall,chest_ready,take_panel_entry,panel_to_wall,hide_panel,exit_desktop,current_scene,set_managed_run,finish_run,release_run,run_key,imp_command,set_imp_clickable,imp_scene_attention])
      .setup(|app|{
        #[cfg(target_os="windows")]
        {
            let build=|label:&str|WebviewWindowBuilder::new(app,label,WebviewUrl::App("index.html".into()))
              .on_navigation(|url|url.scheme()=="tauri"||url.host_str()==Some("tauri.localhost"))
              .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny)
              .initialization_script(format!("window.__HEARTH_LAYER__={label:?};"))
              .skip_taskbar(true).visible(false).focused(false).decorations(false).shadow(false).resizable(false);
            let wall=build(WALL).title("Hearth v9 wallpaper").focusable(false).build()?;
            wall.set_ignore_cursor_events(true)?;
            let entries=build(ENTRIES).title("Hearth v9 entry regions").transparent(true).build()?;
            native::apply_regions(&entries,&[]).map_err(std::io::Error::other)?;
            let panel=build(POPUP).title("Hearth v9 archive popup").inner_size(374.0,395.0).always_on_top(true).build()?;
            let handle=app.handle().clone();
            panel.on_window_event(move|event|{
                if let tauri::WindowEvent::CloseRequested{api,..}=event{
                    api.prevent_close();
                    let _=close_popup(&handle,&handle.state::<Shared>());
                }
            });
            // A transparent one-pixel normal focus target, not a game window or a global keyboard hook.
            let keys=build(KEYS).title("Hearth v9 keyboard focus").inner_size(1.0,1.0).position(0.0,0.0).transparent(true).build()?;
            keys.set_ignore_cursor_events(true)?;
            let root=app.handle().clone();
            keys.on_window_event(move|event|{
                if matches!(event,tauri::WindowEvent::Focused(false)){
                    let state=root.state::<Shared>();
                    let active=state.lock().map(|d|d.manual).unwrap_or(false);
                    if active{let _=end_keys(&root,&state);}
                }
            });
            let pet=build(IMP).title("Hearth v10 Contract Imp").transparent(true)
                .always_on_top(true).focusable(false).inner_size(400.0,225.0).build()?;
            pet.set_ignore_cursor_events(true)?;
            native::position_imp(&pet,&wall);
            pet.show()?;
            native::start(app.handle().clone(),wall,entries,pet);
            imp_cues::start(app.handle().clone());
        }
        #[cfg(not(target_os="windows"))]
        let _=app;
        Ok(())
      }).build(context).expect("Hearth desktop runtime").run(|app,event|{
        if matches!(event,tauri::RunEvent::Exit){backend::shutdown(app);}
    });
}
