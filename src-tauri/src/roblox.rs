use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use crate::db::{self, DbState};

const FLAG_BACKUP_NAME: &str = "ClientAppSettings.json.larpblox.bak";
const FLAG_MARKER_NAME: &str = ".larpblox-managed";
const USER_AGENT: &str = "Larpblox/0.3.0 (Windows)";

#[derive(Default)]
pub struct RobloxState {
    pub flags_status: Mutex<FlagApplyStatus>,
}

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FlagApplyStatus {
    pub enabled: bool,
    pub applied: bool,
    pub flag_count: usize,
    pub versions: Vec<String>,
    pub paths: Vec<String>,
    pub error: Option<String>,
    pub updated_at: i64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxVersion {
    pub folder: String,
    pub path: String,
    pub player_exe: Option<String>,
    pub studio_exe: Option<String>,
    pub modified: u64,
    pub is_latest: bool,
    pub has_flags_file: bool,
    pub flags_path: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxDeployment {
    pub version: String,
    pub client_version_upload: String,
    pub installed_folder: Option<String>,
    pub update_available: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInfo {
    pub id: String,
    pub playing: u64,
    pub max_players: u64,
    pub ping: Option<u64>,
    pub fps: Option<f64>,
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FlagVerification {
    pub log_file: Option<String>,
    pub log_modified: u64,
    pub loaded: Vec<String>,
    pub denied: Vec<String>,
    pub applied: Vec<String>,
    pub verified_at: i64,
}

#[derive(Deserialize, Default, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LaunchOptions {
    pub version_folder: Option<String>,
    pub place_id: Option<String>,
    pub job_id: Option<String>,
    pub url: Option<String>,
}

pub fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn versions_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("Roblox").join("Versions"))
}

pub fn logs_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("Roblox").join("logs"))
}

fn file_modified_secs(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn list_versions() -> Vec<RobloxVersion> {
    let mut versions = Vec::new();
    let Some(root) = versions_dir() else {
        return versions;
    };
    let Ok(entries) = fs::read_dir(&root) else {
        return versions;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let folder = entry.file_name().to_string_lossy().to_string();
        let player = path.join("RobloxPlayerBeta.exe");
        let studio = path.join("RobloxStudioBeta.exe");
        let has_player = player.is_file();
        let has_studio = studio.is_file();
        if !has_player && !has_studio {
            continue;
        }
        let modified = if has_player {
            file_modified_secs(&player)
        } else {
            file_modified_secs(&studio)
        };
        let settings_dir = path.join("ClientSettings");
        let flags_file = settings_dir.join("ClientAppSettings.json");
        versions.push(RobloxVersion {
            folder,
            path: path.to_string_lossy().to_string(),
            player_exe: has_player.then(|| player.to_string_lossy().to_string()),
            studio_exe: has_studio.then(|| studio.to_string_lossy().to_string()),
            modified,
            is_latest: false,
            has_flags_file: flags_file.is_file(),
            flags_path: flags_file.to_string_lossy().to_string(),
        });
    }
    versions.sort_by(|a, b| b.modified.cmp(&a.modified));
    if let Some(first_player) = versions.iter().position(|v| v.player_exe.is_some()) {
        versions[first_player].is_latest = true;
    }
    versions
}

pub fn latest_player_version() -> Option<RobloxVersion> {
    list_versions().into_iter().find(|v| v.player_exe.is_some())
}

pub fn latest_studio_version() -> Option<RobloxVersion> {
    list_versions().into_iter().find(|v| v.studio_exe.is_some())
}

fn normalize_flag_value(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::Null => "".to_string(),
        other => other.to_string(),
    }
}

/// Builds the exact set of FastFlags that will be written into Roblox.
/// Active FastFlag profile + module overrides (in-game FPS counter).
pub fn effective_flags(settings: &Value) -> Map<String, Value> {
    let mut flags = Map::new();
    let Some(ff) = settings.get("fastFlags") else {
        return flags;
    };
    let enabled = ff.get("enabled").and_then(Value::as_bool).unwrap_or(false);
    if !enabled {
        return flags;
    }
    let profiles = ff.get("profiles").and_then(Value::as_array);
    let active_id = ff
        .get("activeProfileId")
        .and_then(Value::as_str)
        .unwrap_or("");
    let profile = profiles
        .and_then(|arr| {
            arr.iter()
                .find(|p| p.get("id").and_then(Value::as_str) == Some(active_id))
                .or_else(|| arr.first())
        })
        .and_then(|p| p.get("flags"))
        .and_then(Value::as_object);
    if let Some(profile_flags) = profile {
        for (key, value) in profile_flags {
            let key = key.trim();
            if key.is_empty() {
                continue;
            }
            flags.insert(key.to_string(), Value::String(normalize_flag_value(value)));
        }
    }
    flags
}

fn read_log_head(path: &Path) -> String {
    use std::io::Read;
    let Ok(file) = fs::File::open(path) else {
        return String::new();
    };
    let mut buf = Vec::new();
    let _ = file.take(2 * 1024 * 1024).read_to_end(&mut buf);
    String::from_utf8_lossy(&buf).into_owned()
}

fn scan_flag_keys(text: &str) -> Vec<String> {
    // Fallback for logs where the local settings block is not strict JSON.
    let mut keys = Vec::new();
    let mut rest = text;
    while let Some(open) = rest.find('"') {
        let after_open = &rest[open + 1..];
        let Some(close) = after_open.find('"') else {
            break;
        };
        let key = &after_open[..close];
        let tail = &after_open[close + 1..];
        let trimmed = tail.trim_start();
        if trimmed.starts_with(':')
            && !key.is_empty()
            && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
            && !keys.iter().any(|k| k == key)
        {
            keys.push(key.to_string());
        }
        rest = tail;
    }
    keys
}

pub fn parse_flag_verification(log_name: Option<String>, content: &str, log_modified: u64) -> FlagVerification {
    let lines: Vec<&str> = content.lines().collect();
    let marker = "LoadClientSettingsFromLocal:";
    let Some(start_idx) = lines.iter().rposition(|line| line.contains(marker)) else {
        return FlagVerification {
            log_file: log_name,
            log_modified,
            verified_at: now_secs(),
            ..Default::default()
        };
    };

    let first = lines[start_idx];
    let after_marker = &first[first.find(marker).unwrap() + marker.len()..];
    let mut block = after_marker.trim_start().to_string();
    if let Some(stripped) = block.strip_prefix('"') {
        block = stripped.to_string();
    }
    let mut closed = block.contains("}\"") || block.trim_end().ends_with('}');
    let mut idx = start_idx + 1;
    while !closed && idx < lines.len() && idx < start_idx + 4000 {
        block.push('\n');
        block.push_str(lines[idx]);
        let trimmed = lines[idx].trim_end();
        if trimmed.ends_with("}\"") || trimmed == "}" || trimmed.ends_with('}') {
            closed = true;
        }
        idx += 1;
    }

    let keys = match block.find('{') {
        Some(brace) => {
            let mut candidate = block[brace..].trim();
            if let Some(stripped) = candidate.strip_suffix('"') {
                candidate = stripped.trim_end();
            }
            serde_json::from_str::<Value>(candidate)
                .ok()
                .and_then(|value| {
                    value
                        .as_object()
                        .map(|obj| obj.keys().cloned().collect::<Vec<_>>())
                })
                .unwrap_or_else(|| scan_flag_keys(candidate))
        }
        None => Vec::new(),
    };

    let denied_marker = "Denied local configuration for:";
    let mut denied: Vec<String> = Vec::new();
    for line in lines.iter().skip(start_idx + 1) {
        if let Some(pos) = line.find(denied_marker) {
            let rest = line[pos + denied_marker.len()..].trim();
            let key: String = rest
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
                .collect();
            if !key.is_empty() && !denied.iter().any(|k| k == &key) {
                denied.push(key);
            }
        }
    }
    let applied: Vec<String> = keys
        .iter()
        .filter(|k| !denied.iter().any(|d| d == *k))
        .cloned()
        .collect();

    FlagVerification {
        log_file: log_name,
        log_modified,
        loaded: keys,
        denied,
        applied,
        verified_at: now_secs(),
    }
}

/// Reads the newest Roblox Player logs and reports which of our locally written
/// FastFlags the client accepted versus denied via Roblox's allowlist.
pub fn verify_flags_in_logs() -> FlagVerification {
    let Some(dir) = logs_dir() else {
        return FlagVerification::default();
    };
    let mut candidates: Vec<(u64, PathBuf)> = Vec::new();
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.ends_with(".log") || !name.contains("_Player_") || name.contains("CrashHandler") {
                continue;
            }
            candidates.push((file_modified_secs(&path), path));
        }
    }
    candidates.sort_by(|a, b| b.0.cmp(&a.0));
    let mut fallback: Option<FlagVerification> = None;
    for (modified, path) in candidates.into_iter().take(8) {
        let content = read_log_head(&path);
        let has_flag_section = content.contains("Starting FlagFetchingStarterModule")
            || content.contains("LoadClientSettingsFromLocal:")
            || content.contains("Denied local configuration for:");
        if !has_flag_section {
            continue;
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let parsed = parse_flag_verification(Some(name), &content, modified);
        if !parsed.loaded.is_empty() || !parsed.denied.is_empty() {
            return parsed;
        }
        if fallback.is_none() {
            fallback = Some(parsed);
        }
    }
    fallback.unwrap_or_default()
}

#[tauri::command]
pub fn get_flag_verification() -> FlagVerification {
    verify_flags_in_logs()
}

fn write_flags_file(version_path: &Path, content: &str) -> Result<String, String> {
    let settings_dir = version_path.join("ClientSettings");
    fs::create_dir_all(&settings_dir)
        .map_err(|e| format!("Could not create {}: {e}", settings_dir.display()))?;
    let file = settings_dir.join("ClientAppSettings.json");
    let backup = settings_dir.join(FLAG_BACKUP_NAME);
    let marker = settings_dir.join(FLAG_MARKER_NAME);

    if !marker.exists() {
        if file.exists() && !backup.exists() {
            let _ = fs::copy(&file, &backup);
        }
        let _ = fs::write(&marker, "Managed by Larpblox");
    }
    fs::write(&file, content).map_err(|e| format!("Could not write {}: {e}", file.display()))?;
    Ok(file.to_string_lossy().to_string())
}

fn restore_flags_file(version_path: &Path) -> Result<(), String> {
    let settings_dir = version_path.join("ClientSettings");
    let file = settings_dir.join("ClientAppSettings.json");
    let backup = settings_dir.join(FLAG_BACKUP_NAME);
    let marker = settings_dir.join(FLAG_MARKER_NAME);
    if !marker.exists() {
        return Ok(());
    }
    if backup.exists() {
        fs::copy(&backup, &file).map_err(|e| format!("Could not restore backup: {e}"))?;
        let _ = fs::remove_file(&backup);
    } else if file.exists() {
        let _ = fs::remove_file(&file);
    }
    let _ = fs::remove_file(&marker);
    Ok(())
}

/// Syncs the effective FastFlags into every installed Roblox Player version.
/// This is the single function that actually changes Roblox behavior.
pub fn sync_flags(app: &AppHandle, settings: &Value) -> FlagApplyStatus {
    let ff_enabled = settings
        .pointer("/fastFlags/enabled")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let player_versions: Vec<RobloxVersion> = list_versions()
        .into_iter()
        .filter(|v| v.player_exe.is_some())
        .collect();

    let mut status = FlagApplyStatus {
        enabled: ff_enabled,
        applied: false,
        flag_count: 0,
        versions: Vec::new(),
        paths: Vec::new(),
        error: None,
        updated_at: now_secs(),
    };

    if player_versions.is_empty() {
        status.error = Some("No Roblox Player installation found".into());
    } else if ff_enabled {
        let flags = effective_flags(settings);
        status.flag_count = flags.len();
        if flags.is_empty() {
            for v in &player_versions {
                let _ = restore_flags_file(Path::new(&v.path));
            }
        } else {
            let content = serde_json::to_string_pretty(&Value::Object(flags.clone()))
                .unwrap_or_else(|_| "{}".to_string());
            for v in &player_versions {
                match write_flags_file(Path::new(&v.path), &content) {
                    Ok(path) => {
                        status.versions.push(v.folder.clone());
                        status.paths.push(path);
                    }
                    Err(e) => status.error = Some(e),
                }
            }
            status.applied = !status.versions.is_empty();
        }
    } else {
        for v in &player_versions {
            let _ = restore_flags_file(Path::new(&v.path));
        }
    }

    if let Some(state) = app.try_state::<RobloxState>() {
        if let Ok(mut guard) = state.flags_status.lock() {
            *guard = status.clone();
        }
    }
    let _ = app.emit("flags://status", &status);
    status
}

#[tauri::command]
pub fn get_roblox_versions() -> Vec<RobloxVersion> {
    list_versions()
}

#[tauri::command]
pub fn get_flag_status(state: tauri::State<'_, RobloxState>) -> FlagApplyStatus {
    state.flags_status.lock().map(|s| s.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn apply_flags_now(app: AppHandle) -> FlagApplyStatus {
    let settings = crate::read_settings_json(&app);
    sync_flags(&app, &settings)
}

#[tauri::command]
pub fn read_applied_flags() -> Option<Value> {
    let version = latest_player_version()?;
    let path = Path::new(&version.path)
        .join("ClientSettings")
        .join("ClientAppSettings.json");
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

#[tauri::command]
pub async fn get_roblox_deployment(channel: Option<String>) -> Result<RobloxDeployment, String> {
    tauri::async_runtime::spawn_blocking(move || get_roblox_deployment_sync(channel.as_deref()))
        .await
        .map_err(|e| format!("Deployment lookup failed: {e}"))?
}

fn get_roblox_deployment_sync(channel: Option<&str>) -> Result<RobloxDeployment, String> {
    let channel = channel
        .map(|c| c.trim().to_ascii_lowercase())
        .filter(|c| {
            !c.is_empty()
                && c.len() <= 40
                && c.chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')
        })
        .unwrap_or_else(|| "production".to_string());
    let url = if channel == "production" {
        "https://clientsettingscdn.roblox.com/v1/client-version/WindowsPlayer".to_string()
    } else {
        format!(
            "https://clientsettingscdn.roblox.com/v1/client-version/WindowsPlayer/channel/{channel}"
        )
    };
    let value = http_get_json(&url)?;
    let version = value
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let upload = value
        .get("clientVersionUpload")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let installed = latest_player_version();
    let installed_folder = installed.as_ref().map(|v| v.folder.clone());
    let update_available = installed_folder
        .as_deref()
        .map(|f| !upload.is_empty() && f != upload)
        .unwrap_or(false);
    Ok(RobloxDeployment {
        version,
        client_version_upload: upload,
        installed_folder,
        update_available,
    })
}

fn http_get_json(url: &str) -> Result<Value, String> {
    let response = ureq::get(url)
        .set("User-Agent", USER_AGENT)
        .timeout(Duration::from_secs(10))
        .call()
        .map_err(|e| format!("Request failed: {e}"))?;
    response
        .into_json::<Value>()
        .map_err(|e| format!("Invalid response: {e}"))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServersResponse {
    #[serde(default)]
    data: Vec<ServerData>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerData {
    id: String,
    #[serde(default)]
    playing: u64,
    #[serde(default)]
    max_players: u64,
    #[serde(default)]
    ping: Option<u64>,
    #[serde(default)]
    fps: Option<f64>,
}

#[tauri::command]
pub async fn fetch_servers(place_id: String) -> Result<Vec<ServerInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || fetch_servers_sync(place_id))
        .await
        .map_err(|e| format!("Server lookup failed: {e}"))?
}

fn fetch_servers_sync(place_id: String) -> Result<Vec<ServerInfo>, String> {
    let place = place_id
        .trim()
        .chars()
        .filter(|c| c.is_ascii_digit())
        .collect::<String>();
    if place.is_empty() {
        return Err("Invalid place id".into());
    }
    let url = format!(
        "https://games.roblox.com/v1/games/{place}/servers/Public?limit=50&sortOrder=Desc"
    );
    let response = ureq::get(&url)
        .set("User-Agent", USER_AGENT)
        .timeout(Duration::from_secs(10))
        .call()
        .map_err(|e| format!("Roblox server list failed: {e}"))?;
    let parsed: ServersResponse = response
        .into_json()
        .map_err(|e| format!("Invalid server list response: {e}"))?;
    let mut servers: Vec<ServerInfo> = parsed
        .data
        .into_iter()
        .map(|s| ServerInfo {
            id: s.id,
            playing: s.playing,
            max_players: s.max_players,
            ping: s.ping,
            fps: s.fps,
        })
        .collect();
    servers.sort_by_key(|s| s.ping.unwrap_or(u64::MAX));
    Ok(servers)
}

pub fn parse_place_and_job(options: &LaunchOptions) -> (Option<u64>, Option<String>) {
    let mut place: Option<u64> = None;
    let mut job: Option<String> = options.job_id.clone().filter(|s| !s.trim().is_empty());
    if let Some(raw) = options.place_id.as_deref() {
        let trimmed = raw.trim();
        if !trimmed.is_empty() && trimmed.chars().all(|c| c.is_ascii_digit()) {
            place = trimmed.parse::<u64>().ok();
        }
    }
    if let Some(url) = options.url.as_deref() {
        let lower = url.to_lowercase();
        if place.is_none() {
            place = extract_after_digits(&lower, "/games/")
                .or_else(|| extract_query_digits(&lower, "placeid="))
                .or_else(|| extract_after_digits(&lower, "place/"));
        }
        if job.is_none() {
            job = extract_query_value(url, "gameInstanceId=");
        }
    }
    // Allow pasting a full URL into the place id box too.
    if place.is_none() {
        if let Some(raw) = options.place_id.as_deref() {
            let trimmed = raw.trim();
            place = extract_after_digits(&trimmed.to_lowercase(), "/games/")
                .or_else(|| extract_query_digits(&trimmed.to_lowercase(), "placeid="));
        }
    }
    (place, job)
}

fn extract_after_digits(text: &str, marker: &str) -> Option<u64> {
    let idx = text.find(marker)? + marker.len();
    let digits: String = text[idx..]
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    if digits.is_empty() {
        None
    } else {
        digits.parse::<u64>().ok()
    }
}

fn extract_query_digits(text: &str, marker: &str) -> Option<u64> {
    extract_after_digits(text, marker)
}

fn extract_query_value(text: &str, marker: &str) -> Option<String> {
    let idx = text.find(marker)? + marker.len();
    let value: String = text[idx..]
        .chars()
        .take_while(|c| *c != '&' && *c != '#' && !c.is_whitespace())
        .collect();
    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}

pub fn build_join_url(place: u64, job: Option<&str>) -> String {
    match job {
        Some(job) if !job.is_empty() => {
            format!("roblox://experiences/start?placeId={place}&gameInstanceId={job}")
        }
        _ => format!("roblox://experiences/start?placeId={place}"),
    }
}

#[cfg(windows)]
fn hidden_command(program: &str) -> Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut cmd = Command::new(program);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

#[cfg(not(windows))]
fn hidden_command(program: &str) -> Command {
    Command::new(program)
}

#[cfg(windows)]
fn priority_class(priority: &str) -> windows::Win32::System::Threading::PROCESS_CREATION_FLAGS {
    use windows::Win32::System::Threading::{
        ABOVE_NORMAL_PRIORITY_CLASS, BELOW_NORMAL_PRIORITY_CLASS, HIGH_PRIORITY_CLASS,
        IDLE_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS,
    };
    match priority {
        "above_normal" => ABOVE_NORMAL_PRIORITY_CLASS,
        "high" => HIGH_PRIORITY_CLASS,
        "below_normal" => BELOW_NORMAL_PRIORITY_CLASS,
        "low" => IDLE_PRIORITY_CLASS,
        _ => NORMAL_PRIORITY_CLASS,
    }
}

/// Public wrapper so other modules can split launch arguments the same way.
pub fn split_launch_args_public(input: &str) -> Vec<String> {
    split_launch_args(input)
}

#[cfg(windows)]
pub(crate) fn apply_priority_after_start(priority: String) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{
        OpenProcess, SetPriorityClass, PROCESS_SET_INFORMATION,
    };
    std::thread::spawn(move || {
        let class = priority_class(&priority);
        for _ in 0..40 {
            let pids = crate::gamewatch::roblox_pids();
            if !pids.is_empty() {
                for pid in pids {
                    unsafe {
                        if let Ok(handle) = OpenProcess(PROCESS_SET_INFORMATION, false, pid) {
                            let _ = SetPriorityClass(handle, class);
                            let _ = CloseHandle(handle);
                        }
                    }
                }
                return;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    });
}

#[cfg(not(windows))]
pub(crate) fn apply_priority_after_start(_priority: String) {}

/// Applies a Windows process priority class to every running Roblox Player process.
/// Used by the Optimization tab so a priority change takes effect without relaunching.
#[tauri::command]
pub fn apply_roblox_priority(priority: String) -> Result<String, String> {
    let pids = crate::gamewatch::roblox_pids();
    if pids.is_empty() {
        return Ok("Roblox is not running — priority will apply on next launch.".to_string());
    }
    let label = match priority.as_str() {
        "above_normal" => "Above normal",
        "high" => "High",
        "below_normal" => "Below normal",
        "low" => "Low",
        _ => "Normal",
    };
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{
            OpenProcess, SetPriorityClass, PROCESS_SET_INFORMATION,
        };
        let class = priority_class(&priority);
        let mut changed = 0usize;
        for pid in &pids {
            unsafe {
                if let Ok(handle) = OpenProcess(PROCESS_SET_INFORMATION, false, *pid) {
                    if SetPriorityClass(handle, class).is_ok() {
                        changed += 1;
                    }
                    let _ = CloseHandle(handle);
                }
            }
        }
        if changed == 0 {
            return Err("Could not change Roblox process priority (access denied).".to_string());
        }
        Ok(format!(
            "Applied {label} priority to {changed} running Roblox process(es)."
        ))
    }
    #[cfg(not(windows))]
    {
        let _ = (priority, pids, label);
        Err("Process priority is only supported on Windows.".to_string())
    }
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMemoryInfo {
    pub name: String,
    pub pid: u32,
    pub working_set_mb: f64,
    pub virtual_mb: f64,
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MemoryReport {
    pub processes: Vec<ProcessMemoryInfo>,
    pub roblox_working_set_mb: f64,
    pub roblox_virtual_mb: f64,
    pub system_total_mb: f64,
    pub system_used_mb: f64,
    pub updated_at: i64,
}

fn round1(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

fn roblox_targets() -> Vec<(String, u32)> {
    use sysinfo::{ProcessesToUpdate, System};
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let mut targets = Vec::new();
    for (pid, process) in sys.processes() {
        let name = process.name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if lower.contains("robloxplayerbeta") || lower.contains("robloxstudiobeta") {
            targets.push((name, pid.as_u32()));
        }
    }
    targets.sort_by_key(|(_, pid)| *pid);
    targets
}

/// Live memory usage of Roblox Player / Studio processes plus system RAM totals.
#[tauri::command]
pub fn get_roblox_memory() -> MemoryReport {
    use sysinfo::{ProcessesToUpdate, System};
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    sys.refresh_memory();
    let mut processes = Vec::new();
    for (pid, process) in sys.processes() {
        let name = process.name().to_string_lossy().to_string();
        let lower = name.to_ascii_lowercase();
        if !(lower.contains("robloxplayerbeta") || lower.contains("robloxstudiobeta")) {
            continue;
        }
        processes.push(ProcessMemoryInfo {
            name,
            pid: pid.as_u32(),
            working_set_mb: round1(process.memory() as f64 / 1_048_576.0),
            virtual_mb: round1(process.virtual_memory() as f64 / 1_048_576.0),
        });
    }
    processes.sort_by(|a, b| {
        b.working_set_mb
            .partial_cmp(&a.working_set_mb)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    let working_set: f64 = processes.iter().map(|p| p.working_set_mb).sum();
    let virtual_mb: f64 = processes.iter().map(|p| p.virtual_mb).sum();
    MemoryReport {
        processes,
        roblox_working_set_mb: round1(working_set),
        roblox_virtual_mb: round1(virtual_mb),
        system_total_mb: round1(sys.total_memory() as f64 / 1_048_576.0),
        system_used_mb: round1(sys.used_memory() as f64 / 1_048_576.0),
        updated_at: now_secs(),
    }
}

/// Asks Windows to trim the working set of every running Roblox Player / Studio process.
/// The OS may page out parts of Roblox; the game reloads them when needed.
#[tauri::command]
pub fn trim_roblox_memory() -> Result<String, String> {
    let targets = roblox_targets();
    if targets.is_empty() {
        return Err("No running Roblox process to trim.".to_string());
    }
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{
            OpenProcess, SetProcessWorkingSetSize, PROCESS_QUERY_INFORMATION, PROCESS_SET_QUOTA,
        };
        let mut trimmed = 0usize;
        let mut first_error: Option<String> = None;
        for (name, pid) in &targets {
            unsafe {
                match OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_SET_QUOTA, false, *pid) {
                    Ok(handle) => {
                        let result = SetProcessWorkingSetSize(handle, usize::MAX, usize::MAX);
                        if result.is_ok() {
                            trimmed += 1;
                        } else if first_error.is_none() {
                            first_error = Some(format!("{name}: {result:?}"));
                        }
                        let _ = CloseHandle(handle);
                    }
                    Err(error) => {
                        if first_error.is_none() {
                            first_error = Some(format!("{name}: {error}"));
                        }
                    }
                }
            }
        }
        if trimmed == 0 {
            return Err(format!(
                "Could not trim Roblox memory ({})",
                first_error.unwrap_or_else(|| "access denied".to_string())
            ));
        }
        Ok(format!(
            "Trimmed the working set of {trimmed} Roblox process(es)."
        ))
    }
    #[cfg(not(windows))]
    {
        let _ = targets;
        Err("Memory trimming is only supported on Windows.".to_string())
    }
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapperSource {
    pub name: String,
    pub path: String,
    pub flag_count: usize,
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapperImport {
    pub sources: Vec<BootstrapperSource>,
    pub flags: std::collections::BTreeMap<String, String>,
}

/// Scans common Bloxstrap-family bootstrapper folders for FastFlag JSON files and
/// returns their flags merged together. Read-only: nothing is modified by the scan.
#[tauri::command]
pub fn scan_bootstrapper_flags() -> BootstrapperImport {
    let mut candidates: Vec<(&str, PathBuf)> = Vec::new();
    let rel_paths: &[(&str, &str)] = &[
        ("Bloxstrap", r"Bloxstrap\ClientSettings\ClientAppSettings.json"),
        ("Bloxstrap", r"Bloxstrap\FastFlags.json"),
        ("Bloxstrap", r"Bloxstrap\FastFlags\ClientAppSettings.json"),
        ("Fishstrap", r"Fishstrap\ClientSettings\ClientAppSettings.json"),
        ("Fishstrap", r"Fishstrap\FastFlags.json"),
        ("Froststrap", r"Froststrap\ClientSettings\ClientAppSettings.json"),
        ("Froststrap", r"Froststrap\FastFlags.json"),
        ("Voidstrap", r"Voidstrap\ClientSettings\ClientAppSettings.json"),
        ("Voidstrap", r"Voidstrap\FastFlags.json"),
    ];
    for base in [dirs::data_local_dir(), dirs::config_dir()].into_iter().flatten() {
        for (name, rel) in rel_paths {
            candidates.push((name, base.join(rel)));
        }
    }

    let mut out = BootstrapperImport::default();
    let mut seen: std::collections::HashSet<PathBuf> = std::collections::HashSet::new();
    for (name, path) in candidates {
        if !seen.insert(path.clone()) || !path.is_file() {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let Some(top) = value.as_object() else {
            continue;
        };
        let mut map = top;
        for wrapper in ["flags", "FFlags", "fflags", "Flags"] {
            if let Some(inner) = top.get(wrapper).and_then(Value::as_object) {
                map = inner;
                break;
            }
        }
        let mut count = 0usize;
        for (key, raw) in map {
            let valid_key = key
                .chars()
                .next()
                .map(|c| c.is_ascii_alphabetic())
                .unwrap_or(false)
                && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
            if !valid_key {
                continue;
            }
            let value = match raw {
                Value::String(s) => s.clone(),
                Value::Bool(b) => b.to_string(),
                Value::Number(n) => n.to_string(),
                _ => continue,
            };
            if value.len() > 256 {
                continue;
            }
            out.flags.insert(key.clone(), value);
            count += 1;
        }
        if count > 0 {
            out.sources.push(BootstrapperSource {
                name: name.to_string(),
                path: path.display().to_string(),
                flag_count: count,
            });
        }
    }
    out
}

/// Splits a Windows-style command-line fragment into arguments, respecting quotes.
fn split_launch_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    for ch in input.chars() {
        match quote {
            Some(q) => {
                if ch == q {
                    quote = None;
                } else {
                    current.push(ch);
                }
            }
            None => {
                if ch == '"' || ch == '\'' {
                    quote = Some(ch);
                } else if ch.is_whitespace() {
                    if !current.is_empty() {
                        args.push(std::mem::take(&mut current));
                    }
                } else {
                    current.push(ch);
                }
            }
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

#[tauri::command]
pub async fn launch_roblox(app: AppHandle, options: Option<LaunchOptions>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || launch_roblox_sync(app, options))
        .await
        .map_err(|e| format!("Launch failed: {e}"))?
}

fn resolve_player_version(folder: Option<&str>) -> Option<RobloxVersion> {
    if let Some(folder) = folder.filter(|s| !s.is_empty()) {
        if let Some(found) = list_versions()
            .into_iter()
            .find(|v| v.folder == folder && v.player_exe.is_some())
        {
            return Some(found);
        }
    }
    latest_player_version()
}

fn launch_roblox_sync(app: AppHandle, options: Option<LaunchOptions>) -> Result<String, String> {
    let settings = crate::read_settings_json(&app);
    let status = sync_flags(&app, &settings);
    if let Some(err) = status.error.as_deref() {
        if status.versions.is_empty() && status.enabled && status.flag_count > 0 {
            return Err(format!(
                "Could not apply FastFlags before launch: {err}"
            ));
        }
    }

    let custom_args = settings
        .pointer("/launch/customArgs")
        .and_then(Value::as_str)
        .map(split_launch_args)
        .unwrap_or_default();
    let priority = settings
        .pointer("/launch/processPriority")
        .and_then(Value::as_str)
        .unwrap_or("normal")
        .to_string();

    let options = options.unwrap_or_default();
    let (place, job) = parse_place_and_job(&options);
    let version = resolve_player_version(options.version_folder.as_deref())
        .ok_or("Roblox Player is not installed. Install Roblox first.")?;
    let exe = version
        .player_exe
        .clone()
        .ok_or("Roblox Player executable missing")?;

    if let Some(place) = place {
        let url = build_join_url(place, job.as_deref());
        // If a Roblox instance is already running but still booting, its deep-link
        // pipe is not ready yet (a link sent too early fails with ERROR_TIMEOUT).
        // Wait for its main window before handing the URL to the executable.
        let existing = crate::gamewatch::roblox_pids();
        if !existing.is_empty() && crate::fps::roblox_window_for_pids(&existing).is_none() {
            for _ in 0..30 {
                std::thread::sleep(Duration::from_millis(300));
                let pids = crate::gamewatch::roblox_pids();
                if pids.is_empty() || crate::fps::roblox_window_for_pids(&pids).is_some() {
                    break;
                }
            }
        }
        // The Roblox protocol handler simply runs RobloxPlayerBeta.exe "<url>".
        // Spawning the selected executable with the URL does the same without relying
        // on the registry's (possibly stale) protocol registration.
        Command::new(&exe)
            .current_dir(&version.path)
            .arg(&url)
            .args(&custom_args)
            .spawn()
            .map_err(|e| format!("Failed to open Roblox join link: {e}"))?;
        if priority != "normal" {
            apply_priority_after_start(priority);
        }
        return Ok(format!("Joining place {place}"));
    }

    Command::new(&exe)
        .current_dir(&version.path)
        .args(&custom_args)
        .spawn()
        .map_err(|e| format!("Failed to launch Roblox Player: {e}"))?;

    if priority != "normal" {
        apply_priority_after_start(priority);
    }
    Ok(format!("Launched Roblox ({})", version.folder))
}

#[tauri::command]
pub fn launch_studio() -> Result<String, String> {
    let Some(version) = latest_studio_version() else {
        return Err("Roblox Studio is not installed".to_string());
    };
    let exe = version.studio_exe.ok_or("Roblox Studio executable missing")?;
    Command::new(&exe)
        .current_dir(&version.path)
        .spawn()
        .map_err(|e| format!("Failed to launch Roblox Studio: {e}"))?;
    Ok(format!("Launched Roblox Studio ({})", version.folder))
}

#[tauri::command]
pub fn kill_roblox() -> Result<String, String> {
    let output = hidden_command("taskkill")
        .args(["/F", "/IM", "RobloxPlayerBeta.exe", "/T"])
        .output()
        .map_err(|e| format!("Failed to run taskkill: {e}"))?;
    if output.status.success() {
        Ok("Roblox closed".to_string())
    } else {
        Err("Roblox was not running".to_string())
    }
}

#[tauri::command]
pub fn open_folder(kind: String) -> Result<String, String> {
    let path: PathBuf = match kind.as_str() {
        "versions" => versions_dir().ok_or("Cannot resolve Roblox versions folder")?,
        "logs" => logs_dir().ok_or("Cannot resolve Roblox logs folder")?,
        "clientSettings" => {
            let version = latest_player_version().ok_or("Roblox is not installed")?;
            let dir = Path::new(&version.path).join("ClientSettings");
            let _ = fs::create_dir_all(&dir);
            dir
        }
        "appData" => {
            let dir = dirs::data_dir()
                .map(|d| d.join("com.larpblox.client"))
                .ok_or("Cannot resolve app data folder")?;
            let _ = fs::create_dir_all(&dir);
            dir
        }
        other => return Err(format!("Unknown folder: {other}")),
    };
    Command::new("explorer.exe")
        .arg(&path)
        .spawn()
        .map_err(|e| format!("Failed to open folder: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn clear_roblox_logs() -> Result<usize, String> {
    let Some(dir) = logs_dir() else {
        return Err("Cannot resolve Roblox logs folder".into());
    };
    let mut removed = 0usize;
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) == Some("log") {
                if fs::remove_file(&path).is_ok() {
                    removed += 1;
                }
            }
        }
    }
    Ok(removed)
}

pub fn set_startup_enabled(enabled: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("Cannot resolve exe path: {e}"))?;
    if enabled {
        let value = format!("\"{}\"", exe.display());
        let output = hidden_command("reg")
            .args([
                "add",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "Larpblox",
                "/t",
                "REG_SZ",
                "/d",
                &value,
                "/f",
            ])
            .output()
            .map_err(|e| format!("Failed to write startup entry: {e}"))?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
    } else {
        let _ = hidden_command("reg")
            .args([
                "delete",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "Larpblox",
                "/f",
            ])
            .output();
    }
    Ok(())
}

#[allow(dead_code)]
pub fn load_effective_flags_from_db(app: &AppHandle) -> Option<Value> {
    let state = app.try_state::<DbState>()?;
    let conn = state.conn.lock().ok()?;
    let raw = db::get_setting(&conn, "app_settings").ok().flatten()?;
    let settings: Value = serde_json::from_str(&raw).ok()?;
    Some(Value::Object(effective_flags(&settings)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn effective_flags_merges_active_profile() {
        let settings = json!({
            "fastFlags": {
                "enabled": true,
                "activeProfileId": "p1",
                "profiles": [
                    { "id": "p0", "name": "Other", "flags": { "AFlag": "1" } },
                    { "id": "p1", "name": "Main", "flags": { "DFIntDebugFRMQualityLevelOverride": 5, "FFlagDebugGraphicsPreferD3D11": true } }
                ]
            }
        });
        let flags = effective_flags(&settings);
        assert_eq!(flags.get("DFIntDebugFRMQualityLevelOverride"), Some(&Value::String("5".into())));
        assert_eq!(flags.get("FFlagDebugGraphicsPreferD3D11"), Some(&Value::String("true".into())));
        assert!(flags.get("AFlag").is_none());
        assert_eq!(flags.len(), 2);
    }

    #[test]
    fn parses_flag_verification_from_log() {
        let log = "[FLog::RobloxStarter] Starting module: FlagFetching\n\
\"FFlagDebugDisplayFPS\": \"true\"\n\
2027-01-01T15:04:35.060Z,1.060,7c28,6 [FLog::Output] LoadClientSettingsFromLocal: \"?{\n\
  \"DFIntDebugFRMQualityLevelOverride\": \"10\",\n\
  \"FFlagDebugDisplayFPS\": \"true\",\n\
  \"FIntDebugForceMSAASamples\": \"1\"\n\
}\"\n\
2027-01-01T15:04:35.064Z,1.064,7c28,6,Warning [FLog::FlagFetchingStarterModule] Successfully loaded flags\n\
2027-01-01T15:04:35.069Z,1.069,7c28,6,Warning [FLog::FlagFetchingStarterModule] Denied local configuration for: FFlagDebugDisplayFPS\n";
        let parsed = parse_flag_verification(Some("log".into()), log, 123);
        assert_eq!(parsed.loaded, vec!["DFIntDebugFRMQualityLevelOverride", "FFlagDebugDisplayFPS", "FIntDebugForceMSAASamples"]);
        assert_eq!(parsed.denied, vec!["FFlagDebugDisplayFPS"]);
        assert_eq!(parsed.applied, vec!["DFIntDebugFRMQualityLevelOverride", "FIntDebugForceMSAASamples"]);
        assert_eq!(parsed.log_modified, 123);
    }

    #[test]
    fn flag_verification_handles_missing_local_settings() {
        let parsed = parse_flag_verification(Some("log".into()), "nothing here", 0);
        assert!(parsed.loaded.is_empty());
        assert!(parsed.denied.is_empty());
    }

    #[test]
    fn effective_flags_disabled_returns_empty() {
        let settings = json!({ "fastFlags": { "enabled": false, "profiles": [{ "id": "x", "flags": { "A": "1" } }] } });
        assert!(effective_flags(&settings).is_empty());
    }

    #[test]
    fn parses_place_and_job_from_url() {
        let options = LaunchOptions {
            url: Some("https://www.roblox.com/games/920587237/Adopt-Me?gameInstanceId=abc-123#x".into()),
            ..Default::default()
        };
        let (place, job) = parse_place_and_job(&options);
        assert_eq!(place, Some(920587237));
        assert_eq!(job.as_deref(), Some("abc-123"));
    }

    #[test]
    fn builds_join_url() {
        assert_eq!(
            build_join_url(123, Some("job")),
            "roblox://experiences/start?placeId=123&gameInstanceId=job"
        );
        assert_eq!(build_join_url(123, None), "roblox://experiences/start?placeId=123");
    }

    #[test]
    fn flag_write_backs_up_user_file_and_restores() {
        let dir = std::env::temp_dir().join(format!("larpblox-flags-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let settings_dir = dir.join("ClientSettings");
        fs::create_dir_all(&settings_dir).unwrap();
        let file = settings_dir.join("ClientAppSettings.json");
        let backup = settings_dir.join(FLAG_BACKUP_NAME);
        let marker = settings_dir.join(FLAG_MARKER_NAME);
        fs::write(&file, "{\"UserFlag\":\"yes\"}").unwrap();

        write_flags_file(&dir, "{\"OurFlag\":\"true\"}").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "{\"OurFlag\":\"true\"}");
        assert_eq!(fs::read_to_string(&backup).unwrap(), "{\"UserFlag\":\"yes\"}");
        assert!(marker.exists());

        // A second sync must not overwrite the original user backup with managed content.
        write_flags_file(&dir, "{\"OurFlag\":\"false\"}").unwrap();
        assert_eq!(fs::read_to_string(&backup).unwrap(), "{\"UserFlag\":\"yes\"}");

        restore_flags_file(&dir).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "{\"UserFlag\":\"yes\"}");
        assert!(!backup.exists());
        assert!(!marker.exists());

        // Without a pre-existing file, disabling removes the managed file entirely.
        fs::remove_file(&file).unwrap();
        write_flags_file(&dir, "{\"OurFlag\":\"true\"}").unwrap();
        assert!(file.exists());
        restore_flags_file(&dir).unwrap();
        assert!(!file.exists());
        assert!(!backup.exists());
        assert!(!marker.exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
