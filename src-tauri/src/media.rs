use serde::Serialize;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, mpsc};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use crate::db::{self, DbState};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSessionInfo {
    pub id: String,
    pub source_app_id: String,
    pub source: String,
    pub source_kind: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub artwork: Option<String>,
    pub playback_status: String,
    pub position_ms: Option<i64>,
    pub duration_ms: Option<i64>,
    pub is_system_current: bool,
    pub can_play: bool,
    pub can_pause: bool,
    pub can_previous: bool,
    pub can_next: bool,
    pub metadata_available: bool,
    pub position_available: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSnapshot {
    pub sessions: Vec<MediaSessionInfo>,
    pub active_session_id: Option<String>,
    pub updated_at: u64,
    pub error: Option<String>,
}

impl Default for MediaSnapshot {
    fn default() -> Self {
        Self {
            sessions: Vec::new(),
            active_session_id: None,
            updated_at: 0,
            error: None,
        }
    }
}

#[derive(Clone, Copy)]
pub enum MediaAction {
    TogglePlayPause,
    Next,
    Previous,
}

pub struct ControlRequest {
    pub session_id: String,
    pub action: MediaAction,
    pub reply: mpsc::SyncSender<bool>,
}

pub struct MediaState {
    pub snapshot: Arc<Mutex<MediaSnapshot>>,
    pub control_tx: Mutex<Option<mpsc::SyncSender<ControlRequest>>>,
}

impl MediaState {
    pub fn new() -> Self {
        Self {
            snapshot: Arc::new(Mutex::new(MediaSnapshot::default())),
            control_tx: Mutex::new(None),
        }
    }

    pub fn current(&self) -> MediaSnapshot {
        self.snapshot
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default()
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Derive an honest source label strictly from the Windows App User Model ID.
/// Browser sessions are reported as the browser; YouTube/Spotify tabs expose
/// their metadata through GSMTC when the browser publishes it.
fn classify_source(aumid: &str) -> (String, String) {
    let lower = aumid.to_lowercase();
    let label = if lower.contains("spotify") {
        return ("Spotify".into(), "spotify".into());
    } else if lower.contains("youtube") {
        return ("YouTube".into(), "youtube".into());
    } else if lower.contains("soundcloud") {
        return ("SoundCloud".into(), "soundcloud".into());
    } else if lower.contains("msedge") || lower.contains("microsoft.edge") || lower.contains("edge.exe") {
        return ("Microsoft Edge".into(), "edge".into());
    } else if lower.contains("chrome") {
        return ("Google Chrome".into(), "chrome".into());
    } else if lower.contains("firefox") {
        return ("Mozilla Firefox".into(), "firefox".into());
    } else if lower.contains("brave") {
        return ("Brave".into(), "browser".into());
    } else if lower.contains("opera") {
        return ("Opera".into(), "browser".into());
    } else if lower.contains("vlc") {
        return ("VLC media player".into(), "other".into());
    } else if lower.contains("itunes") || lower.contains("applemusic") {
        return ("Apple Music".into(), "other".into());
    } else if lower.contains("twitch") {
        return ("Twitch".into(), "twitch".into());
    } else {
        let cleaned = aumid
            .split(['\\', '/'])
            .last()
            .unwrap_or(aumid)
            .trim()
            .trim_end_matches(".exe");
        if cleaned.is_empty() {
            "Windows media app".to_string()
        } else {
            cleaned.to_string()
        }
    };
    (label, "other".into())
}

#[cfg(windows)]
pub mod windows_smtc {
    use super::*;
    use windows::Foundation::{TypedEventHandler, TimeSpan};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{
        DataReader, IRandomAccessStreamReference, IRandomAccessStreamWithContentType,
    };
    use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
    use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize, RoUninitialize};
    use windows::core::Result as WinResult;
    use windows_future::{AsyncOperationCompletedHandler, AsyncStatus, IAsyncOperation};

    const MANAGER_TIMEOUT: Duration = Duration::from_secs(5);
    const PROPS_TIMEOUT: Duration = Duration::from_secs(3);
    const CONTROL_TIMEOUT: Duration = Duration::from_secs(3);
    const ARTWORK_TIMEOUT: Duration = Duration::from_secs(2);
    const MAX_ARTWORK_BYTES: u64 = 4 * 1024 * 1024;
    const POLL_INTERVAL: Duration = Duration::from_millis(700);

    pub(super) struct WinRtGuard {
        initialized: bool,
    }

    impl WinRtGuard {
        pub(super) fn init_mta() -> Result<Self, String> {
            // SAFETY: WinRT MTA apartment initialization balanced on Drop.
            match unsafe { RoInitialize(RO_INIT_MULTITHREADED) } {
                Ok(()) => Ok(Self { initialized: true }),
                Err(e) if e.code() == RPC_E_CHANGED_MODE => Ok(Self { initialized: false }),
                Err(e) => Err(format!("RoInitialize(MTA) failed: {e}")),
            }
        }
    }

    impl Drop for WinRtGuard {
        fn drop(&mut self) {
            if self.initialized {
                // SAFETY: Balances the successful RoInitialize on this thread.
                unsafe { RoUninitialize() };
            }
        }
    }

    pub(super) fn await_op<T: windows::core::RuntimeType + 'static>(
        op: IAsyncOperation<T>,
        timeout: Duration,
        label: &str,
    ) -> Result<T, String> {
        if op.Status().map_err(|e| format!("{label} status: {e}"))? != AsyncStatus::Started {
            return op
                .GetResults()
                .map_err(|e| format!("{label} results: {e}"));
        }
        let (tx, rx) = mpsc::sync_channel::<()>(1);
        let handler = AsyncOperationCompletedHandler::new(move |_, _| {
            let _ = tx.try_send(());
            Ok(())
        });
        op.SetCompleted(&handler)
            .map_err(|e| format!("{label} SetCompleted: {e}"))?;
        match rx.recv_timeout(timeout) {
            Ok(()) => op
                .GetResults()
                .map_err(|e| format!("{label} results: {e}")),
            Err(_) => {
                let _ = op.Cancel();
                Err(format!("{label} timed out"))
            }
        }
    }

    fn read_text(result: WinResult<windows::core::HSTRING>) -> Option<String> {
        result
            .ok()
            .map(|s| s.to_string_lossy().trim().to_string())
            .filter(|s| !s.is_empty())
    }

    fn read_artwork(
        reference: &IRandomAccessStreamReference,
        cache: &mut HashMap<String, (Option<String>, Instant)>,
        key: &str,
    ) -> Option<String> {
        if let Some((cached, at)) = cache.get(key) {
            if at.elapsed() < Duration::from_secs(600) {
                return cached.clone();
            }
        }

        let result = (|| -> Option<String> {
            let open = reference.OpenReadAsync().ok()?;
            let stream: IRandomAccessStreamWithContentType =
                await_op(open, ARTWORK_TIMEOUT, "artwork open").ok()?;
            let size = stream.Size().ok()?;
            if size == 0 || size > MAX_ARTWORK_BYTES {
                return None;
            }
            let content_type = read_text(stream.ContentType())
                .unwrap_or_else(|| "image/jpeg".to_string());
            let input = stream.GetInputStreamAt(0).ok()?;
            let reader = DataReader::CreateDataReader(&input).ok()?;
            let len = size as u32;
            let load = reader.LoadAsync(len).ok()?;
            let loaded = await_op(load, ARTWORK_TIMEOUT, "artwork read").ok()? as usize;
            if loaded == 0 {
                return None;
            }
            let mut bytes = vec![0u8; loaded];
            reader.ReadBytes(&mut bytes).ok()?;
            let _ = reader.DetachStream();
            let encoded = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes);
            Some(format!("data:{content_type};base64,{encoded}"))
        })();

        cache.insert(key.to_string(), (result.clone(), Instant::now()));
        result
    }

    /// Reads the track timeline and returns `(position_ms, duration_ms)`.
    ///
    /// Media apps like Spotify only refresh their GSMTC `Position` every few seconds
    /// (observed ~4.5s apart). Reporting that raw value made the lyrics HUD sit on one
    /// line and then jump forward, appearing to skip lines. We therefore extrapolate
    /// from `LastUpdatedTime` while the session is playing so the position advances
    /// continuously between app updates.
    pub(super) fn timeline_ms(
        session: &GlobalSystemMediaTransportControlsSession,
    ) -> (Option<i64>, Option<i64>) {
        const UNIX_EPOCH_TICKS_1601: i64 = 116_444_736_000_000_000;
        let Ok(tl) = session.GetTimelineProperties() else {
            return (None, None);
        };
        let (Ok(start), Ok(end), Ok(pos)) = (tl.StartTime(), tl.EndTime(), tl.Position()) else {
            return (None, None);
        };
        let to_ms = |t: TimeSpan| t.Duration / 10_000;
        let start_ms = to_ms(start);
        let end_ms = to_ms(end);
        let span = end_ms - start_ms;
        if span <= 0 {
            return (None, None);
        }
        let mut position = to_ms(pos) - start_ms;

        let playing = matches!(
            session.GetPlaybackInfo().ok().and_then(|i| i.PlaybackStatus().ok()),
            Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                | Some(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Changing)
        );
        if playing {
            if let Ok(updated) = tl.LastUpdatedTime() {
                let updated_ms =
                    updated.UniversalTime.saturating_sub(UNIX_EPOCH_TICKS_1601) / 10_000;
                let now = now_ms() as i64;
                let elapsed = now - updated_ms;
                // Ignore wildly stale or future timestamps; extrapolate at most 12s.
                if (0..=12_000).contains(&elapsed) {
                    position += elapsed;
                }
            }
        }
        let position = position.clamp(0, span);
        (Some(position), Some(span))
    }

    pub(super) fn playback_status(
        session: &GlobalSystemMediaTransportControlsSession,
    ) -> (String, bool, bool, bool, bool) {
        let info = match session.GetPlaybackInfo() {
            Ok(i) => i,
            Err(_) => return ("unknown".into(), false, false, false, false),
        };
        let status = match info.PlaybackStatus() {
            Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            | Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Changing) => "playing",
            Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused) => "paused",
            Ok(GlobalSystemMediaTransportControlsSessionPlaybackStatus::Stopped) => "stopped",
            _ => "unknown",
        };
        let controls = info.Controls().ok();
        let flag = |f: fn(&windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackControls) -> WinResult<bool>| {
            controls.as_ref().and_then(|c| f(c).ok()).unwrap_or(false)
        };
        (
            status.into(),
            flag(|c| c.IsPlayEnabled()),
            flag(|c| c.IsPauseEnabled()),
            flag(|c| c.IsPreviousEnabled()),
            flag(|c| c.IsNextEnabled()),
        )
    }

    fn snapshot_equal(a: &MediaSnapshot, b: &MediaSnapshot) -> bool {
        a.active_session_id == b.active_session_id
            && a.error == b.error
            && a.sessions.len() == b.sessions.len()
            && a.sessions.iter().zip(b.sessions.iter()).all(|(x, y)| {
                x.id == y.id
                    && x.source_app_id == y.source_app_id
                    && x.title == y.title
                    && x.artist == y.artist
                    && x.album == y.album
                    && x.artwork == y.artwork
                    && x.playback_status == y.playback_status
                    && x.position_ms == y.position_ms
                    && x.duration_ms == y.duration_ms
                    && x.is_system_current == y.is_system_current
                    && x.can_play == y.can_play
                    && x.can_pause == y.can_pause
                    && x.can_previous == y.can_previous
                    && x.can_next == y.can_next
            })
    }

    struct TrackedTokens {
        session: GlobalSystemMediaTransportControlsSession,
        media: Option<i64>,
        playback: Option<i64>,
        timeline: Option<i64>,
    }

    impl Drop for TrackedTokens {
        fn drop(&mut self) {
            if let Some(token) = self.media.take() {
                let _ = self.session.RemoveMediaPropertiesChanged(token);
            }
            if let Some(token) = self.playback.take() {
                let _ = self.session.RemovePlaybackInfoChanged(token);
            }
            if let Some(token) = self.timeline.take() {
                let _ = self.session.RemoveTimelinePropertiesChanged(token);
            }
        }
    }

    pub fn start_worker(app: AppHandle, state: Arc<MediaState>) -> Result<(), String> {
        std::thread::Builder::new()
            .name("larpblox-gsmtc".into())
            .spawn(move || {
                if let Err(error) = run_worker(&app, &state) {
                    let mut snap = state.current();
                    snap.error = Some(error.clone());
                    *state.snapshot.lock().unwrap() = snap.clone();
                    let _ = app.emit("media://snapshot", snap);
                }
            })
            .map_err(|e| format!("Failed to spawn media worker: {e}"))?;
        Ok(())
    }

    fn run_worker(app: &AppHandle, state: &Arc<MediaState>) -> Result<(), String> {
        let _guard = WinRtGuard::init_mta()?;
        let manager = await_op(
            GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .map_err(|e| format!("SMTC RequestAsync: {e}"))?,
            MANAGER_TIMEOUT,
            "SMTC manager",
        )
        .map_err(|e| format!("GlobalSystemMediaTransportControls unavailable: {e}"))?;

        let (event_tx, event_rx) = mpsc::channel::<()>();
        let tx_manager = event_tx.clone();
        let _sessions_token = manager
            .SessionsChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx_manager.send(());
                Ok(())
            }))
            .ok();
        let tx_current = event_tx.clone();
        let _current_token = manager
            .CurrentSessionChanged(&TypedEventHandler::new(move |_, _| {
                let _ = tx_current.send(());
                Ok(())
            }))
            .ok();

        let (control_tx, control_rx) = mpsc::sync_channel::<ControlRequest>(16);
        *state.control_tx.lock().unwrap() = Some(control_tx);

        let mut tokens: HashMap<String, TrackedTokens> = HashMap::new();
        let mut artwork_cache: HashMap<String, (Option<String>, Instant)> = HashMap::new();
        let mut last_track_key: Option<String> = None;
        let mut history_candidate: Option<(String, Instant)> = None;
        let event_tx_worker = event_tx.clone();

        loop {
            match event_rx.recv_timeout(POLL_INTERVAL) {
                Ok(()) => {
                    while let Ok(()) = event_rx.try_recv() {}
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }

            while let Ok(request) = control_rx.try_recv() {
                let ok = handle_control(&manager, &tokens, &request);
                let _ = request.reply.try_send(ok);
            }

            let snapshot = build_snapshot(&manager, &mut tokens, &mut artwork_cache, &event_tx_worker);
            if !snapshot_equal(&state.current(), &snapshot) {
                *state.snapshot.lock().unwrap() = snapshot.clone();
                let _ = app.emit("media://snapshot", snapshot.clone());
            }
            update_history_candidate(app, &snapshot, &mut history_candidate, &mut last_track_key);
        }
        Ok(())
    }

    /// Record a track only after it remains the active track for 2 seconds.
    /// This prevents duplicate history entries when Windows rapidly switches focus between tabs.
    fn update_history_candidate(
        app: &AppHandle,
        snapshot: &MediaSnapshot,
        candidate: &mut Option<(String, Instant)>,
        last_key: &mut Option<String>,
    ) {
        let session = snapshot
            .sessions
            .iter()
            .find(|s| Some(s.id.as_str()) == snapshot.active_session_id.as_deref());
        let (Some(session), Some(title), Some(artist)) = (
            session,
            session.and_then(|s| s.title.as_deref()),
            session.and_then(|s| s.artist.as_deref()),
        ) else {
            *candidate = None;
            *last_key = None;
            return;
        };
        let key = format!(
            "{}|{}|{}|{}",
            session.source_kind,
            title.to_lowercase(),
            artist.to_lowercase(),
            session.album.as_deref().unwrap_or("").to_lowercase()
        );
        if last_key.as_deref() == Some(&key) {
            *candidate = None;
            return;
        }
        let since = match candidate.as_ref() {
            Some((existing, at)) if existing == &key => *at,
            _ => {
                *candidate = Some((key, Instant::now()));
                return;
            }
        };
        if since.elapsed() < Duration::from_secs(2) {
            return;
        }
        *last_key = Some(key);
        *candidate = None;

        let Some(db_state) = app.try_state::<DbState>() else {
            return;
        };
        let Ok(conn) = db_state.conn.lock() else {
            return;
        };
        let record = db::get_setting(&conn, "app_settings")
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|v| v.get("music").and_then(|m| m.get("showHistory")).and_then(|h| h.as_bool()))
            .unwrap_or(true);
        if record {
            let _ = db::record_media_history(
                &conn,
                title,
                artist,
                session.album.as_deref(),
                &session.source,
            );
            let _ = app.emit("history://changed", ());
        }
    }

    fn sync_tokens(
        tokens: &mut HashMap<String, TrackedTokens>,
        entries: &[(String, GlobalSystemMediaTransportControlsSession)],
        event_tx: &mpsc::Sender<()>,
    ) {
        tokens.retain(|id, _| entries.iter().any(|(eid, _)| eid == id));
        for (id, session) in entries {
            if tokens.contains_key(id) {
                continue;
            }
            let tx_media = event_tx.clone();
            let media = session
                .MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                    let _ = tx_media.send(());
                    Ok(())
                }))
                .ok();
            let tx_playback = event_tx.clone();
            let playback = session
                .PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                    let _ = tx_playback.send(());
                    Ok(())
                }))
                .ok();
            let tx_timeline = event_tx.clone();
            let timeline = session
                .TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                    let _ = tx_timeline.send(());
                    Ok(())
                }))
                .ok();
            tokens.insert(
                id.clone(),
                TrackedTokens {
                    session: session.clone(),
                    media,
                    playback,
                    timeline,
                },
            );
        }
    }

    fn build_snapshot(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
        tokens: &mut HashMap<String, TrackedTokens>,
        artwork_cache: &mut HashMap<String, (Option<String>, Instant)>,
        event_tx: &mpsc::Sender<()>,
    ) -> MediaSnapshot {
        let current = manager.GetCurrentSession().ok();
        let current_aumid = current
            .as_ref()
            .and_then(|s| s.SourceAppUserModelId().ok())
            .map(|s| s.to_string_lossy().to_lowercase());

        let mut entries: Vec<(String, GlobalSystemMediaTransportControlsSession)> = Vec::new();
        let mut ordinals: HashMap<String, usize> = HashMap::new();
        if let Ok(list) = manager.GetSessions() {
            let count = list.Size().unwrap_or(0);
            for i in 0..count {
                let Ok(session) = list.GetAt(i) else { continue };
                let aumid = session
                    .SourceAppUserModelId()
                    .map(|s| s.to_string_lossy())
                    .unwrap_or_default();
                let key = aumid.to_lowercase();
                let ordinal = *ordinals.get(&key).unwrap_or(&0);
                ordinals.insert(key.clone(), ordinal + 1);
                let id = if ordinal == 0 {
                    key.clone()
                } else {
                    format!("{key}#{ordinal}")
                };
                entries.push((id, session));
            }
        }
        sync_tokens(tokens, &entries, event_tx);

        let mut sessions = Vec::with_capacity(entries.len());
        let mut best_active: Option<String> = None;
        let mut best_rank = -1i32;

        for (id, session) in entries {
            let aumid = session
                .SourceAppUserModelId()
                .map(|s| s.to_string_lossy())
                .unwrap_or_default();
            let (source, source_kind) = classify_source(&aumid);
            let props = session
                .TryGetMediaPropertiesAsync()
                .ok()
                .and_then(|op| await_op(op, PROPS_TIMEOUT, "media properties").ok());

            let title = props.as_ref().and_then(|p| read_text(p.Title()));
            let artist = props.as_ref().and_then(|p| read_text(p.Artist()));
            let album = props.as_ref().and_then(|p| read_text(p.AlbumTitle()));

            let artwork_key = format!("{aumid}|{}|{}|{}", title.as_deref().unwrap_or(""), artist.as_deref().unwrap_or(""), album.as_deref().unwrap_or(""));
            let artwork = props
                .as_ref()
                .and_then(|p| p.Thumbnail().ok())
                .and_then(|thumb| read_artwork(&thumb, artwork_cache, &artwork_key));

            let metadata_available = title.is_some();
            let (playback_status, can_play, can_pause, can_previous, can_next) =
                playback_status(&session);
            let (position_ms, duration_ms) = timeline_ms(&session);
            let is_system_current = current_aumid
                .as_deref()
                .is_some_and(|cur| cur == &aumid.to_lowercase());

            let rank = (if is_system_current { 4 } else { 0 })
                + (if playback_status == "playing" { 3 } else { 0 })
                + (if title.is_some() { 2 } else { 0 });
            if rank > best_rank && title.is_some() {
                best_rank = rank;
                best_active = Some(id.clone());
            }

            sessions.push(MediaSessionInfo {
                id,
                source_app_id: aumid,
                source,
                source_kind,
                title,
                artist,
                album,
                artwork,
                playback_status,
                position_ms,
                duration_ms,
                is_system_current,
                can_play,
                can_pause,
                can_previous,
                can_next,
                position_available: position_ms.is_some() && duration_ms.is_some(),
                metadata_available,
            });
        }

        MediaSnapshot {
            sessions,
            active_session_id: best_active,
            updated_at: now_ms(),
            error: None,
        }
    }

    fn handle_control(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
        tokens: &HashMap<String, TrackedTokens>,
        request: &ControlRequest,
    ) -> bool {
        let session = tokens
            .get(&request.session_id)
            .map(|t| t.session.clone())
            .or_else(|| manager.GetCurrentSession().ok());
        let Some(session) = session else {
            return false;
        };
        let op = match request.action {
            MediaAction::TogglePlayPause => session.TryTogglePlayPauseAsync(),
            MediaAction::Next => session.TrySkipNextAsync(),
            MediaAction::Previous => session.TrySkipPreviousAsync(),
        };
        match op {
            Ok(async_op) => await_op(async_op, CONTROL_TIMEOUT, "media control").unwrap_or(false),
            Err(_) => false,
        }
    }
}

#[cfg(not(windows))]
pub mod windows_smtc {
    use super::*;

    pub fn start_worker(_app: AppHandle, _state: Arc<MediaState>) -> Result<(), String> {
        Err("GSMTC is only available on Windows".into())
    }
}

#[tauri::command]
pub fn get_media_sessions(state: tauri::State<'_, Arc<MediaState>>) -> MediaSnapshot {
    state.current()
}

#[tauri::command]
pub fn media_control(
    state: tauri::State<'_, Arc<MediaState>>,
    session_id: String,
    action: String,
) -> Result<bool, String> {
    let media_action = match action.as_str() {
        "toggle" | "togglePlayPause" | "playPause" => MediaAction::TogglePlayPause,
        "next" => MediaAction::Next,
        "previous" | "prev" => MediaAction::Previous,
        other => return Err(format!("Unsupported media action: {other}")),
    };
    let tx = state
        .control_tx
        .lock()
        .map_err(|e| format!("Media worker unavailable: {e}"))?
        .clone()
        .ok_or_else(|| "Media worker is not running".to_string())?;
    let (reply_tx, reply_rx) = mpsc::sync_channel::<bool>(1);
    tx.send(ControlRequest {
        session_id,
        action: media_action,
        reply: reply_tx,
    })
    .map_err(|e| format!("Failed to send media command: {e}"))?;
    reply_rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|e| format!("Media command timed out: {e}"))
}

#[tauri::command]
pub fn get_media_history(
    state: tauri::State<'_, DbState>,
    limit: Option<u32>,
) -> Result<Vec<db::MediaHistoryEntry>, String> {
    let conn = state.conn.lock().map_err(|e| format!("Database lock error: {e}"))?;
    db::get_media_history(&conn, limit.unwrap_or(50).min(200))
}

#[tauri::command]
pub fn clear_media_history(state: tauri::State<'_, DbState>) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| format!("Database lock error: {e}"))?;
    db::clear_media_history(&conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_known_sources() {
        assert_eq!(classify_source("Spotify.exe"), ("Spotify".into(), "spotify".into()));
        assert_eq!(
            classify_source("Chrome.Example"),
            ("Google Chrome".into(), "chrome".into())
        );
        assert_eq!(
            classify_source("msedge.exe"),
            ("Microsoft Edge".into(), "edge".into())
        );
        let (label, kind) = classify_source("C:\\Apps\\MyPlayer.exe");
        assert_eq!(label, "MyPlayer");
        assert_eq!(kind, "other");
    }

    /// Live diagnostic: run with `cargo test -- --ignored --nocapture` while a Windows app is playing audio.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn live_smtc_probe() {
        use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;

        let _guard = windows_smtc::WinRtGuard::init_mta().unwrap();
        let op = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().unwrap();
        let manager = windows_smtc::await_op(op, std::time::Duration::from_secs(5), "manager").unwrap();
        let sessions = manager.GetSessions().unwrap();
        println!("GSMTC sessions: {}", sessions.Size().unwrap());
        for i in 0..sessions.Size().unwrap() {
            let s = sessions.GetAt(i).unwrap();
            let aumid = s.SourceAppUserModelId().unwrap().to_string_lossy();
            let props = s.TryGetMediaPropertiesAsync().unwrap().join().ok();
            let title = props.as_ref().and_then(|p| p.Title().ok()).map(|h| h.to_string_lossy());
            let artist = props.as_ref().and_then(|p| p.Artist().ok()).map(|h| h.to_string_lossy());
            let (pos, dur) = windows_smtc::timeline_ms(&s);
            let (status, ..) = windows_smtc::playback_status(&s);
            println!("  [{aumid}] status={status} title={title:?} artist={artist:?} pos={pos:?} dur={dur:?}");
        }
    }

    /// Live diagnostic: prints GSMTC timeline position and LastUpdatedTime over time
    /// to see how lazily media apps refresh their reported position.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn live_timeline_probe() {
        use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;
        let _guard = windows_smtc::WinRtGuard::init_mta().unwrap();
        let op = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().unwrap();
        let manager = windows_smtc::await_op(op, std::time::Duration::from_secs(5), "manager").unwrap();
        for i in 0..8 {
            let sessions = manager.GetSessions().unwrap();
            for j in 0..sessions.Size().unwrap() {
                let s = sessions.GetAt(j).unwrap();
                let aumid = s.SourceAppUserModelId().unwrap().to_string_lossy();
                if let Ok(tl) = s.GetTimelineProperties() {
                    let pos = tl.Position().map(|t| t.Duration / 10_000).unwrap_or(-1);
                    let start = tl.StartTime().map(|t| t.Duration / 10_000).unwrap_or(-1);
                    let end = tl.EndTime().map(|t| t.Duration / 10_000).unwrap_or(-1);
                    let updated = tl.LastUpdatedTime().ok().map(|t| {
                        // FILETIME-like 100ns ticks since 1601
                        let d = t.UniversalTime;
                        // convert to unix ms
                        (d - 11644473600_000_000_0) / 10_000
                    });
                    let now_ms = now_ms() as i64;
                    println!(
                        "t{i} [{aumid}] pos={pos} start={start} end={end} lastUpdatedAgeMs={:?}",
                        updated.map(|u| now_ms - u)
                    );
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(600));
        }
    }
}
