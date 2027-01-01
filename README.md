# Larpblox

A Windows desktop companion for Roblox, built with Tauri 2 + React. Black-and-white minimalist UI, custom frameless window, themes, and features that run outside Roblox (no injection, no memory editing, no admin rights).

## What actually works

### FastFlags
- Writes `ClientAppSettings.json` directly into every installed Roblox Player version folder (`%LOCALAPPDATA%\Roblox\Versions\*\ClientSettings\`).
- Automatically backs up a pre-existing user file once and restores it when FastFlags are disabled or emptied.
- Syncs on save, at startup, and right before every launch.
- **Roblox allowlist is real**: Roblox ships a signed FastFlag allowlist and logs `Denied local configuration for: <flag>` for anything else. The catalog marks each flag as verified allowed, denied, or untested. Denied flags are still written as configured and reported by Roblox — Larpblox never fakes a result.
- **Verification panel** parses the newest Roblox Player logs (`LoadClientSettingsFromLocal` + `Denied local configuration`) and shows exactly which flags Roblox accepted or rejected on the last launch.
- Presets only use allowlisted flags: Performance, Low End, High Quality, Direct3D 11, Fullscreen fix.
- Note: `FFlagDebugDisplayFPS` is denied by Roblox's allowlist (verified live on 0.751), so the FPS HUD does not depend on it.

### In-game HUD (inside the Roblox window only)
- One transparent, click-through, non-activating overlay window (`fps-hud`, titled "Larpblox HUD") is resized and positioned onto the Roblox **client rectangle** with Win32 (`GetClientRect` + `ClientToScreen` + `SetWindowPos`), tracking moves, resizes and DPI.
- Appears **only** while Roblox is running, not minimized, and owns the foreground window; hides the instant you alt-tab, minimize, or close Roblox. It never floats over the desktop or other apps.
- **FPS** is measured from real desktop frames via **DXGI Desktop Duplication**: each composed frame whose dirty/move rectangles intersect the Roblox client area (ignoring the HUD's own corner/reticle repaints) is timestamped, giving the actual presented frame rate at monitor refresh (no ~52 fps WGC cap). Falls back to Windows Graphics Capture only if duplication is unavailable; the HUD page shows which source is live.
- **Keystrokes** - WASD key cluster with space bar, sprint indicator and mouse buttons; every action is rebindable by clicking and pressing any key or mouse button.
- **CPS** — left and right clicks per second over a rolling one-second window (optional combined total).
- **Crosshair** — edited in its own **Crosshair** tab (`/crosshair`): live preview, presets, styles (cross, cross + dot, dot, circle, T cross), colour swatches + custom hex, opacity, size, gap, thickness and outline, all updating the in-game reticle live.
- Per-module corner placement (top/bottom × left/right), global HUD scale, background opacity, and colours. Settings live under `hud` and migrate automatically from the old `fpsHud.enabled`. Global toggle `Ctrl+Shift+F`.
- Input is read with `GetAsyncKeyState` polling only while Roblox is foreground — no hooks, no injection, nothing recorded when Roblox is not focused.

### Optimization (elite optimization technology)
- Dedicated **Optimization** tab (`/optimize`): special FastFlags + performance boosts + config changes in one control room, written through the same FastFlags engine into `ClientAppSettings.json` (applied on save, on "Apply flags now", and before every launch).
- Three complete presets, each replacing all optimizer-managed flags so switching never leaves stale aggressive settings behind:
  - **Low End** — maximum FPS, clearly visible cuts: quality 1/21, MSAA off, lowest textures, no grass, aggressive CSG LOD, paused voxelizer, Direct3D 11, post-processing disabled (one experimental flag, `FFlagDisablePostFx`).
  - **Balanced** — quality 8, MSAA off, low textures, short grass with reduced sway, moderate CSG LOD, Direct3D 11.
  - **High End** — barely noticeable cuts: quality 18, 2× MSAA, high textures, slightly shorter grass with calmer sway, slightly tighter CSG LOD, Direct3D 11; keeps post-processing and the voxelizer on.
- Fine-tune panel for every optimizer flag: quality, MSAA, texture quality, grass max/min distance, grass sway, CSG LOD switching distances, pause voxelizer, prefer D3D11, disable post-processing. Values save automatically; "Reset optimizer flags" removes them.
- Config changes: FastFlags engine toggle, Roblox process priority (Normal / Above normal / High …, stored in settings for launch and pushed live to running Roblox processes through the new `apply_roblox_priority` command), one-click **Apply & Launch Roblox**, plus an optimizer-specific allowlist verification panel that reads Roblox's own log to show accepted/denied flags.
- **Memory management** panel: live working set / virtual memory of each Roblox Player and Studio process, system RAM bar, and one-click **Trim Roblox working set** (`SetProcessWorkingSetSize` on Roblox PIDs, no admin).
- System checklist panel with non-admin advice (restart Roblox after switching modes, Game Mode, laptop power mode, drivers).

### Accounts & game shortcuts
- Built-in account manager (`/accounts`): add multiple Roblox accounts by pasting a `.ROBLOSECURITY` cookie; each is validated live against `users.roblox.com/v1/users/authenticated`, stored only in the local database.
- Quick switching via an active account. Launching uses Roblox's auth-ticket flow: `POST auth.roblox.com/v1/authentication-ticket` (CSRF handshake) → `roblox-player:1+...` launch URI handed to RobloxPlayerBeta.exe. Roblox's own saved login is untouched, and every launch still syncs FastFlags and applies process priority.
- Friends list per account (`friends.roblox.com/v1/users/{id}/friends`).
- Game shortcuts: paste any Roblox game URL or place ID, Larpblox resolves universe, name, creator and icon and saves a one-click tile. With an active account set, shortcuts launch signed in as that account.
- Custom launch arguments (Launch tab) are appended to normal launches and account launches.

### Customize & Mods
- Custom background image URL + dim slider rendered behind every settings page, custom UI font family, plus everything on the Themes tab.
- **Roblox client mods** with backups: upload a file and Larpblox writes it into every installed Roblox version's `content/` folder, backing up the original once to `%LOCALAPPDATA%\Roblox\.larpblox-mod-backups`. Built-in targets: death sound (`content/sounds/oof.ogg`), skybox sun/moon, Roblox cursor marker, Roblox UI fonts (Regular/Bold); or target any `content/...` path yourself. Restore one or all from the UI.
- **Roblox settings editor**: reads and edits `GlobalBasicSettings_13.xml` (quality level, FPS cap, fullscreen, volume, sensitivity, invert Y, player list, performance stats, profiler, reduced motion, plus every other simple setting under Advanced). Backed up once as `.xml.larpblox.bak`.

### Troubleshooting & tools
- **Troubleshooting** tab (`/troubleshoot`): one-shot diagnostics (Player/Studio versions, deployment API, FastFlags files, log verification, protocol handlers for `roblox-player:` / `roblox-studio:`, Discord pipe, update lock, logs count) with repair actions (re-sync flags, trim Roblox RAM, clear logs, close Roblox, open folders).
- **Update channels**: look up the current WindowsPlayer deployment for production, zlive, zcanary, zintegration (or any channel name) through Roblox's client-settings API.
- **Block Roblox updates**: locks `%LOCALAPPDATA%\Roblox\Versions` with a folder-only ACL deny (`icacls /deny *S-1-1-0:(NP)(AD,WD)`) so Roblox cannot install new version folders while existing versions and `ClientAppSettings.json` stay writable. Fully reversible, no admin rights.
- **Import from other bootstrappers**: scans Bloxstrap, Fishstrap, Froststrap and Voidstrap folders for `ClientAppSettings.json` / `FastFlags.json`, previews the flags, and merges them into the active profile.
- **Remember last opened settings page** toggle in Settings/Troubleshooting (restores the last non-launcher page at startup).

### Lyrics HUD
- Borderless, transparent, always-on-top, draggable/resizable HUD (`lyrics-hud`), position/size persisted.
- Follows the system media session via Windows GSMTC (Spotify, browsers/YouTube, etc.); fetches synced lyrics from LRCLIB with SQLite cache.
- Line-level and word-level sync, plain lyrics fallback, three-line rolling view or compact one-line mode, album art, progress bar, style controls. Global toggle shortcut `Ctrl+Shift+L`.
- **Live position extrapolation**: media apps like Spotify only refresh GSMTC `Position` every few seconds. Larpblox extrapolates from `LastUpdatedTime` (backend) and a smooth client clock (HUD) so lines and word highlighting advance continuously instead of jumping and skipping lyrics.
- Line highlighting indexes the exact filtered timed-line array used for rendering, so no lines are skipped.
- Position/size restore is lock-free around window calls and commands run off the UI thread, fixing the freeze when pressing Show/Hide.

### Discord Rich Presence
- Native Discord IPC client (`\\.\pipe\discord-ipc-*`) with automatic reconnect when Discord restarts.
- Detects Roblox game joins from the Player log, resolves experience name/creator/icon via Roblox public APIs, and publishes presence with elapsed timer, buttons, game icon.
- Honors `[BloxstrapRPC]` `SetRichPresence` custom presence lines from games.
- Configurable app ID, show game name, elapsed time, buttons, icon, browsing state, and Roblox Studio presence ("Roblox Studio — Building & scripting") when Studio is running.

### Launch / Servers / History
- Detects installed Roblox Player versions, launches Roblox directly, or joins specific places/game instances via `roblox://` deep links (waits for a booting Roblox window to become ready first), launches Studio, kills Roblox, opens folders, clears logs.
- Server browser via Roblox deployment API (`fetch_servers`).
- Game watcher tails the newest Roblox Player log (8 MB tail) to track joins/leaves; playtime sessions, per-game stats and history stored in local SQLite (`%APPDATA%\com.larpblox.client\larpblox.db`).

### Launcher
- Larpblox now opens on a dedicated launcher screen (`/`): **Launch Roblox** (syncs FastFlags first), **Roblox Studio**, and **Configure Settings**, plus a live HUD preview fixture with per-module toggles and quick stats (playtime, sessions, RPC status).
- `Configure Settings` opens the full existing client UI at Settings; every other page moved behind the sidebar (`/home` Dashboard, `/launch`, `/fastflags`, `/history`, `/fps` HUD, `/lyrics`, `/music`, `/rpc`, `/themes`, `/settings`).

### UI
- Pure monochrome design system: sharp 1px borders, small uppercase mono labels, no gradients/glassmorphism.
- Themes: Mono (default), AMOLED, Paper (light), Graphite, Cobalt, Crimson, plus optional custom accent with auto contrast and UI scale 0.85–1.25.
- Pages: Launcher, Dashboard, Launch, Optimization, Accounts, Customize & Mods, Troubleshooting, FastFlags, History, HUD, Crosshair, Lyrics HUD, Music, Rich Presence, Themes, Settings, About.
- **Welcome popup** on every app start and again every time **Launch Roblox** is pressed on the launcher, with credits (Fiuu / @saiffiuu, Underscore_ / underscore111_), early-stage notice, TOS note and a Close button. The **About** tab lists the same credits and version info.
- Single-instance guard focuses the existing window instead of spawning duplicates; custom titlebar; launch on Windows startup option; remember last opened page option.

## Not built (from Strap-family ecosystems)
- No Roblox process injection or memory editing; mods are file overrides inside the Roblox version's `content/` folder with backups.
- Update channel lookup is implemented, but actually installing a build from another channel is left to Roblox's own bootstrapper.
- Multi-instance launching (running several Roblox instances at once) is not implemented.
- APM/AFK auto-rejoin, player join/leave logs and chat message logs are not implemented.
- No plugin/Studio manager, no custom Windows cursor scheme replacement beyond the Roblox `content/textures/Cursors` file override, no automatic generation of new mod assets.

## Build / run
```
npm install
npm run build                # typecheck + vite build
cd src-tauri
cargo test --lib             # unit tests
npx tauri build --debug --no-bundle   # debug exe at src-tauri/target/debug/larpblox.exe
npx tauri build              # release + installers
```
Requires Rust (MSVC), Node 20+, WebView2 runtime, Windows 10/11.

## Notes
- Global shortcuts: `Ctrl+Shift+L` toggles Lyrics HUD, `Ctrl+Shift+F` toggles the in-game HUD.
- The Lyrics HUD remains its own movable desktop overlay; the FPS/keystrokes/CPS/crosshair HUD exists only inside the Roblox client area.
- Debug diagnostics: `cargo test --lib -- --ignored --nocapture` runs live LRCLIB, GSMTC timeline, and DB probes.
- Settings and history live in `%APPDATA%\com.larpblox.client\larpblox.db`; FastFlag backups in the same folder.
