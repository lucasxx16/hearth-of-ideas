use std::{fs, io::Read, path::Path, time::SystemTime};

const MAX_BYTES: u64 = 16_384;
const MAX_REPORTS: usize = 256;

#[derive(serde::Deserialize, serde::Serialize)]
pub struct Report {
    schema: u8,
    event_id: String,
    run_id: String,
    stage: String,
    title: String,
    step: Option<u64>,
    loss: Option<f64>,
    checkpoint: Option<String>,
    summary: Option<String>,
}

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn valid_text(value: &str, max: usize) -> bool {
    value.len() <= max && !value.chars().any(|c| c.is_control() && c != '\n' && c != '\t')
}
fn report(path: &Path) -> Option<Report> {
    let stem = path.file_stem()?.to_str()?;
    if !valid_id(stem) || path.extension()?.to_str()? != "json" { return None; }
    let meta = fs::symlink_metadata(path).ok()?;
    if !meta.file_type().is_file() || meta.len() > MAX_BYTES { return None; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 { return None; }
    }
    let mut bytes = Vec::new();
    fs::File::open(path).ok()?.take(MAX_BYTES + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 > MAX_BYTES { return None; }
    let r: Report = serde_json::from_slice(&bytes).ok()?;
    if r.schema != 1 || r.event_id != stem || r.run_id.is_empty()
       || !valid_text(&r.run_id, 128) || r.title.trim().is_empty() || !valid_text(&r.title, 512)
       || !matches!(r.stage.as_str(), "started" | "progress" | "completed" | "failed")
       || r.step.is_some_and(|n|n>9_007_199_254_740_991)
       || r.loss.is_some_and(|n|!n.is_finite())
       || r.checkpoint.as_deref().is_some_and(|s|!valid_text(s, 4096))
       || r.summary.as_deref().is_some_and(|s|!valid_text(s, 4096)) { return None; }
    Some(r)
}

pub fn read_inbox(inbox: &Path) -> Vec<Report> {
    let Ok(meta) = fs::symlink_metadata(inbox) else {return vec![]};
    if !meta.file_type().is_dir() {return vec![]}
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {return vec![]}
    }
    let Ok(files) = fs::read_dir(inbox) else {return vec![]};
    let mut sorted = files.flatten().filter_map(|ent| {
        let path=ent.path();
        if path.extension()?.to_str()? != "json" || !valid_id(path.file_stem()?.to_str()?) {return None}
        let stamp=ent.metadata().ok()?.modified().unwrap_or(SystemTime::UNIX_EPOCH);
        Some((stamp,path))
    }).collect::<Vec<_>>();
    sorted.sort_unstable_by(|a,b| b.cmp(a));
    let mut results=sorted.into_iter().filter_map(|(_,path)|report(&path)).take(MAX_REPORTS).collect::<Vec<_>>();
    results.reverse();
    results
}

#[tauri::command]
pub fn read_pytorch_reports(window: tauri::WebviewWindow, known: Vec<String>) -> Result<Vec<Report>, String> {
    if window.label() != "wall-v7" || known.len() > MAX_REPORTS || !known.iter().all(|id|valid_id(id)) {
        return Err("invalid local report request".into());
    }
    let Some(local) = std::env::var_os("LOCALAPPDATA") else {return Ok(vec![])};
    let inbox=std::path::PathBuf::from(local).join("Hearth22").join("pytorch-inbox");
    let known=known.iter().collect::<std::collections::HashSet<_>>();
    Ok(read_inbox(&inbox).into_iter().filter(|r|!known.contains(&r.event_id)).collect())
}
