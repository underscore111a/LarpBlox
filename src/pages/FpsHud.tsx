import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  ColorField,
  Select,
  SettingRow,
  Toggle,
  ValueSlider,
} from "@/components/ui/Controls";
import { HudModules, keyLabel, propsFromStats } from "@/components/hud/GameHud";
import { useSettings } from "@/hooks/useSettings";
import { useFpsStats, useHudInput } from "@/hooks/useRoblox";
import { DEFAULT_HUD, DEFAULT_HUD_BINDINGS } from "@/lib/settings";
import type { HudBindings, HudCorner, HudSettings } from "@/types";

const CORNERS: { value: HudCorner; label: string }[] = [
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
];

const BINDING_ROWS: { key: keyof HudBindings; label: string; hint: string }[] = [
  { key: "up", label: "Forward", hint: "Top key in the WASD cluster" },
  { key: "left", label: "Left", hint: "Left key" },
  { key: "down", label: "Back", hint: "Bottom key" },
  { key: "right", label: "Right", hint: "Right key" },
  { key: "jump", label: "Jump / Space bar", hint: "Wide bar beneath WASD" },
  { key: "sprint", label: "Sprint", hint: "SPRINT indicator" },
  { key: "attack", label: "Left click", hint: "Mouse button in key cluster" },
  { key: "use", label: "Right click", hint: "Mouse button in key cluster" },
];

function KeyBinder({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (code: string) => void;
}) {
  const [capturing, setCapturing] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!capturing) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setCapturing(false);
        return;
      }
      if (!event.code) return;
      onChangeRef.current(event.code);
      setCapturing(false);
    };
    const onMouse = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const map = ["MouseLeft", "MouseMiddle", "MouseRight", "Mouse4", "Mouse5"];
      const code = map[event.button];
      if (!code) return;
      onChangeRef.current(code);
      setCapturing(false);
    };
    const onContext = (event: Event) => event.preventDefault();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse, true);
    window.addEventListener("contextmenu", onContext, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse, true);
      window.removeEventListener("contextmenu", onContext, true);
    };
  }, [capturing]);

  return (
    <button
      type="button"
      onClick={() => setCapturing((v) => !v)}
      title={capturing ? "Press any key or mouse button. Escape cancels." : `Rebind ${label}`}
      className={`flex h-9 w-full items-center justify-between gap-2 border px-2.5 font-mono-ui text-[11px] uppercase tracking-wide transition-colors ${
        capturing
          ? "border-accent bg-bg-3 text-ink"
          : "border-line bg-bg text-ink hover:border-line-strong"
      }`}
    >
      <span className="truncate">{capturing ? "PRESS A KEY…" : keyLabel(value)}</span>
      <span className="shrink-0 text-[9px] tracking-[0.14em] text-ink-faint">
        {capturing ? "ESC" : value.startsWith("Mouse") ? "MOUSE" : "KEY"}
      </span>
    </button>
  );
}

export function FpsHudPage() {
  const { settings, update } = useSettings();
  const stats = useFpsStats();
  const input = useHudInput();
  const hud = settings.hud;

  const setHud = (patch: Partial<HudSettings>) =>
    update((prev) => ({ ...prev, hud: { ...prev.hud, ...patch } }));

  const setKeystrokes = (patch: Partial<HudSettings["keystrokes"]>) =>
    update((prev) => ({
      ...prev,
      hud: { ...prev.hud, keystrokes: { ...prev.hud.keystrokes, ...patch } },
    }));

  const setBinding = (key: keyof HudBindings, code: string) =>
    update((prev) => ({
      ...prev,
      hud: {
        ...prev.hud,
        keystrokes: {
          ...prev.hud.keystrokes,
          bindings: { ...prev.hud.keystrokes.bindings, [key]: code },
        },
      },
    }));

  const setCps = (patch: Partial<HudSettings["cps"]>) =>
    update((prev) => ({
      ...prev,
      hud: { ...prev.hud, cps: { ...prev.hud.cps, ...patch } },
    }));

  const live = propsFromStats(stats, input);
  const demo = stats.fps == null && !stats.attached;
  const previewFps = demo ? 144 : live.fps;
  const previewFrame = demo ? 6.9 : live.frameTimeMs;
  const previewPressed = demo ? ["KeyW"] : live.pressedKeys;
  const previewLeft = demo ? 7 : live.cpsLeft;
  const previewRight = demo ? 3 : live.cpsRight;

  const sourceLabel =
    stats.source === "dxgi"
      ? "DXGI DESKTOP DUPLICATION"
      : stats.source === "wgc"
        ? "WGC FALLBACK"
        : "NOT MEASURING";

  return (
    <div>
      <PageHeader
        title="HUD"
        description="In-game overlay: FPS, keystrokes, CPS and a crosshair. It lives inside the Roblox client area as a transparent click-through layer, appears only while Roblox is the foreground window, and disappears the moment you alt-tab."
        actions={
          <Button
            variant={hud.enabled ? "secondary" : "primary"}
            onClick={() => setHud({ enabled: !hud.enabled })}
          >
            {hud.enabled ? "Disable HUD" : "Enable HUD"}
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Panel
            eyebrow="Preview fixture"
            title="Live HUD preview"
            actions={
              <div className="flex items-center gap-1.5">
                <Badge tone={stats.attached ? "ok" : "neutral"}>
                  {stats.attached ? "ON ROBLOX" : "IDLE"}
                </Badge>
                <Badge tone={hud.enabled ? "ok" : "neutral"}>
                  {hud.enabled ? "HUD ON" : "HUD OFF"}
                </Badge>
              </div>
            }
          >
            <div className="relative aspect-[16/9] w-full overflow-hidden border border-line bg-[#080808]">
              <div
                className="absolute inset-0 opacity-70"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(255,255,255,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.055) 1px, transparent 1px)",
                  backgroundSize: "42px 42px",
                }}
              />
              <div className="absolute -left-16 top-[38%] h-52 w-52 rotate-[18deg] border border-white/10 bg-white/[0.035]" />
              <div className="absolute right-[22%] top-10 h-28 w-28 rounded-full border border-white/10 bg-white/[0.03]" />
              <div className="absolute bottom-[-12%] left-[28%] h-56 w-72 -rotate-12 border border-white/[0.07] bg-white/[0.025]" />
              <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black to-transparent" />
              <div className="absolute left-3 top-2.5 font-mono-ui text-[9px] uppercase tracking-[0.22em] text-white/35">
                {demo ? "Preview fixture · demo values" : "Live preview · real values"}
              </div>
              <div className="absolute right-3 top-2.5 font-mono-ui text-[9px] uppercase tracking-[0.22em] text-white/35">
                Roblox client area
              </div>
              <HudModules
                hud={hud}
                fps={previewFps}
                frameTimeMs={previewFrame}
                pressedKeys={previewPressed}
                cpsLeft={previewLeft}
                cpsRight={previewRight}
                preview
              />
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-ink-dim">
              The fixture renders the exact same component as the overlay window, so colours, sizes,
              bindings and positions match what you see over Roblox. When the HUD is attached and
              measuring, it switches to live values automatically.
            </p>
          </Panel>

          <Panel eyebrow="Modules" title="What appears in the HUD">
            <SettingRow
              title="FPS counter"
              description="Frame rate measured from real displayed frames of the Roblox window (DXGI Desktop Duplication). Accurate even when Roblox renders above 100 FPS."
              control={
                <div className="flex items-center gap-2">
                  <Select
                    label="FPS corner"
                    value={hud.fpsPosition}
                    options={CORNERS}
                    onChange={(value) => setHud({ fpsPosition: value })}
                  />
                  <Toggle
                    label="Show FPS module"
                    checked={hud.showFps}
                    onChange={(value) => setHud({ showFps: value })}
                  />
                </div>
              }
            />
            <SettingRow
              title="Keystrokes"
              description="Pressable WASD cluster with space bar, sprint indicator and mouse buttons. Fully rebindable below."
              control={
                <div className="flex items-center gap-2">
                  <Select
                    label="Keystrokes corner"
                    value={hud.keystrokesPosition}
                    options={CORNERS}
                    onChange={(value) => setHud({ keystrokesPosition: value })}
                  />
                  <Toggle
                    label="Show keystrokes module"
                    checked={hud.showKeystrokes}
                    onChange={(value) => setHud({ showKeystrokes: value })}
                  />
                </div>
              }
            />
            <SettingRow
              title="CPS counter"
              description="Left and right clicks per second, counted over a rolling one-second window while Roblox is focused."
              control={
                <div className="flex items-center gap-2">
                  <Select
                    label="CPS corner"
                    value={hud.cpsPosition}
                    options={CORNERS}
                    onChange={(value) => setHud({ cpsPosition: value })}
                  />
                  <Toggle
                    label="Show CPS module"
                    checked={hud.showCps}
                    onChange={(value) => setHud({ showCps: value })}
                  />
                </div>
              }
            />
            <SettingRow
              title="Crosshair"
              description="Always centred in the Roblox viewport. Shape, colour, size, gap, thickness, outline and opacity live in their own Crosshair tab."
              control={
                <Link
                  to="/crosshair"
                  className="inline-flex h-8 items-center border border-line bg-bg px-3 font-mono-ui text-[10px] uppercase tracking-[0.14em] text-ink-dim transition-colors hover:border-ink hover:text-ink"
                >
                  Open Crosshair tab →
                </Link>
              }
            />
            <SettingRow
              title="Show frame time"
              description="Adds the milliseconds-per-frame value next to the FPS number."
              control={
                <Toggle
                  label="Show frame time"
                  checked={hud.showFrameTime}
                  onChange={(value) => setHud({ showFrameTime: value })}
                />
              }
            />
            <SettingRow
              title="Show FPS label"
              description="Displays the small FPS caption next to the number."
              control={
                <Toggle
                  label="Show FPS label"
                  checked={hud.showFpsLabel}
                  onChange={(value) => setHud({ showFpsLabel: value })}
                />
              }
            />
          </Panel>

          <Panel
            eyebrow="Keystrokes"
            title="Keys and mouse buttons"
            actions={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setKeystrokes({ bindings: { ...DEFAULT_HUD_BINDINGS } })}
              >
                Reset keys
              </Button>
            }
          >
            <SettingRow
              title="Key size"
              description="Size of every key cap in the cluster. The space bar and mouse row scale with it."
              control={
                <div className="w-44">
                  <ValueSlider
                    label="Key size"
                    value={hud.keystrokes.keySize}
                    min={30}
                    max={76}
                    step={2}
                    onChange={(value) => setKeystrokes({ keySize: value })}
                    format={(v) => `${Math.round(v)} px`}
                  />
                </div>
              }
            />
            <SettingRow
              title="Space bar"
              description="Wide jump key under the WASD cluster."
              control={
                <Toggle
                  label="Show space bar"
                  checked={hud.keystrokes.showSpace}
                  onChange={(value) => setKeystrokes({ showSpace: value })}
                />
              }
            />
            <SettingRow
              title="Sprint indicator"
              description="Highlights when your sprint key is held."
              control={
                <Toggle
                  label="Show sprint indicator"
                  checked={hud.keystrokes.showSprint}
                  onChange={(value) => setKeystrokes({ showSprint: value })}
                />
              }
            />
            <SettingRow
              title="Mouse buttons"
              description="Shows the left and right click boxes in the key cluster."
              control={
                <Toggle
                  label="Show mouse buttons"
                  checked={hud.keystrokes.showMouse}
                  onChange={(value) => setKeystrokes({ showMouse: value })}
                />
              }
            />

            <div className="mt-4">
              <p className="mb-2 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                Bindings · click a key then press any keyboard key or mouse button
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {BINDING_ROWS.map((row) => (
                  <div key={row.key} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] text-ink">{row.label}</p>
                      <p className="truncate text-[10px] text-ink-faint">{row.hint}</p>
                    </div>
                    <div className="w-28 shrink-0">
                      <KeyBinder
                        label={row.label}
                        value={hud.keystrokes.bindings[row.key]}
                        onChange={(code) => setBinding(row.key, code)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Panel eyebrow="Live measurement" title="FPS source">
            <div className="flex items-end justify-between">
              <div>
                <p className="font-mono-ui text-5xl font-semibold leading-none tracking-tight text-ink tabular-nums">
                  {stats.fps != null ? Math.round(stats.fps) : "—"}
                </p>
                <p className="mt-1 font-mono-ui text-[10px] uppercase tracking-[0.2em] text-ink-faint">
                  FPS
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono-ui text-lg leading-none text-ink tabular-nums">
                  {stats.frameTimeMs != null ? stats.frameTimeMs.toFixed(1) : "—"}
                </p>
                <p className="mt-1 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                  ms / frame
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-dim">Source</span>
                <Badge tone={stats.source === "dxgi" ? "ok" : stats.source === "wgc" ? "warn" : "neutral"}>
                  {sourceLabel}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Attached to Roblox window</span>
                <Badge tone={stats.attached ? "ok" : "neutral"}>
                  {stats.attached ? "VISIBLE IN GAME" : "NOT SHOWN"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Roblox foreground</span>
                <Badge tone={stats.foreground ? "ok" : "neutral"}>
                  {stats.foreground ? "YES" : "NO"}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Roblox process</span>
                <Badge tone={stats.robloxRunning ? "ok" : "neutral"}>
                  {stats.robloxRunning ? "RUNNING" : "NOT RUNNING"}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-dim">Pressed keys</span>
                <span className="truncate font-mono-ui text-[10px] uppercase tracking-wide text-ink">
                  {live.pressedKeys.length
                    ? live.pressedKeys.map(keyLabel).join(" ")
                    : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Clicks / second</span>
                <span className="font-mono-ui text-[11px] text-ink">
                  {live.cpsLeft} LMB · {live.cpsRight} RMB
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Shortcut</span>
                <span className="font-mono-ui text-[11px] text-ink">
                  {settings.shortcuts.toggleFpsHud || "—"}
                </span>
              </div>
            </div>

            {stats.error ? (
              <p className="mt-3 border-l-2 border-bad bg-bg-2 px-3 py-2 text-[11px] leading-relaxed text-bad">
                {stats.error}
              </p>
            ) : null}
          </Panel>

          <Panel eyebrow="Style" title="Look and feel">
            <SettingRow
              title="Background opacity"
              description="Transparency of every HUD panel."
              control={
                <div className="w-40">
                  <ValueSlider
                    label="Opacity"
                    value={hud.opacity}
                    min={0.15}
                    max={1}
                    step={0.01}
                    onChange={(value) => setHud({ opacity: value })}
                    format={(v) => `${Math.round(v * 100)}%`}
                  />
                </div>
              }
            />
            <SettingRow
              title="HUD scale"
              description="Scales every module uniformly."
              control={
                <div className="w-40">
                  <ValueSlider
                    label="Scale"
                    value={hud.scale}
                    min={0.7}
                    max={1.6}
                    step={0.05}
                    onChange={(value) => setHud({ scale: value })}
                    format={(v) => `${Math.round(v * 100)}%`}
                  />
                </div>
              }
            />
            <SettingRow
              title="Colors"
              description="Panel background, text, and the highlight used when a key is pressed."
              control={
                <div className="flex flex-col items-end gap-2">
                  <ColorField
                    label="Background"
                    value={hud.backgroundColor}
                    onChange={(value) => setHud({ backgroundColor: value })}
                  />
                  <ColorField
                    label="Text"
                    value={hud.textColor}
                    onChange={(value) => setHud({ textColor: value })}
                  />
                  <ColorField
                    label="Accent"
                    value={hud.accentColor}
                    onChange={(value) => setHud({ accentColor: value })}
                  />
                </div>
              }
            />
            <div className="flex justify-end pt-3">
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setHud({
                    opacity: DEFAULT_HUD.opacity,
                    scale: DEFAULT_HUD.scale,
                    backgroundColor: DEFAULT_HUD.backgroundColor,
                    textColor: DEFAULT_HUD.textColor,
                    accentColor: DEFAULT_HUD.accentColor,
                  })
                }
              >
                Reset style
              </Button>
            </div>
          </Panel>

          <Panel eyebrow="CPS" title="Click counter">
            <SettingRow
              title="Show LMB / RMB labels"
              description="Prints the mouse button name inside each CPS box."
              control={
                <Toggle
                  label="Show CPS labels"
                  checked={hud.cps.showLabels}
                  onChange={(value) => setCps({ showLabels: value })}
                />
              }
            />
            <SettingRow
              title="Show total"
              description="Adds a combined left + right CPS box."
              control={
                <Toggle
                  label="Show CPS total"
                  checked={hud.cps.showTotal}
                  onChange={(value) => setCps({ showTotal: value })}
                />
              }
            />
          </Panel>

          <Panel eyebrow="How it works" title="Attached, accurate, no injection">
            <ul className="space-y-2 text-xs leading-relaxed text-ink-dim">
              <li>
                <span className="text-ink">1.</span> The worker finds Roblox&apos;s main window and
                reads its exact client rectangle, then sizes and moves the transparent overlay
                window onto that rectangle every 40 ms.
              </li>
              <li>
                <span className="text-ink">2.</span> The overlay only shows while Roblox is running,
                not minimized, and owns the foreground. Alt-tab, minimize or close Roblox and it
                hides instantly — it is never left floating on the desktop.
              </li>
              <li>
                <span className="text-ink">3.</span> FPS comes from DXGI Desktop Duplication:
                each composed desktop frame with changed pixels inside the Roblox viewport is
                counted. That tracks Roblox&apos;s real rendered frame rate (100–150+ FPS) instead of
                Window Graphics Capture, which throttles to about a third of the monitor refresh.
                If duplication is unavailable, the WGC fallback takes over.
              </li>
              <li>
                <span className="text-ink">4.</span> Keystrokes and CPS are read with{" "}
                <span className="font-mono-ui">GetAsyncKeyState</span> while Roblox is foreground —
                no keyboard hooks, no injection, and nothing is recorded when Roblox is not focused.
              </li>
              <li>
                <span className="text-ink">5.</span> The crosshair is simply centred inside that same
                client-area window, so it stays pixel-locked to the middle of the Roblox viewport.
              </li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
