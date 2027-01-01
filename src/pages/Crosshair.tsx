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
import { HudModules } from "@/components/hud/GameHud";
import { useSettings } from "@/hooks/useSettings";
import { useFpsStats } from "@/hooks/useRoblox";
import { DEFAULT_HUD } from "@/lib/settings";
import type { CrosshairStyle } from "@/types";

const CROSSHAIR_STYLES: { value: CrosshairStyle; label: string }[] = [
  { value: "cross", label: "Cross" },
  { value: "cross-dot", label: "Cross + dot" },
  { value: "dot", label: "Dot" },
  { value: "circle", label: "Circle" },
  { value: "t-cross", label: "T cross" },
];

const COLOR_PRESETS: { label: string; value: string }[] = [
  { label: "White", value: "#FFFFFF" },
  { label: "Black", value: "#000000" },
  { label: "Green", value: "#4DFF88" },
  { label: "Cyan", value: "#4DD2FF" },
  { label: "Red", value: "#FF4D4D" },
  { label: "Yellow", value: "#FFE14D" },
  { label: "Magenta", value: "#FF4DFF" },
];

const PRESETS: { name: string; patch: Partial<typeof DEFAULT_HUD.crosshair> }[] = [
  {
    name: "Classic",
    patch: { style: "cross", color: "#FFFFFF", size: 9, gap: 4, thickness: 2, outline: true, opacity: 0.95 },
  },
  {
    name: "Precise dot",
    patch: { style: "dot", color: "#FFFFFF", size: 9, gap: 0, thickness: 2, outline: true, opacity: 0.95 },
  },
  {
    name: "Green cross",
    patch: { style: "cross", color: "#4DFF88", size: 10, gap: 3, thickness: 2, outline: true, opacity: 1 },
  },
  {
    name: "Sniper ring",
    patch: { style: "circle", color: "#FFFFFF", size: 14, gap: 0, thickness: 1, outline: false, opacity: 0.9 },
  },
  {
    name: "Minimal",
    patch: { style: "cross-dot", color: "#FFFFFF", size: 6, gap: 2, thickness: 1, outline: false, opacity: 0.8 },
  },
];

export function CrosshairPage() {
  const { settings, update } = useSettings();
  const stats = useFpsStats();
  const hud = settings.hud;
  const x = hud.crosshair;

  const setCrosshair = (patch: Partial<typeof x>) =>
    update((prev) => ({
      ...prev,
      hud: { ...prev.hud, crosshair: { ...prev.hud.crosshair, ...patch } },
    }));

  const setShowCrosshair = (value: boolean) =>
    update((prev) => ({ ...prev, hud: { ...prev.hud, showCrosshair: value } }));

  const previewHud = {
    ...hud,
    showFps: false,
    showKeystrokes: false,
    showCps: false,
    showCrosshair: true,
  };

  return (
    <div>
      <PageHeader
        title="Crosshair"
        description="A dedicated reticle editor for the in-game HUD. Everything here updates the crosshair inside the Roblox client area live — style, colour, size, gap, thickness, outline and opacity."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={hud.showCrosshair ? "ok" : "neutral"}>
              {hud.showCrosshair ? "SHOWN IN GAME" : "HIDDEN"}
            </Badge>
            <Button
              variant={hud.showCrosshair ? "secondary" : "primary"}
              onClick={() => setShowCrosshair(!hud.showCrosshair)}
            >
              {hud.showCrosshair ? "Hide crosshair" : "Show crosshair"}
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <Panel
            eyebrow="Preview"
            title="Centre of the Roblox viewport"
            actions={
              <Badge tone={stats.attached ? "ok" : "neutral"}>
                {stats.attached ? "ATTACHED TO ROBLOX" : "PREVIEW"}
              </Badge>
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
              <div className="pointer-events-none absolute inset-x-1/2 inset-y-0 border-x border-dashed border-white/[0.06]" />
              <div className="pointer-events-none absolute inset-y-1/2 inset-x-0 border-y border-dashed border-white/[0.06]" />
              <div className="absolute left-3 top-2.5 font-mono-ui text-[9px] uppercase tracking-[0.22em] text-white/35">
                Crosshair preview
              </div>
              <div className="absolute right-3 top-2.5 font-mono-ui text-[9px] uppercase tracking-[0.22em] text-white/35">
                {CROSSHAIR_STYLES.find((s) => s.value === x.style)?.label ?? x.style} ·{" "}
                {Math.round(x.size)}px · {Math.round(x.thickness)}px
              </div>
              <HudModules
                hud={previewHud}
                fps={null}
                frameTimeMs={null}
                pressedKeys={[]}
                cpsLeft={0}
                cpsRight={0}
                preview
              />
              {!hud.showCrosshair ? (
                <div className="absolute inset-x-0 bottom-3 text-center font-mono-ui text-[10px] uppercase tracking-[0.18em] text-white/40">
                  Crosshair is currently hidden
                </div>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={hud.showCrosshair ? "secondary" : "primary"}
                onClick={() => setShowCrosshair(true)}
              >
                Enable crosshair
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCrosshair({ ...DEFAULT_HUD.crosshair })}>
                Reset all
              </Button>
              <Link
                to="/fps"
                className="ml-auto font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-dim underline decoration-line underline-offset-4 hover:text-ink"
              >
                Back to HUD
              </Link>
            </div>
          </Panel>

          <Panel eyebrow="Presets" title="Quick loadouts">
            <div className="grid gap-2 sm:grid-cols-2">
              {PRESETS.map((preset) => {
                const active = (Object.keys(preset.patch) as (keyof typeof x)[]).every(
                  (key) => x[key] === preset.patch[key]
                );
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      update((prev) => ({
                        ...prev,
                        hud: {
                          ...prev.hud,
                          showCrosshair: true,
                          crosshair: { ...prev.hud.crosshair, ...preset.patch },
                        },
                      }))
                    }
                    className={`flex items-center justify-between gap-3 border px-3 py-2.5 text-left transition-colors ${
                      active
                        ? "border-accent bg-accent/10 text-ink"
                        : "border-line bg-bg-1 text-ink-dim hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[12px] font-medium text-ink">
                        {preset.name}
                      </span>
                      <span className="block truncate font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-faint">
                        {preset.patch.style} · {preset.patch.size}px · {preset.patch.color}
                      </span>
                    </span>
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-line"
                      style={{ background: preset.patch.color }}
                    />
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel eyebrow="Shape" title="Reticle style">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CROSSHAIR_STYLES.map((style) => {
                const active = x.style === style.value;
                return (
                  <button
                    key={style.value}
                    type="button"
                    onClick={() => setCrosshair({ style: style.value })}
                    className={`flex flex-col items-center gap-2 border px-2 py-3 transition-colors ${
                      active
                        ? "border-accent bg-accent/10 text-ink"
                        : "border-line bg-bg-1 text-ink-dim hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    <StyleGlyph style={style.value} active={active} />
                    <span className="font-mono-ui text-[9px] uppercase tracking-[0.12em]">
                      {style.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Panel eyebrow="Display" title="Visibility">
            <SettingRow
              title="Show crosshair"
              description="Draws the reticle at the centre of the Roblox window whenever the HUD is attached."
              control={
                <Toggle
                  label="Show crosshair"
                  checked={hud.showCrosshair}
                  onChange={setShowCrosshair}
                />
              }
            />
            <SettingRow
              title="Master HUD"
              description="The crosshair needs the in-game HUD enabled to appear over Roblox."
              control={
                <Badge tone={hud.enabled ? "ok" : "warn"}>
                  {hud.enabled ? "HUD ENABLED" : "HUD DISABLED"}
                </Badge>
              }
            />
          </Panel>

          <Panel eyebrow="Colour" title="Reticle colour">
            <div className="mb-3 flex flex-wrap gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  title={preset.label}
                  aria-label={`${preset.label} crosshair`}
                  onClick={() => setCrosshair({ color: preset.value })}
                  className={`h-7 w-7 border transition-transform hover:scale-105 ${
                    x.color === preset.value ? "border-accent ring-1 ring-accent" : "border-line-strong"
                  }`}
                  style={{ background: preset.value }}
                />
              ))}
            </div>
            <SettingRow
              title="Custom colour"
              description="Any hex colour for the reticle."
              control={
                <ColorField
                  label="Crosshair color"
                  value={x.color}
                  onChange={(value) => setCrosshair({ color: value })}
                />
              }
            />
            <SettingRow
              title="Opacity"
              description="Crosshair transparency."
              control={
                <div className="w-40">
                  <ValueSlider
                    label="Crosshair opacity"
                    value={x.opacity}
                    min={0.2}
                    max={1}
                    step={0.05}
                    onChange={(value) => setCrosshair({ opacity: value })}
                    format={(v) => `${Math.round(v * 100)}%`}
                  />
                </div>
              }
            />
          </Panel>

          <Panel eyebrow="Geometry" title="Size and stroke">
            <SettingRow
              title="Size"
              description="Length of each arm / ring radius."
              control={
                <div className="w-40">
                  <ValueSlider
                    label="Crosshair size"
                    value={x.size}
                    min={2}
                    max={40}
                    step={1}
                    onChange={(value) => setCrosshair({ size: value })}
                    format={(v) => `${Math.round(v)} px`}
                  />
                </div>
              }
            />
            <SettingRow
              title="Gap"
              description="Empty space between the centre and the arms. Zero joins them."
              control={
                <div className="w-40">
                  <ValueSlider
                    label="Crosshair gap"
                    value={x.gap}
                    min={0}
                    max={24}
                    step={1}
                    onChange={(value) => setCrosshair({ gap: value })}
                    format={(v) => `${Math.round(v)} px`}
                  />
                </div>
              }
            />
            <SettingRow
              title="Thickness"
              description="Stroke width of the reticle."
              control={
                <div className="w-40">
                  <ValueSlider
                    label="Crosshair thickness"
                    value={x.thickness}
                    min={1}
                    max={8}
                    step={1}
                    onChange={(value) => setCrosshair({ thickness: value })}
                    format={(v) => `${Math.round(v)} px`}
                  />
                </div>
              }
            />
            <SettingRow
              title="Outline"
              description="Draws a dark border around the reticle so it stays readable on bright scenes."
              control={
                <Toggle
                  label="Crosshair outline"
                  checked={x.outline}
                  onChange={(value) => setCrosshair({ outline: value })}
                />
              }
            />
            <div className="flex justify-end pt-3">
              <Button size="sm" variant="ghost" onClick={() => setCrosshair({ ...DEFAULT_HUD.crosshair })}>
                Reset crosshair
              </Button>
            </div>
          </Panel>

          <Panel eyebrow="Current values" title="Readout">
            <div className="space-y-2 text-xs">
              {[
                ["Style", x.style],
                ["Colour", x.color],
                ["Size", `${Math.round(x.size)} px`],
                ["Gap", `${Math.round(x.gap)} px`],
                ["Thickness", `${Math.round(x.thickness)} px`],
                ["Outline", x.outline ? "on" : "off"],
                ["Opacity", `${Math.round(x.opacity * 100)}%`],
                ["HUD scale", `${Math.round(hud.scale * 100)}%`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <span className="text-ink-dim">{label}</span>
                  <span className="font-mono-ui text-[11px] uppercase tracking-wide text-ink">
                    {value}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function StyleGlyph({ style, active }: { style: CrosshairStyle; active: boolean }) {
  const color = active ? "rgb(var(--accent-fg))" : "currentColor";
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden style={{ color }}>
      {style === "cross" || style === "cross-dot" ? (
        <>
          <line x1="15" y1="4" x2="15" y2="11" stroke={color} strokeWidth="2" />
          <line x1="15" y1="19" x2="15" y2="26" stroke={color} strokeWidth="2" />
          <line x1="4" y1="15" x2="11" y2="15" stroke={color} strokeWidth="2" />
          <line x1="19" y1="15" x2="26" y2="15" stroke={color} strokeWidth="2" />
        </>
      ) : null}
      {style === "t-cross" ? (
        <>
          <line x1="4" y1="15" x2="11" y2="15" stroke={color} strokeWidth="2" />
          <line x1="19" y1="15" x2="26" y2="15" stroke={color} strokeWidth="2" />
          <line x1="15" y1="19" x2="15" y2="26" stroke={color} strokeWidth="2" />
        </>
      ) : null}
      {style === "circle" ? (
        <circle cx="15" cy="15" r="8" fill="none" stroke={color} strokeWidth="2" />
      ) : null}
      {style === "dot" ? <circle cx="15" cy="15" r="2.5" fill={color} /> : null}
      {style === "cross-dot" ? <circle cx="15" cy="15" r="1.8" fill={color} /> : null}
    </svg>
  );
}
