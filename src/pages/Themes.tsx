import { Check } from "lucide-react";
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
import { useSettings } from "@/hooks/useSettings";
import { DEFAULT_SETTINGS, THEMES } from "@/lib/settings";
import type { ThemeDefinition, ThemeVar } from "@/types";

function css(color: string): string {
  return `rgb(${color})`;
}

function ThemePreview({ theme }: { theme: ThemeDefinition }) {
  const c = theme.colors;
  return (
    <div
      className="h-[104px] overflow-hidden border"
      style={{ backgroundColor: css(c.bg), borderColor: css(c.border) }}
    >
      <div
        className="flex items-center justify-between border-b px-2 py-1.5"
        style={{ borderColor: css(c.border), backgroundColor: css(c.bg1) }}
      >
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5" style={{ backgroundColor: css(c.ink) }} />
          <span className="block h-1 w-10" style={{ backgroundColor: css(c.ink) }} />
        </div>
        <span className="block h-3 w-6" style={{ backgroundColor: css(c.accent) }} />
      </div>
      <div className="flex gap-2 p-2">
        <div className="w-9 shrink-0 space-y-1.5">
          <span className="block h-1 w-full" style={{ backgroundColor: css(c.ink) }} />
          <span className="block h-1 w-3/4" style={{ backgroundColor: css(c.inkDim) }} />
          <span className="block h-1 w-2/3" style={{ backgroundColor: css(c.inkFaint) }} />
          <span className="block h-1 w-4/5" style={{ backgroundColor: css(c.inkFaint) }} />
        </div>
        <div
          className="flex-1 space-y-1.5 border p-2"
          style={{ borderColor: css(c.border), backgroundColor: css(c.bg2) }}
        >
          <div className="flex items-center justify-between">
            <span className="block h-1.5 w-1/2" style={{ backgroundColor: css(c.ink) }} />
            <span className="block h-1.5 w-3" style={{ backgroundColor: css(c.accent) }} />
          </div>
          <span className="block h-1 w-full" style={{ backgroundColor: css(c.inkDim) }} />
          <span className="block h-1 w-4/5" style={{ backgroundColor: css(c.inkDim) }} />
          <div className="flex gap-1 pt-0.5">
            <span className="block h-3 w-10" style={{ backgroundColor: css(c.accent) }} />
            <span
              className="block h-3 w-10 border"
              style={{ borderColor: css(c.borderStrong) }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const SWATCHES: ThemeVar[] = ["bg", "ink", "accent", "border", "bg3", "inkDim"];

export function ThemesPage() {
  const { settings, update } = useSettings();
  const appearance = settings.appearance;

  const updateAppearance = (patch: Partial<typeof appearance>) => {
    update((prev) => ({ ...prev, appearance: { ...prev.appearance, ...patch } }));
  };

  return (
    <div>
      <PageHeader
        title="Themes"
        description="Six built-in monochrome and accent themes. Everything is driven by CSS variables, so the whole UI, title bar, menus and both HUDs switch instantly."
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => updateAppearance(DEFAULT_SETTINGS.appearance)}
          >
            Reset appearance
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {THEMES.map((theme) => {
          const active = appearance.theme === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => updateAppearance({ theme: theme.id })}
              className={`group border p-3 text-left transition-colors ${
                active ? "border-accent bg-bg-2" : "border-line bg-bg-1 hover:border-line-strong"
              }`}
            >
              <ThemePreview theme={theme} />
              <div className="mt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-[13px] font-semibold text-ink">{theme.name}</p>
                    <Badge>{theme.mode}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-dim">{theme.description}</p>
                </div>
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border ${
                    active
                      ? "border-accent bg-accent text-accent-fg"
                      : "border-line-strong text-transparent"
                  }`}
                >
                  {active ? <Check size={11} strokeWidth={2.5} /> : null}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-1.5">
                {SWATCHES.map((key) => (
                  <span
                    key={key}
                    className="h-2.5 w-2.5 border"
                    style={{
                      backgroundColor: css(theme.colors[key]),
                      borderColor: css(theme.colors.borderStrong),
                    }}
                    title={key}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel eyebrow="Accent" title="Custom accent color">
          <SettingRow
            title="Override theme accent"
            description="Replaces the accent color used for primary buttons, active nav items, toggles and sliders. Foreground contrast is chosen automatically."
            control={
              <Toggle
                label="Override theme accent"
                checked={appearance.useCustomAccent}
                onChange={(value) => updateAppearance({ useCustomAccent: value })}
              />
            }
          />
          <SettingRow
            title="Accent color"
            description="Hex color, e.g. #FFFFFF for pure monochrome."
            control={
              <ColorField
                label="Accent color"
                value={appearance.customAccent}
                onChange={(value) => updateAppearance({ customAccent: value })}
              />
            }
          />
          <div className="pt-3">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => updateAppearance({ useCustomAccent: false, customAccent: "#FFFFFF" })}
            >
              Disable custom accent
            </Button>
          </div>
        </Panel>

        <Panel eyebrow="Layout" title="Scale and typography">
          <div className="space-y-4 py-1">
            <ValueSlider
              label="UI scale"
              value={appearance.uiScale}
              min={0.85}
              max={1.25}
              step={0.05}
              onChange={(value) => updateAppearance({ uiScale: value })}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <div>
              <p className="mb-1.5 text-xs text-ink-dim">Interface font</p>
              <Select
                label="Interface font"
                value={appearance.fontFamily}
                onChange={(value) => updateAppearance({ fontFamily: value })}
                options={[
                  { value: "Inter", label: "Inter / system sans" },
                  { value: "Segoe UI", label: "Segoe UI" },
                  { value: "Mono", label: "JetBrains Mono" },
                ]}
              />
            </div>
            <p className="border-l-2 border-line-strong bg-bg-2 px-3 py-2 text-[11px] leading-relaxed text-ink-dim">
              Labels, values, IDs and the FPS HUD always use monospace for alignment. Scale changes
              the root font size across the window.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
