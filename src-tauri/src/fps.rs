use serde::Serialize;
use serde_json::Value;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::gamewatch::WatchState;
use crate::roblox::now_secs;

#[derive(Default)]
pub struct FpsState {
    pub stats: Mutex<FpsStats>,
}

#[derive(Clone, Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FpsStats {
    pub fps: Option<f64>,
    pub frame_time_ms: Option<f64>,
    pub capturing: bool,
    pub roblox_running: bool,
    pub error: Option<String>,
    pub updated_at: i64,
    /// Roblox currently owns the foreground window.
    pub foreground: bool,
    /// The HUD overlay window is currently attached and visible over Roblox.
    pub attached: bool,
    /// "dxgi" (Desktop Duplication), "wgc" (fallback) or "none".
    pub source: String,
    /// Canonical keys currently held (KeyboardEvent.code names + MouseLeft/MouseRight/...).
    pub pressed_keys: Vec<String>,
    pub cps_left: u32,
    pub cps_right: u32,
}

#[derive(Clone, Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct HudInputEvent {
    pressed_keys: Vec<String>,
    cps_left: u32,
    cps_right: u32,
}

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq)]
struct Rect {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

impl Rect {
    fn right(self) -> i32 {
        self.x + self.w
    }
    fn bottom(self) -> i32 {
        self.y + self.h
    }
    fn valid(self) -> bool {
        self.w > 0 && self.h > 0
    }
    fn center(self) -> (i32, i32) {
        (self.x + self.w / 2, self.y + self.h / 2)
    }
    fn contains(self, x: i32, y: i32) -> bool {
        x >= self.x && x < self.right() && y >= self.y && y < self.bottom()
    }
    fn intersects(self, other: Rect) -> bool {
        self.x < other.right()
            && other.x < self.right()
            && self.y < other.bottom()
            && other.y < self.bottom()
    }
    fn intersection_area(self, other: Rect) -> i64 {
        let w = (self.right().min(other.right()) - self.x.max(other.x)).max(0) as i64;
        let h = (self.bottom().min(other.bottom()) - self.y.max(other.y)).max(0) as i64;
        w * h
    }
    fn inside(self, outer: Rect) -> bool {
        self.x >= outer.x
            && self.y >= outer.y
            && self.right() <= outer.right()
            && self.bottom() <= outer.bottom()
    }
}

impl From<Rect> for windows::Win32::Foundation::RECT {
    fn from(r: Rect) -> Self {
        Self {
            left: r.x,
            top: r.y,
            right: r.right(),
            bottom: r.bottom(),
        }
    }
}

impl From<windows::Win32::Foundation::RECT> for Rect {
    fn from(r: windows::Win32::Foundation::RECT) -> Self {
        Self {
            x: r.left,
            y: r.top,
            w: r.right - r.left,
            h: r.bottom - r.top,
        }
    }
}

#[derive(Clone, Copy, Default)]
struct CaptureTarget {
    active: bool,
    hwnd: isize,
    rect: Rect,
}

#[derive(Default)]
struct InputSnapshot {
    pressed: Vec<String>,
    cps_left: VecDeque<Instant>,
    cps_right: VecDeque<Instant>,
}

struct Shared {
    target: Mutex<CaptureTarget>,
    frames: Arc<Mutex<VecDeque<Instant>>>,
    input: Mutex<InputSnapshot>,
    source: Mutex<String>,
    error: Mutex<Option<String>>,
}

impl Shared {
    fn new() -> Self {
        Self {
            target: Mutex::new(CaptureTarget::default()),
            frames: Arc::new(Mutex::new(VecDeque::new())),
            input: Mutex::new(InputSnapshot::default()),
            source: Mutex::new("none".to_string()),
            error: Mutex::new(None),
        }
    }

    fn set_source(&self, value: &str) {
        if let Ok(mut s) = self.source.lock() {
            if s.as_str() != value {
                *s = value.to_string();
            }
        }
    }

    fn set_error(&self, value: Option<String>) {
        if let Ok(mut e) = self.error.lock() {
            if *e != value {
                if let Some(text) = &value {
                    if !text.is_empty() {
                        eprintln!("[hud] {text}");
                    }
                }
                *e = value;
            }
        }
    }
}

fn count_cps(queue: &VecDeque<Instant>, now: Instant) -> u32 {
    queue
        .iter()
        .filter(|t| now.duration_since(**t) <= Duration::from_secs(1))
        .count() as u32
}

fn compute_fps(frames: &Arc<Mutex<VecDeque<Instant>>>, now: Instant) -> (Option<f64>, Option<f64>) {
    let mut queue = match frames.lock() {
        Ok(guard) => guard,
        Err(_) => return (None, None),
    };
    while queue
        .front()
        .map(|t| now.duration_since(*t) > Duration::from_secs(2))
        .unwrap_or(false)
    {
        queue.pop_front();
    }
    let recent: Vec<Instant> = queue
        .iter()
        .copied()
        .filter(|t| now.duration_since(*t) <= Duration::from_secs(1))
        .collect();
    if recent.len() < 3 {
        return (None, None);
    }
    let span = recent
        .last()
        .unwrap()
        .duration_since(*recent.first().unwrap())
        .as_secs_f64();
    if span < 0.2 {
        return (None, None);
    }
    let fps = ((recent.len() - 1) as f64 / span * 10.0).round() / 10.0;
    if !fps.is_finite() || fps <= 0.0 {
        return (None, None);
    }
    (Some(fps), Some((1000.0 / fps * 100.0).round() / 100.0))
}

/// Keys polled with GetAsyncKeyState. Names match browser KeyboardEvent.code so the
/// frontend can bind actions directly to them.
const KEY_TABLE: &[(&str, i32)] = &[
    ("MouseLeft", 0x01),
    ("MouseRight", 0x02),
    ("MouseMiddle", 0x04),
    ("Mouse4", 0x05),
    ("Mouse5", 0x06),
    ("Backspace", 0x08),
    ("Tab", 0x09),
    ("Enter", 0x0D),
    ("ShiftLeft", 0xA0),
    ("ShiftRight", 0xA1),
    ("ControlLeft", 0xA2),
    ("ControlRight", 0xA3),
    ("AltLeft", 0xA4),
    ("AltRight", 0xA5),
    ("CapsLock", 0x14),
    ("Escape", 0x1B),
    ("Space", 0x20),
    ("PageUp", 0x21),
    ("PageDown", 0x22),
    ("End", 0x23),
    ("Home", 0x24),
    ("ArrowLeft", 0x25),
    ("ArrowUp", 0x26),
    ("ArrowRight", 0x27),
    ("ArrowDown", 0x28),
    ("Insert", 0x2D),
    ("Delete", 0x2E),
    ("PrintScreen", 0x2C),
    ("Pause", 0x13),
    ("NumLock", 0x90),
    ("ScrollLock", 0x91),
    ("ContextMenu", 0x5D),
    ("Semicolon", 0xBA),
    ("Equal", 0xBB),
    ("Comma", 0xBC),
    ("Minus", 0xBD),
    ("Period", 0xBE),
    ("Slash", 0xBF),
    ("Backquote", 0xC0),
    ("BracketLeft", 0xDB),
    ("Backslash", 0xDC),
    ("BracketRight", 0xDD),
    ("Quote", 0xDE),
    ("Digit0", 0x30),
    ("Digit1", 0x31),
    ("Digit2", 0x32),
    ("Digit3", 0x33),
    ("Digit4", 0x34),
    ("Digit5", 0x35),
    ("Digit6", 0x36),
    ("Digit7", 0x37),
    ("Digit8", 0x38),
    ("Digit9", 0x39),
    ("KeyA", 0x41),
    ("KeyB", 0x42),
    ("KeyC", 0x43),
    ("KeyD", 0x44),
    ("KeyE", 0x45),
    ("KeyF", 0x46),
    ("KeyG", 0x47),
    ("KeyH", 0x48),
    ("KeyI", 0x49),
    ("KeyJ", 0x4A),
    ("KeyK", 0x4B),
    ("KeyL", 0x4C),
    ("KeyM", 0x4D),
    ("KeyN", 0x4E),
    ("KeyO", 0x4F),
    ("KeyP", 0x50),
    ("KeyQ", 0x51),
    ("KeyR", 0x52),
    ("KeyS", 0x53),
    ("KeyT", 0x54),
    ("KeyU", 0x55),
    ("KeyV", 0x56),
    ("KeyW", 0x57),
    ("KeyX", 0x58),
    ("KeyY", 0x59),
    ("KeyZ", 0x5A),
    ("Numpad0", 0x60),
    ("Numpad1", 0x61),
    ("Numpad2", 0x62),
    ("Numpad3", 0x63),
    ("Numpad4", 0x64),
    ("Numpad5", 0x65),
    ("Numpad6", 0x66),
    ("Numpad7", 0x67),
    ("Numpad8", 0x68),
    ("Numpad9", 0x69),
    ("NumpadMultiply", 0x6A),
    ("NumpadAdd", 0x6B),
    ("NumpadSubtract", 0x6D),
    ("NumpadDecimal", 0x6E),
    ("NumpadDivide", 0x6F),
    ("F1", 0x70),
    ("F2", 0x71),
    ("F3", 0x72),
    ("F4", 0x73),
    ("F5", 0x74),
    ("F6", 0x75),
    ("F7", 0x76),
    ("F8", 0x77),
    ("F9", 0x78),
    ("F10", 0x79),
    ("F11", 0x7A),
    ("F12", 0x7B),
];

/// Exclusion zones (corner modules + centre reticle) so repaints of the overlay itself
/// are not mistaken for new Roblox frames by Desktop Duplication.
fn exclusion_boxes(target: Rect) -> [Rect; 5] {
    let ew = (target.w / 4).clamp(120, 380);
    let eh = (target.h / 3).clamp(120, 380);
    let cx = target.x + target.w / 2 - 60;
    let cy = target.y + target.h / 2 - 60;
    [
        Rect { x: target.x, y: target.y, w: ew, h: eh },
        Rect { x: target.right() - ew, y: target.y, w: ew, h: eh },
        Rect { x: target.x, y: target.bottom() - eh, w: ew, h: eh },
        Rect { x: target.right() - ew, y: target.bottom() - eh, w: ew, h: eh },
        Rect { x: cx, y: cy, w: 120, h: 120 },
    ]
}

fn in_exclusion(dirty: Rect, zones: &[Rect; 5]) -> bool {
    zones.iter().any(|z| dirty.inside(*z))
}

#[cfg(windows)]
mod win {
    use super::*;
    use windows::core::{factory, Interface};
    use windows::Foundation::{TypedEventHandler, TimeSpan};
    use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureItem, GraphicsCaptureSession};
    use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
    use windows::Graphics::DirectX::DirectXPixelFormat;
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Direct3D::{
        D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_UNKNOWN, D3D_FEATURE_LEVEL_11_0,
    };
    use windows::Win32::Graphics::Direct3D11::{
        D3D11CreateDevice, ID3D11Device, D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_SDK_VERSION,
    };
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIAdapter, IDXGIAdapter1, IDXGIDevice, IDXGIFactory1, IDXGIOutput1,
        IDXGIOutputDuplication, IDXGIResource, DXGI_ERROR_ACCESS_LOST, DXGI_ERROR_WAIT_TIMEOUT,
        DXGI_OUTDUPL_FRAME_INFO, DXGI_OUTDUPL_MOVE_RECT, DXGI_OUTPUT_DESC,
    };
    use windows::Win32::Graphics::Gdi::ClientToScreen;
    use windows::Win32::System::Threading::GetCurrentProcessId;
    use windows::Win32::System::WinRT::Direct3D11::CreateDirect3D11DeviceFromDXGIDevice;
    use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClientRect, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect,
        GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, SetWindowLongPtrW,
        SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
        SW_HIDE, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };

    fn hwnd_from(raw: isize) -> HWND {
        HWND(raw as *mut core::ffi::c_void)
    }

    pub struct WinRtGuard {
        initialized: bool,
    }

    impl WinRtGuard {
        pub fn init() -> Self {
            use windows::Win32::Foundation::RPC_E_CHANGED_MODE;
            use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
            match unsafe { RoInitialize(RO_INIT_MULTITHREADED) } {
                Ok(()) => Self { initialized: true },
                Err(e) if e.code() == RPC_E_CHANGED_MODE => Self { initialized: false },
                Err(_) => Self { initialized: false },
            }
        }
    }

    impl Drop for WinRtGuard {
        fn drop(&mut self) {
            if self.initialized {
                unsafe { windows::Win32::System::WinRT::RoUninitialize() };
            }
        }
    }

    // -----------------------------------------------------------------------
    // Roblox window discovery / attachment helpers
    // -----------------------------------------------------------------------

    struct WindowSearch {
        pids: Vec<u32>,
        best: Option<isize>,
        best_area: i64,
    }

    unsafe extern "system" fn enum_window_cb(hwnd: HWND, lparam: LPARAM) -> windows::core::BOOL {
        let search = &mut *(lparam.0 as *mut WindowSearch);
        if !IsWindowVisible(hwnd).as_bool() {
            return windows::core::BOOL(1);
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if !search.pids.contains(&pid) {
            return windows::core::BOOL(1);
        }
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return windows::core::BOOL(1);
        }
        let width = (rect.right - rect.left).max(0) as i64;
        let height = (rect.bottom - rect.top).max(0) as i64;
        if width < 200 || height < 150 {
            return windows::core::BOOL(1);
        }
        let area = width * height;
        if area > search.best_area {
            search.best_area = area;
            search.best = Some(hwnd.0 as isize);
        }
        windows::core::BOOL(1)
    }

    pub fn find_roblox_window(pids: &[u32]) -> Option<isize> {
        let mut search = WindowSearch {
            pids: pids.to_vec(),
            best: None,
            best_area: 0,
        };
        unsafe {
            let _ = EnumWindows(
                Some(enum_window_cb),
                LPARAM(&mut search as *mut WindowSearch as isize),
            );
        }
        search.best
    }

    pub fn window_valid(hwnd: isize) -> bool {
        unsafe { IsWindow(Some(hwnd_from(hwnd))).as_bool() }
    }

    pub fn is_minimized(hwnd: isize) -> bool {
        unsafe { IsIconic(hwnd_from(hwnd)).as_bool() }
    }

    /// True when the process owning the foreground window is one of `pids`.
    pub fn foreground_belongs_to(pids: &[u32]) -> bool {
        unsafe {
            let fg = GetForegroundWindow();
            if fg.0.is_null() {
                return false;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(fg, Some(&mut pid));
            pids.contains(&pid)
        }
    }

    /// Actual client area (excludes title bar and borders) in desktop screen coordinates.
    pub fn client_rect(hwnd: isize) -> Option<Rect> {
        unsafe {
            let h = hwnd_from(hwnd);
            let mut rc = RECT::default();
            GetClientRect(h, &mut rc).ok()?;
            let w = rc.right - rc.left;
            let hg = rc.bottom - rc.top;
            if w <= 0 || hg <= 0 {
                return None;
            }
            let mut origin = POINT { x: 0, y: 0 };
            if !ClientToScreen(h, &mut origin).as_bool() {
                return None;
            }
            Some(Rect {
                x: origin.x,
                y: origin.y,
                w,
                h: hg,
            })
        }
    }

    pub fn get_async_key(vk: i32) -> bool {
        unsafe { (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 }
    }

    // -----------------------------------------------------------------------
    // Overlay window control (called from the worker thread, never blocks on UI)
    // -----------------------------------------------------------------------

    pub fn configure_overlay(hwnd: isize) {
        unsafe {
            let h = hwnd_from(hwnd);
            let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
            let add = WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0 | WS_EX_TOOLWINDOW.0;
            SetWindowLongPtrW(h, GWL_EXSTYLE, ex | add as isize);
        }
    }

    pub fn place_overlay(hwnd: isize, rect: Rect) {
        unsafe {
            let _ = SetWindowPos(
                hwnd_from(hwnd),
                Some(HWND_TOPMOST),
                rect.x,
                rect.y,
                rect.w,
                rect.h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
    }

    pub fn hide_overlay(hwnd: isize) {
        unsafe {
            let _ = ShowWindow(hwnd_from(hwnd), SW_HIDE);
        }
    }

    // -----------------------------------------------------------------------
    // DXGI Desktop Duplication FPS measurement
    // -----------------------------------------------------------------------

    pub struct DuplicationSession {
        _device: ID3D11Device,
        duplication: IDXGIOutputDuplication,
        output_rect: Rect,
    }

    impl DuplicationSession {
        pub fn new(target: Rect) -> Result<Self, String> {
            unsafe {
                let factory: IDXGIFactory1 = CreateDXGIFactory1()
                    .map_err(|e| format!("CreateDXGIFactory1 failed: {e}"))?;
                let mut best: Option<(IDXGIAdapter1, IDXGIOutput1, Rect, i64)> = None;
                let mut ai = 0u32;
                loop {
                    let adapter = match factory.EnumAdapters1(ai) {
                        Ok(a) => a,
                        Err(_) => break,
                    };
                    ai += 1;
                    let mut oi = 0u32;
                    loop {
                        let output = match adapter.EnumOutputs(oi) {
                            Ok(o) => o,
                            Err(_) => break,
                        };
                        oi += 1;
                        let desc: DXGI_OUTPUT_DESC = match output.GetDesc() {
                            Ok(d) => d,
                            Err(_) => continue,
                        };
                        let desktop = Rect::from(desc.DesktopCoordinates);
                        if !desktop.valid() {
                            continue;
                        }
                        let area = desktop.intersection_area(target);
                        if area <= 0 {
                            continue;
                        }
                        let output1: IDXGIOutput1 = match output.cast() {
                            Ok(o) => o,
                            Err(_) => continue,
                        };
                        let better = match &best {
                            Some((_, _, _, best_area)) => area > *best_area,
                            None => true,
                        };
                        if better {
                            best = Some((adapter.clone(), output1, desktop, area));
                        }
                    }
                }
                let Some((adapter1, output, output_rect, _)) = best else {
                    return Err("No display output intersects the Roblox window".to_string());
                };
                let adapter: IDXGIAdapter = adapter1
                    .cast()
                    .map_err(|e| format!("Adapter cast failed: {e}"))?;
                let mut device: Option<ID3D11Device> = None;
                D3D11CreateDevice(
                    Some(&adapter),
                    D3D_DRIVER_TYPE_UNKNOWN,
                    windows::Win32::Foundation::HMODULE::default(),
                    D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                    Some(&[D3D_FEATURE_LEVEL_11_0]),
                    D3D11_SDK_VERSION,
                    Some(&mut device),
                    None,
                    None,
                )
                .map_err(|e| format!("D3D11 device on display adapter failed: {e}"))?;
                let device = device.ok_or_else(|| "D3D11 device missing".to_string())?;
                let duplication = output
                    .DuplicateOutput(&device)
                    .map_err(|e| format!("DuplicateOutput failed: {e}"))?;
                Ok(Self {
                    _device: device,
                    duplication,
                    output_rect,
                })
            }
        }

        /// Pulls one composed desktop frame. Returns Err(()) when the duplication session
        /// must be recreated (display mode change, access lost, output changed).
        pub fn poll(
            &self,
            target: Rect,
            frames: &Arc<Mutex<VecDeque<Instant>>>,
        ) -> Result<(), ()> {
            let (cx, cy) = target.center();
            if !self.output_rect.contains(cx, cy) {
                return Err(());
            }
            unsafe {
                let mut frame_info = DXGI_OUTDUPL_FRAME_INFO::default();
                let mut resource: Option<IDXGIResource> = None;
                let result = self
                    .duplication
                    .AcquireNextFrame(100, &mut frame_info, &mut resource);
                match result {
                    Ok(()) => {}
                    Err(err) if err.code() == DXGI_ERROR_WAIT_TIMEOUT => return Ok(()),
                    Err(err) if err.code() == DXGI_ERROR_ACCESS_LOST => return Err(()),
                    Err(_) => return Err(()),
                }
                let mut interesting = false;
                if frame_info.AccumulatedFrames > 0 {
                    interesting = frame_has_roblox_update(&self.duplication, target);
                }
                let _ = self.duplication.ReleaseFrame();
                if interesting {
                    if let Ok(mut q) = frames.lock() {
                        q.push_back(Instant::now());
                        if q.len() > 4000 {
                            q.pop_front();
                        }
                    }
                }
                Ok(())
            }
        }
    }

    /// True when this desktop frame changed pixels inside the Roblox client area outside
    /// the small corner/centre exclusion boxes used by the overlay itself.
    unsafe fn frame_has_roblox_update(duplication: &IDXGIOutputDuplication, target: Rect) -> bool {
        let zones = exclusion_boxes(target);
        let mut any_relevant = false;
        let mut saw_any_rect = false;

        // Dirty rectangles.
        let mut rects = [RECT::default(); 256];
        let mut required = 0u32;
        let dirty_size = (rects.len() * std::mem::size_of::<RECT>()) as u32;
        match duplication.GetFrameDirtyRects(dirty_size, rects.as_mut_ptr(), &mut required) {
            Ok(()) => {
                let count = ((required as usize) / std::mem::size_of::<RECT>()).min(rects.len());
                for r in rects.iter().take(count) {
                    let rect = Rect::from(*r);
                    if !rect.valid() || !rect.intersects(target) {
                        continue;
                    }
                    saw_any_rect = true;
                    if !in_exclusion(rect, &zones) {
                        any_relevant = true;
                        break;
                    }
                }
            }
            Err(err) if err.code() == windows::Win32::Graphics::Dxgi::DXGI_ERROR_MORE_DATA => {
                // More rectangles than fit in the buffer: something big changed.
                any_relevant = true;
            }
            Err(_) => {
                // Cannot read dirty metadata; counting the frame is safer than dropping it.
                return true;
            }
        }

        // Move rectangles (scrolling windows etc.).
        if !any_relevant {
            let mut move_rects = [DXGI_OUTDUPL_MOVE_RECT::default(); 64];
            let mut required = 0u32;
            let move_size =
                (move_rects.len() * std::mem::size_of::<DXGI_OUTDUPL_MOVE_RECT>()) as u32;
            match duplication.GetFrameMoveRects(
                move_size,
                move_rects.as_mut_ptr(),
                &mut required,
            ) {
                Ok(()) => {
                    let count = ((required as usize)
                        / std::mem::size_of::<DXGI_OUTDUPL_MOVE_RECT>())
                    .min(move_rects.len());
                    for m in move_rects.iter().take(count) {
                        let rect = Rect::from(m.DestinationRect);
                        if !rect.valid() || !rect.intersects(target) {
                            continue;
                        }
                        saw_any_rect = true;
                        if !in_exclusion(rect, &zones) {
                            any_relevant = true;
                            break;
                        }
                    }
                }
                Err(err) if err.code() == windows::Win32::Graphics::Dxgi::DXGI_ERROR_MORE_DATA => {
                    any_relevant = true;
                }
                Err(_) => {}
            }
        }

        // If metadata contained neither dirty nor move rects at all, count the frame.
        if !saw_any_rect && !any_relevant {
            // Some drivers report an update with an empty metadata buffer; treat as real.
            return true;
        }
        any_relevant
    }

    // -----------------------------------------------------------------------
    // WGC fallback (used only when Desktop Duplication is unavailable)
    // -----------------------------------------------------------------------

    pub struct WindowCapture {
        _d3d_device: ID3D11Device,
        _winrt_device: IDirect3DDevice,
        frame_pool: Direct3D11CaptureFramePool,
        session: GraphicsCaptureSession,
        _token: i64,
    }

    impl WindowCapture {
        pub fn new(
            hwnd_raw: isize,
            frames: Arc<Mutex<VecDeque<Instant>>>,
        ) -> Result<Self, String> {
            unsafe {
                let mut device: Option<ID3D11Device> = None;
                D3D11CreateDevice(
                    None,
                    D3D_DRIVER_TYPE_HARDWARE,
                    windows::Win32::Foundation::HMODULE::default(),
                    D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                    Some(&[D3D_FEATURE_LEVEL_11_0]),
                    D3D11_SDK_VERSION,
                    Some(&mut device),
                    None,
                    None,
                )
                .map_err(|e| format!("D3D11 device creation failed: {e}"))?;
                let d3d_device = device.ok_or_else(|| "D3D11 device missing".to_string())?;
                let dxgi: IDXGIDevice = d3d_device
                    .cast()
                    .map_err(|e| format!("DXGI device unavailable: {e}"))?;
                let inspectable = CreateDirect3D11DeviceFromDXGIDevice(&dxgi)
                    .map_err(|e| format!("WinRT device creation failed: {e}"))?;
                let winrt_device: IDirect3DDevice = inspectable
                    .cast()
                    .map_err(|e| format!("WinRT device cast failed: {e}"))?;

                let interop: IGraphicsCaptureItemInterop =
                    factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()
                        .map_err(|e| format!("Capture interop unavailable: {e}"))?;
                let item: GraphicsCaptureItem = interop
                    .CreateForWindow(hwnd_from(hwnd_raw))
                    .map_err(|e| format!("Could not capture Roblox window: {e}"))?;
                let size = item
                    .Size()
                    .map_err(|e| format!("Could not read Roblox window size: {e}"))?;
                if size.Width <= 0 || size.Height <= 0 {
                    return Err("Roblox window has no drawable area".to_string());
                }
                let frame_pool = Direct3D11CaptureFramePool::CreateFreeThreaded(
                    &winrt_device,
                    DirectXPixelFormat::B8G8R8A8UIntNormalized,
                    2,
                    size,
                )
                .map_err(|e| format!("Frame pool creation failed: {e}"))?;
                let session = frame_pool
                    .CreateCaptureSession(&item)
                    .map_err(|e| format!("Capture session failed: {e}"))?;
                let _ = session.SetIsBorderRequired(false);
                let _ = session.SetIsCursorCaptureEnabled(false);

                let frames_clone = frames.clone();
                let token = frame_pool
                    .FrameArrived(&TypedEventHandler::new(
                        move |pool: windows::core::Ref<'_, Direct3D11CaptureFramePool>, _| {
                            if let Some(pool) = pool.as_ref() {
                                if let Ok(frame) = pool.TryGetNextFrame() {
                                    let now = Instant::now();
                                    let _stamp: Option<TimeSpan> = frame.SystemRelativeTime().ok();
                                    if let Ok(mut guard) = frames_clone.lock() {
                                        guard.push_back(now);
                                        if guard.len() > 4000 {
                                            guard.pop_front();
                                        }
                                    }
                                    let _ = frame.Close();
                                }
                            }
                            Ok(())
                        },
                    ))
                    .map_err(|e| format!("Frame handler registration failed: {e}"))?;

                session
                    .StartCapture()
                    .map_err(|e| format!("Could not start capture: {e}"))?;

                Ok(Self {
                    _d3d_device: d3d_device,
                    _winrt_device: winrt_device,
                    frame_pool,
                    session,
                    _token: token,
                })
            }
        }
    }

    impl Drop for WindowCapture {
        fn drop(&mut self) {
            let _ = self.session.Close();
            let _ = self.frame_pool.Close();
        }
    }

    pub fn current_pid() -> u32 {
        unsafe { GetCurrentProcessId() }
    }
}

#[cfg(not(windows))]
mod win {
    use super::*;

    pub struct WinRtGuard;
    impl WinRtGuard {
        pub fn init() -> Self {
            Self
        }
    }

    pub struct DuplicationSession;
    impl DuplicationSession {
        pub fn new(_target: Rect) -> Result<Self, String> {
            Err("Only supported on Windows".to_string())
        }
        pub fn poll(
            &self,
            _target: Rect,
            _frames: &Arc<Mutex<VecDeque<Instant>>>,
        ) -> Result<(), ()> {
            Err(())
        }
    }

    pub struct WindowCapture;
    impl WindowCapture {
        pub fn new(
            _hwnd: isize,
            _frames: Arc<Mutex<VecDeque<Instant>>>,
        ) -> Result<Self, String> {
            Err("Only supported on Windows".to_string())
        }
    }

    pub fn find_roblox_window(_pids: &[u32]) -> Option<isize> {
        None
    }
    pub fn window_valid(_hwnd: isize) -> bool {
        false
    }
    pub fn is_minimized(_hwnd: isize) -> bool {
        false
    }
    pub fn foreground_belongs_to(_pids: &[u32]) -> bool {
        false
    }
    pub fn client_rect(_hwnd: isize) -> Option<Rect> {
        None
    }
    pub fn get_async_key(_vk: i32) -> bool {
        false
    }
    pub fn configure_overlay(_hwnd: isize) {}
    pub fn place_overlay(_hwnd: isize, _rect: Rect) {}
    pub fn hide_overlay(_hwnd: isize) {}
    pub fn current_pid() -> u32 {
        0
    }
}

// ---------------------------------------------------------------------------
// Worker threads
// ---------------------------------------------------------------------------

fn input_thread(app: AppHandle, shared: Arc<Shared>) {
    let mut last_emitted: Option<HudInputEvent> = None;
    let mut prev_left = false;
    let mut prev_right = false;

    loop {
        let active = shared
            .target
            .lock()
            .map(|t| t.active)
            .unwrap_or(false);
        let now = Instant::now();

        if !active {
            let changed = {
                let mut input = match shared.input.lock() {
                    Ok(i) => i,
                    Err(_) => {
                        std::thread::sleep(Duration::from_millis(20));
                        continue;
                    }
                };
                let had = !input.pressed.is_empty()
                    || !input.cps_left.is_empty()
                    || !input.cps_right.is_empty();
                input.pressed.clear();
                input.cps_left.clear();
                input.cps_right.clear();
                had
            };
            prev_left = false;
            prev_right = false;
            if changed || last_emitted.is_some() {
                let event = HudInputEvent::default();
                if last_emitted.as_ref() != Some(&event) {
                    last_emitted = Some(event.clone());
                    let _ = app.emit("hud://input", &event);
                }
            }
            std::thread::sleep(Duration::from_millis(20));
            continue;
        }

        let mut pressed: Vec<String> = Vec::with_capacity(8);
        let mut left_down = false;
        let mut right_down = false;
        for (name, vk) in KEY_TABLE {
            if win::get_async_key(*vk) {
                pressed.push((*name).to_string());
                if *name == "MouseLeft" {
                    left_down = true;
                } else if *name == "MouseRight" {
                    right_down = true;
                }
            }
        }

        let event = {
            let mut input = match shared.input.lock() {
                Ok(i) => i,
                Err(_) => {
                    std::thread::sleep(Duration::from_millis(10));
                    continue;
                }
            };
            input.pressed = pressed;
            if left_down && !prev_left {
                input.cps_left.push_back(now);
            }
            if right_down && !prev_right {
                input.cps_right.push_back(now);
            }
            while input
                .cps_left
                .front()
                .map(|t| now.duration_since(*t) > Duration::from_secs(1))
                .unwrap_or(false)
            {
                input.cps_left.pop_front();
            }
            while input
                .cps_right
                .front()
                .map(|t| now.duration_since(*t) > Duration::from_secs(1))
                .unwrap_or(false)
            {
                input.cps_right.pop_front();
            }
            HudInputEvent {
                pressed_keys: input.pressed.clone(),
                cps_left: count_cps(&input.cps_left, now),
                cps_right: count_cps(&input.cps_right, now),
            }
        };
        prev_left = left_down;
        prev_right = right_down;

        if last_emitted.as_ref() != Some(&event) {
            last_emitted = Some(event.clone());
            let _ = app.emit("hud://input", &event);
        }
        std::thread::sleep(Duration::from_millis(8));
    }
}

enum CaptureMode {
    None,
    Duplication(win::DuplicationSession),
    /// Holds the WGC session alive; frames arrive through its callback.
    Wgc(#[allow(dead_code)] win::WindowCapture),
}

fn capture_thread(shared: Arc<Shared>) {
    let _winrt = win::WinRtGuard::init();
    let frames = shared.frames.clone();
    let mut mode = CaptureMode::None;
    let mut mode_hwnd: Option<isize> = None;
    let mut last_failure = Instant::now() - Duration::from_secs(10);

    loop {
        let target = shared.target.lock().map(|t| *t).unwrap_or_default();
        if !target.active || !target.rect.valid() || target.hwnd == 0 {
            if !matches!(mode, CaptureMode::None) {
                mode = CaptureMode::None;
                mode_hwnd = None;
            }
            shared.set_source("none");
            shared.set_error(None);
            if let Ok(mut q) = frames.lock() {
                q.clear();
            }
            std::thread::sleep(Duration::from_millis(40));
            continue;
        }

        // Drop a session that belongs to another Roblox window.
        if mode_hwnd != Some(target.hwnd) {
            mode = CaptureMode::None;
            mode_hwnd = None;
        }

        if matches!(mode, CaptureMode::None) {
            if last_failure.elapsed() < Duration::from_millis(400) {
                std::thread::sleep(Duration::from_millis(60));
                continue;
            }
            if let Ok(mut q) = frames.lock() {
                q.clear();
            }
            match win::DuplicationSession::new(target.rect) {
                Ok(session) => {
                    mode = CaptureMode::Duplication(session);
                    mode_hwnd = Some(target.hwnd);
                    shared.set_source("dxgi");
                    shared.set_error(None);
                }
                Err(dx_err) => match win::WindowCapture::new(target.hwnd, frames.clone()) {
                    Ok(capture) => {
                        mode = CaptureMode::Wgc(capture);
                        mode_hwnd = Some(target.hwnd);
                        shared.set_source("wgc");
                        shared.set_error(Some(format!(
                            "Desktop Duplication unavailable ({dx_err}); using WGC fallback (throttled by the desktop compositor)."
                        )));
                    }
                    Err(wgc_err) => {
                        mode = CaptureMode::None;
                        mode_hwnd = None;
                        shared.set_source("none");
                        shared.set_error(Some(format!(
                            "FPS capture unavailable. DXGI: {dx_err}. WGC: {wgc_err}"
                        )));
                        last_failure = Instant::now();
                        std::thread::sleep(Duration::from_millis(150));
                        continue;
                    }
                },
            }
        }

        match &mode {
            CaptureMode::Duplication(session) => match session.poll(target.rect, &frames) {
                Ok(()) => {}
                Err(()) => {
                    // Access lost or display changed: recreate on the next iteration.
                    mode = CaptureMode::None;
                    mode_hwnd = None;
                    last_failure = Instant::now() - Duration::from_millis(300);
                    std::thread::sleep(Duration::from_millis(30));
                }
            },
            CaptureMode::Wgc(_) => {
                std::thread::sleep(Duration::from_millis(25));
            }
            CaptureMode::None => {}
        }
    }
}

fn overlay_thread(
    app: AppHandle,
    watch: Arc<WatchState>,
    state: Arc<FpsState>,
    shared: Arc<Shared>,
) {
    let mut settings = serde_json::json!({});
    let mut last_settings_at = Instant::now() - Duration::from_secs(10);
    let mut hud_hwnd: Option<isize> = None;
    let mut configured = false;
    let mut overlay_shown = false;
    let mut overlay_rect: Option<Rect> = None;
    let mut roblox_hwnd: Option<isize> = None;
    let mut last_scan = Instant::now() - Duration::from_secs(30);
    let mut last_emit = Instant::now() - Duration::from_secs(10);
    let mut last_stats_json = String::new();
    let mut last_attached = false;

    loop {
        let now = Instant::now();
        if now.duration_since(last_settings_at) >= Duration::from_millis(200) {
            last_settings_at = now;
            settings = crate::read_settings_json(&app);
        }
        let enabled = settings
            .pointer("/hud/enabled")
            .and_then(Value::as_bool)
            .unwrap_or(false);

        let process = watch.process();
        let pids = process.pids;
        let roblox_running = process.roblox_running || !pids.is_empty();

        if let Some(h) = roblox_hwnd {
            if !win::window_valid(h) {
                roblox_hwnd = None;
            }
        }
        if roblox_hwnd.is_none() || now.duration_since(last_scan) > Duration::from_secs(1) {
            last_scan = now;
            if pids.is_empty() {
                roblox_hwnd = None;
            } else {
                let found = win::find_roblox_window(&pids);
                if found != roblox_hwnd {
                    roblox_hwnd = found;
                }
            }
        }

        let client_rect = roblox_hwnd.and_then(|h| {
            if win::window_valid(h) && !win::is_minimized(h) {
                win::client_rect(h)
            } else {
                None
            }
        });
        let foreground = !pids.is_empty() && win::foreground_belongs_to(&pids);
        let active = enabled && client_rect.is_some() && foreground;

        if let Ok(mut target) = shared.target.lock() {
            target.active = active;
            target.hwnd = roblox_hwnd.unwrap_or(0);
            target.rect = client_rect.unwrap_or_default();
        }

        // Resolve the overlay window handle lazily (the webview may still be booting).
        if hud_hwnd.is_none() {
            if let Some(win) = app.get_webview_window("fps-hud") {
                if let Ok(h) = win.hwnd() {
                    hud_hwnd = Some(h.0 as isize);
                }
            }
        }

        if let Some(hwnd) = hud_hwnd {
            if active {
                if let Some(rect) = client_rect {
                    if !configured {
                        win::configure_overlay(hwnd);
                        configured = true;
                    }
                    if !overlay_shown || overlay_rect != Some(rect) {
                        win::place_overlay(hwnd, rect);
                        overlay_shown = true;
                        overlay_rect = Some(rect);
                    }
                }
            } else if overlay_shown {
                win::hide_overlay(hwnd);
                overlay_shown = false;
                overlay_rect = None;
            }
        }

        if !active {
            if let Ok(mut q) = shared.frames.lock() {
                q.clear();
            }
        }

        if now.duration_since(last_emit) >= Duration::from_millis(100) {
            last_emit = now;
            let (fps, frame_time) = if active {
                compute_fps(&shared.frames, now)
            } else {
                (None, None)
            };
            let source = shared
                .source
                .lock()
                .map(|s| s.clone())
                .unwrap_or_else(|_| "none".to_string());
            let error = shared.error.lock().ok().and_then(|e| e.clone());
            let (pressed_keys, cps_left, cps_right) = {
                let input = shared.input.lock().ok();
                match input.as_deref() {
                    Some(input) => (
                        input.pressed.clone(),
                        count_cps(&input.cps_left, now),
                        count_cps(&input.cps_right, now),
                    ),
                    None => (Vec::new(), 0, 0),
                }
            };

            if overlay_shown != last_attached {
                last_attached = overlay_shown;
                eprintln!(
                    "[hud] attached={} hwnd={:?} rect={:?}",
                    overlay_shown, roblox_hwnd, client_rect
                );
            }

            let stats = FpsStats {
                fps,
                frame_time_ms: frame_time,
                capturing: active && source != "none",
                roblox_running,
                error,
                updated_at: now_secs(),
                foreground,
                attached: overlay_shown,
                source,
                pressed_keys,
                cps_left,
                cps_right,
            };
            if let Ok(mut guard) = state.stats.lock() {
                *guard = stats.clone();
            }
            let json = serde_json::to_string(&stats).unwrap_or_default();
            if json != last_stats_json {
                last_stats_json = json;
                let _ = app.emit("fps://stats", &stats);
            }
            let _ = win::current_pid();
        }

        std::thread::sleep(Duration::from_millis(32));
    }
}

pub fn start_worker(app: AppHandle, watch: Arc<WatchState>, state: Arc<FpsState>) {
    let shared = Arc::new(Shared::new());

    {
        let app = app.clone();
        let shared = shared.clone();
        let _ = std::thread::Builder::new()
            .name("larpblox-hud-input".into())
            .spawn(move || input_thread(app, shared));
    }
    {
        let shared = shared.clone();
        let _ = std::thread::Builder::new()
            .name("larpblox-hud-capture".into())
            .spawn(move || capture_thread(shared));
    }
    let _ = std::thread::Builder::new()
        .name("larpblox-hud-overlay".into())
        .spawn(move || overlay_thread(app, watch, state, shared));
}

/// Finds the largest visible Roblox window among the given process ids.
/// Used to wait for a running Roblox instance to be ready to receive a deep link.
pub fn roblox_window_for_pids(pids: &[u32]) -> Option<isize> {
    win::find_roblox_window(pids)
}

#[tauri::command]
pub fn get_fps_stats(state: tauri::State<'_, Arc<FpsState>>) -> FpsStats {
    state.stats.lock().map(|s| s.clone()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_fps_from_frame_timestamps() {
        let frames: Arc<Mutex<VecDeque<Instant>>> = Arc::new(Mutex::new(VecDeque::new()));
        let now = Instant::now();
        {
            let mut q = frames.lock().unwrap();
            for i in 0..61 {
                q.push_back(now - Duration::from_millis((60 - i) * 16));
            }
        }
        let (fps, frame_time) = compute_fps(&frames, now);
        let fps = fps.expect("fps should be computed");
        assert!(fps > 50.0 && fps < 70.0, "unexpected fps {fps}");
        assert!(frame_time.unwrap() > 10.0);
    }

    #[test]
    fn no_fps_with_too_few_frames() {
        let frames: Arc<Mutex<VecDeque<Instant>>> = Arc::new(Mutex::new(VecDeque::new()));
        frames.lock().unwrap().push_back(Instant::now());
        assert_eq!(compute_fps(&frames, Instant::now()), (None, None));
    }

    #[test]
    fn cps_counts_only_last_second() {
        let now = Instant::now();
        let mut q: VecDeque<Instant> = VecDeque::new();
        q.push_back(now - Duration::from_millis(1500));
        q.push_back(now - Duration::from_millis(700));
        q.push_back(now - Duration::from_millis(100));
        assert_eq!(count_cps(&q, now), 2);
    }

    #[test]
    fn exclusion_boxes_cover_corner_and_centre() {
        let target = Rect { x: 0, y: 0, w: 1920, h: 1080 };
        let zones = exclusion_boxes(target);
        // FPS module top-right
        assert!(in_exclusion(Rect { x: 1700, y: 14, w: 200, h: 60 }, &zones));
        // Keystrokes bottom-left
        assert!(in_exclusion(Rect { x: 14, y: 760, w: 220, h: 300 }, &zones));
        // Crosshair centre
        assert!(in_exclusion(Rect { x: 940, y: 520, w: 40, h: 40 }, &zones));
        // A full-screen game update is not excluded
        assert!(!in_exclusion(Rect { x: 0, y: 0, w: 1920, h: 1080 }, &zones));
        // A mid-screen gameplay tile is not excluded
        assert!(!in_exclusion(Rect { x: 400, y: 300, w: 600, h: 400 }, &zones));
    }

    #[cfg(windows)]
    #[test]
    #[ignore]
    fn live_dxgi_dup_probe() {
        // Diagnostic: counts desktop-duplication frames while Roblox is running.
        let _winrt = win::WinRtGuard::init();
        let pids = crate::gamewatch::roblox_pids();
        let hwnd = win::find_roblox_window(&pids).expect("roblox window");
        let rect = win::client_rect(hwnd).expect("client rect");
        let frames: Arc<Mutex<VecDeque<Instant>>> = Arc::new(Mutex::new(VecDeque::new()));
        let session = match win::DuplicationSession::new(rect) {
            Ok(s) => s,
            Err(e) => {
                println!("duplication unavailable: {e}");
                return;
            }
        };
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(5) {
            if session.poll(rect, &frames).is_err() {
                println!("session lost");
                return;
            }
        }
        let now = Instant::now();
        let (fps, ms) = compute_fps(&frames, now);
        println!(
            "client rect {:?}, frames counted {}, fps {:?}, frame time {:?}",
            rect,
            frames.lock().unwrap().len(),
            fps,
            ms
        );
        println!("foreground belongs to roblox: {}", win::foreground_belongs_to(&pids));
    }
}
