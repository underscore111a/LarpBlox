import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Code2,
  Crosshair,
  Gauge,
  History,
  Keyboard,
  MousePointerClick,
  Play,
  Settings,
} from "lucide-react";
import { HudModules, propsFromStats } from "@/components/hud/GameHud";
import { showWelcomePopup } from "@/components/WelcomeModal";
import { useSettings } from "@/hooks/useSettings";
import {
  useFpsStats,
  useGameActivity,
  useGameHistory,
  useHudInput,
  useProcessStatus,
  useRpcStatus,
} from "@/hooks/useRoblox";
import { backend, isTauri } from "@/lib/tauri";
import { formatDuration } from "@/lib/settings";

const MODULE_CHIPS: {
  key: "showFps" | "showKeystrokes" | "showCps" | "showCrosshair";
  label: string;
  icon: typeof Gauge;
  corner: "top-right" | "bottom-left" | "bottom-right" | "center";
}[] = [
  { key: "showFps", label: "FPS", icon: Gauge, corner: "top-right" },
  { key: "showKeystrokes", label: "Keystrokes", icon: Keyboard, corner: "bottom-left" },
  { key: "showCps", label: "CPS", icon: MousePointerClick, corner: "bottom-right" },
  { key: "showCrosshair", label: "Crosshair", icon: Crosshair, corner: "center" },
];

const CHIP_POSITION: Record<string, string> = {
  "top-right": "right-3 top-3",
  "bottom-left": "left-3 bottom-3",
  "bottom-right": "right-3 bottom-3",
  center: "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
};

export function Launcher() {
  const navigate = useNavigate();
  const { settings, update } = useSettings();
  const process = useProcessStatus();
  const activity = useGameActivity();
  const stats = useFpsStats();
  const input = useHudInput();
  const rpc = useRpcStatus();
  const { stats: gameStats } = useGameHistory();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key);
    setNotice(null);
    try {
      const result = await action();
      setNotice({ text: typeof result === "string" && result ? result : "Done.", error: false });
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const live = propsFromStats(stats, input);
  const demo = stats.fps == null && !stats.attached;

  const toggleModule = (key: (typeof MODULE_CHIPS)[number]["key"]) =>
    update((prev) => ({
      ...prev,
      hud: { ...prev.hud, [key]: !prev.hud[key] },
    }));

  return (
    <div className="relative flex min-h-full flex-col overflow-hidden bg-bg text-ink">
      {/* Monochrome grid backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "linear-gradient(rgb(var(--border) / 0.55) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--border) / 0.55) 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          maskImage: "radial-gradient(ellipse at 50% 40%, black 20%, transparent 78%)",
          WebkitMaskImage: "radial-gradient(ellipse at 50% 40%, black 20%, transparent 78%)",
        }}
      />
      <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full border border-line opacity-60" />
      <div className="pointer-events-none absolute -bottom-52 -left-32 h-[440px] w-[440px] rotate-12 border border-line opacity-50" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1180px] flex-1 flex-col px-7 py-7">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-6 w-6 items-center justify-center bg-ink font-mono-ui text-[11px] font-bold leading-none text-bg">
              L
            </span>
            <span className="font-mono-ui text-[10px] uppercase tracking-[0.26em] text-ink-dim">
              Roblox client companion
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-2 border border-line bg-bg-1 px-2.5 py-1 font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-dim">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  process.robloxRunning ? "bg-ok" : "bg-ink-faint"
                }`}
              />
              {process.robloxRunning ? "Roblox running" : "Roblox offline"}
            </span>
            <span className="flex items-center gap-2 border border-line bg-bg-1 px-2.5 py-1 font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-dim">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  rpc.connected ? "bg-ok" : "bg-ink-faint"
                }`}
              />
              RPC {rpc.connected ? "connected" : "idle"}
            </span>
          </div>
        </header>

        <div className="grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.02fr_0.98fr]">
          {/* Left: launcher actions */}
          <div className="min-w-0">
            <p className="font-mono-ui text-[10px] uppercase tracking-[0.3em] text-ink-faint">
              Launcher
            </p>
            <h1 className="mt-3 font-mono-ui text-[72px] font-black leading-[0.82] tracking-[-0.05em] text-ink sm:text-[92px]">
              LARP
              <br />
              <span
                className="text-transparent"
                style={{ WebkitTextStroke: "1.5px rgb(var(--ink))" }}
              >
                BLOX
              </span>
            </h1>
            <p className="mt-5 max-w-md text-[13px] leading-relaxed text-ink-dim">
              Start Roblox or Studio with one click. FastFlags sync automatically, the in-game HUD
              attaches to the Roblox window, and Discord Rich Presence comes along for the ride.
            </p>

            <div className="mt-7 max-w-[460px] space-y-3">
              <button
                type="button"
                disabled={!isTauri || busy !== null}
                onClick={() => {
                  showWelcomePopup();
                  run("roblox", () => backend.launchRoblox());
                }}
                className="group flex w-full items-center justify-between gap-4 border border-accent bg-accent px-5 py-4 text-left text-accent-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="flex items-center gap-3">
                  <Play size={18} fill="currentColor" strokeWidth={0} className="shrink-0" />
                  <span>
                    <span className="block font-mono-ui text-[15px] font-extrabold uppercase tracking-[0.14em]">
                      {busy === "roblox" ? "Launching…" : "Launch Roblox"}
                    </span>
                    <span className="mt-0.5 block text-[11px] opacity-70">
                      Roblox Player · syncs FastFlags first
                    </span>
                  </span>
                </span>
                <ArrowRight
                  size={18}
                  className="shrink-0 transition-transform group-hover:translate-x-0.5"
                />
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!isTauri || busy !== null}
                  onClick={() => run("studio", () => backend.launchStudio())}
                  className="group flex items-center justify-between gap-2 border border-line-strong bg-bg-1 px-4 py-3 text-left transition hover:border-ink hover:bg-bg-2 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span className="flex items-center gap-2.5">
                    <Code2 size={16} strokeWidth={1.8} />
                    <span>
                      <span className="block font-mono-ui text-[11px] font-bold uppercase tracking-[0.14em]">
                        {busy === "studio" ? "Opening…" : "Roblox Studio"}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-ink-faint">
                        Launch Studio
                      </span>
                    </span>
                  </span>
                  <ArrowRight size={14} className="text-ink-faint group-hover:text-ink" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/settings")}
                  className="group flex items-center justify-between gap-2 border border-line-strong bg-bg-1 px-4 py-3 text-left transition hover:border-ink hover:bg-bg-2"
                >
                  <span className="flex items-center gap-2.5">
                    <Settings size={16} strokeWidth={1.8} />
                    <span>
                      <span className="block font-mono-ui text-[11px] font-bold uppercase tracking-[0.14em]">
                        Configure Settings
                      </span>
                      <span className="mt-0.5 block text-[10px] text-ink-faint">
                        Open the full client UI
                      </span>
                    </span>
                  </span>
                  <ArrowRight size={14} className="text-ink-faint group-hover:text-ink" />
                </button>
              </div>

              {notice ? (
                <div
                  className={`border px-3 py-2 text-xs ${
                    notice.error
                      ? "border-bad/60 bg-bg-2 text-bad"
                      : "border-line-strong bg-bg-2 text-ink-dim"
                  }`}
                >
                  {notice.text}
                </div>
              ) : null}
            </div>

            <div className="mt-7 flex max-w-[460px] flex-wrap gap-x-6 gap-y-2 border-t border-line pt-4 font-mono-ui text-[10px] uppercase tracking-[0.14em] text-ink-faint">
              <span>
                Playtime{" "}
                <span className="text-ink-dim">{formatDuration(gameStats.totalSeconds)}</span>
              </span>
              <span>
                Sessions <span className="text-ink-dim">{gameStats.sessionCount}</span>
              </span>
              <span>
                Activity{" "}
                <span className="text-ink-dim">
                  {activity.inGame ? activity.name ?? "In game" : process.robloxRunning ? "Browsing" : "Idle"}
                </span>
              </span>
              <button
                type="button"
                onClick={() => navigate("/history")}
                className="flex items-center gap-1 text-ink-dim hover:text-ink"
              >
                <History size={11} /> History
              </button>
            </div>
          </div>

          {/* Right: in-game HUD preview */}
          <div className="min-w-0">
            <div className="border border-line bg-bg-1">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div>
                  <p className="font-mono-ui text-[9px] uppercase tracking-[0.22em] text-ink-faint">
                    In-game overlay
                  </p>
                  <h2 className="mt-0.5 text-[13px] font-semibold text-ink">
                    HUD preview · attached to Roblox
                  </h2>
                </div>
                <span className="font-mono-ui text-[9px] uppercase tracking-[0.18em] text-ink-faint">
                  {stats.attached ? `${Math.round(stats.fps ?? 0)} FPS live` : "Preview"}
                </span>
              </div>

              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#070707]">
                <div
                  className="absolute inset-0"
                  style={{
                    backgroundImage:
                      "linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
                    backgroundSize: "38px 38px",
                  }}
                />
                <div className="absolute -left-10 top-[34%] h-44 w-44 rotate-[20deg] border border-white/10 bg-white/[0.035]" />
                <div className="absolute right-[24%] top-12 h-24 w-24 rounded-full border border-white/10 bg-white/[0.03]" />
                <div className="absolute bottom-[-18%] left-[26%] h-48 w-64 -rotate-12 border border-white/[0.07] bg-white/[0.025]" />
                <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black to-transparent" />

                <div className="absolute left-4 top-4 font-mono-ui text-[9px] uppercase tracking-[0.22em] text-white/30">
                  {demo ? "Demo values · live HUD attaches in game" : "Live from Roblox window"}
                </div>

                <HudModules
                  hud={settings.hud}
                  fps={demo ? 144 : live.fps}
                  frameTimeMs={demo ? 6.9 : live.frameTimeMs}
                  pressedKeys={demo ? ["KeyW"] : live.pressedKeys}
                  cpsLeft={demo ? 7 : live.cpsLeft}
                  cpsRight={demo ? 3 : live.cpsRight}
                  preview
                />
              </div>

              <div className="flex flex-wrap gap-2 border-t border-line p-3">
                {MODULE_CHIPS.map(({ key, label, icon: Icon, corner }) => {
                  const active = settings.hud[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleModule(key)}
                      title={`${active ? "Hide" : "Show"} ${label} · ${CHIP_POSITION[corner]}`}
                      className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-mono-ui text-[9px] uppercase tracking-[0.14em] transition-colors ${
                        active
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-line text-ink-faint hover:border-line-strong hover:text-ink"
                      }`}
                    >
                      <Icon size={11} strokeWidth={1.8} />
                      {label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => navigate("/fps")}
                  className="ml-auto flex items-center gap-1.5 border border-line px-2.5 py-1.5 font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-dim transition hover:border-line-strong hover:text-ink"
                >
                  Configure HUD <ArrowRight size={11} />
                </button>
              </div>
            </div>

            <p className="mt-2.5 text-[11px] leading-relaxed text-ink-dim">
              Toggle modules right here. The overlay only appears inside the Roblox window while
              Roblox is in front — alt-tab and it vanishes with the game.
            </p>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 font-mono-ui text-[9px] uppercase tracking-[0.18em] text-ink-faint">
          <span>Larpblox · launcher</span>
          <span>
            {settings.shortcuts.toggleFpsHud} toggle HUD · {settings.shortcuts.toggleOverlay} toggle
            lyrics · Configure Settings for the full UI
          </span>
        </footer>
      </div>
    </div>
  );
}
