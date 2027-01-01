import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  Notice,
  Select,
  SettingRow,
  Toggle,
  ValueSlider,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useFlagStatus, useProcessStatus, useRobloxMemory } from "@/hooks/useRoblox";
import { FLAG_INFO } from "@/lib/fflags";
import {
  OPT_FLAGS,
  OPTIMIZATION_MANAGED_KEYS,
  OPTIMIZATION_MODES,
  clearOptimizationFlags,
  detectOptimizationMode,
  modeFlagCounts,
  optimizationFlagsIn,
  settingsWithOptimizationMode,
  type OptimizationMode,
  type OptimizationModeId,
} from "@/lib/optimization";
import { activeProfile, computeEffectiveFlags } from "@/lib/settings";
import { backend, isTauri } from "@/lib/tauri";
import type { AppSettings, FlagVerification } from "@/types";

type Priority = AppSettings["launch"]["processPriority"];

const PRIORITY_OPTIONS: { value: Priority; label: string }[] = [
  { value: "high", label: "High — prioritize Roblox" },
  { value: "above_normal", label: "Above normal" },
  { value: "normal", label: "Normal — Windows default" },
  { value: "below_normal", label: "Below normal" },
  { value: "low", label: "Low" },
];

const MSAA_OPTIONS = [
  { value: "1", label: "Off (1×) — fastest" },
  { value: "2", label: "2× MSAA" },
  { value: "4", label: "4× MSAA — best edges" },
];

const TEXTURE_OPTIONS = [
  { value: "0", label: "0 — lowest" },
  { value: "1", label: "1 — low" },
  { value: "2", label: "2 — high" },
  { value: "3", label: "3 — ultra" },
];

const GRASS_MOTION_OPTIONS = [
  { value: "0", label: "0 — off (fastest)" },
  { value: "1", label: "1 — reduced" },
  { value: "2", label: "2 — full sway" },
];

const MODE_NAMES: Record<string, string> = {
  low: "Low End",
  balanced: "Balanced",
  high: "High End",
  custom: "Custom tuning",
  none: "Not configured",
};

function flagTone(key: string): "ok" | "bad" | "warn" {
  const state = FLAG_INFO[key]?.allowlist;
  if (state === "yes") return "ok";
  if (state === "no") return "bad";
  return "warn";
}

function flagStateLabel(key: string): string {
  const state = FLAG_INFO[key]?.allowlist;
  if (state === "yes") return "Allowlisted";
  if (state === "no") return "Denied";
  return "Unverified";
}

function FlagTag({ flagKey }: { flagKey: string }) {
  return (
    <Badge tone={flagTone(flagKey)} className="shrink-0">
      {flagStateLabel(flagKey)}
    </Badge>
  );
}

function TuneRow({
  flagKey,
  title,
  description,
  tuned,
  children,
}: {
  flagKey: string;
  title: string;
  description: string;
  tuned: boolean;
  children: ReactNode;
}) {
  return (
    <SettingRow
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>{title}</span>
          <FlagTag flagKey={flagKey} />
          {tuned ? <Badge tone="neutral">TUNED</Badge> : null}
        </span>
      }
      description={description}
      control={children}
    />
  );
}

function modeSummary(mode: OptimizationMode): [string, string][] {
  const f = mode.flags;
  const textureNames = ["Lowest", "Low", "High", "Ultra"];
  return [
    ["Quality", `${f[OPT_FLAGS.quality]} / 21`],
    ["MSAA", f[OPT_FLAGS.msaa] === "1" ? "Off" : `${f[OPT_FLAGS.msaa]}×`],
    ["Textures", textureNames[Number(f[OPT_FLAGS.texture])] ?? f[OPT_FLAGS.texture]],
    ["Grass", f[OPT_FLAGS.grassMax] === "0" ? "Off" : `max ${f[OPT_FLAGS.grassMax]}`],
    ["Post-FX", f[OPT_FLAGS.postFx] === "true" ? "Off (experimental)" : "On"],
    ["Voxelizer", f[OPT_FLAGS.voxelizer] === "true" ? "Paused" : "Running"],
    ["Renderer", f[OPT_FLAGS.d3d11] === "true" ? "Direct3D 11" : "Auto"],
  ];
}

export function OptimizationPage() {
  const { settings, update, updateAndSave, saveNow } = useSettings();
  const process = useProcessStatus();
  const flagStatus = useFlagStatus();
  const memory = useRobloxMemory(3000);
  const [memBusy, setMemBusy] = useState(false);
  const [memNotice, setMemNotice] = useState<{ text: string; error: boolean } | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [priorityNotice, setPriorityNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [verification, setVerification] = useState<FlagVerification | null>(null);

  const profile = activeProfile(settings);
  const flags = profile.flags;
  const effective = computeEffectiveFlags(settings);
  const currentMode = detectOptimizationMode(flags);
  const optimizerFlagCount = optimizationFlagsIn(flags).length;
  const fastFlagsEnabled = settings.fastFlags.enabled;

  const refreshVerification = useCallback(() => {
    if (!isTauri) return;
    backend
      .getFlagVerification()
      .then(setVerification)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshVerification();
  }, [refreshVerification, flagStatus.updatedAt, process.updatedAt]);

  useEffect(() => {
    if (!isTauri) return;
    const timer = window.setInterval(refreshVerification, 5000);
    return () => window.clearInterval(timer);
  }, [refreshVerification]);

  const mutateFlags = (mutator: (next: Record<string, string>) => void) => {
    update((prev) => ({
      ...prev,
      fastFlags: {
        ...prev.fastFlags,
        profiles: prev.fastFlags.profiles.map((p) => {
          if (p.id !== prev.fastFlags.activeProfileId) return p;
          const next = { ...p.flags };
          mutator(next);
          return { ...p, flags: next };
        }),
      },
    }));
  };

  const setFlag = (key: string, value: string) => mutateFlags((next) => void (next[key] = value));
  const clearFlag = (key: string) => mutateFlags((next) => void delete next[key]);
  const setBoolFlag = (key: string, enabled: boolean) =>
    enabled ? setFlag(key, "true") : clearFlag(key);

  const applyMode = async (id: OptimizationModeId) => {
    setBusy(`mode-${id}`);
    setNotice(null);
    try {
      await updateAndSave((prev) => settingsWithOptimizationMode(prev, id));
      let statusText = "";
      if (isTauri) {
        const status = await backend.applyFlagsNow();
        statusText = status.error
          ? ` ${status.error}`
          : status.applied
            ? ` Wrote ${status.flagCount} flag(s) to ${status.versions.length} Roblox version(s).`
            : " FastFlags are enabled but no flags were written.";
      }
      setNotice({
        text: `${MODE_NAMES[id]} applied to profile “${profile.name}”.${statusText} Restart Roblox to load the new flags — ClientAppSettings.json is read at startup.`,
        error: false,
      });
      refreshVerification();
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const trimMemory = async () => {
    setMemBusy(true);
    setMemNotice(null);
    try {
      const message = await backend.trimRobloxMemory();
      setMemNotice({ text: message, error: false });
    } catch (e) {
      setMemNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setMemBusy(false);
    }
  };

  const clearOptimizer = async () => {
    setBusy("clear");
    setNotice(null);
    try {
      await updateAndSave((prev) => ({
        ...prev,
        fastFlags: {
          ...prev.fastFlags,
          profiles: prev.fastFlags.profiles.map((p) =>
            p.id === prev.fastFlags.activeProfileId
              ? { ...p, flags: clearOptimizationFlags(p.flags) }
              : p
          ),
        },
      }));
      if (isTauri) await backend.applyFlagsNow().catch(() => undefined);
      setNotice({
        text: "All optimizer flags were removed from the active profile. Roblox's own graphics settings apply again after the next launch.",
        error: false,
      });
      refreshVerification();
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const applyFlagsNow = async () => {
    setBusy("apply");
    setNotice(null);
    try {
      await saveNow();
      if (!isTauri) {
        setNotice({ text: "Flag syncing is available in the desktop app.", error: false });
        return;
      }
      const status = await backend.applyFlagsNow();
      if (status.error) {
        setNotice({ text: status.error, error: true });
      } else if (!status.enabled) {
        setNotice({ text: "FastFlags are disabled — nothing was written. Enable the engine first.", error: true });
      } else if (status.applied) {
        setNotice({
          text: `Wrote ${status.flagCount} flag(s) to ${status.versions.length} Roblox version(s). Restart Roblox to load them.`,
          error: false,
        });
      } else {
        setNotice({ text: "No effective flags to write — the active profile is empty.", error: false });
      }
      refreshVerification();
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const applyAndLaunch = async () => {
    setBusy("launch");
    setNotice(null);
    try {
      await saveNow();
      if (!isTauri) {
        setNotice({ text: "Launching is available in the desktop app.", error: false });
        return;
      }
      const status = await backend.applyFlagsNow();
      let priorityNote = "";
      if (process.robloxRunning && settings.launch.processPriority !== "normal") {
        priorityNote = await backend
          .applyRobloxPriority(settings.launch.processPriority)
          .catch(() => "");
      }
      const launched = await backend.launchRoblox();
      setNotice({
        text: `${launched}. ${
          status.applied
            ? `${status.flagCount} flag(s) written to ${status.versions.length} version(s).`
            : "No flags were written."
        }${priorityNote ? ` ${priorityNote}` : ""} New FastFlags load when Roblox starts.`,
        error: false,
      });
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const changePriority = async (value: Priority) => {
    update((prev) => ({ ...prev, launch: { ...prev.launch, processPriority: value } }));
    setPriorityNotice(null);
    try {
      const message = await backend.applyRobloxPriority(value);
      setPriorityNotice({ text: message, error: false });
    } catch (e) {
      setPriorityNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    }
  };

  const optFlagSet = new Set(OPTIMIZATION_MANAGED_KEYS);
  const accepted = (verification?.applied ?? []).filter((key) => optFlagSet.has(key));
  const denied = (verification?.denied ?? []).filter((key) => optFlagSet.has(key));

  const numericFlag = (key: string, fallback: number) => {
    const value = Number(flags[key]);
    return Number.isFinite(value) && flags[key] !== undefined ? value : fallback;
  };
  const notForced = (key: string, text: string) =>
    flags[key] === undefined ? `${text} Not forced right now — Roblox's own setting applies.` : text;

  return (
    <div>
      <PageHeader
        title="Optimization"
        description="Elite optimization technology: special FastFlags, process-priority boost and client config changes in one place. Pick Low End, Balanced or High End, fine-tune every flag, then launch. Everything is written through the FastFlags engine into ClientAppSettings.json."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={applyFlagsNow} disabled={busy !== null}>
              {busy === "apply" ? "Applying…" : "Apply flags now"}
            </Button>
            <Button variant="primary" onClick={applyAndLaunch} disabled={busy !== null}>
              {busy === "launch" ? "Launching…" : "Apply & Launch Roblox"}
            </Button>
          </div>
        }
      />

      {notice ? (
        <div
          className={`mb-4 border px-3 py-2 text-xs ${
            notice.error
              ? "border-bad/60 bg-bg-2 text-bad"
              : "border-line-strong bg-bg-2 text-ink"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="border border-line bg-bg-1 p-3.5">
          <p className="font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint">
            Detected mode
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span className="font-mono-ui text-[22px] font-semibold leading-none text-ink">
              {MODE_NAMES[currentMode] ?? currentMode}
            </span>
            {currentMode === "low" || currentMode === "balanced" || currentMode === "high" ? (
              <Badge tone="ok">ACTIVE</Badge>
            ) : null}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-dim">
            Derived live from the flags in the active profile.
          </p>
        </div>
        <div className="border border-line bg-bg-1 p-3.5">
          <p className="font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint">
            FastFlags engine
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span className="font-mono-ui text-[22px] font-semibold leading-none text-ink">
              {fastFlagsEnabled ? "ON" : "OFF"}
            </span>
            <Badge tone={fastFlagsEnabled ? "ok" : "bad"}>
              {fastFlagsEnabled ? "WRITING" : "DISABLED"}
            </Badge>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-dim">
            {effective.allowlisted} allowlisted · {effective.denied} denied ·{" "}
            {Math.max(0, effective.fromProfile - effective.allowlisted - effective.denied)} unverified
            in profile “{profile.name}”.
          </p>
        </div>
        <div className="border border-line bg-bg-1 p-3.5">
          <p className="font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint">
            Optimizer flags
          </p>
          <div className="mt-2 font-mono-ui text-[22px] font-semibold leading-none text-ink tabular-nums">
            {optimizerFlagCount} / {OPTIMIZATION_MANAGED_KEYS.length}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-dim">
            Managed flags currently set in the active profile. Advanced tuning edits these directly.
          </p>
        </div>
        <div className="border border-line bg-bg-1 p-3.5">
          <p className="font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint">
            Roblox
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span className="font-mono-ui text-[22px] font-semibold leading-none text-ink">
              {process.robloxRunning ? "RUNNING" : "OFFLINE"}
            </span>
            <Badge tone={settings.launch.processPriority === "high" ? "ok" : "neutral"}>
              PRIORITY {settings.launch.processPriority.replace("_", " ").toUpperCase()}
            </Badge>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-dim">
            {flagStatus.applied
              ? `Last sync: ${flagStatus.flagCount} flag(s) → ${flagStatus.versions.length} version(s).`
              : "No FastFlag sync recorded yet."}
          </p>
        </div>
      </div>

      {!fastFlagsEnabled ? (
        <Notice tone="warn" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              FastFlags are disabled, so optimization presets and tuning cannot reach Roblox. Applying
              a mode turns the engine on automatically.
            </span>
            <Button
              size="sm"
              onClick={() =>
                update((prev) => ({
                  ...prev,
                  fastFlags: { ...prev.fastFlags, enabled: true },
                }))
              }
            >
              Enable FastFlags
            </Button>
          </div>
        </Notice>
      ) : null}

      <Panel
        className="mb-4"
        eyebrow="Optimization presets"
        title="Choose your power level"
        subtitle="Applying a preset replaces every optimizer-managed flag with the preset's exact values. Your other FastFlags stay untouched."
      >
        <div className="grid gap-3 xl:grid-cols-3">
          {OPTIMIZATION_MODES.map((mode) => {
            const active = currentMode === mode.id;
            const counts = modeFlagCounts(mode);
            return (
              <div
                key={mode.id}
                className={`flex flex-col border p-4 transition-colors ${
                  active ? "border-accent bg-bg-2" : "border-line bg-bg"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint">
                      {mode.tagline}
                    </p>
                    <h2 className="mt-1 font-mono-ui text-xl font-semibold tracking-tight text-ink">
                      {mode.name}
                    </h2>
                  </div>
                  {active ? <Badge tone="solid">ACTIVE</Badge> : null}
                </div>

                <p className="mt-3 text-xs leading-relaxed text-ink-dim">{mode.description}</p>

                <div className="mt-3 space-y-1.5 border-y border-line py-3 text-[11px] leading-relaxed">
                  <p>
                    <span className="font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-faint">
                      Visual impact ·{" "}
                    </span>
                    <span className="text-ink-dim">{mode.visualImpact}</span>
                  </p>
                  <p>
                    <span className="font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-faint">
                      Best for ·{" "}
                    </span>
                    <span className="text-ink-dim">{mode.bestFor}</span>
                  </p>
                </div>

                <div className="mt-3 space-y-1 font-mono-ui text-[10px]">
                  {modeSummary(mode).map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                      <span className="shrink-0 text-ink-faint">{label}</span>
                      <span className="truncate text-right text-ink-dim">{value}</span>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge tone="ok">{counts.allowlisted} allowlisted flags</Badge>
                  {counts.unverified > 0 ? (
                    <Badge tone="warn">{counts.unverified} experimental flag</Badge>
                  ) : null}
                </div>

                <div className="mt-4 flex-1" />
                <Button
                  variant={active ? "secondary" : "primary"}
                  onClick={() => applyMode(mode.id)}
                  disabled={busy !== null}
                  className="w-full"
                >
                  {busy === `mode-${mode.id}`
                    ? "Applying…"
                    : active
                      ? `Re-apply ${mode.name}`
                      : `Apply ${mode.name}`}
                </Button>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-dim">
          Low End turns post-processing off with{" "}
          <span className="font-mono-ui text-ink">FFlagDisablePostFx</span>, which is not yet verified
          against the current Roblox allowlist. Roblox logs whether it accepted or denied it — see the
          optimizer verification panel below. Balanced and High End use only verified allowlisted flags.
        </p>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="space-y-4 xl:col-span-3">
          <Panel
            eyebrow="Special FastFlags"
            title="Fine-tune every optimizer flag"
            subtitle="Changes save automatically and rewrite ClientAppSettings.json. Removing a flag (Reset) lets Roblox's own setting apply again."
            actions={
              <Button size="sm" variant="ghost" onClick={clearOptimizer} disabled={busy !== null}>
                {busy === "clear" ? "Resetting…" : "Reset optimizer flags"}
              </Button>
            }
          >
            <TuneRow
              flagKey={OPT_FLAGS.quality}
              title="Graphics quality override"
              description={notForced(
                OPT_FLAGS.quality,
                "Forces the Roblox renderer quality level. 1 = lowest, 21 = maximum."
              )}
              tuned={flags[OPT_FLAGS.quality] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="Graphics quality"
                  value={numericFlag(OPT_FLAGS.quality, 21)}
                  min={1}
                  max={21}
                  step={1}
                  onChange={(value) => setFlag(OPT_FLAGS.quality, String(value))}
                  format={(v) =>
                    flags[OPT_FLAGS.quality] === undefined ? `${v} (auto)` : `${v} / 21`
                  }
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.msaa}
              title="Anti-aliasing (MSAA)"
              description={notForced(
                OPT_FLAGS.msaa,
                "Multisample anti-aliasing. 1 disables it entirely; 4 is the smoothest and most expensive."
              )}
              tuned={flags[OPT_FLAGS.msaa] !== undefined}
            >
              <Select
                label="MSAA samples"
                value={flags[OPT_FLAGS.msaa] ?? "1"}
                options={MSAA_OPTIONS}
                onChange={(value) => setFlag(OPT_FLAGS.msaa, value)}
              />
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.texture}
              title="Texture quality"
              description={notForced(
                OPT_FLAGS.texture,
                "Texture resolution override. Also enables DFFlagTextureQualityOverrideEnabled."
              )}
              tuned={flags[OPT_FLAGS.texture] !== undefined}
            >
              <Select
                label="Texture quality"
                value={flags[OPT_FLAGS.texture] ?? "3"}
                options={TEXTURE_OPTIONS}
                onChange={(value) => {
                  mutateFlags((next) => {
                    next[OPT_FLAGS.texEnabled] = "true";
                    next[OPT_FLAGS.texture] = value;
                  });
                }}
              />
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.grassMax}
              title="Max grass distance"
              description={notForced(
                OPT_FLAGS.grassMax,
                "Furthest distance at which grass renders. 0 disables grass completely."
              )}
              tuned={flags[OPT_FLAGS.grassMax] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="Max grass distance"
                  value={numericFlag(OPT_FLAGS.grassMax, 100)}
                  min={0}
                  max={200}
                  step={5}
                  onChange={(value) => setFlag(OPT_FLAGS.grassMax, String(value))}
                  format={(v) => `${Math.round(v)}`}
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.grassMin}
              title="Min grass distance"
              description={notForced(
                OPT_FLAGS.grassMin,
                "Nearest distance at which grass starts rendering around the camera."
              )}
              tuned={flags[OPT_FLAGS.grassMin] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="Min grass distance"
                  value={numericFlag(OPT_FLAGS.grassMin, 0)}
                  min={0}
                  max={100}
                  step={5}
                  onChange={(value) => setFlag(OPT_FLAGS.grassMin, String(value))}
                  format={(v) => `${Math.round(v)}`}
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.grassMotion}
              title="Grass sway"
              description={notForced(
                OPT_FLAGS.grassMotion,
                "How much grass moves in the wind. Off removes the per-frame animation cost."
              )}
              tuned={flags[OPT_FLAGS.grassMotion] !== undefined}
            >
              <Select
                label="Grass motion"
                value={flags[OPT_FLAGS.grassMotion] ?? "2"}
                options={GRASS_MOTION_OPTIONS}
                onChange={(value) => setFlag(OPT_FLAGS.grassMotion, value)}
              />
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.csg}
              title="CSG LOD distance"
              description={notForced(
                OPT_FLAGS.csg,
                "Distance where CSG solids switch to lower detail. Lower switches sooner and renders faster."
              )}
              tuned={flags[OPT_FLAGS.csg] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="CSG LOD distance"
                  value={numericFlag(OPT_FLAGS.csg, 50)}
                  min={0}
                  max={400}
                  step={10}
                  onChange={(value) => setFlag(OPT_FLAGS.csg, String(value))}
                  format={(v) => `${Math.round(v)}`}
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.csg12}
              title="CSG LOD 1 → 2"
              description={notForced(OPT_FLAGS.csg12, "Distance for CSG detail level 1 to drop to 2.")}
              tuned={flags[OPT_FLAGS.csg12] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="CSG LOD L12"
                  value={numericFlag(OPT_FLAGS.csg12, 100)}
                  min={0}
                  max={600}
                  step={10}
                  onChange={(value) => setFlag(OPT_FLAGS.csg12, String(value))}
                  format={(v) => `${Math.round(v)}`}
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.csg23}
              title="CSG LOD 2 → 3"
              description={notForced(OPT_FLAGS.csg23, "Distance for CSG detail level 2 to drop to 3.")}
              tuned={flags[OPT_FLAGS.csg23] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="CSG LOD L23"
                  value={numericFlag(OPT_FLAGS.csg23, 150)}
                  min={0}
                  max={600}
                  step={10}
                  onChange={(value) => setFlag(OPT_FLAGS.csg23, String(value))}
                  format={(v) => `${Math.round(v)}`}
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.csg34}
              title="CSG LOD 3 → 4"
              description={notForced(OPT_FLAGS.csg34, "Distance for CSG detail level 3 to drop to 4.")}
              tuned={flags[OPT_FLAGS.csg34] !== undefined}
            >
              <div className="w-48">
                <ValueSlider
                  label="CSG LOD L34"
                  value={numericFlag(OPT_FLAGS.csg34, 200)}
                  min={0}
                  max={800}
                  step={10}
                  onChange={(value) => setFlag(OPT_FLAGS.csg34, String(value))}
                  format={(v) => `${Math.round(v)}`}
                />
              </div>
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.voxelizer}
              title="Pause voxelizer"
              description="Stops background voxelization of the world. Big win on CPU-bound low-end machines; can affect some dynamic world features."
              tuned={flags[OPT_FLAGS.voxelizer] !== undefined}
            >
              <Toggle
                label="Pause voxelizer"
                checked={flags[OPT_FLAGS.voxelizer] === "true"}
                onChange={(value) => setBoolFlag(OPT_FLAGS.voxelizer, value)}
              />
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.d3d11}
              title="Prefer Direct3D 11"
              description="Forces Roblox onto the Direct3D 11 renderer, the most stable and widely optimized path on Windows."
              tuned={flags[OPT_FLAGS.d3d11] !== undefined}
            >
              <Toggle
                label="Prefer Direct3D 11"
                checked={flags[OPT_FLAGS.d3d11] === "true"}
                onChange={(value) => setBoolFlag(OPT_FLAGS.d3d11, value)}
              />
            </TuneRow>

            <TuneRow
              flagKey={OPT_FLAGS.postFx}
              title="Disable post-processing"
              description="Turns off bloom, depth of field, sun rays and colour grading. Clearly visible simplification that helps low-end GPUs. Not verified against the allowlist yet."
              tuned={flags[OPT_FLAGS.postFx] !== undefined}
            >
              <Toggle
                label="Disable post-processing"
                checked={flags[OPT_FLAGS.postFx] === "true"}
                onChange={(value) => setBoolFlag(OPT_FLAGS.postFx, value)}
              />
            </TuneRow>
          </Panel>

          <Panel eyebrow="Verify" title="Did Roblox accept the optimizer flags?">
            <p className="text-xs leading-relaxed text-ink-dim">
              Parsed from Roblox&apos;s own Player log after your last launch. Flags denied by the
              signed allowlist are ignored by Roblox no matter what is written to disk.
            </p>
            {!verification || verification.verifiedAt === 0 ? (
              <p className="mt-3 border border-line bg-bg px-3 py-2 text-xs text-ink-dim">
                No Roblox log has been parsed yet. Launch Roblox once and the result appears here.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="ok">{accepted.length} optimizer flag(s) accepted</Badge>
                  <Badge tone={denied.length > 0 ? "bad" : "neutral"}>
                    {denied.length} denied
                  </Badge>
                  <span className="font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-faint">
                    {verification.logFile ?? "log"}
                  </span>
                </div>
                {accepted.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {accepted.map((key) => (
                      <span
                        key={key}
                        className="border border-ok/40 px-2 py-1 font-mono-ui text-[10px] text-ink-dim"
                      >
                        {key}
                      </span>
                    ))}
                  </div>
                ) : null}
                {denied.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-ink-dim">
                      Denied by the allowlist — Roblox ignored these:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {denied.map((key) => (
                        <span
                          key={key}
                          className="border border-bad/50 px-2 py-1 font-mono-ui text-[10px] text-bad"
                        >
                          {key}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {accepted.length === 0 && denied.length === 0 ? (
                  <p className="text-xs text-ink-dim">
                    The newest log contains no decisions for optimizer flags yet. Make sure FastFlags
                    were applied before the last Roblox start.
                  </p>
                ) : null}
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-4 xl:col-span-2">
          <Panel eyebrow="Config changes" title="Engine & process boost">
            <SettingRow
              title="FastFlags engine"
              description="Master switch for writing ClientAppSettings.json into every Roblox Player version. Turning it off restores your original Roblox settings file."
              control={
                <Toggle
                  label="Enable FastFlags"
                  checked={settings.fastFlags.enabled}
                  onChange={(value) =>
                    update((prev) => ({
                      ...prev,
                      fastFlags: { ...prev.fastFlags, enabled: value },
                    }))
                  }
                />
              }
            />
            <SettingRow
              title="Roblox process priority"
              description="Raises Roblox's CPU scheduling priority. Applies on every launch and can be pushed to a running Roblox process immediately. High is recommended while playing on a low-end or busy machine."
              control={
                <Select
                  label="Process priority"
                  value={settings.launch.processPriority}
                  options={PRIORITY_OPTIONS}
                  onChange={(value) => changePriority(value)}
                />
              }
            />
            {priorityNotice ? (
              <p
                className={`mt-2 border-l-2 px-3 py-2 text-[11px] leading-relaxed ${
                  priorityNotice.error
                    ? "border-bad bg-bg-2 text-bad"
                    : "border-ok bg-bg-2 text-ink-dim"
                }`}
              >
                {priorityNotice.text}
              </p>
            ) : (
              <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                Changing the priority setting immediately applies it to any running Roblox process.
              </p>
            )}
            <SettingRow
              title="Active FastFlags profile"
              description="Optimization edits this profile. Other profiles and any non-optimizer flags in it are left as they are."
              control={
                <span className="font-mono-ui text-[11px] uppercase tracking-[0.14em] text-ink">
                  {profile.name}
                </span>
              }
            />
          </Panel>

          <Panel
            eyebrow="Memory management"
            title="Live Roblox memory"
            subtitle="Shows the working set and virtual memory of every running Roblox Player and Studio process, plus system RAM pressure."
          >
            <div className="mb-3 grid grid-cols-3 gap-2 text-center">
              <div className="border border-line bg-bg p-2.5">
                <p className="font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-faint">
                  Roblox RAM
                </p>
                <p className="mt-1 font-mono-ui text-lg font-semibold text-ink tabular-nums">
                  {memory.robloxWorkingSetMb > 0
                    ? `${Math.round(memory.robloxWorkingSetMb)} MB`
                    : "—"}
                </p>
              </div>
              <div className="border border-line bg-bg p-2.5">
                <p className="font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-faint">
                  Virtual
                </p>
                <p className="mt-1 font-mono-ui text-lg font-semibold text-ink tabular-nums">
                  {memory.robloxVirtualMb > 0
                    ? `${(memory.robloxVirtualMb / 1024).toFixed(1)} GB`
                    : "—"}
                </p>
              </div>
              <div className="border border-line bg-bg p-2.5">
                <p className="font-mono-ui text-[9px] uppercase tracking-[0.16em] text-ink-faint">
                  System used
                </p>
                <p className="mt-1 font-mono-ui text-lg font-semibold text-ink tabular-nums">
                  {memory.systemTotalMb > 0
                    ? `${Math.round((memory.systemUsedMb / memory.systemTotalMb) * 100)}%`
                    : "—"}
                </p>
              </div>
            </div>
            {memory.systemTotalMb > 0 ? (
              <div className="mb-3 h-1.5 w-full overflow-hidden border border-line bg-bg">
                <div
                  className="h-full bg-accent transition-[width] duration-300"
                  style={{
                    width: `${Math.min(100, (memory.systemUsedMb / memory.systemTotalMb) * 100)}%`,
                  }}
                />
              </div>
            ) : null}
            {memory.processes.length > 0 ? (
              <div className="mb-3 space-y-1.5">
                {memory.processes.map((p) => (
                  <div
                    key={p.pid}
                    className="flex items-center justify-between gap-2 border border-line bg-bg px-2.5 py-1.5 font-mono-ui text-[10px]"
                  >
                    <span className="truncate text-ink-dim">
                      {p.name} <span className="text-ink-faint">#{p.pid}</span>
                    </span>
                    <span className="shrink-0 text-ink tabular-nums">
                      {Math.round(p.workingSetMb)} MB RAM · {(p.virtualMb / 1024).toFixed(1)} GB virt
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mb-3 text-[11px] text-ink-faint">No Roblox processes running right now.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={trimMemory} disabled={memBusy || memory.processes.length === 0}>
                {memBusy ? "Trimming…" : "Trim Roblox working set"}
              </Button>
              <span className="text-[11px] leading-relaxed text-ink-dim">
                Asks Windows to page out idle Roblox memory. Frees RAM immediately; the game loads
                it back when needed.
              </span>
            </div>
            {memNotice ? (
              <p
                className={`mt-2 border-l-2 px-3 py-2 text-[11px] leading-relaxed ${
                  memNotice.error
                    ? "border-bad bg-bg-2 text-bad"
                    : "border-ok bg-bg-2 text-ink-dim"
                }`}
              >
                {memNotice.text}
              </p>
            ) : null}
          </Panel>

          <Panel eyebrow="How it works" title="What each lever does">
            <ul className="space-y-2.5 text-xs leading-relaxed text-ink-dim">
              <li>
                <span className="text-ink">Quality override</span> — lowers Roblox&apos;s internal
                render quality level. It scales shadows, lighting, materials, draw distance and
                particles together, so it is the single biggest FPS lever.
              </li>
              <li>
                <span className="text-ink">MSAA + textures</span> — the two most expensive per-pixel
                costs. 1× MSAA is off; texture steps 3 → 2 → 1 → 0 trade crispness for VRAM and
                fill-rate.
              </li>
              <li>
                <span className="text-ink">Grass + CSG LOD</span> — grass renders thousands of
                animated blades and CSG geometry keeps multiple detail levels. Shorter distances and
                no sway save draw calls on every frame.
              </li>
              <li>
                <span className="text-ink">Pause voxelizer</span> — stops background voxel work that
                burns CPU on weaker machines. Low End turns it on; High End leaves it alone.
              </li>
              <li>
                <span className="text-ink">Direct3D 11</span> — locks Roblox to its most optimized
                Windows renderer instead of letting the driver decide.
              </li>
              <li>
                <span className="text-ink">Process priority</span> — tells Windows to schedule
                Roblox&apos;s CPU threads ahead of background apps. No admin rights needed.
              </li>
              <li>
                <span className="text-ink">Post-FX off</span> — removes bloom, depth of field, sun
                rays and colour grading. Low End uses it; it is the one experimental flag here.
              </li>
            </ul>
          </Panel>

          <Panel eyebrow="Also worth doing" title="System checklist">
            <ul className="space-y-2 text-xs leading-relaxed text-ink-dim">
              <li>
                <span className="text-ink">Restart Roblox after changing modes.</span> FastFlags are
                read once at process start.
              </li>
              <li>
                <span className="text-ink">Windows Game Mode</span> on (Settings → Gaming → Game
                Mode) keeps background interruptions down.
              </li>
              <li>
                <span className="text-ink">Laptop: plug in</span> and set Windows power mode to Best
                Performance — battery mode throttles the GPU hard.
              </li>
              <li>
                <span className="text-ink">Keep GPU drivers current</span> and close GPU-heavy
                browser tabs (video, maps) while playing.
              </li>
              <li>
                <span className="text-ink">Low End is meant for integrated GPUs.</span> On a
                dedicated RTX / RX card start with High End, then step down only if frames are still
                short.
              </li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
