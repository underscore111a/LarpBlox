mod accounts;
mod db;
mod fps;
mod gamewatch;
mod lyrics;
mod media;
mod mods;
mod roblox;
mod rpc;
mod system;

use fps::FpsState;
use gamewatch::WatchState;
use rpc::RpcState;
use roblox::RobloxState;
use serde::Serialize;
use serde_json::Value;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::db::DbState;
use crate::media::MediaState;

const DEFAULT_TOGGLE_OVERLAY_SHORTCUT: &str = "Ctrl+Shift+L";
const DEFAULT_TOGGLE_FPS_SHORTCUT: &str = "Ctrl+Shift+F";

#[derive(Default)]
struct RuntimeState {
    last_shortcuts: Mutex<Option<(String, String)>>,
    last_startup: Mutex<Option<bool>>,
    hud_bounds_restored: Mutex<bool>,
}

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct ShortcutResult {
    ok: bool,
    message: String,
}

#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct ShortcutStatuses {
    toggle_overlay: ShortcutResult,
    toggle_fps_hud: ShortcutResult,
}

pub(crate) fn read_settings_json(app: &AppHandle) -> Value {
    let Some(state) = app.try_state::<DbState>() else {
        return serde_json::json!({});
    };
    let Ok(conn) = state.conn.lock() else {
        return serde_json::json!({});
    };
    db::get_setting(&conn, "app_settings")
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}

fn write_settings_json(app: &AppHandle, settings: &Value) -> Result<(), String> {
    let state = app.try_state::<DbState>().ok_or("Database state unavailable")?;
    let conn = state
        .conn
        .lock()
        .map_err(|e| format!("Database lock error: {e}"))?;
    let raw = serde_json::to_string(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    db::set_setting(&conn, "app_settings", &raw)
}

fn shortcut_strings(settings: &Value) -> (String, String) {
    let overlay = settings
        .pointer("/shortcuts/toggleOverlay")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_TOGGLE_OVERLAY_SHORTCUT)
        .to_string();
    let fps = settings
        .pointer("/shortcuts/toggleFpsHud")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_TOGGLE_FPS_SHORTCUT)
        .to_string();
    (overlay, fps)
}

fn apply_shortcuts(app: &AppHandle, overlay: &str, fps: &str) {
    let shortcuts = app.global_shortcut();
    let _ = shortcuts.unregister_all();
    let mut statuses = ShortcutStatuses::default();

    match overlay.parse::<Shortcut>() {
        Ok(sc) => match shortcuts.register(sc) {
            Ok(()) => {
                statuses.toggle_overlay = ShortcutResult {
                    ok: true,
                    message: String::new(),
                };
            }
            Err(error) => {
                let message = format!("Could not register '{overlay}': {error}");
                eprintln!("{message}");
                statuses.toggle_overlay = ShortcutResult {
                    ok: false,
                    message,
                };
            }
        },
        Err(error) => {
            let message = format!("Invalid shortcut '{overlay}': {error}");
            eprintln!("{message}");
            statuses.toggle_overlay = ShortcutResult {
                ok: false,
                message,
            };
        }
    }

    match fps.parse::<Shortcut>() {
        Ok(sc) => match shortcuts.register(sc) {
            Ok(()) => {
                statuses.toggle_fps_hud = ShortcutResult {
                    ok: true,
                    message: String::new(),
                };
            }
            Err(error) => {
                let message = format!("Could not register '{fps}': {error}");
                eprintln!("{message}");
                statuses.toggle_fps_hud = ShortcutResult {
                    ok: false,
                    message,
                };
            }
        },
        Err(error) => {
            let message = format!("Invalid shortcut '{fps}': {error}");
            eprintln!("{message}");
            statuses.toggle_fps_hud = ShortcutResult {
                ok: false,
                message,
            };
        }
    }

    let _ = app.emit("shortcut://status", statuses);
}

/// Applies the saved Lyrics HUD bounds at most once per process.
/// Repositioning the window fires Moved/Resized events that re-enter
/// `save_hud_bounds`, so the DB lock is released before any window call and this
/// guard keeps later Show/Hide/Save actions from yanking the window around.
fn restore_hud_bounds_once(app: &AppHandle) {
    if let Some(runtime) = app.try_state::<RuntimeState>() {
        if let Ok(mut restored) = runtime.hud_bounds_restored.lock() {
            if *restored {
                return;
            }
            *restored = true;
        }
    }
    let Some(state) = app.try_state::<DbState>() else {
        return;
    };
    let raw = match state.conn.lock() {
        Ok(conn) => db::get_setting(&conn, "hud_bounds").ok().flatten(),
        Err(_) => None,
    };
    let Some(raw) = raw else {
        return;
    };
    let Ok(bounds) = serde_json::from_str::<Value>(&raw) else {
        return;
    };
    let Some(win) = app.get_webview_window("lyrics-hud") else {
        return;
    };
    if let (Some(x), Some(y)) = (
        bounds.get("x").and_then(Value::as_i64),
        bounds.get("y").and_then(Value::as_i64),
    ) {
        let _ = win.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
    }
    if let (Some(w), Some(h)) = (
        bounds.get("width").and_then(Value::as_u64),
        bounds.get("height").and_then(Value::as_u64),
    ) {
        let _ = win.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
    }
}

fn save_hud_bounds(app: &AppHandle) {
    let Some(win) = app.get_webview_window("lyrics-hud") else {
        return;
    };
    // Never overwrite saved bounds from the hidden window during startup placement.
    if !win.is_visible().unwrap_or(false) {
        return;
    }
    let Ok(pos) = win.outer_position() else {
        return;
    };
    let Ok(size) = win.outer_size() else {
        return;
    };
    let bounds = serde_json::json!({
        "x": pos.x,
        "y": pos.y,
        "width": size.width,
        "height": size.height
    });
    if let Some(state) = app.try_state::<DbState>() {
        // try_lock: this can be invoked re-entrantly from a window proc while another
        // thread is saving settings. Never block the UI thread on the DB mutex.
        if let Ok(conn) = state.conn.try_lock() {
            if let Ok(raw) = serde_json::to_string(&bounds) {
                let _ = db::set_setting(&conn, "hud_bounds", &raw);
            }
        }
    }
}

fn reconcile_lyrics_hud(app: &AppHandle, visible: bool) {
    let Some(win) = app.get_webview_window("lyrics-hud") else {
        return;
    };
    if visible {
        let _ = win.set_always_on_top(true);
        let _ = win.set_ignore_cursor_events(false);
        if let Err(error) = win.show() {
            eprintln!("Failed to show Lyrics HUD: {error}");
        }
    } else {
        let _ = win.hide();
    }
}

fn reconcile_fps_hud(app: &AppHandle, enabled: bool) {
    let Some(win) = app.get_webview_window("fps-hud") else {
        return;
    };
    // The FPS worker shows the HUD once it has found and attached to the Roblox window.
    // Here we only ensure it never lingers on the desktop when disabled or when Roblox
    // is not running.
    let roblox_running = app
        .try_state::<Arc<WatchState>>()
        .map(|watch| watch.process().roblox_running)
        .unwrap_or(false);
    if enabled && roblox_running {
        let _ = win.set_always_on_top(true);
        let _ = win.set_ignore_cursor_events(true);
    } else {
        let _ = win.hide();
    }
}

fn set_overlay_visible_setting(app: &AppHandle, visible: bool) -> Result<(), String> {
    let mut settings = read_settings_json(app);
    let Some(root) = settings.as_object_mut() else {
        return Err("Invalid settings object".to_string());
    };
    let overlay = root
        .entry("overlay")
        .or_insert_with(|| serde_json::json!({}));
    if let Some(obj) = overlay.as_object_mut() {
        obj.insert("visible".to_string(), Value::Bool(visible));
    }
    write_settings_json(app, &settings)?;
    reconcile_lyrics_hud(app, visible);
    let _ = app.emit("settings://changed", ());
    Ok(())
}

fn set_fps_hud_enabled_setting(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let mut settings = read_settings_json(app);
    let Some(root) = settings.as_object_mut() else {
        return Err("Invalid settings object".to_string());
    };
    let hud = root
        .entry("hud")
        .or_insert_with(|| serde_json::json!({}));
    if let Some(obj) = hud.as_object_mut() {
        obj.insert("enabled".to_string(), Value::Bool(enabled));
    }
    write_settings_json(app, &settings)?;
    reconcile_fps_hud(app, enabled);
    let _ = app.emit("settings://changed", ());
    Ok(())
}

fn show_lyrics_hud(app: &AppHandle) -> Result<(), String> {
    set_overlay_visible_setting(app, true)
}

fn hide_lyrics_hud(app: &AppHandle) -> Result<(), String> {
    set_overlay_visible_setting(app, false)
}

fn toggle_lyrics_hud(app: &AppHandle) -> Result<(), String> {
    let visible = app
        .get_webview_window("lyrics-hud")
        .map(|w| w.is_visible().unwrap_or(false))
        .unwrap_or(false);
    set_overlay_visible_setting(app, !visible)
}

fn toggle_fps_hud(app: &AppHandle) -> Result<(), String> {
    let visible = app
        .get_webview_window("fps-hud")
        .map(|w| w.is_visible().unwrap_or(false))
        .unwrap_or(false);
    set_fps_hud_enabled_setting(app, !visible)
}

fn apply_settings_side_effects(app: &AppHandle, settings: &Value) {
    // 1. FastFlags: actually writes ClientAppSettings.json into every Roblox Player version.
    roblox::sync_flags(app, settings);

    // 2. HUD windows follow persisted settings.
    restore_hud_bounds_once(app);
    let lyrics_visible = settings
        .pointer("/overlay/visible")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    reconcile_lyrics_hud(app, lyrics_visible);
    let fps_visible = settings
        .pointer("/hud/enabled")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    reconcile_fps_hud(app, fps_visible);

    // 3. Launch on Windows startup (registry Run key).
    let want_startup = settings
        .pointer("/general/launchOnStartup")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if let Some(runtime) = app.try_state::<RuntimeState>() {
        if let Ok(mut guard) = runtime.last_startup.lock() {
            let changed = *guard != Some(want_startup);
            if changed {
                if let Err(error) = roblox::set_startup_enabled(want_startup) {
                    eprintln!("Startup setting failed: {error}");
                }
                *guard = Some(want_startup);
            }
        }
    }

    // 4. Global shortcuts only re-register when the configured keys change.
    let (overlay_sc, fps_sc) = shortcut_strings(settings);
    if let Some(runtime) = app.try_state::<RuntimeState>() {
        if let Ok(mut guard) = runtime.last_shortcuts.lock() {
            let current = (overlay_sc.clone(), fps_sc.clone());
            if *guard != Some(current.clone()) {
                *guard = Some(current);
                drop(guard);
                apply_shortcuts(app, &overlay_sc, &fps_sc);
            }
        } else {
            apply_shortcuts(app, &overlay_sc, &fps_sc);
        }
    }
}

// Async + retry: a webview can finish booting and call get_settings before the
// setup hook has managed the database state (observed on cold starts, which made
// the frontend fall back to defaults and show "SAVE ERROR"). Running off the main
// thread lets us wait for the state to appear without blocking setup.
#[tauri::command]
async fn get_settings(app: AppHandle) -> Result<Value, String> {
    for _ in 0..120 {
        if let Some(state) = app.try_state::<DbState>() {
            let result = {
                let conn = state.conn.lock().map_err(|e| {
                    let message = format!("Database lock error: {e}");
                    eprintln!("[get_settings] {message}");
                    message
                })?;
                db::get_setting(&conn, "app_settings").map_err(|e| {
                    eprintln!("[get_settings] {e}");
                    e
                })?
            };
            return match result {
                Some(raw) => serde_json::from_str(&raw).map_err(|e| {
                    let message = format!("Failed to parse settings: {e}");
                    eprintln!("[get_settings] {message}");
                    message
                }),
                None => Ok(serde_json::json!({})),
            };
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
    Err("Database state unavailable".to_string())
}

// These commands touch windows and the database. Keeping them async runs them off
// the UI thread so showing/hiding the HUD can never deadlock the WebView2 message loop.
#[tauri::command]
async fn save_settings(app: AppHandle, settings: Value) -> Result<(), String> {
    {
        let state = app
            .try_state::<DbState>()
            .ok_or("Database state unavailable")?;
        let conn = state
            .conn
            .lock()
            .map_err(|e| format!("Database lock error: {e}"))?;
        let raw = serde_json::to_string(&settings)
            .map_err(|e| format!("Failed to serialize settings: {e}"))?;
        db::set_setting(&conn, "app_settings", &raw)?;
    }
    apply_settings_side_effects(&app, &settings);
    let _ = app.emit("settings://changed", ());
    Ok(())
}

#[tauri::command]
async fn show_lyrics_hud_command(app: AppHandle) -> Result<(), String> {
    show_lyrics_hud(&app)
}

#[tauri::command]
async fn hide_lyrics_hud_command(app: AppHandle) -> Result<(), String> {
    hide_lyrics_hud(&app)
}

#[tauri::command]
async fn toggle_lyrics_hud_command(app: AppHandle) -> Result<(), String> {
    toggle_lyrics_hud(&app)
}

#[tauri::command]
async fn toggle_fps_hud_command(app: AppHandle) -> Result<(), String> {
    toggle_fps_hud(&app)
}

#[tauri::command]
fn get_system_info() -> system::SystemInfo {
    system::collect_system_info()
}

#[tauri::command]
fn detect_roblox() -> system::RobloxInstallInfo {
    system::detect_roblox_install()
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Ensures a single Larpblox process. A second launch restores and focuses the
/// existing main window instead of spawning duplicate background workers, HUDs
/// and FastFlag writers.
#[cfg(windows)]
fn acquire_single_instance() -> bool {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Threading::{
        CreateMutexW, OpenMutexW, SYNCHRONIZATION_ACCESS_RIGHTS,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowW, SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
    };

    let name = HSTRING::from("Local\\Larpblox.SingleInstance.Mutex");
    const SYNCHRONIZE: SYNCHRONIZATION_ACCESS_RIGHTS = SYNCHRONIZATION_ACCESS_RIGHTS(0x0010_0000);
    if unsafe { OpenMutexW(SYNCHRONIZE, false, &name) }.is_ok() {
        if let Ok(hwnd) = unsafe { FindWindowW(None, &HSTRING::from("Larpblox")) } {
            if hwnd != HWND(std::ptr::null_mut()) {
                unsafe {
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                    let _ = ShowWindow(hwnd, SW_SHOW);
                    let _ = SetForegroundWindow(hwnd);
                }
            }
        }
        return false;
    }
    // Held for the lifetime of the process; Windows releases it on exit.
    match unsafe { CreateMutexW(None, false, &name) } {
        Ok(handle) => {
            // windows-rs HANDLE values are Copy wrappers and are not closed on drop,
            // so the mutex stays alive until the process exits.
            let _ = handle;
            true
        }
        Err(_) => true,
    }
}

#[cfg(not(windows))]
fn acquire_single_instance() -> bool {
    true
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if !acquire_single_instance() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let settings = read_settings_json(app);
                    let (overlay_sc, fps_sc) = shortcut_strings(&settings);
                    let matches = |configured: &str| {
                        configured
                            .parse::<Shortcut>()
                            .map(|sc| sc.id() == shortcut.id())
                            .unwrap_or(false)
                    };
                    if matches(&overlay_sc) {
                        let _ = toggle_lyrics_hud(app);
                    } else if matches(&fps_sc) {
                        let _ = toggle_fps_hud(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle().clone();
            let state = db::init(&handle)?;
            {
                let conn = state
                    .conn
                    .lock()
                    .map_err(|e| format!("Database lock error: {e}"))?;
                let _ = db::finalize_stale_sessions(&conn);
            }
            app.manage(state);
            app.manage(RuntimeState::default());
            app.manage(RobloxState::default());

            let media_state = Arc::new(MediaState::new());
            app.manage(media_state.clone());
            media::windows_smtc::start_worker(handle.clone(), media_state)?;

            let watch_state = Arc::new(WatchState::default());
            app.manage(watch_state.clone());
            gamewatch::start_worker(handle.clone(), watch_state.clone())?;

            let rpc_state = Arc::new(RpcState::default());
            app.manage(rpc_state.clone());
            rpc::start_worker(handle.clone(), watch_state.clone(), rpc_state);

            let fps_state = Arc::new(FpsState::default());
            app.manage(fps_state.clone());
            fps::start_worker(handle.clone(), watch_state.clone(), fps_state);

            // Initial sync: apply FastFlags, restore HUD visibility, shortcuts, startup entry.
            let settings = read_settings_json(&handle);
            apply_settings_side_effects(&handle, &settings);
            Ok(())
        })
        .on_window_event(|window, event| {
            match window.label() {
                "lyrics-hud" => match event {
                    tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                        save_hud_bounds(&window.app_handle());
                    }
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = set_overlay_visible_setting(&window.app_handle(), false);
                    }
                    _ => {}
                },
                "fps-hud" => {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = set_fps_hud_enabled_setting(&window.app_handle(), false);
                    }
                }
                "main" => {
                    if let tauri::WindowEvent::Destroyed = event {
                        window.app_handle().exit(0);
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            show_lyrics_hud_command,
            hide_lyrics_hud_command,
            toggle_lyrics_hud_command,
            toggle_fps_hud_command,
            get_system_info,
            detect_roblox,
            get_app_version,
            media::get_media_sessions,
            media::media_control,
            media::get_media_history,
            media::clear_media_history,
            lyrics::get_lyrics,
            lyrics::clear_lyrics_cache,
            roblox::get_roblox_versions,
            roblox::get_flag_status,
            roblox::get_flag_verification,
            roblox::apply_flags_now,
            roblox::read_applied_flags,
            roblox::get_roblox_deployment,
            roblox::fetch_servers,
            roblox::launch_roblox,
            roblox::apply_roblox_priority,
            roblox::get_roblox_memory,
            roblox::trim_roblox_memory,
            roblox::scan_bootstrapper_flags,
            accounts::validate_roblox_account,
            accounts::fetch_roblox_friends,
            accounts::fetch_place_info,
            accounts::launch_roblox_as,
            mods::get_roblox_mods,
            mods::install_roblox_mod,
            mods::restore_roblox_mod,
            mods::restore_all_roblox_mods,
            mods::get_roblox_settings,
            mods::save_roblox_setting,
            mods::get_protocol_handlers,
            mods::get_updates_blocked,
            mods::set_updates_blocked,
            mods::fetch_channel_deployment,
            mods::run_diagnostics,
            roblox::launch_studio,
            roblox::kill_roblox,
            roblox::open_folder,
            roblox::clear_roblox_logs,
            gamewatch::get_game_activity,
            gamewatch::get_process_status,
            gamewatch::get_game_history,
            gamewatch::clear_game_history,
            gamewatch::get_game_stats,
            rpc::get_rpc_status,
            fps::get_fps_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Larpblox");
}
