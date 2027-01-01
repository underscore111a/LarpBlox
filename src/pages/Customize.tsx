import { useCallback, useEffect, useState } from "react";
import { Box, FileUp, Image as ImageIcon, RotateCcw, Sliders, Upload } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Notice,
  SettingRow,
  Toggle,
  ValueSlider,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { backend, isTauri } from "@/lib/tauri";
import type { ModsState, ModTarget, RobloxSetting } from "@/types";

const CURATED_SETTINGS: {
  name: string;
  label: string;
  hint: string;
  kind: "bool" | "int" | "float";
  min?: number;
  max?: number;
  step?: number;
}[] = [
  {
    name: "GraphicsQualityLevel",
    label: "Graphics quality level",
    hint: "Roblox's own 1–21 graphics quality setting. Independent from FastFlag overrides.",
    kind: "int",
    min: 1,
    max: 21,
  },
  {
    name: "FramerateCap",
    label: "Framerate cap",
    hint: "Roblox's built-in FPS cap (default 240). Lower or raise to match your monitor.",
    kind: "int",
    min: 15,
    max: 1000,
  },
  {
    name: "Fullscreen",
    label: "Start fullscreen",
    hint: "Open Roblox in fullscreen mode.",
    kind: "bool",
  },
  {
    name: "MasterVolume",
    label: "Master volume",
    hint: "Global in-game volume, 0–1.",
    kind: "float",
    min: 0,
    max: 1,
    step: 0.05,
  },
  {
    name: "MouseSensitivity",
    label: "Mouse sensitivity",
    hint: "Camera mouse sensitivity.",
    kind: "float",
    min: 0,
    max: 3,
    step: 0.05,
  },
  {
    name: "CameraYInverted",
    label: "Invert camera Y",
    hint: "Flips vertical camera movement.",
    kind: "bool",
  },
  {
    name: "PlayerListVisible",
    label: "Show player list",
    hint: "Controls the in-experience player list by default.",
    kind: "bool",
  },
  {
    name: "PlayerNamesEnabled",
    label: "Show player names",
    hint: "Display names above characters.",
    kind: "bool",
  },
  {
    name: "PerformanceStatsVisible",
    label: "Performance stats visible",
    hint: "Roblox's built-in performance stats overlay.",
    kind: "bool",
  },
  {
    name: "OnScreenProfilerEnabled",
    label: "On-screen profiler",
    hint: "Roblox's micro profiler overlay.",
    kind: "bool",
  },
  {
    name: "ReducedMotion",
    label: "Reduced motion",
    hint: "Reduces UI animations and camera motion.",
    kind: "bool",
  },
  {
    name: "StartMaximized",
    label: "Start maximized",
    hint: "Open Roblox maximized instead of windowed.",
    kind: "bool",
  },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function ModRow({
  target,
  mods,
  busy,
  onUpload,
  onRestore,
}: {
  target: ModTarget;
  mods: ModsState | null;
  busy: string | null;
  onUpload: (path: string, label: string, file: File) => void;
  onRestore: (path: string) => void;
}) {
  const installed = mods?.installed.find((m) => m.path === target.path);
  const accept = target.extensions.map((e) => `.${e}`).join(",");
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-ink">{target.label}</span>
          {installed ? <Badge tone="ok">INSTALLED</Badge> : <Badge tone="neutral">DEFAULT</Badge>}
        </div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-dim">{target.description}</p>
        <p className="mt-1 font-mono-ui text-[10px] text-ink-faint">{target.path}</p>
      </div>
      <div className="flex items-center gap-1.5">
        <label
          className={`inline-flex cursor-pointer items-center gap-1.5 border border-line px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:border-line-strong ${
            busy ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <Upload size={12} /> {installed ? "Replace" : "Choose file"}
          <input
            type="file"
            accept={accept}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUpload(target.path, target.label, file);
              e.currentTarget.value = "";
            }}
          />
        </label>
        {installed ? (
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => onRestore(target.path)}>
            <RotateCcw size={12} /> Restore
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function CustomizePage() {
  const { settings, update } = useSettings();
  const appearance = settings.appearance;

  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [mods, setMods] = useState<ModsState | null>(null);
  const [customPath, setCustomPath] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const [preview, setPreview] = useState<{ url: string; name: string; image: boolean } | null>(null);

  const [clientSettings, setClientSettings] = useState<RobloxSetting[]>([]);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const report = (text: string, error = false) => setNotice({ text, error });

  const updateAppearance = (patch: Partial<typeof appearance>) =>
    update((prev) => ({ ...prev, appearance: { ...prev.appearance, ...patch } }));

  const refreshMods = useCallback(() => {
    if (!isTauri) return;
    backend
      .getRobloxMods()
      .then(setMods)
      .catch((e) => report(e instanceof Error ? e.message : String(e), true));
  }, []);

  const refreshClientSettings = useCallback(() => {
    if (!isTauri) return;
    backend
      .getRobloxSettings()
      .then((list) => {
        setClientSettings(list);
        setSettingsError(null);
      })
      .catch((e) => setSettingsError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    refreshMods();
    refreshClientSettings();
  }, [refreshMods, refreshClientSettings]);

  const uploadMod = async (path: string, label: string | null, file: File) => {
    setBusy(path);
    report("");
    try {
      if (file.type.startsWith("image/")) {
        if (preview) URL.revokeObjectURL(preview.url);
        setPreview({ url: URL.createObjectURL(file), name: file.name, image: true });
      } else {
        setPreview({ url: "", name: file.name, image: false });
      }
      const dataBase64 = await fileToBase64(file);
      const state = await backend.installRobloxMod(path, label, dataBase64);
      setMods(state);
      report(
        `Installed ${file.name} → ${path} across ${state.versions} Roblox version(s). Restart Roblox if it is running.`
      );
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const restoreMod = async (path: string) => {
    setBusy(path);
    report("");
    try {
      const state = await backend.restoreRobloxMod(path);
      setMods(state);
      report(`Restored Roblox's original file for ${path}.`);
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const restoreAll = async () => {
    setBusy("restore-all");
    report("");
    try {
      const state = await backend.restoreAllRobloxMods();
      setMods(state);
      report("All Roblox mods restored to default.");
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const saveClientSetting = async (name: string, kind: string, value: string) => {
    setBusy(`setting-${name}`);
    try {
      const list = await backend.saveRobloxSetting(name, kind, value);
      setClientSettings(list);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
      setSettingsError(null);
      report(`Saved ${name}. Roblox reads this file at startup.`);
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const settingValue = (name: string) => {
    const current = clientSettings.find((s) => s.name === name);
    const draft = drafts[name];
    if (draft !== undefined) return draft;
    if (!current) return "";
    if (current.kind === "bool") return current.value;
    return current.value;
  };

  const extraSettings = clientSettings.filter(
    (s) => !CURATED_SETTINGS.some((c) => c.name === s.name)
  );

  return (
    <div>
      <PageHeader
        title="Customize"
        description="Custom backgrounds, fonts, Roblox client mods with restore backups, and the Roblox settings editor."
      />

      {notice && notice.text ? (
        <div
          className={`mb-4 border px-3 py-2 text-xs ${
            notice.error ? "border-bad/60 bg-bg-2 text-bad" : "border-line-strong bg-bg-2 text-ink"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-4">
          <Panel eyebrow="Launcher appearance" title="Background & fonts">
            <SettingRow
              title="Custom background image"
              description="Any https:// image URL or local app asset URL. Rendered behind every settings page of the launcher."
              control={
                <Input
                  label="Background image URL"
                  value={appearance.backgroundImage}
                  onChange={(value) => updateAppearance({ backgroundImage: value })}
                  placeholder="https://… or leave empty"
                  className="w-60"
                />
              }
            />
            <SettingRow
              title="Background dim"
              description="Darkens the image so text stays readable. 0 = off, 95% = almost black."
              control={
                <div className="w-44">
                  <ValueSlider
                    label="Background dim"
                    value={Math.round(appearance.backgroundDim * 100)}
                    min={0}
                    max={95}
                    step={5}
                    onChange={(value) => updateAppearance({ backgroundDim: value / 100 })}
                    format={(v) => `${Math.round(v)}%`}
                  />
                </div>
              }
            />
            {appearance.backgroundImage ? (
              <div className="mt-3 flex items-center gap-2">
                <ImageIcon size={13} className="text-ink-faint" />
                <span className="font-mono-ui truncate text-[10px] text-ink-dim">
                  {appearance.backgroundImage}
                </span>
                <Button size="sm" variant="ghost" onClick={() => updateAppearance({ backgroundImage: "" })}>
                  Remove
                </Button>
              </div>
            ) : null}
            <SettingRow
              title="Custom font family"
              description="Any font installed on Windows (for example 'Cascadia Code' or 'Bahnschrift'). Leave empty to use the preset font below."
              control={
                <Input
                  label="Custom font family"
                  value={appearance.customFont}
                  onChange={(value) => updateAppearance({ customFont: value })}
                  placeholder="e.g. Bahnschrift"
                  className="w-60"
                />
              }
            />
            <p className="pt-3 text-[11px] leading-relaxed text-ink-dim">
              Reminder: Roblox&apos;s in-game font is replaced from the Mods panel below using the
              font files inside each Roblox version.
            </p>
          </Panel>

          <Panel
            eyebrow="Roblox settings editor"
            title="GlobalBasicSettings_13.xml"
            subtitle="Edits Roblox's own client settings file (backed up once as GlobalBasicSettings_13.xml.larpblox.bak). Close Roblox before changing values, otherwise it may overwrite them on exit."
          >
            {settingsError ? (
              <Notice tone="warn" className="mb-3">
                {settingsError}
              </Notice>
            ) : null}
            <div className="max-h-[460px] space-y-0 overflow-y-auto pr-1">
              {CURATED_SETTINGS.map((item) => {
                const current = clientSettings.find((s) => s.name === item.name);
                if (!current) return null;
                const value = settingValue(item.name);
                const dirty = drafts[item.name] !== undefined && drafts[item.name] !== current.value;
                return (
                  <SettingRow
                    key={item.name}
                    title={
                      <span className="flex items-center gap-2">
                        {item.label}
                        <span className="font-mono-ui text-[10px] text-ink-faint">{item.name}</span>
                      </span>
                    }
                    description={item.hint}
                    control={
                      item.kind === "bool" ? (
                        <Toggle
                          label={item.label}
                          checked={value === "true"}
                          onChange={(next) =>
                            saveClientSetting(item.name, current.kind, next ? "true" : "false")
                          }
                        />
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Input
                            label={item.label}
                            value={value}
                            onChange={(next) =>
                              setDrafts((prev) => ({ ...prev, [item.name]: next }))
                            }
                            className="w-24"
                          />
                          <Button
                            size="sm"
                            disabled={!dirty || busy !== null}
                            onClick={() => saveClientSetting(item.name, current.kind, value)}
                          >
                            Save
                          </Button>
                        </div>
                      )
                    }
                  />
                );
              })}
            </div>
            {extraSettings.length > 0 ? (
              <details className="mt-3 border border-line bg-bg p-3">
                <summary className="cursor-pointer select-none font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-dim">
                  Advanced — all other Roblox settings ({extraSettings.length})
                </summary>
                <div className="mt-3 space-y-1.5">
                  {extraSettings.map((s) => {
                    const draft = drafts[s.name];
                    const value = draft !== undefined ? draft : s.value;
                    const dirty = draft !== undefined && draft !== s.value;
                    return (
                      <div key={s.name} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-mono-ui text-[10px] text-ink-dim">
                          {s.kind} · {s.name}
                        </span>
                        <Input
                          label={s.name}
                          value={value}
                          onChange={(next) =>
                            setDrafts((prev) => ({ ...prev, [s.name]: next }))
                          }
                          className="w-44"
                        />
                        <Button
                          size="sm"
                          disabled={!dirty || busy !== null}
                          onClick={() => saveClientSetting(s.name, s.kind, value)}
                        >
                          Save
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </details>
            ) : null}
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="ghost" disabled={!isTauri} onClick={refreshClientSettings}>
                <Sliders size={12} /> Reload from disk
              </Button>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            eyebrow="Mods"
            title="Roblox client mods"
            subtitle="Upload replacement files once — Larpblox writes them into every installed Roblox Player version's content folder and keeps a backup so Restore puts Roblox's originals back exactly."
            actions={
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null || !mods || mods.installed.length === 0}
                onClick={restoreAll}
              >
                <RotateCcw size={12} /> Restore all
              </Button>
            }
          >
            {!isTauri ? (
              <Notice tone="warn">Mods are available in the desktop app.</Notice>
            ) : mods === null ? (
              <EmptyState>Reading Roblox versions…</EmptyState>
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-dim">
                  <Badge tone="neutral">{mods.versions} version(s) detected</Badge>
                  <Badge tone={mods.installed.length > 0 ? "ok" : "neutral"}>
                    {mods.installed.length} mod(s) installed
                  </Badge>
                </div>
                {mods.targets.map((target) => (
                  <ModRow
                    key={target.id}
                    target={target}
                    mods={mods}
                    busy={busy}
                    onUpload={(path, label, file) => uploadMod(path, label, file)}
                    onRestore={restoreMod}
                  />
                ))}
              </>
            )}
          </Panel>

          <Panel eyebrow="Custom mod" title="Override any content file">
            <p className="text-xs leading-relaxed text-ink-dim">
              Target a path inside the Roblox version folder, starting with{" "}
              <span className="font-mono-ui text-ink">content/</span>, and upload the replacement
              file. Great for textures, skyboxes, sounds and scripts already present in{" "}
              <span className="font-mono-ui text-ink">content/</span>.
            </p>
            <div className="mt-3 space-y-2">
              <Input
                label="Target path"
                value={customPath}
                onChange={setCustomPath}
                placeholder="content/sky/moon.jpg"
              />
              <Input
                label="Label (optional)"
                value={customLabel}
                onChange={setCustomLabel}
                placeholder="Moon texture"
              />
              <label
                className={`inline-flex cursor-pointer items-center gap-2 border border-line px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong ${
                  busy !== null || !customPath.trim() ? "pointer-events-none opacity-50" : ""
                }`}
              >
                <FileUp size={13} /> Choose file & install
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadMod(customPath.trim(), customLabel.trim() || null, file);
                    e.currentTarget.value = "";
                  }}
                />
              </label>
            </div>
          </Panel>

          <Panel eyebrow="Preview" title="Selected file & installed mods">
            {preview ? (
              <div className="mb-3 flex items-center gap-3 border border-line bg-bg p-3">
                {preview.image ? (
                  <img
                    src={preview.url}
                    alt=""
                    className="h-16 w-16 border border-line object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center border border-line bg-bg-2">
                    <Box size={18} className="text-ink-faint" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs text-ink">{preview.name}</p>
                  <p className="mt-0.5 font-mono-ui text-[10px] text-ink-faint">
                    Last uploaded file
                  </p>
                </div>
              </div>
            ) : null}
            {mods && mods.installed.length > 0 ? (
              <div className="space-y-2">
                {mods.installed.map((m) => (
                  <div
                    key={m.path}
                    className="flex items-center gap-2 border border-line bg-bg px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-ink">{m.label}</p>
                      <p className="truncate font-mono-ui text-[10px] text-ink-faint">
                        {m.path} · {formatBytes(m.size)} · {m.versions} version(s)
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => restoreMod(m.path)}
                    >
                      Restore
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState>
                Nothing installed yet. Uploaded mods are listed here so you can restore them at any
                time. Roblox updates replace version folders — re-apply your mods after an update.
              </EmptyState>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
