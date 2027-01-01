import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Notice,
  SettingRow,
  Toggle,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useFlagStatus, useProcessStatus } from "@/hooks/useRoblox";
import {
  FLAG_CATALOG,
  FLAG_INFO,
  FLAG_PRESETS,
  newProfileId,
  type FlagInfo,
} from "@/lib/fflags";
import { activeProfile, computeEffectiveFlags } from "@/lib/settings";
import { backend, isTauri } from "@/lib/tauri";
import type { FlagVerification } from "@/types";

const CATEGORIES = ["All", "Performance", "Graphics", "Display", "Privacy"] as const;
type Category = (typeof CATEGORIES)[number];

function defaultCatalogValue(info: FlagInfo): string {
  if (info.type === "bool") return "true";
  return info.suggestions?.[0] ?? "1";
}

function formatUnix(ts: number): string {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleTimeString();
}

function AllowlistBadge({ state }: { state: FlagInfo["allowlist"] | undefined }) {
  if (state === "yes") {
    return (
      <Badge tone="ok" className="shrink-0">
        Allowlisted
      </Badge>
    );
  }
  if (state === "no") {
    return (
      <Badge tone="bad" className="shrink-0">
        Denied
      </Badge>
    );
  }
  if (state === "unverified") {
    return (
      <Badge tone="warn" className="shrink-0">
        Unverified
      </Badge>
    );
  }
  return (
    <Badge className="shrink-0">
      Custom
    </Badge>
  );
}

function CatalogRow({
  info,
  currentValue,
  onAdd,
  onRemove,
}: {
  info: FlagInfo;
  currentValue: string | undefined;
  onAdd: (key: string, value: string) => void;
  onRemove: (key: string) => void;
}) {
  const [draft, setDraft] = useState(() => defaultCatalogValue(info));
  const added = currentValue !== undefined;

  return (
    <div className="flex flex-col gap-2 border-b border-line px-4 py-3 last:border-b-0 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-ui text-[11px] text-ink">{info.key}</span>
          <AllowlistBadge state={info.allowlist} />
          <span className="font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-faint">
            {info.category}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-ink-dim">
          <span className="text-ink">{info.label}</span> — {info.description}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {added ? (
          <>
            <span className="font-mono-ui min-w-[64px] border border-line bg-bg px-2 py-1 text-center text-[11px] text-ink">
              {currentValue}
            </span>
            <Button size="sm" variant="ghost" onClick={() => onRemove(info.key)}>
              Remove
            </Button>
          </>
        ) : (
          <>
            <Input
              label={`${info.key} value`}
              value={draft}
              onChange={setDraft}
              placeholder={info.type === "bool" ? "true" : "value"}
              className="w-24"
            />
            <Button size="sm" variant="secondary" onClick={() => onAdd(info.key, draft.trim() || defaultCatalogValue(info))}>
              Add
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export function FastFlagsPage() {
  const { settings, update, saveNow } = useSettings();
  const flagStatus = useFlagStatus();
  const process = useProcessStatus();

  const [appliedPreview, setAppliedPreview] = useState<Record<string, string> | null>(null);
  const [verification, setVerification] = useState<FlagVerification | null>(null);
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [customKey, setCustomKey] = useState("");
  const [customValue, setCustomValue] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [category, setCategory] = useState<Category>("All");

  const profile = activeProfile(settings);
  const effective = useMemo(() => computeEffectiveFlags(settings), [settings]);
  const profileEntries = useMemo(() => Object.entries(profile?.flags ?? {}), [profile]);
  const filteredCatalog = useMemo(
    () => (category === "All" ? FLAG_CATALOG : FLAG_CATALOG.filter((f) => f.category === category)),
    [category]
  );

  const loadAppliedPreview = () => {
    if (!isTauri) return;
    backend
      .readAppliedFlags()
      .then(setAppliedPreview)
      .catch(() => setAppliedPreview(null));
  };

  const loadVerification = useCallback(() => {
    if (!isTauri) return;
    backend
      .getFlagVerification()
      .then(setVerification)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadAppliedPreview();
    loadVerification();
  }, [flagStatus.updatedAt]);

  // Roblox writes its flag decisions a few seconds after the process starts.
  useEffect(() => {
    loadVerification();
  }, [loadVerification, process.updatedAt]);

  useEffect(() => {
    if (!isTauri) return;
    const timer = window.setInterval(loadVerification, 5000);
    return () => window.clearInterval(timer);
  }, [loadVerification]);

  const mutateFlags = (mutator: (flags: Record<string, string>) => void) => {
    update((prev) => ({
      ...prev,
      fastFlags: {
        ...prev.fastFlags,
        profiles: prev.fastFlags.profiles.map((p) => {
          if (p.id !== prev.fastFlags.activeProfileId) return p;
          const flags = { ...p.flags };
          mutator(flags);
          return { ...p, flags };
        }),
      },
    }));
  };

  const setFlag = (key: string, value: string) => {
    mutateFlags((flags) => {
      flags[key] = value;
    });
  };

  const removeFlag = (key: string) => {
    mutateFlags((flags) => {
      delete flags[key];
    });
  };

  const mergeFlags = (incoming: Record<string, string>) => {
    mutateFlags((flags) => {
      for (const [key, value] of Object.entries(incoming)) flags[key] = value;
    });
  };

  const addCustomFlag = () => {
    const key = customKey.trim();
    if (!key) {
      setAddError("Enter a flag name.");
      return;
    }
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key)) {
      setAddError("Flag names contain only letters, digits and underscores and start with a letter.");
      return;
    }
    const value = customValue.trim() || "true";
    if (profile.flags[key] !== undefined) {
      setAddError(`${key} is already in this profile — edit its value in the list above.`);
      return;
    }
    mutateFlags((flags) => {
      flags[key] = value;
    });
    setCustomKey("");
    setCustomValue("");
    setAddError(null);
  };

  const createProfile = () => {
    update((prev) => {
      const id = newProfileId();
      const name = `Profile ${prev.fastFlags.profiles.length + 1}`;
      return {
        ...prev,
        fastFlags: {
          ...prev.fastFlags,
          profiles: [...prev.fastFlags.profiles, { id, name, flags: {} }],
          activeProfileId: id,
        },
      };
    });
  };

  const deleteProfile = (id: string) => {
    update((prev) => {
      if (prev.fastFlags.profiles.length <= 1) return prev;
      const profiles = prev.fastFlags.profiles.filter((p) => p.id !== id);
      const activeProfileId =
        prev.fastFlags.activeProfileId === id ? profiles[0].id : prev.fastFlags.activeProfileId;
      return { ...prev, fastFlags: { ...prev.fastFlags, profiles, activeProfileId } };
    });
  };

  const renameProfile = (id: string, name: string) => {
    update((prev) => ({
      ...prev,
      fastFlags: {
        ...prev.fastFlags,
        profiles: prev.fastFlags.profiles.map((p) => (p.id === id ? { ...p, name } : p)),
      },
    }));
  };

  const selectProfile = (id: string) => {
    update((prev) => ({
      ...prev,
      fastFlags: { ...prev.fastFlags, activeProfileId: id },
    }));
  };

  const applyNow = async () => {
    setApplying(true);
    setNotice(null);
    try {
      await saveNow();
      const status = await backend.applyFlagsNow();
      const preview = await backend.readAppliedFlags();
      setAppliedPreview(preview);
      if (status.error) {
        setNotice({ text: status.error, error: true });
      } else {
        setNotice({
          text:
            status.enabled && status.applied
              ? `Wrote ${status.flagCount} flag(s) to ${status.versions.length} Roblox version(s).`
              : status.enabled
                ? "FastFlags are enabled but the active profile has no effective flags."
                : "FastFlags are disabled — Roblox settings left untouched.",
          error: false,
        });
      }
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setApplying(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="FastFlags"
        description="Write ClientAppSettings.json directly into every installed Roblox Player version. Changes apply automatically when saved and are re-applied before every launch."
        actions={
          <Button variant="primary" onClick={applyNow} disabled={!isTauri || applying}>
            {applying ? "Applying…" : "Save & Apply now"}
          </Button>
        }
      />

      {notice ? (
        <div
          className={`mb-4 border px-3 py-2 text-xs ${
            notice.error ? "border-bad/60 bg-bg-2 text-bad" : "border-line-strong bg-bg-2 text-ink"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <Panel className="mb-4" title="Engine" eyebrow="Master switch" bodyClassName="px-4 pb-2 pt-1">
          <SettingRow
            title="Enable FastFlags"
            description="When enabled, the active profile is written to %LOCALAPPDATA%\Roblox\Versions\*\ClientSettings\ClientAppSettings.json for every version that has RobloxPlayerBeta.exe. Your original file is backed up once and restored when disabled. Roblox only honors flags on its signed allowlist; everything else is written exactly as configured and reported as Denied in the verification panel below."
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
          <div className="flex flex-wrap items-center gap-2 py-3 text-xs text-ink-dim">
            <span className="text-ink">{Object.keys(effective.flags).length}</span>
            flag(s) will be written —
            <span>{effective.fromProfile}</span> from profile “{profile?.name}”
            <Badge tone="ok">{effective.allowlisted} allowlisted</Badge>
            {effective.denied > 0 ? <Badge tone="bad">{effective.denied} denied by Roblox</Badge> : null}
          </div>
          <Notice tone="warn" className="mb-3">
            Roblox's signed FastFlag allowlist decides what the client reads from
            ClientAppSettings.json. <span className="text-ok">Allowlisted</span> flags are verified
            accepted by the installed Roblox build; <span className="text-bad">Denied</span> flags
            are verified rejected and will be ignored by Roblox;{" "}
            <span className="text-warn">Unverified</span> flags have not been tested. Larpblox still
            writes every flag in your profile exactly as listed and shows Roblox's own accept/deny
            log below after each launch — nothing is dropped or faked.
          </Notice>
      </Panel>

      <Panel
        className="mb-4"
        eyebrow="Profiles"
        title="FastFlag profiles"
        subtitle="Each profile is a named bundle of flags. Switch profiles for different games or hardware."
        actions={
          <Button size="sm" onClick={createProfile}>
            New profile
          </Button>
        }
      >
        <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {settings.fastFlags.profiles.map((p) => {
            const active = p.id === settings.fastFlags.activeProfileId;
            return (
              <div
                key={p.id}
                className={`border p-2.5 transition-colors ${
                  active ? "border-accent bg-bg-2" : "border-line bg-bg"
                }`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={active ? `${p.name} is active` : `Use ${p.name}`}
                    onClick={() => selectProfile(p.id)}
                    className={`h-3.5 w-3.5 shrink-0 border ${
                      active ? "border-accent bg-accent" : "border-line-strong bg-transparent"
                    }`}
                    title={active ? "Active profile" : "Make active"}
                  />
                  <Input
                    label="Profile name"
                    value={p.name}
                    onChange={(name) => renameProfile(p.id, name)}
                    className="h-7"
                  />
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-mono-ui text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    {Object.keys(p.flags).length} flag(s)
                    {active ? " · active" : ""}
                  </span>
                  <div className="flex items-center gap-1">
                    {!active ? (
                      <Button size="sm" variant="ghost" onClick={() => selectProfile(p.id)}>
                        Use
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={settings.fastFlags.profiles.length <= 1}
                      onClick={() => deleteProfile(p.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <p className="mb-2 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
          Presets — merge into active profile
        </p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {FLAG_PRESETS.map((preset) => (
            <div key={preset.name} className="flex flex-col justify-between border border-line bg-bg p-3">
              <div>
                <p className="text-[12px] font-medium text-ink">{preset.name}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-dim">{preset.description}</p>
              </div>
              <Button
                size="sm"
                className="mt-3 w-full"
                onClick={() => mergeFlags(preset.flags)}
              >
                Merge {Object.keys(preset.flags).length} flags
              </Button>
            </div>
          ))}
        </div>
      </Panel>

      <div className="mb-4 grid gap-4 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          eyebrow="Active profile"
          title={`Flags in “${profile?.name ?? "Profile"}”`}
          subtitle={`${profileEntries.length} flag(s) configured`}
          bodyClassName="p-0"
        >
          <div className="border-b border-line p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                label="Custom flag name"
                value={customKey}
                onChange={setCustomKey}
                placeholder="Custom flag name, e.g. FFlagExample"
                className="sm:flex-1"
              />
              <Input
                label="Custom flag value"
                value={customValue}
                onChange={setCustomValue}
                placeholder="value (true / false / number)"
                className="sm:w-48"
                onKeyDown={(e) => {
                  if (e.key === "Enter") addCustomFlag();
                }}
              />
              <Button onClick={addCustomFlag}>Add flag</Button>
            </div>
            {addError ? <p className="mt-2 text-xs text-bad">{addError}</p> : null}
          </div>

          {profileEntries.length === 0 ? (
            <div className="p-6 text-center text-xs text-ink-faint">
              No flags in this profile yet. Add from the catalog below, type a custom flag,
              <br />
              or merge a preset. Profiles do not require flags to exist.
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto">
              {profileEntries.map(([key, value]) => {
                const info = FLAG_INFO[key];
                return (
                  <div
                    key={key}
                    className="flex flex-col gap-2 border-b border-line px-4 py-2.5 last:border-b-0 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-ui truncate text-[11px] text-ink">{key}</span>
                        <AllowlistBadge state={info?.allowlist} />
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-ink-dim">
                        {info?.label ?? "Custom flag"}
                        {info ? ` — ${info.description}` : " — not in the built-in catalog"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Input
                        label={`${key} value`}
                        value={value}
                        onChange={(next) => setFlag(key, next)}
                        className="w-32"
                      />
                      <Button size="sm" variant="ghost" onClick={() => removeFlag(key)}>
                        Remove
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-2"
          eyebrow="Live sync"
          title="FastFlag status"
          actions={
            <Button size="sm" variant="ghost" onClick={loadAppliedPreview} disabled={!isTauri}>
              Reload file
            </Button>
          }
        >
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-ink-dim">Enabled</span>
              <Badge tone={flagStatus.enabled ? "ok" : "neutral"}>
                {flagStatus.enabled ? "YES" : "NO"}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-ink-dim">Written to disk</span>
              <Badge tone={flagStatus.applied ? "ok" : "neutral"}>
                {flagStatus.applied ? "APPLIED" : "NOT WRITTEN"}
              </Badge>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-ink-dim">Effective flags</span>
              <span className="font-mono-ui text-ink">{flagStatus.flagCount}</span>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-ink-dim">Versions written</span>
              <span className="font-mono-ui text-right text-ink">
                {flagStatus.versions.length > 0 ? flagStatus.versions.join(", ") : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-line pb-2">
              <span className="text-ink-dim">Last sync</span>
              <span className="font-mono-ui text-ink">{formatUnix(flagStatus.updatedAt)}</span>
            </div>
            {flagStatus.error ? <p className="text-bad">{flagStatus.error}</p> : null}
          </div>

          <p className="mb-1.5 mt-4 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
            ClientAppSettings.json currently on disk
          </p>
          <pre className="max-h-[220px] overflow-auto border border-line bg-bg p-2.5 font-mono-ui text-[10.5px] leading-relaxed text-ink-dim">
            {appliedPreview && Object.keys(appliedPreview).length > 0
              ? JSON.stringify(appliedPreview, null, 2)
              : "No managed ClientAppSettings.json is present."}
          </pre>
        </Panel>
      </div>

      <Panel
        className="mb-4"
        eyebrow="Roblox verification"
        title="What Roblox actually accepted"
        subtitle={
          verification?.logFile
            ? `Parsed from Roblox's own log: ${verification.logFile}`
            : "Reads Roblox's Player log after each launch and reports which flags the client accepted or denied."
        }
        actions={
          <Button size="sm" variant="ghost" onClick={loadVerification} disabled={!isTauri}>
            Refresh
          </Button>
        }
      >
        {!verification || verification.verifiedAt === 0 ? (
          <EmptyState>
            No Roblox Player log has been found yet. Launch Roblox once and the client's real
            accept/deny decisions will appear here.
          </EmptyState>
        ) : verification.loaded.length === 0 && verification.denied.length === 0 ? (
          <EmptyState>
            {verification.logFile} does not contain a local ClientAppSettings.json load yet. Apply
            your flags, then launch Roblox while the FastFlags engine is enabled.
          </EmptyState>
        ) : (
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-dim">
              <Badge tone="ok">{verification.applied.length} accepted by Roblox</Badge>
              <Badge tone={verification.denied.length > 0 ? "bad" : "neutral"}>
                {verification.denied.length} denied by allowlist
              </Badge>
              <span className="font-mono-ui text-[10px] text-ink-faint">
                {verification.loaded.length} flag(s) loaded from ClientAppSettings.json
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1.5 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                  Accepted
                </p>
                {verification.applied.length === 0 ? (
                  <p className="text-xs text-ink-dim">None of the loaded flags were accepted.</p>
                ) : (
                  <ul className="max-h-56 space-y-1 overflow-y-auto border border-line bg-bg p-2">
                    {verification.applied.map((key) => (
                      <li key={key} className="flex items-center justify-between gap-2">
                        <span className="font-mono-ui truncate text-[11px] text-ink">{key}</span>
                        <span className="font-mono-ui shrink-0 text-[10px] text-ink-dim">
                          {profile.flags[key] ?? "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="mb-1.5 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                  Denied by Roblox allowlist
                </p>
                {verification.denied.length === 0 ? (
                  <p className="text-xs text-ink-dim">
                    Roblox did not deny any loaded flag in this launch.
                  </p>
                ) : (
                  <ul className="max-h-56 space-y-1 overflow-y-auto border border-line bg-bg p-2">
                    {verification.denied.map((key) => (
                      <li key={key} className="flex items-center justify-between gap-2">
                        <span className="font-mono-ui truncate text-[11px] text-ink-dim line-through">
                          {key}
                        </span>
                        <Badge tone="bad" className="shrink-0">
                          ignored
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <p className="mt-3 border-l-2 border-line-strong bg-bg-2 px-3 py-2 text-[11px] leading-relaxed text-ink-dim">
              Roblox writes <span className="font-mono-ui text-ink">LoadClientSettingsFromLocal</span>{" "}
              for the file it reads and{" "}
              <span className="font-mono-ui text-ink">Denied local configuration for:</span> for each
              flag its allowlist rejects. Accepted flags are the ones missing from that deny list.
            </p>
          </div>
        )}
      </Panel>

      <Panel
        eyebrow="Catalog"
        title="Known FastFlags"
        subtitle="One click adds a flag with a sensible value to the active profile."
        actions={
          <div className="flex flex-wrap gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`font-mono-ui border px-2 py-1 text-[9px] uppercase tracking-[0.14em] transition-colors ${
                  category === cat
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-line text-ink-dim hover:border-line-strong hover:text-ink"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        }
        bodyClassName="p-0"
      >
        {filteredCatalog.map((info) => (
          <CatalogRow
            key={info.key}
            info={info}
            currentValue={profile.flags[info.key]}
            onAdd={setFlag}
            onRemove={removeFlag}
          />
        ))}
      </Panel>
    </div>
  );
}
