use serde_json::{json, Value};
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::process;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter};

use crate::gamewatch::WatchState;
use crate::roblox::now_secs;

pub const DEFAULT_RPC_CLIENT_ID: &str = "1005469189907173486";

#[derive(Default)]
pub struct RpcState {
    pub status: Mutex<RpcStatus>,
}

#[derive(Clone, serde::Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RpcStatus {
    pub enabled: bool,
    pub connected: bool,
    pub client_id: String,
    pub activity: Option<Value>,
    pub error: Option<String>,
    pub updated_at: i64,
}

pub struct RpcConfig {
    pub enabled: bool,
    pub client_id: String,
    pub show_game_name: bool,
    pub show_elapsed: bool,
    pub show_buttons: bool,
    pub show_icon: bool,
    pub show_when_browsing: bool,
    pub show_studio: bool,
}

impl RpcConfig {
    pub fn from_settings(settings: &Value) -> Self {
        let get_bool = |key: &str, default: bool| {
            settings
                .pointer(&format!("/rpc/{key}"))
                .and_then(Value::as_bool)
                .unwrap_or(default)
        };
        let client_id = settings
            .pointer("/rpc/clientId")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_RPC_CLIENT_ID)
            .to_string();
        Self {
            enabled: get_bool("enabled", false),
            client_id,
            show_game_name: get_bool("showGameName", true),
            show_elapsed: get_bool("showElapsed", true),
            show_buttons: get_bool("showButtons", true),
            show_icon: get_bool("showIcon", true),
            show_when_browsing: get_bool("showWhenBrowsing", true),
            show_studio: get_bool("showStudio", true),
        }
    }
}

fn truncate_chars(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        text.to_string()
    } else {
        text.chars().take(max).collect()
    }
}

/// Builds the Discord Rich Presence activity document from live Roblox state.
pub fn build_activity(
    cfg: &RpcConfig,
    activity: &crate::gamewatch::GameActivity,
    roblox_running: bool,
    studio_running: bool,
) -> Option<Value> {
    if activity.in_game {
        let game_name = activity
            .name
            .clone()
            .unwrap_or_else(|| "Roblox".to_string());
        let details_raw = activity
            .custom_details
            .clone()
            .or_else(|| {
                if cfg.show_game_name {
                    Some(game_name.clone())
                } else {
                    Some("Playing Roblox".to_string())
                }
            })
            .unwrap_or_else(|| "Playing Roblox".to_string());
        let state_raw = activity.custom_state.clone().or_else(|| {
            activity
                .creator
                .as_ref()
                .map(|c| format!("by {c}"))
        });
        let mut doc = json!({
            "details": truncate_chars(&details_raw, 128),
            "instance": false,
        });
        if let Some(state) = state_raw {
            doc["state"] = Value::String(truncate_chars(&state, 128));
        }
        if cfg.show_elapsed {
            if let Some(start) = activity.started_at {
                doc["timestamps"] = json!({ "start": start });
            }
        }
        let large_image = if cfg.show_icon {
            activity
                .icon_url
                .clone()
                .filter(|s| s.starts_with("http"))
                .unwrap_or_else(|| "roblox".to_string())
        } else {
            "roblox".to_string()
        };
        let mut assets = json!({
            "large_image": large_image,
            "large_text": truncate_chars(&game_name, 128),
        });
        if cfg.show_icon {
            assets["small_image"] = Value::String("roblox".to_string());
            assets["small_text"] = Value::String("Roblox".to_string());
        }
        doc["assets"] = assets;
        if cfg.show_buttons {
            if let Some(place_id) = activity.place_id {
                doc["buttons"] = json!([{
                    "label": "View on Roblox",
                    "url": format!("https://www.roblox.com/games/{place_id}")
                }]);
            }
        }
        Some(doc)
    } else if studio_running && cfg.show_studio {
        Some(json!({
            "details": "Roblox Studio",
            "state": "Building & scripting",
            "assets": { "large_image": "roblox", "large_text": "Roblox Studio" },
            "instance": false
        }))
    } else if roblox_running && cfg.show_when_browsing {
        Some(json!({
            "details": "Roblox",
            "state": "In the app",
            "assets": { "large_image": "roblox", "large_text": "Roblox" },
            "instance": false
        }))
    } else {
        None
    }
}

fn write_frame(file: &mut File, op: u32, payload: &Value) -> std::io::Result<()> {
    let body = serde_json::to_vec(payload).unwrap_or_else(|_| b"{}".to_vec());
    let mut frame = Vec::with_capacity(8 + body.len());
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&(body.len() as u32).to_le_bytes());
    frame.extend_from_slice(&body);
    file.write_all(&frame)?;
    file.flush()
}

fn read_frame(file: &mut File) -> std::io::Result<(u32, Value)> {
    let mut header = [0u8; 8];
    file.read_exact(&mut header)?;
    let op = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
    let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
    if len > 4 * 1024 * 1024 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "Discord RPC frame too large",
        ));
    }
    let mut body = vec![0u8; len];
    file.read_exact(&mut body)?;
    let value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    Ok((op, value))
}

/// Returns how many bytes can be read from the pipe without blocking.
#[cfg(windows)]
fn peek_available(file: &File) -> std::io::Result<u32> {
    use std::os::windows::io::AsRawHandle;
    #[link(name = "kernel32")]
    extern "system" {
        fn PeekNamedPipe(
            hnamedpipe: *mut core::ffi::c_void,
            lpbuffer: *mut core::ffi::c_void,
            nbuffersize: u32,
            lpbytesread: *mut u32,
            lptotalbytesavail: *mut u32,
            lpbytesleftthismessage: *mut u32,
        ) -> i32;
    }
    let mut available = 0u32;
    let ok = unsafe {
        PeekNamedPipe(
            file.as_raw_handle() as *mut core::ffi::c_void,
            core::ptr::null_mut(),
            0,
            core::ptr::null_mut(),
            &mut available,
            core::ptr::null_mut(),
        )
    };
    if ok == 0 {
        Err(std::io::Error::last_os_error())
    } else {
        Ok(available)
    }
}

struct RpcConnection {
    writer: Option<File>,
    alive: Arc<AtomicBool>,
    reader: Option<JoinHandle<()>>,
    client_id: String,
}

impl RpcConnection {
    fn connect(client_id: &str) -> Result<Self, String> {
        let mut pipe: Option<File> = None;
        for i in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{i}");
            if let Ok(file) = OpenOptions::new().read(true).write(true).open(&path) {
                pipe = Some(file);
                break;
            }
        }
        let mut writer = pipe.ok_or_else(|| "Discord is not running".to_string())?;
        write_frame(
            &mut writer,
            0,
            &json!({ "v": 1, "client_id": client_id }),
        )
        .map_err(|e| format!("Discord handshake failed: {e}"))?;

        let (op, payload) = read_frame(&mut writer).map_err(|e| format!("Discord handshake failed: {e}"))?;
        if op == 2 {
            return Err("Discord rejected the RPC connection".to_string());
        }
        if payload.get("evt").and_then(Value::as_str) == Some("ERROR") {
            let message = payload
                .pointer("/data/message")
                .and_then(Value::as_str)
                .unwrap_or("Discord RPC error");
            return Err(message.to_string());
        }

        let alive = Arc::new(AtomicBool::new(true));
        let alive_reader = alive.clone();
        let mut reader_file = writer
            .try_clone()
            .map_err(|e| format!("Discord pipe clone failed: {e}"))?;
        let mut pong_writer = writer
            .try_clone()
            .map_err(|e| format!("Discord pipe clone failed: {e}"))?;
        let reader = std::thread::Builder::new()
            .name("larpblox-rpc-reader".into())
            .spawn(move || {
                loop {
                    if !alive_reader.load(Ordering::SeqCst) {
                        break;
                    }
                    // Peek first so the reader thread can notice shutdown and so
                    // the pipe can be torn down without leaking a blocked thread.
                    match peek_available(&reader_file) {
                        Ok(0) => {
                            std::thread::sleep(Duration::from_millis(50));
                            continue;
                        }
                        Ok(_) => {}
                        Err(_) => break,
                    }
                    match read_frame(&mut reader_file) {
                        Ok((op, payload)) => {
                            if op == 3 {
                                let _ = write_frame(&mut pong_writer, 4, &payload);
                            } else if op == 2 {
                                break;
                            }
                        }
                        Err(_) => break,
                    }
                }
                alive_reader.store(false, Ordering::SeqCst);
            })
            .map_err(|e| format!("Discord reader thread failed: {e}"))?;

        Ok(Self {
            writer: Some(writer),
            alive,
            reader: Some(reader),
            client_id: client_id.to_string(),
        })
    }

    fn alive(&self) -> bool {
        self.alive.load(Ordering::SeqCst)
    }

    fn send_activity(&mut self, activity: &Option<Value>, nonce: u64) -> Result<(), String> {
        if !self.alive() {
            return Err("Discord RPC connection lost".to_string());
        }
        let Some(writer) = self.writer.as_mut() else {
            return Err("Discord RPC connection closed".to_string());
        };
        let activity_value = activity.clone().unwrap_or(Value::Null);
        let payload = json!({
            "cmd": "SET_ACTIVITY",
            "args": {
                "pid": process::id(),
                "activity": activity_value
            },
            "nonce": nonce.to_string()
        });
        write_frame(writer, 1, &payload).map_err(|e| format!("Discord RPC write failed: {e}"))
    }

    fn clear_and_close(&mut self) {
        if self.alive() {
            let _ = self.send_activity(&None, now_millis());
        }
        self.writer.take();
        self.alive.store(false, Ordering::SeqCst);
        if let Some(handle) = self.reader.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for RpcConnection {
    fn drop(&mut self) {
        self.writer.take();
        self.alive.store(false, Ordering::SeqCst);
    }
}

fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn start_worker(app: AppHandle, watch: Arc<WatchState>, state: Arc<RpcState>) {
    std::thread::Builder::new()
        .name("larpblox-rpc".into())
        .spawn(move || {
            let mut conn: Option<RpcConnection> = None;
            let mut last_signature = String::new();
            let mut last_sent = Instant::now() - Duration::from_secs(120);
            let mut last_status = String::new();
            let mut connect_failures: u32 = 0;
            let mut last_connect_attempt: Option<Instant> = None;

            loop {
                let settings = crate::read_settings_json(&app);
                let cfg = RpcConfig::from_settings(&settings);
                let activity_state = watch.activity();
                let process = watch.process();

                let mut status = RpcStatus {
                    enabled: cfg.enabled,
                    connected: conn.as_ref().map(|c| c.alive()).unwrap_or(false),
                    client_id: cfg.client_id.clone(),
                    activity: None,
                    error: None,
                    // Stamped only when something actually changed so the polling loop
                    // does not emit an identical status event every second.
                    updated_at: 0,
                };

                if !cfg.enabled {
                    if let Some(mut c) = conn.take() {
                        c.clear_and_close();
                    }
                    last_signature.clear();
                    connect_failures = 0;
                    last_connect_attempt = None;
                } else {
                    let desired = build_activity(
                        &cfg,
                        &activity_state,
                        process.roblox_running,
                        process.studio_running,
                    );
                    status.activity = desired.clone();

                    let needs_connect = match &conn {
                        Some(c) if c.alive() && c.client_id == cfg.client_id => false,
                        _ => true,
                    };
                    if needs_connect {
                        if let Some(mut old) = conn.take() {
                            old.clear_and_close();
                        }
                        let can_attempt = last_connect_attempt
                            .map(|t| t.elapsed() >= Duration::from_secs(4).saturating_mul(connect_failures.min(3).max(1)))
                            .unwrap_or(true);
                        if can_attempt {
                            last_connect_attempt = Some(Instant::now());
                            match RpcConnection::connect(&cfg.client_id) {
                                Ok(connection) => {
                                    connect_failures = 0;
                                    conn = Some(connection);
                                    last_signature.clear();
                                }
                                Err(error) => {
                                    connect_failures = connect_failures.saturating_add(1);
                                    status.error = Some(error);
                                }
                            }
                        }
                    }

                    if let Some(connection) = conn.as_mut() {
                        if connection.alive() {
                            let signature = serde_json::to_string(&desired).unwrap_or_default();
                            let should_send =
                                signature != last_signature || last_sent.elapsed() > Duration::from_secs(20);
                            if should_send {
                                match connection.send_activity(&desired, now_millis()) {
                                    Ok(()) => {
                                        last_signature = signature;
                                        last_sent = Instant::now();
                                    }
                                    Err(error) => {
                                        status.error = Some(error);
                                        if let Some(mut broken) = conn.take() {
                                            broken.clear_and_close();
                                        }
                                        last_signature.clear();
                                    }
                                }
                            }
                        }
                    }
                    status.connected = conn.as_ref().map(|c| c.alive()).unwrap_or(false);
                    if status.connected {
                        status.error = None;
                    } else if status.error.is_none() {
                        status.error = Some("Waiting for Discord".to_string());
                    }
                }

                let base_json = serde_json::to_string(&status).unwrap_or_default();
                if base_json != last_status {
                    status.updated_at = now_secs();
                    eprintln!(
                        "[rpc] connected={} client_id={} has_activity={} error={:?}",
                        status.connected,
                        status.client_id,
                        status.activity.is_some(),
                        status.error
                    );
                    last_status = base_json;
                    if let Ok(mut guard) = state.status.lock() {
                        *guard = status.clone();
                    }
                    let _ = app.emit("rpc://status", &status);
                }
                std::thread::sleep(Duration::from_millis(900));
            }
        })
        .ok();
}

#[tauri::command]
pub fn get_rpc_status(state: tauri::State<'_, Arc<RpcState>>) -> RpcStatus {
    state.status.lock().map(|s| s.clone()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gamewatch::GameActivity;

    fn cfg() -> RpcConfig {
        RpcConfig {
            enabled: true,
            client_id: DEFAULT_RPC_CLIENT_ID.into(),
            show_game_name: true,
            show_elapsed: true,
            show_buttons: true,
            show_icon: true,
            show_when_browsing: true,
            show_studio: true,
        }
    }

    #[test]
    fn builds_in_game_activity_with_custom_status() {
        let activity = GameActivity {
            in_game: true,
            place_id: Some(123),
            name: Some("Adopt Me".into()),
            creator: Some("Uplift Games".into()),
            icon_url: Some("https://example.com/icon.png".into()),
            started_at: Some(1700000000),
            ..Default::default()
        };
        let doc = build_activity(&cfg(), &activity, true, false).unwrap();
        assert_eq!(doc["details"], "Adopt Me");
        assert_eq!(doc["state"], "by Uplift Games");
        assert_eq!(doc["timestamps"]["start"], 1700000000);
        assert_eq!(doc["assets"]["large_image"], "https://example.com/icon.png");
        assert_eq!(doc["buttons"][0]["label"], "View on Roblox");
    }

    #[test]
    fn builds_none_when_idle() {
        let activity = GameActivity::default();
        assert!(build_activity(&cfg(), &activity, false, false).is_none());
        let browsing = build_activity(&cfg(), &activity, true, false).unwrap();
        assert_eq!(browsing["details"], "Roblox");
    }

    #[test]
    fn builds_studio_presence_when_studio_is_open() {
        let activity = GameActivity::default();
        let doc = build_activity(&cfg(), &activity, false, true).unwrap();
        assert_eq!(doc["details"], "Roblox Studio");
        assert_eq!(doc["state"], "Building & scripting");
    }

    #[test]
    fn studio_presence_can_be_disabled() {
        let mut config = cfg();
        config.show_studio = false;
        let activity = GameActivity::default();
        assert!(build_activity(&config, &activity, false, true).is_none());
    }

    #[test]
    fn truncates_custom_text() {
        let mut activity = GameActivity::default();
        activity.in_game = true;
        activity.name = Some("X".repeat(200));
        let doc = build_activity(&cfg(), &activity, true, false).unwrap();
        assert_eq!(doc["details"].as_str().unwrap().chars().count(), 128);
    }
}
