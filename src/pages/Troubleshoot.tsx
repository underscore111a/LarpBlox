import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  FolderOpen,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Notice,
  Select,
  SettingRow,
  Toggle,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useSystemInfo } from "@/hooks/useSystemInfo";
import { backend, isTauri } from "@/lib/tauri";
import type {
  BootstrapperImport,
  ChannelDeployment,
  Diagnostics,
  FlagVerification,
} from "@/types";

const CHANNELS = [
  { value: "production", label: "production — default stable channel" },
  { value: "LIVE", label: "LIVE — Roblox live channel" },
  { value: "CANARY", label: "CANARY — restricted channel" },
  { value: "ZBETA", label: "ZBETA — restricted channel" },
];

function Check({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-2.5 border-b border-line py-2.5 last:border-b-0">
      <span className={`mt-0.5 shrink-0 ${ok ? "text-ok" : "text-warn"}`}>
        {ok ? <CheckCircle2 size={14} /> : <ShieldAlert size={14} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink">{label}</p>
        <p className="mt-0.5 break-words text-[11px] leading-relaxed text-ink-dim">{detail}</p>
      </div>
      <Badge tone={ok ? "ok" : "warn"}>{ok ? "OK" : "CHECK"}</Badge>
    </div>
  );
}

export function TroubleshootPage() {
  const { settings, update, updateAndSave } = useSettings();
  const { info } = useSystemInfo();

  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [verification, setVerification] = useState<FlagVerification | null>(null);
  const [imported, setImported] = useState<BootstrapperImport | null>(null);
  const [channel, setChannel] = useState("production");
  const [deployment, setDeployment] = useState<ChannelDeployment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const report = (text: string, error = false) => setNotice({ text, error });

  const refresh = useCallback(() => {
    if (!isTauri) return;
    backend
      .runDiagnostics()
      .then(setDiag)
      .catch((e) => report(e instanceof Error ? e.message : String(e), true));
    backend
      .getFlagVerification()
      .then(setVerification)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key);
    report("");
    try {
      const out = await action();
      if (typeof out === "string" && out) report(out);
      refresh();
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const scanBootstrappers = () =>
    run("scan", async () => {
      const result = await backend.scanBootstrapperFlags();
      setImported(result);
      if (result.sources.length === 0) {
        return "No Bloxstrap / Fishstrap / Froststrap / Voidstrap flag files were found on this PC.";
      }
      return `Found ${Object.keys(result.flags).length} flag(s) across ${result.sources.length} bootstrapper file(s).`;
    });

  const importBootstrapperFlags = async () => {
    if (!imported || Object.keys(imported.flags).length === 0) return;
    setBusy("import");
    report("");
    try {
      await updateAndSave((prev) => ({
        ...prev,
        fastFlags: {
          ...prev.fastFlags,
          enabled: true,
          profiles: prev.fastFlags.profiles.map((p) =>
            p.id === prev.fastFlags.activeProfileId
              ? { ...p, flags: { ...p.flags, ...imported.flags } }
              : p
          ),
        },
      }));
      const status = await backend.applyFlagsNow();
      report(
        `Imported ${Object.keys(imported.flags).length} flag(s) into the active profile and wrote ${status.flagCount} flag(s) to ${status.versions.length} Roblox version(s). Restart Roblox to apply them.`
      );
      refresh();
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const checkChannel = async (next: string) => {
    setChannel(next);
    setDeployment(null);
    setBusy("channel");
    try {
      setDeployment(await backend.fetchChannelDeployment(next));
    } catch (e) {
      setDeployment({
        channel: next,
        version: null,
        clientVersionUpload: null,
        error: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setBusy(null);
    }
  };

  const toggleUpdatesBlocked = async (enabled: boolean) => {
    setBusy("updates");
    report("");
    try {
      const message = await backend.setUpdatesBlocked(enabled);
      report(message);
      refresh();
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  if (!isTauri) {
    return (
      <div>
        <PageHeader title="Troubleshooting" description="Diagnostics and repair tools." />
        <Notice tone="warn">Diagnostics are available in the desktop app.</Notice>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Troubleshooting"
        description="Built-in health checks, repair actions, Roblox update controls, protocol handler inspection and bootstrapper imports."
        actions={
          <Button variant="secondary" onClick={refresh} disabled={busy !== null}>
            <RefreshCw size={13} /> Refresh diagnostics
          </Button>
        }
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

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Panel eyebrow="Health checks" title="Everything at a glance">
            {diag ? (
              <div>
                <Check
                  ok={diag.playerVersions > 0}
                  label="Roblox Player installation"
                  detail={
                    diag.playerVersions > 0
                      ? `${diag.playerVersions} Player version(s), ${diag.studioVersions} Studio version(s). Latest: ${diag.latestVersion ?? "unknown"}`
                      : "No Roblox Player version folders were found."
                  }
                />
                <Check
                  ok={diag.latestDeployment !== null}
                  label="Roblox deployment API"
                  detail={
                    diag.latestDeployment
                      ? `Current production deployment: ${diag.latestDeployment}${
                          diag.latestVersion && diag.latestDeployment !== diag.latestVersion
                            ? " — newer than your installed version"
                            : diag.latestVersion
                              ? " — matches your latest installed version"
                              : ""
                        }`
                      : "Could not reach clientsettingscdn.roblox.com — check your connection or proxy."
                  }
                />
                <Check
                  ok={diag.flagFileCount > 0}
                  label="FastFlags files written"
                  detail={`${diag.flagFileCount} ClientAppSettings.json file(s) currently present in Roblox versions.`}
                />
                <Check
                  ok={verification !== null && verification.verifiedAt > 0}
                  label="Roblox log verification"
                  detail={
                    verification && verification.verifiedAt > 0
                      ? `${verification.applied.length} flag(s) accepted, ${verification.denied.length} denied in ${verification.logFile ?? "Roblox log"}.`
                      : "No Roblox log has been parsed yet — launch Roblox once."
                  }
                />
                <Check
                  ok={diag.protocol.player !== null && diag.protocol.studio !== null}
                  label="Roblox protocol handlers"
                  detail={`roblox-player: ${diag.protocol.player ?? "not registered"} · roblox-studio: ${diag.protocol.studio ?? "not registered"}`}
                />
                <Check
                  ok={diag.discordPipe}
                  label="Discord IPC pipe"
                  detail={diag.discordPipe ? "Discord is running and reachable." : "Discord is not running (Rich Presence connects when it opens)."}
                />
                <Check
                  ok={!diag.updatesBlocked}
                  label="Roblox updates"
                  detail={
                    diag.updatesBlocked
                      ? "Updates are currently blocked by Larpblox (Versions folder locked)."
                      : "Updates are allowed — Roblox can install new Player versions."
                  }
                />
                <Check
                  ok={diag.logsCount > 0}
                  label="Roblox logs"
                  detail={`${diag.logsCount} .log file(s) in ${diag.logsFolder || "logs folder"}.`}
                />
              </div>
            ) : (
              <EmptyState>Running diagnostics…</EmptyState>
            )}
          </Panel>

          <Panel
            eyebrow="Roblox updates"
            title="Update channel & update blocker"
            subtitle="Check what each Roblox update channel currently serves, and lock the Versions folder so Roblox cannot install new Player versions while you keep your current build."
          >
            <SettingRow
              title="Update channel"
              description="Roblox serves different builds per channel. Switching channels shows that channel's current WindowsPlayer deployment."
              control={
                <Select
                  label="Update channel"
                  value={channel}
                  options={CHANNELS}
                  onChange={checkChannel}
                  className="w-72"
                />
              }
            />
            {deployment ? (
              <div className="my-3 border border-line bg-bg p-3 text-xs">
                {deployment.error ? (
                  <p className="text-bad">{deployment.error}</p>
                ) : (
                  <>
                    <p className="font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                      {deployment.channel}
                    </p>
                    <p className="mt-1 text-ink">
                      Version {deployment.version ?? "unknown"}
                    </p>
                    <p className="mt-0.5 break-all font-mono-ui text-[10px] text-ink-dim">
                      {deployment.clientVersionUpload ?? "—"}
                    </p>
                    {diag?.latestVersion ? (
                      <p className="mt-1.5 font-mono-ui text-[10px] text-ink-faint">
                        Installed latest: {diag.latestVersion}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}
            <SettingRow
              title="Block Roblox updates"
              description="Locks %LOCALAPPDATA%\Roblox\Versions with a folder-only ACL deny so Roblox cannot create new version folders. Existing versions and ClientAppSettings.json stay writable. Reversible without admin rights — turn off to update again."
              control={
                <Toggle
                  label="Block Roblox updates"
                  checked={Boolean(diag?.updatesBlocked)}
                  disabled={busy !== null}
                  onChange={toggleUpdatesBlocked}
                />
              }
            />
            <p className="pt-3 text-[11px] leading-relaxed text-ink-dim">
              Tip: updates can still be checked without blocking them. Blocking is most useful when a
              new Roblox build breaks your FastFlags or mods — unblock, update, then re-apply mods.
            </p>
          </Panel>

          <Panel
            eyebrow="Import"
            title="Import settings from other bootstrappers"
            subtitle="Scans Bloxstrap, Fishstrap, Froststrap and Voidstrap folders for FastFlag JSON files. Read-only until you press Import."
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={scanBootstrappers} disabled={busy !== null}>
                <Download size={13} /> {busy === "scan" ? "Scanning…" : "Scan bootstrapper folders"}
              </Button>
              <Button
                variant="primary"
                disabled={busy !== null || !imported || Object.keys(imported.flags).length === 0}
                onClick={importBootstrapperFlags}
              >
                Import {imported ? Object.keys(imported.flags).length : 0} flag(s) into active profile
              </Button>
            </div>
            {imported ? (
              <div className="mt-3 space-y-2">
                {imported.sources.length === 0 ? (
                  <EmptyState>No bootstrapper flag files were found.</EmptyState>
                ) : (
                  imported.sources.map((source) => (
                    <div
                      key={source.path}
                      className="flex items-center gap-2 border border-line bg-bg px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-ink">{source.name}</p>
                        <p className="truncate font-mono-ui text-[10px] text-ink-faint">
                          {source.path}
                        </p>
                      </div>
                      <Badge tone="neutral">{source.flagCount} flags</Badge>
                    </div>
                  ))
                )}
                {Object.keys(imported.flags).length > 0 ? (
                  <div className="max-h-44 overflow-y-auto border border-line bg-bg p-2 font-mono-ui text-[10px] text-ink-dim">
                    {Object.entries(imported.flags).map(([key, value]) => (
                      <div key={key} className="truncate">
                        <span className="text-ink">{key}</span> = {value}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-3 text-[11px] leading-relaxed text-ink-dim">
                Imported flags are merged into the active FastFlags profile (
                {settings.fastFlags.profiles.find((p) => p.id === settings.fastFlags.activeProfileId)
                  ?.name ?? "Default"}
                ) and written immediately. Existing flags with the same name are overwritten.
              </p>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel eyebrow="Repair actions" title="Quick fixes">
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() => run("resync", async () => {
                  const status = await backend.applyFlagsNow();
                  return status.applied
                    ? `Re-wrote ${status.flagCount} flag(s) to ${status.versions.length} Roblox version(s).`
                    : "FastFlags are disabled or the active profile is empty.";
                })}
              >
                Re-sync FastFlags
              </Button>
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() => run("trim", () => backend.trimRobloxMemory())}
              >
                Trim Roblox RAM
              </Button>
              <Button
                size="sm"
                disabled={busy !== null}
                onClick={() => run("logs", async () => {
                  const n = await backend.clearRobloxLogs();
                  return `Removed ${n} Roblox log file(s).`;
                })}
              >
                Clear Roblox logs
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busy !== null}
                onClick={() =>
                  run("kill", async () => {
                    const out = await backend.killRoblox();
                    refresh();
                    return out;
                  })
                }
              >
                Close Roblox
              </Button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button size="sm" variant="ghost" onClick={() => backend.openFolder("versions").catch(() => undefined)}>
                <FolderOpen size={12} /> Versions
              </Button>
              <Button size="sm" variant="ghost" onClick={() => backend.openFolder("logs").catch(() => undefined)}>
                <FolderOpen size={12} /> Logs
              </Button>
              <Button size="sm" variant="ghost" onClick={() => backend.openFolder("clientSettings").catch(() => undefined)}>
                <FolderOpen size={12} /> ClientSettings
              </Button>
              <Button size="sm" variant="ghost" onClick={() => backend.openFolder("appData").catch(() => undefined)}>
                <FolderOpen size={12} /> App data
              </Button>
            </div>
          </Panel>

          <Panel eyebrow="This machine" title="System snapshot">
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
                {diag ? (
                  <div className="flex justify-between gap-4 pt-1">
                    <span className="text-ink-dim">Roblox folder</span>
                    <span className="truncate font-mono-ui text-[10px] text-ink-dim" title={diag.robloxRoot}>
                      {diag.robloxRoot}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-ink-faint">Reading system information…</p>
            )}
          </Panel>

          <Panel eyebrow="Remember page" title="Start where you left off">
            <SettingRow
              title="Remember last opened page"
              description="Reopen the last settings page you were on when Larpblox starts, instead of the launcher."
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
            <div className="flex items-center gap-2 pt-3 text-[11px] text-ink-faint">
              <Wrench size={12} />
              <span>Diagnostics are read locally from your own Roblox installation.</span>
            </div>
            <div className="flex items-center gap-2 pt-1 text-[11px] text-ink-faint">
              <Activity size={12} />
              <span>No data leaves this PC except Roblox public API requests.</span>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
