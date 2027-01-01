use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use sysinfo::{ProcessesToUpdate, System};
use tauri::{AppHandle, Emitter, Manager};

use crate::db::{self, DbState};
use crate::roblox::{logs_dir, now_secs};

const USER_AGENT: &str = "Larpblox/0.3.0 (Windows)";
const TAIL_BYTES: u64 = 8 * 1024 * 1024;

#[derive(Clone, Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GameActivity {
    pub in_game: bool,
    pub place_id: Option<i64>,
    pub universe_id: Option<i64>,
    pub job_id: Option<String>,
    pub server_ip: Option<String>,
    pub started_at: Option<i64>,
    pub name: Option<String>,
    pub creator: Option<String>,
    pub verified: bool,
    pub icon_url: Option<String>,
    pub playing: Option<u64>,
    pub custom_details: Option<String>,
    pub custom_state: Option<String>,
    pub updated_at: i64,
}

#[derive(Clone, Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProcessStatus {
    pub roblox_running: bool,
    pub studio_running: bool,
    pub pids: Vec<u32>,
    pub updated_at: i64,
}

#[derive(Default)]
pub struct WatchState {
    pub activity: Mutex<GameActivity>,
    pub process: Mutex<ProcessStatus>,
}

impl WatchState {
    pub fn activity(&self) -> GameActivity {
        self.activity.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn process(&self) -> ProcessStatus {
        self.process.lock().map(|p| p.clone()).unwrap_or_default()
    }
}

pub fn roblox_pids() -> Vec<u32> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let mut pids: Vec<u32> = sys
        .processes()
        .iter()
        .filter(|(_, process)| {
            let name = process.name().to_string_lossy().to_ascii_lowercase();
            name.contains("robloxplayerbeta") && !name.contains("crashhandler")
        })
        .map(|(pid, _)| pid.as_u32())
        .collect();
    pids.sort_unstable();
    pids
}

#[derive(Debug, PartialEq, Clone)]
pub enum LogEvent {
    Join {
        place_id: i64,
        job_id: String,
        server_ip: String,
    },
    Universe {
        place_id: i64,
        universe_id: i64,
    },
    Leave,
    CustomRpc {
        details: Option<String>,
        state: Option<String>,
    },
}

fn digits_after(text: &str, marker: &str) -> Option<i64> {
    let idx = text.find(marker)? + marker.len();
    let digits: String = text[idx..]
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    if digits.is_empty() {
        None
    } else {
        digits.parse::<i64>().ok()
    }
}

pub fn parse_line(line: &str) -> Option<LogEvent> {
    if let Some(idx) = line.find("! Joining game '") {
        let rest = &line[idx + "! Joining game '".len()..];
        let end = rest.find('\'')?;
        let job_id = rest[..end].to_string();
        let after = &rest[end + 1..];
        let place_idx = after.find(" place ")? + " place ".len();
        let place_digits: String = after[place_idx..]
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect();
        let place_id = place_digits.parse::<i64>().ok()?;
        let ip_idx = after.find(" at ").map(|i| i + 4);
        let server_ip = ip_idx
            .map(|i| {
                after[i..]
                    .chars()
                    .take_while(|c| !c.is_whitespace())
                    .collect::<String>()
            })
            .unwrap_or_default();
        return Some(LogEvent::Join {
            place_id,
            job_id,
            server_ip,
        });
    }

    if line.contains("game_join_loadtime") || (line.contains("placeid:") && line.contains("universeid:")) {
        if let (Some(place_id), Some(universe_id)) = (
            digits_after(line, "placeid:"),
            digits_after(line, "universeid:"),
        ) {
            return Some(LogEvent::Universe {
                place_id,
                universe_id,
            });
        }
    }

    if line.contains("Client:Disconnect") || line.contains("shutDown: (stage:") {
        return Some(LogEvent::Leave);
    }

    if let Some(idx) = line.find("[BloxstrapRPC]") {
        let payload = line[idx + "[BloxstrapRPC]".len()..].trim();
        if let Ok(value) = serde_json::from_str::<Value>(payload) {
            if value.get("command").and_then(Value::as_str) == Some("SetRichPresence") {
                if let Some(data) = value.get("data").and_then(Value::as_object) {
                    let read_opt = |key: &str| -> Option<String> {
                        data.get(key).and_then(Value::as_str).map(|s| {
                            if s.trim().is_empty() {
                                String::new()
                            } else if s.chars().count() > 128 {
                                s.chars().take(128).collect()
                            } else {
                                s.to_string()
                            }
                        })
                    };
                    let details = read_opt("details");
                    let state = read_opt("state");
                    if details.is_some() || state.is_some() {
                        return Some(LogEvent::CustomRpc { details, state });
                    }
                }
            }
        }
    }
    None
}

fn newest_player_log() -> Option<PathBuf> {
    let dir = logs_dir()?;
    let entries = fs::read_dir(dir).ok()?;
    let mut best: Option<(u64, SystemTime, PathBuf)> = None;
    for entry in entries.flatten() {
        let path = entry.path();
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.contains("_Player_")
            || file_name.contains("CrashHandler")
            || !file_name.ends_with(".log")
        {
            continue;
        }
        let modified = entry
            .metadata()
            .and_then(|m| m.modified())
            .unwrap_or(UNIX_EPOCH);
        let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let better = match &best {
            Some((best_len, best_time, _)) => {
                (modified, len) > (*best_time, *best_len)
                    || modified == *best_time && len > *best_len
            }
            None => true,
        };
        if better {
            best = Some((len, modified, path));
        }
    }
    best.map(|(_, _, path)| path)
}

#[derive(Default)]
struct LogTail {
    path: Option<PathBuf>,
    offset: u64,
    partial: String,
    initialized: bool,
}

impl LogTail {
    /// Reads new complete lines from the newest Roblox log and returns only the lines
    /// that parse into game events. On first attach it scans the tail of the file to
    /// recover the current game (if the app was opened mid-session).
    fn poll(&mut self) -> Vec<(LogEvent, bool)> {
        let Some(path) = newest_player_log() else {
            return Vec::new();
        };
        let len = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        let path_changed = self.path.as_ref() != Some(&path);
        let mut events: Vec<(LogEvent, bool)> = Vec::new();

        if path_changed || len < self.offset {
            self.path = Some(path.clone());
            self.partial.clear();
            let start = len.saturating_sub(TAIL_BYTES);
            if start > 0 {
                // Start at the next newline so we don't parse a half line.
                if let Ok(mut f) = File::open(&path) {
                    let _ = f.seek(SeekFrom::Start(start));
                    let mut first = [0u8; 1];
                    let mut skipped = 0u64;
                    while let Ok(1) = f.read(&mut first) {
                        if first[0] == b'\n' {
                            break;
                        }
                        skipped += 1;
                        if skipped > 8192 {
                            break;
                        }
                    }
                    self.offset = start + skipped + 1;
                }
            } else {
                self.offset = 0;
            }
            let initial = !self.initialized;
            self.initialized = true;
            let text = self.read_from_offset(&path, len);
            for line in text.lines() {
                if let Some(event) = parse_line(line) {
                    events.push((event, initial));
                }
            }
        } else if len > self.offset {
            let text = self.read_from_offset(&path, len);
            for line in text.lines() {
                if let Some(event) = parse_line(line) {
                    events.push((event, false));
                }
            }
        }
        events
    }

    fn read_from_offset(&mut self, path: &PathBuf, len: u64) -> String {
        let Ok(mut file) = File::open(path) else {
            return String::new();
        };
        if file.seek(SeekFrom::Start(self.offset)).is_err() {
            return String::new();
        }
        let mut buf = Vec::new();
        if file.read_to_end(&mut buf).is_err() {
            return String::new();
        }
        self.offset = len;
        let mut text = std::mem::take(&mut self.partial);
        text.push_str(&String::from_utf8_lossy(&buf));
        // Keep the trailing unterminated line for the next poll.
        if let Some(last_newline) = text.rfind('\n') {
            self.partial = text[last_newline + 1..].to_string();
            text.truncate(last_newline);
        } else {
            self.partial = text;
            text = String::new();
        }
        text
    }
}

#[derive(Clone, Default)]
struct GameMeta {
    universe_id: Option<i64>,
    name: Option<String>,
    creator: Option<String>,
    verified: bool,
    icon_url: Option<String>,
    playing: Option<u64>,
}

fn http_json(url: &str) -> Option<Value> {
    let response = ureq::get(url)
        .set("User-Agent", USER_AGENT)
        .timeout(Duration::from_secs(6))
        .call()
        .ok()?;
    response.into_json::<Value>().ok()
}

fn fetch_game_meta(place_id: i64, universe_hint: Option<i64>) -> GameMeta {
    let mut meta = GameMeta::default();
    let universe_id = match universe_hint {
        Some(id) => Some(id),
        None => http_json(&format!(
            "https://apis.roblox.com/universes/v1/places/{place_id}/universe"
        ))
        .and_then(|v| v.get("universeId").and_then(Value::as_i64)),
    };
    meta.universe_id = universe_id;
    let Some(universe_id) = universe_id else {
        return meta;
    };
    if let Some(games) = http_json(&format!(
        "https://games.roblox.com/v1/games?universeIds={universe_id}"
    )) {
        if let Some(first) = games.get("data").and_then(Value::as_array).and_then(|a| a.first()) {
            meta.name = first.get("name").and_then(Value::as_str).map(str::to_string);
            meta.playing = first.get("playing").and_then(Value::as_u64);
            if let Some(creator) = first.get("creator").and_then(Value::as_object) {
                meta.creator = creator.get("name").and_then(Value::as_str).map(str::to_string);
                meta.verified = creator
                    .get("hasVerifiedBadge")
                    .and_then(Value::as_bool)
                    .unwrap_or(false);
            }
        }
    }
    if let Some(thumbs) = http_json(&format!(
        "https://thumbnails.roblox.com/v1/games/icons?universeIds={universe_id}&returnPolicy=PlaceHolder&size=512x512&format=Png&isCircular=false"
    )) {
        if let Some(first) = thumbs.get("data").and_then(Value::as_array).and_then(|a| a.first()) {
            meta.icon_url = first
                .get("imageUrl")
                .and_then(Value::as_str)
                .map(str::to_string);
        }
    }
    meta
}

struct Worker {
    app: AppHandle,
    state: Arc<WatchState>,
    activity: GameActivity,
    session_row: Option<i64>,
    log: LogTail,
    meta_cache: HashMap<i64, GameMeta>,
    last_activity_json: String,
    last_process_json: String,
}

impl Worker {
    fn emit_activity_if_changed(&mut self) {
        let json = serde_json::to_string(&self.activity).unwrap_or_default();
        if json != self.last_activity_json {
            self.last_activity_json = json;
            if let Ok(mut guard) = self.state.activity.lock() {
                *guard = self.activity.clone();
            }
            let _ = self.app.emit("roblox://activity", &self.activity);
        }
    }

    fn finish_current_session(&mut self) {
        if let Some(row_id) = self.session_row.take() {
            let now = now_secs();
            let started = self.activity.started_at.unwrap_or(now);
            let app = self.app.clone();
            if let Some(db) = app.try_state::<DbState>() {
                if let Ok(conn) = db.conn.lock() {
                    let _ = db::finish_game_session(&conn, row_id, now, now - started);
                }
            }
            let _ = self.app.emit("history://changed", ());
        }
    }

    fn reset_activity(&mut self) {
        self.activity = GameActivity {
            updated_at: now_secs(),
            ..Default::default()
        };
    }

    fn leave_game(&mut self) {
        if self.activity.in_game {
            self.finish_current_session();
            self.reset_activity();
            self.emit_activity_if_changed();
        }
    }

    fn join_game(&mut self, place_id: i64, job_id: String, server_ip: String) {
        if self.activity.in_game {
            self.finish_current_session();
        }
        let cached = self.meta_cache.get(&place_id).cloned();
        let meta = match cached {
            Some(meta) => meta,
            None => {
                let meta = fetch_game_meta(place_id, None);
                if meta.universe_id.is_some() {
                    self.meta_cache.insert(place_id, meta.clone());
                }
                meta
            }
        };
        let now = now_secs();
        let row = {
            let app = self.app.clone();
            let mut inserted = None;
            if let Some(db) = app.try_state::<DbState>() {
                if let Ok(conn) = db.conn.lock() {
                    inserted = db::start_game_session(
                        &conn,
                        Some(place_id),
                        meta.universe_id,
                        meta.name.as_deref(),
                        meta.creator.as_deref(),
                        meta.icon_url.as_deref(),
                        now,
                    )
                    .ok();
                }
            }
            inserted
        };
        self.session_row = row;
        self.activity = GameActivity {
            in_game: true,
            place_id: Some(place_id),
            universe_id: meta.universe_id,
            job_id: Some(job_id),
            server_ip: Some(server_ip),
            started_at: Some(now),
            name: meta.name.clone(),
            creator: meta.creator.clone(),
            verified: meta.verified,
            icon_url: meta.icon_url.clone(),
            playing: meta.playing,
            custom_details: None,
            custom_state: None,
            updated_at: now,
        };
        let _ = self.app.emit("history://changed", ());
        self.emit_activity_if_changed();
    }

    fn update_universe(&mut self, place_id: i64, universe_id: i64) {
        if !self.activity.in_game || self.activity.place_id != Some(place_id) {
            return;
        }
        if self.activity.universe_id == Some(universe_id) {
            return;
        }
        let cached = self.meta_cache.get(&place_id).cloned();
        let meta = match cached {
            Some(meta) if meta.universe_id == Some(universe_id) => meta,
            _ => {
                let meta = fetch_game_meta(place_id, Some(universe_id));
                self.meta_cache.insert(place_id, meta.clone());
                meta
            }
        };
        self.activity.universe_id = Some(universe_id);
        if meta.name.is_some() {
            self.activity.name = meta.name.clone();
        }
        if meta.creator.is_some() {
            self.activity.creator = meta.creator.clone();
        }
        self.activity.verified = meta.verified;
        if meta.icon_url.is_some() {
            self.activity.icon_url = meta.icon_url.clone();
        }
        if meta.playing.is_some() {
            self.activity.playing = meta.playing;
        }
        self.activity.updated_at = now_secs();
        if let Some(row) = self.session_row {
            let app = self.app.clone();
            if let Some(db) = app.try_state::<DbState>() {
                if let Ok(conn) = db.conn.lock() {
                    let _ = db::update_game_session_meta(
                        &conn,
                        row,
                        Some(universe_id),
                        meta.name.as_deref(),
                        meta.creator.as_deref(),
                        meta.icon_url.as_deref(),
                    );
                }
            }
        }
        self.emit_activity_if_changed();
    }

    fn apply_custom_rpc(&mut self, details: Option<String>, state: Option<String>) {
        if !self.activity.in_game {
            return;
        }
        if let Some(d) = details {
            self.activity.custom_details = if d.is_empty() { None } else { Some(d) };
        }
        if let Some(s) = state {
            self.activity.custom_state = if s.is_empty() { None } else { Some(s) };
        }
        self.activity.updated_at = now_secs();
        self.emit_activity_if_changed();
    }

    fn poll_logs(&mut self) {
        let events = self.log.poll();
        if events.is_empty() {
            return;
        }
        if events.iter().all(|(_, initial)| *initial) {
            // Initial tail scan: recover the latest state without emitting fake leaves.
            let mut latest_join: Option<(i64, String, String)> = None;
            let mut latest_universe: Option<(i64, i64)> = None;
            let mut custom_details: Option<String> = None;
            let mut custom_state: Option<String> = None;
            for (event, _) in events {
                match event {
                    LogEvent::Join {
                        place_id,
                        job_id,
                        server_ip,
                    } => {
                        latest_join = Some((place_id, job_id, server_ip));
                        latest_universe = None;
                        custom_details = None;
                        custom_state = None;
                    }
                    LogEvent::Universe {
                        place_id,
                        universe_id,
                    } => {
                        if latest_join.as_ref().map(|j| j.0) == Some(place_id) {
                            latest_universe = Some((place_id, universe_id));
                        }
                    }
                    LogEvent::Leave => {
                        latest_join = None;
                        latest_universe = None;
                        custom_details = None;
                        custom_state = None;
                    }
                    LogEvent::CustomRpc { details, state } => {
                        if let Some(d) = details {
                            custom_details = if d.is_empty() { None } else { Some(d) };
                        }
                        if let Some(s) = state {
                            custom_state = if s.is_empty() { None } else { Some(s) };
                        }
                    }
                }
            }
            if let Some((place_id, job_id, server_ip)) = latest_join {
                self.join_game(place_id, job_id, server_ip);
                if let Some((place, universe)) = latest_universe {
                    self.update_universe(place, universe);
                }
                if custom_details.is_some() || custom_state.is_some() {
                    self.apply_custom_rpc(custom_details, custom_state);
                }
            }
            return;
        }
        for (event, initial) in events {
            if initial {
                // Historical line from the tail scan: only apply if we're not live yet.
                continue;
            }
            match event {
                LogEvent::Join {
                    place_id,
                    job_id,
                    server_ip,
                } => self.join_game(place_id, job_id, server_ip),
                LogEvent::Universe {
                    place_id,
                    universe_id,
                } => self.update_universe(place_id, universe_id),
                LogEvent::Leave => self.leave_game(),
                LogEvent::CustomRpc { details, state } => self.apply_custom_rpc(details, state),
            }
        }
    }
}

pub fn start_worker(app: AppHandle, state: Arc<WatchState>) -> Result<(), String> {
    std::thread::Builder::new()
        .name("larpblox-gamewatch".into())
        .spawn(move || {
            let mut sys = System::new();
            let mut worker = Worker {
                app: app.clone(),
                state: state.clone(),
                activity: GameActivity::default(),
                session_row: None,
                log: LogTail::default(),
                meta_cache: HashMap::new(),
                last_activity_json: String::new(),
                last_process_json: String::new(),
            };
            let mut last_pids: Vec<u32> = Vec::new();
            loop {
                sys.refresh_processes(ProcessesToUpdate::All, true);
                let mut pids: Vec<u32> = Vec::new();
                let mut studio = false;
                for (pid, process) in sys.processes() {
                    let name = process.name().to_string_lossy().to_ascii_lowercase();
                    if name.contains("robloxplayerbeta") && !name.contains("crashhandler") {
                        pids.push(pid.as_u32());
                    } else if name.contains("robloxstudiobeta") {
                        studio = true;
                    }
                }
                pids.sort_unstable();

                let process_status = ProcessStatus {
                    roblox_running: !pids.is_empty(),
                    studio_running: studio,
                    pids: pids.clone(),
                    updated_at: now_secs(),
                };
                let process_json = serde_json::to_string(&process_status).unwrap_or_default();
                if process_json != worker.last_process_json {
                    worker.last_process_json = process_json;
                    if let Ok(mut guard) = state.process.lock() {
                        *guard = process_status.clone();
                    }
                    let _ = app.emit("roblox://process", &process_status);
                }
                if pids != last_pids {
                    last_pids = pids.clone();
                }

                if pids.is_empty() {
                    worker.leave_game();
                } else {
                    worker.poll_logs();
                }
                std::thread::sleep(Duration::from_millis(700));
            }
        })
        .map_err(|e| format!("Failed to spawn game watcher: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn get_game_activity(state: tauri::State<'_, Arc<WatchState>>) -> GameActivity {
    state.activity()
}

#[tauri::command]
pub fn get_process_status(state: tauri::State<'_, Arc<WatchState>>) -> ProcessStatus {
    state.process()
}

#[tauri::command]
pub fn get_game_history(
    state: tauri::State<'_, DbState>,
    limit: Option<u32>,
) -> Result<Vec<db::GameSessionEntry>, String> {
    let conn = state.conn.lock().map_err(|e| format!("Database lock error: {e}"))?;
    db::get_game_history(&conn, limit.unwrap_or(100).min(500), now_secs())
}

#[tauri::command]
pub fn clear_game_history(state: tauri::State<'_, DbState>) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| format!("Database lock error: {e}"))?;
    db::clear_game_history(&conn)
}

#[tauri::command]
pub fn get_game_stats(state: tauri::State<'_, DbState>) -> Result<db::GameStats, String> {
    let conn = state.conn.lock().map_err(|e| format!("Database lock error: {e}"))?;
    db::get_game_stats(&conn, now_secs())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_join_line() {
        let line = "2026-12-31T17:40:54.059Z,3348.059570,9338,6 [FLog::Output] ! Joining game 'fdf143df-fd5a-464b-9c5c-87c862879cc7' place 11256291667 at 10.47.7.209";
        assert_eq!(
            parse_line(line),
            Some(LogEvent::Join {
                place_id: 11256291667,
                job_id: "fdf143df-fd5a-464b-9c5c-87c862879cc7".into(),
                server_ip: "10.47.7.209".into()
            })
        );
    }

    #[test]
    fn parses_universe_line() {
        let line = "2026-12-31T17:40:54.059Z,3348.059570,9338,6 [FLog::GameJoinLoadTime] Report game_join_loadtime: placeid:11256291667, join_time:1.11, universeid:4014061491, referral_page:Home";
        assert_eq!(
            parse_line(line),
            Some(LogEvent::Universe {
                place_id: 11256291667,
                universe_id: 4014061491
            })
        );
    }

    #[test]
    fn parses_disconnect_line() {
        let line = "2026-12-31T18:32:15.575Z,6429.575195,4c04,6,Info [DFLog::NetworkClient] Client:Disconnect";
        assert_eq!(parse_line(line), Some(LogEvent::Leave));
    }

    #[test]
    fn parses_bloxstrap_rpc_line() {
        let line = r#"2026-12-31T18:32:15.575Z,6429.575195,4c04,6 [FLog::Output] [BloxstrapRPC] {"command":"SetRichPresence","data":{"details":"Ranked Match","state":"Gold II"}}"#;
        assert_eq!(
            parse_line(line),
            Some(LogEvent::CustomRpc {
                details: Some("Ranked Match".into()),
                state: Some("Gold II".into())
            })
        );
    }
}
