import { useEffect, useState } from "react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  Input,
  Notice,
  SettingRow,
  Toggle,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useSystemInfo } from "@/hooks/useSystemInfo";
import { useGameActivity, useProcessStatus } from "@/hooks/useRoblox";
import { backend, isTauri } from "@/lib/tauri";
import { DEFAULT_SETTINGS } from "@/lib/settings";

export function SettingsPage() {
  const { settings, update, shortcutStatus } = useSettings();
  const process = useProcessStatus();
  const activity = useGameActivity();
  const { info } = useSystemInfo();
  const [version, setVersion] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    backend
      .getAppVersion()
      .then(setVersion)
      .catch(() => undefined);
  }, []);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setResult(null);
    try {
      const out = await fn();
      setResult({ text: typeof out === "string" && out ? out : "Done.", error: false });
    } catch (e) {
      setResult({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const shortcutOk = (value: boolean | undefined) => value === true;

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Startup, global shortcuts, HUD controls, local data and system information."
      />

      {result ? (
        <div
          className={`mb-4 border px-3 py-2 text-xs ${
            result.error ? "border-bad/60 bg-bg-2 text-bad" : "border-line-strong bg-bg-2 text-ink-dim"
          }`}
        >
          {result.text}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel eyebrow="General" title="Startup">
          <SettingRow
            title="Launch Larpblox when Windows starts"
            description="Registers Larpblox under HKCU\Software\Microsoft\Windows\CurrentVersion\Run so FastFlags, HUDs and Rich Presence are ready before your first game."
            control={
              <Toggle
                label="Launch on startup"
                checked={settings.general.launchOnStartup}
                onChange={(value) =>
                  update((prev) => ({
                    ...prev,
                    general: { ...prev.general, launchOnStartup: value },
                  }))
                }
              />
            }
          />
          <SettingRow
            title="Remember last opened page"
            description="Reopens the last settings page you were on when Larpblox starts instead of the launcher."
            control={
              <Toggle
                label="Remember last opened page"
                checked={settings.general.rememberLastPage}
                onChange={(value) =>
                  update((prev) => ({
                    ...prev,
                    general: { ...prev.general, rememberLastPage: value },
                  }))
                }
              />
            }
          />
          <SettingRow
            title="HUDs on launch"
            description="HUD visibility is restored from settings automatically every time Larpblox starts."
            control={
              <div className="flex gap-2">
                <Badge tone={settings.overlay.visible ? "ok" : "neutral"}>
                  Lyrics {settings.overlay.visible ? "ON" : "OFF"}
                </Badge>
                <Badge tone={settings.hud.enabled ? "ok" : "neutral"}>
                  HUD {settings.hud.enabled ? "ON" : "OFF"}
                </Badge>
              </div>
            }
          />
        </Panel>

        <Panel eyebrow="Hotkeys" title="Global shortcuts">
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                  Toggle Lyrics HUD
                </span>
                <span className="flex items-center gap-1.5">
                  {shortcutStatus ? (
                    <>
                      <Badge tone={shortcutOk(shortcutStatus.toggleOverlay.ok) ? "ok" : "bad"}>
                        {shortcutOk(shortcutStatus.toggleOverlay.ok) ? "REGISTERED" : "FAILED"}
                      </Badge>
                    </>
                  ) : (
                    <Badge>PENDING</Badge>
                  )}
                </span>
              </div>
              <Input
                label="Toggle Lyrics HUD shortcut"
                value={settings.shortcuts.toggleOverlay}
                onChange={(value) =>
                  update((prev) => ({
                    ...prev,
                    shortcuts: { ...prev.shortcuts, toggleOverlay: value },
                  }))
                }
                placeholder="Ctrl+Shift+L"
              />
              {shortcutStatus && !shortcutStatus.toggleOverlay.ok ? (
                <p className="mt-1 text-[11px] text-bad">{shortcutStatus.toggleOverlay.message}</p>
              ) : null}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                  Toggle HUD
                </span>
                <span className="flex items-center gap-1.5">
                  {shortcutStatus ? (
                    <Badge tone={shortcutOk(shortcutStatus.toggleFpsHud.ok) ? "ok" : "bad"}>
                      {shortcutOk(shortcutStatus.toggleFpsHud.ok) ? "REGISTERED" : "FAILED"}
                    </Badge>
                  ) : (
                    <Badge>PENDING</Badge>
                  )}
                </span>
              </div>
              <Input
                label="Toggle HUD shortcut"
                value={settings.shortcuts.toggleFpsHud}
                onChange={(value) =>
                  update((prev) => ({
                    ...prev,
                    shortcuts: { ...prev.shortcuts, toggleFpsHud: value },
                  }))
                }
                placeholder="Ctrl+Shift+F"
              />
              {shortcutStatus && !shortcutStatus.toggleFpsHud.ok ? (
                <p className="mt-1 text-[11px] text-bad">{shortcutStatus.toggleFpsHud.message}</p>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-[11px] leading-relaxed text-ink-dim">
                Format: modifiers + key, e.g. <span className="font-mono-ui">Ctrl+Shift+L</span>.
                Shortcuts are global and only re-register when the text changes.
              </p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  update((prev) => ({
                    ...prev,
                    shortcuts: { ...DEFAULT_SETTINGS.shortcuts },
                  }))
                }
              >
                Reset
              </Button>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="HUD" title="Overlay visibility">
          <SettingRow
            title="Lyrics HUD"
            description="Floating lyrics window from your current media session. You can also close it from its own header."
            control={
              <div className="flex items-center gap-2">
                <Badge tone={settings.overlay.visible ? "ok" : "neutral"}>
                  {settings.overlay.visible ? "SHOWN" : "HIDDEN"}
                </Badge>
                <Button
                  size="sm"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      overlay: { ...prev.overlay, visible: !prev.overlay.visible },
                    }))
                  }
                >
                  {settings.overlay.visible ? "Hide" : "Show"}
                </Button>
              </div>
            }
          />
          <SettingRow
            title="In-game HUD"
            description="FPS, keystrokes, CPS and crosshair drawn inside the Roblox window. Only visible while Roblox is in front."
            control={
              <div className="flex items-center gap-2">
                <Badge tone={settings.hud.enabled ? "ok" : "neutral"}>
                  {settings.hud.enabled ? "ARMED" : "HIDDEN"}
                </Badge>
                <Button
                  size="sm"
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      hud: { ...prev.hud, enabled: !prev.hud.enabled },
                    }))
                  }
                >
                  {settings.hud.enabled ? "Hide" : "Show"}
                </Button>
              </div>
            }
          />
          <SettingRow
            title="Live state"
            description="Snapshot of what the backend watchers currently see."
            control={
              <div className="flex flex-wrap justify-end gap-1.5">
                <Badge tone={process.robloxRunning ? "ok" : "neutral"}>
                  ROBLOX {process.robloxRunning ? "ON" : "OFF"}
                </Badge>
                <Badge tone={activity.inGame ? "ok" : "neutral"}>
                  {activity.inGame ? "IN GAME" : "IDLE"}
                </Badge>
              </div>
            }
          />
        </Panel>

        <Panel eyebrow="Local data" title="Folders and caches">
          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              disabled={!isTauri}
              onClick={() => run("appdata", () => backend.openFolder("appData"))}
            >
              Open app data
            </Button>
            <Button
              size="sm"
              disabled={!isTauri}
              onClick={() => run("logs", () => backend.openFolder("logs"))}
            >
              Open Roblox logs
            </Button>
            <Button
              size="sm"
              disabled={!isTauri || busy !== null}
              onClick={() =>
                run("clear-logs", async () => {
                  const n = await backend.clearRobloxLogs();
                  return `Removed ${n} Roblox log file(s).`;
                })
              }
            >
              Clear Roblox logs
            </Button>
            <Button
              size="sm"
              disabled={!isTauri || busy !== null}
              onClick={() =>
                run("clear-lyrics", async () => {
                  await backend.clearLyricsCache();
                  return "Lyrics cache cleared. Next lookup fetches fresh from LRCLIB.";
                })
              }
            >
              Clear lyrics cache
            </Button>
            <Button
              size="sm"
              disabled={!isTauri || busy !== null}
              onClick={() =>
                run("clear-media", async () => {
                  await backend.clearMediaHistory();
                  return "Media history cleared.";
                })
              }
            >
              Clear media history
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!isTauri || busy !== null}
              onClick={() =>
                run("clear-games", async () => {
                  await backend.clearGameHistory();
                  return "Game history cleared.";
                })
              }
            >
              Clear game history
            </Button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-ink-dim">
            Settings, media history, lyrics cache and game sessions live in a SQLite database inside
            the app data folder. Nothing is uploaded anywhere.
          </p>
        </Panel>

        <Panel eyebrow="System" title="This machine">
          {info ? (
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-4 border-b border-line pb-2">
                <span className="text-ink-dim">Host</span>
                <span className="font-mono-ui truncate text-ink">{info.hostname}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-line pb-2">
                <span className="text-ink-dim">OS</span>
                <span className="font-mono-ui truncate text-ink">
                  {info.osName} {info.osVersion}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-line pb-2">
                <span className="text-ink-dim">CPU</span>
                <span className="font-mono-ui truncate text-right text-ink">{info.cpuBrand}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-ink-dim">Memory</span>
                <span className="font-mono-ui text-ink">
                  {info.totalMemoryMb > 0
                    ? `${(info.usedMemoryMb / 1024).toFixed(1)} / ${(info.totalMemoryMb / 1024).toFixed(1)} GB`
                    : "—"}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs text-ink-faint">Reading system information…</p>
          )}
        </Panel>

        <Panel eyebrow="About" title={`Larpblox ${version || ""}`}>
          <ul className="space-y-2 text-xs leading-relaxed text-ink-dim">
            <li>
              <span className="text-ink">FastFlags</span> — writes ClientAppSettings.json into every
              installed Roblox Player version, backed up once and synchronized before each launch.
            </li>
            <li>
              <span className="text-ink">Launching</span> — starts RobloxPlayerBeta.exe or
              RobloxStudioBeta.exe directly, joins places and servers through roblox:// deep links,
              applies process priority.
            </li>
            <li>
              <span className="text-ink">In-game HUD</span> — FPS measured from displayed Roblox
              frames with DXGI Desktop Duplication, customisable keystrokes, CPS counter and
              crosshair, attached to the Roblox client area with no injection.
            </li>
            <li>
              <span className="text-ink">Lyrics HUD & Music</span> — reads the Windows system media
              session and timing-corrected lyrics from LRCLIB with word-level highlighting.
            </li>
            <li>
              <span className="text-ink">Discord Rich Presence</span> — live activity from Roblox
              player logs, sent over the local Discord IPC pipe, including BloxstrapRPC lines.
            </li>
            <li>
              <span className="text-ink">Playtime history</span> — per-game session tracking in
              local SQLite.
            </li>
          </ul>
          <Notice className="mt-3">
            Larpblox does not inject code into Roblox, read or edit Roblox process memory, or modify
            your Roblox account. Everything works through files, official deep links, Windows
            capture/GSMTC APIs and Discord IPC.
          </Notice>
        </Panel>
      </div>
    </div>
  );
}
