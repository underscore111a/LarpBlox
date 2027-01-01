use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::roblox::{logs_dir, versions_dir, list_versions};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModTarget {
    pub id: String,
    pub label: String,
    pub description: String,
    pub path: String,
    pub kind: String,
    pub extensions: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct InstalledMod {
    pub path: String,
    pub label: String,
    pub size: u64,
    pub installed_at: i64,
    #[serde(default)]
    pub versions: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModsState {
    pub targets: Vec<ModTarget>,
    pub installed: Vec<InstalledMod>,
    pub versions: usize,
}

fn builtin_targets() -> Vec<ModTarget> {
    let t = |id: &str, label: &str, desc: &str, path: &str, kind: &str, exts: &[&str]| ModTarget {
        id: id.to_string(),
        label: label.to_string(),
        description: desc.to_string(),
        path: path.to_string(),
        kind: kind.to_string(),
        extensions: exts.iter().map(|s| s.to_string()).collect(),
    };
    vec![
        t(
            "death-sound",
            "Death sound",
            "Replaces the sound Roblox plays when your character dies (content/sounds/oof.ogg).",
            "content/sounds/oof.ogg",
            "audio",
            &["ogg", "mp3", "wav"],
        ),
        t(
            "sky-sun",
            "Skybox sun",
            "Replaces the sun texture used by the default sky.",
            "content/sky/sun.jpg",
            "image",
            &["jpg", "jpeg", "png"],
        ),
        t(
            "sky-moon",
            "Skybox moon",
            "Replaces the moon texture used by the default sky.",
            "content/sky/moon.jpg",
            "image",
            &["jpg", "jpeg", "png"],
        ),
        t(
            "cursor-cross",
            "Roblox cursor marker",
            "Replaces the cross-location cursor graphic.",
            "content/textures/Cursors/CrossMouseIcon.png",
            "image",
            &["png"],
        ),
        t(
            "font-regular",
            "Roblox font — Regular",
            "Replaces Builder Sans Regular, the main Roblox UI font (upload a .ttf or .otf).",
            "content/fonts/BuilderSans-Regular.otf",
            "font",
            &["ttf", "otf"],
        ),
        t(
            "font-bold",
            "Roblox font — Bold",
            "Replaces Builder Sans Bold, used for headings and emphasis.",
            "content/fonts/BuilderSans-Bold.otf",
            "font",
            &["ttf", "otf"],
        ),
    ]
}

fn roblox_root() -> Option<PathBuf> {
    dirs::data_local_dir().map(|d| d.join("Roblox"))
}

fn manifest_path() -> Option<PathBuf> {
    roblox_root().map(|r| r.join(".larpblox-mods.json"))
}

fn backup_root() -> Option<PathBuf> {
    roblox_root().map(|r| r.join(".larpblox-mod-backups"))
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn read_manifest() -> Vec<InstalledMod> {
    let Some(path) = manifest_path() else {
        return Vec::new();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Vec<InstalledMod>>(&text).ok())
        .unwrap_or_default()
}

fn write_manifest(mods: &[InstalledMod]) -> Result<(), String> {
    let path = manifest_path().ok_or("Cannot resolve Roblox folder")?;
    let text = serde_json::to_string_pretty(mods).map_err(|e| e.to_string())?;
    fs::write(path, text).map_err(|e| format!("Failed to write mod manifest: {e}"))
}

fn version_folders() -> Vec<PathBuf> {
    list_versions()
        .into_iter()
        .filter(|v| v.player_exe.is_some())
        .map(|v| PathBuf::from(v.path))
        .collect()
}

pub fn validate_mod_path(path: &str) -> Result<String, String> {
    let normalized = path.trim().replace('\\', "/");
    if !normalized.starts_with("content/") {
        return Err("Mod path must start with content/ (inside the Roblox client folder).".into());
    }
    if normalized.contains("..")
        || normalized.starts_with('/')
        || normalized.ends_with('/')
        || normalized.chars().any(|c| c == ':' || c == '\0')
    {
        return Err("Invalid mod path.".into());
    }
    Ok(normalized)
}

/// Lists built-in mod targets and currently installed overrides.
#[tauri::command]
pub fn get_roblox_mods() -> ModsState {
    ModsState {
        targets: builtin_targets(),
        installed: read_manifest(),
        versions: version_folders().len(),
    }
}

/// Installs a file override (base64 encoded) into every installed Roblox Player version's
/// content folder. The original file is backed up once so it can be restored exactly.
#[tauri::command]
pub fn install_roblox_mod(
    path: String,
    label: Option<String>,
    data_base64: String,
) -> Result<ModsState, String> {
    let normalized = validate_mod_path(&path)?;
    let versions = version_folders();
    if versions.is_empty() {
        return Err("No Roblox Player installation was found.".into());
    }
    let data = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|e| format!("Invalid file data: {e}"))?;
    if data.is_empty() {
        return Err("The selected file is empty.".into());
    }
    if data.len() > 64 * 1024 * 1024 {
        return Err("Mod files are limited to 64 MB.".into());
    }
    let relative_inside_content = normalized
        .strip_prefix("content/")
        .unwrap_or(&normalized)
        .to_string();
    let backup_base = backup_root().ok_or("Cannot resolve Roblox folder")?;
    let mut written_versions = 0usize;
    let mut first_error: Option<String> = None;
    for version in &versions {
        let dest = version.join(&normalized);
        // Only inject into versions that actually ship a content folder.
        if !version.join("content").is_dir() {
            continue;
        }
        if let Some(parent) = dest.parent() {
            if let Err(e) = fs::create_dir_all(parent) {
                if first_error.is_none() {
                    first_error = Some(format!("{}: {e}", parent.display()));
                }
                continue;
            }
        }
        let backup = backup_base.join(&relative_inside_content);
        if dest.is_file() && !backup.exists() {
            if let Some(parent) = backup.parent() {
                let _ = fs::create_dir_all(parent);
            }
            let _ = fs::copy(&dest, &backup);
        }
        match fs::write(&dest, &data) {
            Ok(()) => written_versions += 1,
            Err(e) => {
                if first_error.is_none() {
                    first_error = Some(format!("{}: {e}", dest.display()));
                }
            }
        }
    }
    if written_versions == 0 {
        return Err(format!(
            "Could not write the mod into any Roblox version ({})",
            first_error.unwrap_or_else(|| "no content folder".to_string())
        ));
    }
    let label_text = label
        .filter(|s| !s.trim().is_empty())
        .or_else(|| builtin_targets().into_iter().find(|t| t.path == normalized).map(|t| t.label))
        .unwrap_or_else(|| normalized.clone());
    let mut manifest = read_manifest();
    manifest.retain(|m| m.path != normalized);
    manifest.push(InstalledMod {
        path: normalized,
        label: label_text,
        size: data.len() as u64,
        installed_at: now_secs(),
        versions: written_versions,
    });
    write_manifest(&manifest)?;
    Ok(get_roblox_mods())
}

/// Restores one overridden file back to Roblox's shipped version in every Player version.
#[tauri::command]
pub fn restore_roblox_mod(path: String) -> Result<ModsState, String> {
    let normalized = validate_mod_path(&path)?;
    let relative_inside_content = normalized
        .strip_prefix("content/")
        .unwrap_or(&normalized)
        .to_string();
    let backup = backup_root().map(|b| b.join(&relative_inside_content));
    let mut restored = 0usize;
    for version in version_folders() {
        let dest = version.join(&normalized);
        match backup.as_ref().filter(|b| b.is_file()) {
            Some(b) => {
                if fs::copy(b, &dest).is_ok() {
                    restored += 1;
                    let _ = fs::remove_file(b);
                }
            }
            None => {
                if dest.is_file() && fs::remove_file(&dest).is_ok() {
                    restored += 1;
                }
            }
        }
    }
    if restored == 0 {
        return Err("Nothing to restore for that mod.".into());
    }
    let mut manifest = read_manifest();
    manifest.retain(|m| m.path != normalized);
    write_manifest(&manifest)?;
    Ok(get_roblox_mods())
}

/// Restores every installed mod.
#[tauri::command]
pub fn restore_all_roblox_mods() -> Result<ModsState, String> {
    let manifest = read_manifest();
    if manifest.is_empty() {
        return Ok(get_roblox_mods());
    }
    let mut errors = Vec::new();
    for m in &manifest {
        if let Err(e) = restore_roblox_mod(m.path.clone()) {
            errors.push(e);
        }
    }
    if !errors.is_empty() {
        return Err(errors.join("; "));
    }
    Ok(get_roblox_mods())
}

// ---------------------------------------------------------------------------
// Roblox client settings editor (GlobalBasicSettings_13.xml)
// ---------------------------------------------------------------------------

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RobloxSetting {
    pub name: String,
    pub kind: String,
    pub value: String,
}

fn roblox_settings_path() -> Option<PathBuf> {
    roblox_root().map(|r| r.join("GlobalBasicSettings_13.xml"))
}

fn parse_settings(xml: &str) -> Vec<RobloxSetting> {
    let mut out = Vec::new();
    let bytes = xml.as_bytes();
    let mut i = 0usize;
    // Only parse simple leaf elements like <bool name="Fullscreen">true</bool>.
    while i < bytes.len() {
        if bytes[i] != b'<' {
            i += 1;
            continue;
        }
        let Some(end) = xml[i..].find('>') else { break };
        let tag = &xml[i + 1..i + end];
        if tag.starts_with('/') || tag.starts_with('?') || tag.starts_with('!') {
            i += end + 1;
            continue;
        }
        let self_closing = tag.trim_end().ends_with('/');
        let kind = tag.split_whitespace().next().unwrap_or("").to_string();
        let name = tag
            .split_whitespace()
            .find(|p| p.starts_with("name=\""))
            .and_then(|p| p.strip_prefix("name=\""))
            .and_then(|p| p.split('"').next())
            .map(str::to_string);
        let (Some(kind), Some(name)) = (Some(kind), name) else {
            i += end + 1;
            continue;
        };
        let allowed = matches!(
            kind.as_str(),
            "bool" | "int" | "int64" | "float" | "double" | "string" | "token"
        );
        if !allowed || self_closing {
            i += end + 1;
            continue;
        }
        let value_start = i + end + 1;
        let close = format!("</{kind}>");
        let Some(rel_end) = xml[value_start..].find(&close) else {
            i = value_start;
            continue;
        };
        let value = xml[value_start..value_start + rel_end].to_string();
        out.push(RobloxSetting {
            name,
            kind,
            value,
        });
        i = value_start + rel_end + close.len();
    }
    out
}

/// Reads the editable Roblox client settings XML (graphics, camera, audio, UI ...).
#[tauri::command]
pub fn get_roblox_settings() -> Result<Vec<RobloxSetting>, String> {
    let path = roblox_settings_path().ok_or("Cannot resolve Roblox folder")?;
    if !path.is_file() {
        return Err("Roblox settings file not found. Launch Roblox once first.".into());
    }
    let xml = fs::read_to_string(&path).map_err(|e| format!("Could not read Roblox settings: {e}"))?;
    Ok(parse_settings(&xml))
}

/// Updates a single Roblox client setting in GlobalBasicSettings_13.xml.
/// The original file is backed up once as GlobalBasicSettings_13.xml.larpblox.bak.
#[tauri::command]
pub fn save_roblox_setting(name: String, kind: String, value: String) -> Result<Vec<RobloxSetting>, String> {
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err("Invalid setting name.".into());
    }
    if !matches!(
        kind.as_str(),
        "bool" | "int" | "int64" | "float" | "double" | "string" | "token"
    ) {
        return Err("Unsupported setting type.".into());
    }
    let clean = match kind.as_str() {
        "bool" => match value.trim() {
            "true" => "true".to_string(),
            "false" => "false".to_string(),
            _ => return Err("Boolean setting must be true or false.".into()),
        },
        "int" | "int64" => value
            .trim()
            .parse::<i64>()
            .map(|n| n.to_string())
            .map_err(|_| "Integer setting must be a whole number.".to_string())?,
        "float" | "double" => {
            let parsed: f64 = value
                .trim()
                .parse()
                .map_err(|_| "Number setting must be numeric.".to_string())?;
            if !parsed.is_finite() {
                return Err("Number setting must be finite.".into());
            }
            format!("{parsed}")
        }
        "token" => {
            let parsed: i64 = value
                .trim()
                .parse()
                .map_err(|_| "Token setting must be numeric.".to_string())?;
            parsed.to_string()
        }
        _ => value
            .chars()
            .filter(|c| !c.is_control() && *c != '<' && *c != '>')
            .take(256)
            .collect(),
    };
    let path = roblox_settings_path().ok_or("Cannot resolve Roblox folder")?;
    if !path.is_file() {
        return Err("Roblox settings file not found. Launch Roblox once first.".into());
    }
    let xml = fs::read_to_string(&path).map_err(|e| format!("Could not read Roblox settings: {e}"))?;
    let backup = path.with_extension("xml.larpblox.bak");
    if !backup.exists() {
        let _ = fs::copy(&path, &backup);
    }
    let open = format!("<{kind} name=\"{name}\">");
    let close = format!("</{kind}>");
    let Some(start) = xml.find(&open) else {
        return Err(format!("Setting {name} was not found in the Roblox settings file."));
    };
    let value_start = start + open.len();
    let Some(rel_end) = xml[value_start..].find(&close) else {
        return Err(format!("Setting {name} is malformed in the Roblox settings file."));
    };
    let mut updated = String::with_capacity(xml.len());
    updated.push_str(&xml[..value_start]);
    updated.push_str(&clean);
    updated.push_str(&xml[value_start + rel_end..]);
    fs::write(&path, &updated).map_err(|e| format!("Could not write Roblox settings: {e}"))?;
    Ok(parse_settings(&updated))
}

// ---------------------------------------------------------------------------
// Protocol handlers, update channel, update blocker, diagnostics
// ---------------------------------------------------------------------------

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolStatus {
    pub player: Option<String>,
    pub studio: Option<String>,
}

fn query_protocol(protocol: &str) -> Option<String> {
    let output = Command::new("reg")
        .args([
            "query",
            &format!("HKCR\\{protocol}\\shell\\open\\command"),
            "/ve",
        ])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    for line in text.lines() {
        if let Some(pos) = line.find("REG_SZ") {
            let value = line[pos + 6..].trim();
            if !value.is_empty() {
                return Some(value.to_string());
            }
        }
    }
    None
}

/// Shows which executables currently handle roblox-player:// and roblox-studio:// links.
#[tauri::command]
pub fn get_protocol_handlers() -> ProtocolStatus {
    ProtocolStatus {
        player: query_protocol("roblox-player"),
        studio: query_protocol("roblox-studio"),
    }
}

fn updates_marker() -> Option<PathBuf> {
    roblox_root().map(|r| r.join(".larpblox-updates-blocked"))
}

/// Whether the update blocker is currently active.
#[tauri::command]
pub fn get_updates_blocked() -> bool {
    updates_marker().map(|p| p.exists()).unwrap_or(false)
}

/// Blocks or unblocks Roblox from installing new Player versions.
/// Works by denying "create folder / write data" on %LOCALAPPDATA%\Roblox\Versions for
/// Everyone (this folder only, no inheritance), so existing version folders and
/// ClientAppSettings.json stay fully writable. Reversible without admin rights.
#[tauri::command]
pub fn set_updates_blocked(enabled: bool) -> Result<String, String> {
    let dir = versions_dir().ok_or("Cannot resolve Roblox Versions folder")?;
    let marker = updates_marker().ok_or("Cannot resolve Roblox folder")?;
    if enabled {
        let status = Command::new("icacls")
            .arg(&dir)
            .args(["/deny", "*S-1-1-0:(NP)(AD,WD)"])
            .status()
            .map_err(|e| format!("Failed to run icacls: {e}"))?;
        if !status.success() {
            return Err("Windows refused to lock the Roblox Versions folder.".into());
        }
        let _ = fs::write(&marker, format!("{}", now_secs()));
        Ok("Roblox updates are blocked. New Player versions cannot be installed until you turn this off.".into())
    } else {
        let status = Command::new("icacls")
            .arg(&dir)
            .args(["/remove:d", "*S-1-1-0"])
            .status()
            .map_err(|e| format!("Failed to run icacls: {e}"))?;
        let _ = fs::remove_file(&marker);
        if !status.success() {
            return Err("Windows could not remove the update lock.".into());
        }
        Ok("Roblox updates are unblocked again.".into())
    }
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ChannelDeployment {
    pub channel: String,
    pub version: Option<String>,
    pub client_version_upload: Option<String>,
    pub error: Option<String>,
}

/// Looks up the current WindowsPlayer deployment for any Roblox update channel
/// (production, zlive, zcanary, zintegration, a testing channel ...).
#[tauri::command]
pub fn fetch_channel_deployment(channel: String) -> ChannelDeployment {
    let channel = channel.trim().to_ascii_lowercase();
    let mut out = ChannelDeployment {
        channel: channel.clone(),
        ..Default::default()
    };
    if channel.is_empty()
        || channel.len() > 40
        || !channel
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        out.error = Some("Channel names may only contain letters, digits, - and _.".into());
        return out;
    }
    let (url, lookup_name) = if channel == "production" {
        (
            "https://clientsettingscdn.roblox.com/v1/client-version/WindowsPlayer".to_string(),
            "production".to_string(),
        )
    } else {
        // Roblox channel names are case-sensitive; public channels like LIVE are uppercase.
        let upper = channel.to_ascii_uppercase();
        (
            format!("https://clientsettingscdn.roblox.com/v2/client-version/WindowsPlayer/channel/{upper}"),
            upper,
        )
    };
    let response = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("Roblox/WinInet")
        .build()
        .get(&url)
        .call();
    match response {
        Ok(resp) => match resp.into_json::<Value>() {
            Ok(value) => {
                out.version = value.get("version").and_then(Value::as_str).map(str::to_string);
                out.client_version_upload = value
                    .get("clientVersionUpload")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                out.channel = lookup_name;
            }
            Err(e) => out.error = Some(format!("Invalid deployment response: {e}")),
        },
        Err(ureq::Error::Status(401, _)) | Err(ureq::Error::Status(403, _)) => {
            out.error = Some(format!(
                "Channel {lookup_name} is not public. Public channels: production, LIVE."
            ));
        }
        Err(ureq::Error::Status(404, _)) => {
            out.error = Some(format!("Channel {lookup_name} does not exist (404)."));
        }
        Err(e) => out.error = Some(format!("Deployment lookup failed: {e}")),
    }
    out
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub roblox_root: String,
    pub versions_folder: String,
    pub logs_folder: String,
    pub player_versions: usize,
    pub studio_versions: usize,
    pub updates_blocked: bool,
    pub latest_version: Option<String>,
    pub latest_deployment: Option<String>,
    pub flag_file_count: usize,
    pub protocol: ProtocolStatus,
    pub roblox_running: bool,
    pub logs_count: usize,
    pub discord_pipe: bool,
}

/// One-shot health snapshot used by the Troubleshooting page.
#[tauri::command]
pub fn run_diagnostics() -> Diagnostics {
    let root = roblox_root().unwrap_or_default();
    let versions = list_versions();
    let player_versions = versions.iter().filter(|v| v.player_exe.is_some()).count();
    let studio_versions = versions.iter().filter(|v| v.studio_exe.is_some()).count();
    let latest_version = versions
        .iter()
        .find(|v| v.player_exe.is_some())
        .map(|v| v.folder.clone());
    let flag_file_count = versions
        .iter()
        .filter(|v| {
            !v.flags_path.is_empty()
                && Path::new(&v.flags_path).is_file()
        })
        .count();
    let logs_count = logs_dir()
        .and_then(|d| fs::read_dir(d).ok())
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| e.path().extension().map(|x| x == "log").unwrap_or(false))
                .count()
        })
        .unwrap_or(0);
    let latest_deployment = fetch_channel_deployment("production".to_string()).version;
    let discord_pipe = (0..10).any(|i| {
        std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(format!(r"\\.\pipe\discord-ipc-{i}"))
            .is_ok()
    });
    Diagnostics {
        roblox_root: root.display().to_string(),
        versions_folder: versions_dir().map(|p| p.display().to_string()).unwrap_or_default(),
        logs_folder: logs_dir().map(|p| p.display().to_string()).unwrap_or_default(),
        player_versions,
        studio_versions,
        updates_blocked: get_updates_blocked(),
        latest_version,
        latest_deployment,
        flag_file_count,
        protocol: get_protocol_handlers(),
        roblox_running: !crate::gamewatch::roblox_pids().is_empty(),
        logs_count,
        discord_pipe,
    }
}
