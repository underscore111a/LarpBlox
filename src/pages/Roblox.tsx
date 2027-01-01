import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Notice,
  Select,
  SettingRow,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useProcessStatus } from "@/hooks/useRoblox";
import { backend, isTauri } from "@/lib/tauri";
import type { RobloxDeployment, RobloxVersion, ServerInfo } from "@/types";

function extractPlaceId(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return text;
  const match =
    text.match(/\/games\/(\d+)/) ??
    text.match(/\/place\/(\d+)/) ??
    text.match(/[?&]placeId=(\d+)/i);
  return match ? match[1] : null;
}

export function RobloxPage() {
  const { settings, update } = useSettings();
  const process = useProcessStatus();

  const [versions, setVersions] = useState<RobloxVersion[]>([]);
  const [versionFolder, setVersionFolder] = useState("latest");
  const [deployment, setDeployment] = useState<RobloxDeployment | null>(null);
  const [placeInput, setPlaceInput] = useState("");
  const [jobInput, setJobInput] = useState("");
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serversPlace, setServersPlace] = useState<string | null>(null);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);

  const refreshVersions = useCallback(() => {
    backend
      .getRobloxVersions()
      .then(setVersions)
      .catch(() => undefined);
    if (isTauri) {
      backend
        .getRobloxDeployment()
        .then(setDeployment)
        .catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    refreshVersions();
  }, [refreshVersions]);

  const playerVersions = useMemo(
    () => versions.filter((v) => v.playerExe !== null),
    [versions]
  );
  const latest = useMemo(() => versions.find((v) => v.isLatest) ?? null, [versions]);

  const run = async (key: string, fn: () => Promise<unknown>, successPrefix = "") => {
    setBusy(key);
    setNotice(null);
    try {
      const result = await fn();
      const text = typeof result === "string" ? result : "Done";
      setNotice({ text: successPrefix + text, error: false });
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const launchPlayer = () =>
    run(
      "launch",
      () =>
        backend.launchRoblox(
          versionFolder === "latest" ? {} : { versionFolder }
        ),
      "FastFlags synced. "
    );

  const joinServer = () => {
    const place = extractPlaceId(placeInput);
    if (!place) {
      setNotice({
        text: "Enter a numeric place ID or a roblox.com/games/… URL to join.",
        error: true,
      });
      return;
    }
    const job = jobInput.trim() || null;
    void run(
      "join",
      () => backend.launchRoblox({ placeId: place, jobId: job }),
      "FastFlags synced. "
    );
  };

  const fetchServers = async () => {
    const place = extractPlaceId(placeInput);
    if (!place) {
      setServerError("Enter a place ID or game URL above first.");
      return;
    }
    setServerLoading(true);
    setServerError(null);
    try {
      const list = await backend.fetchServers(place);
      setServers(list);
      setServersPlace(place);
    } catch (e) {
      setServers([]);
      setServersPlace(place);
      setServerError(e instanceof Error ? e.message : String(e));
    } finally {
      setServerLoading(false);
    }
  };

  const joinSpecific = (server: ServerInfo) => {
    if (!serversPlace) return;
    void run(
      "join-server",
      () => backend.launchRoblox({ placeId: serversPlace, jobId: server.id }),
      "FastFlags synced. "
    );
  };

  const priorityOptions: { value: AppSettingsPriority; label: string }[] = [
    { value: "normal", label: "Normal" },
    { value: "above_normal", label: "Above normal" },
    { value: "high", label: "High" },
    { value: "below_normal", label: "Below normal" },
    { value: "low", label: "Low" },
  ];

  return (
    <div>
      <PageHeader
        title="Launch"
        description="Start Roblox Player or Studio, join any place or server, and manage the local installation. FastFlags are always re-applied before Player launches."
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={refreshVersions}>
              <RefreshCw size={12} /> Refresh
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={!isTauri || busy !== null}
              onClick={() => run("kill", () => backend.killRoblox())}
            >
              Kill Roblox
            </Button>
          </>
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

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          eyebrow="Player"
          title="Launch Roblox"
          actions={
            <span className="flex items-center gap-2 font-mono-ui text-[10px] uppercase tracking-[0.14em] text-ink-dim">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  process.robloxRunning ? "bg-ok" : "bg-ink-faint"
                }`}
              />
              {process.robloxRunning ? "Running" : "Stopped"}
            </span>
          }
        >
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                Version
              </p>
              <Select
                label="Roblox version"
                className="w-full"
                value={versionFolder}
                onChange={setVersionFolder}
                options={[
                  { value: "latest", label: "Latest installed (auto)" },
                  ...playerVersions.map((v) => ({
                    value: v.folder,
                    label: `${v.folder}${v.isLatest ? " · latest" : ""}`,
                  })),
                ]}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="lg"
                disabled={!isTauri || busy !== null || playerVersions.length === 0}
                onClick={launchPlayer}
              >
                {busy === "launch" ? "Launching…" : "Launch Roblox"}
              </Button>
              <Button
                size="lg"
                disabled={!isTauri || busy !== null || !versions.some((v) => v.studioExe)}
                onClick={() => run("studio", () => backend.launchStudio())}
              >
                {busy === "studio" ? "Opening…" : "Open Studio"}
              </Button>
            </div>

            <SettingRow
              title="Process priority"
              description="Applied to RobloxPlayerBeta.exe right after launch. High prioritizes the game CPU scheduling; low frees CPU for other apps."
              control={
                <Select
                  label="Process priority"
                  value={settings.launch.processPriority}
                  onChange={(value) =>
                    update((prev) => ({ ...prev, launch: { ...prev.launch, processPriority: value } }))
                  }
                  options={priorityOptions}
                />
              }
            />
            <SettingRow
              title="Custom launch arguments"
              description="Extra command-line arguments appended to every Roblox launch made from Larpblox (quotes supported). Leave empty for none."
              control={
                <Input
                  label="Custom launch arguments"
                  value={settings.launch.customArgs}
                  onChange={(value) =>
                    update((prev) => ({
                      ...prev,
                      launch: { ...prev.launch, customArgs: value },
                    }))
                  }
                  placeholder="Optional args"
                  className="w-60"
                />
              }
            />

            {playerVersions.length === 0 ? (
              <Notice tone="warn">
                No Roblox Player installation found under %LOCALAPPDATA%\Roblox\Versions. Install
                Roblox once, then refresh.
              </Notice>
            ) : null}
          </div>
        </Panel>

        <Panel eyebrow="Direct join" title="Join a place or server">
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                Place ID or URL
              </p>
              <Input
                label="Place ID or URL"
                value={placeInput}
                onChange={setPlaceInput}
                placeholder="920587237 or https://www.roblox.com/games/920587237/…"
              />
            </div>
            <div>
              <p className="mb-1.5 font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">
                Job ID <span className="normal-case tracking-normal">(optional)</span>
              </p>
              <Input
                label="Job ID"
                value={jobInput}
                onChange={setJobInput}
                placeholder="Leave empty to join any server"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                disabled={!isTauri || busy !== null}
                onClick={joinServer}
              >
                {busy === "join" ? "Joining…" : "Join"}
              </Button>
              <Button
                size="md"
                disabled={!isTauri || serverLoading}
                onClick={fetchServers}
              >
                {serverLoading ? "Fetching…" : "Browse servers"}
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-ink-dim">
              Joining uses Roblox's own <span className="font-mono-ui">roblox://experiences/start</span>{" "}
              deep link, so the official client handles authentication and server assignment.
            </p>
          </div>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          eyebrow="Server browser"
          title={serversPlace ? `Public servers · place ${serversPlace}` : "Public servers"}
          subtitle="Sorted by ping, lowest first. Data comes from Roblox's public games API."
          actions={
            servers.length > 0 ? (
              <Badge>{servers.length} SERVERS</Badge>
            ) : null
          }
          bodyClassName="p-0"
        >
          {serverError ? (
            <div className="border-b border-line px-4 py-3 text-xs text-bad">{serverError}</div>
          ) : null}
          {servers.length === 0 ? (
            <div className="p-4">
              <EmptyState>
                {serverError
                  ? "No servers listed for this place."
                  : "Enter a place above and press Browse servers to list live public servers with player counts and ping."}
              </EmptyState>
            </div>
          ) : (
            <div className="max-h-[320px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-bg-1">
                  <tr className="border-b border-line font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-faint">
                    <th className="px-4 py-2 font-normal">Job ID</th>
                    <th className="px-3 py-2 font-normal">Players</th>
                    <th className="px-3 py-2 font-normal">Ping</th>
                    <th className="px-3 py-2 font-normal">FPS</th>
                    <th className="px-4 py-2 text-right font-normal" />
                  </tr>
                </thead>
                <tbody>
                  {servers.map((server) => (
                    <tr key={server.id} className="border-b border-line last:border-b-0">
                      <td className="max-w-[240px] truncate px-4 py-2 font-mono-ui text-[11px] text-ink-dim">
                        {server.id}
                      </td>
                      <td className="px-3 py-2 font-mono-ui tabular-nums text-ink">
                        {server.playing}/{server.maxPlayers}
                      </td>
                      <td className="px-3 py-2 font-mono-ui tabular-nums text-ink-dim">
                        {server.ping != null ? `${server.ping} ms` : "—"}
                      </td>
                      <td className="px-3 py-2 font-mono-ui tabular-nums text-ink-dim">
                        {server.fps != null ? Math.round(server.fps) : "—"}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <Button
                          size="sm"
                          disabled={!isTauri || busy !== null}
                          onClick={() => joinSpecific(server)}
                        >
                          Join
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          eyebrow="Local files"
          title="Installation"
          subtitle={
            deployment
              ? `Channel ${deployment.version}${deployment.updateAvailable ? " · update available" : " · up to date"}`
              : "Reading installed versions"
          }
        >
          <div className="space-y-3">
            <div className="max-h-[190px] overflow-y-auto border border-line">
              {versions.length === 0 ? (
                <p className="p-3 text-xs text-ink-faint">No Roblox versions found.</p>
              ) : (
                versions.map((v) => (
                  <div
                    key={v.folder}
                    className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 text-xs last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono-ui text-[11px] text-ink">{v.folder}</p>
                      <p className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] text-ink-faint">
                        {v.playerExe ? <span>Player</span> : null}
                        {v.studioExe ? <span>Studio</span> : null}
                        {v.isLatest ? <span className="text-ink">LATEST</span> : null}
                        {v.hasFlagsFile ? (
                          <span className="text-ok">flags file</span>
                        ) : (
                          <span>no flags</span>
                        )}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!isTauri}
                      onClick={() => run(`open-${v.folder}`, () => backend.openFolder("versions"))}
                      title={v.path}
                    >
                      Open
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" disabled={!isTauri} onClick={() => run("f1", () => backend.openFolder("versions"))}>
                Versions
              </Button>
              <Button size="sm" disabled={!isTauri} onClick={() => run("f2", () => backend.openFolder("logs"))}>
                Logs
              </Button>
              <Button size="sm" disabled={!isTauri} onClick={() => run("f3", () => backend.openFolder("clientSettings"))}>
                ClientSettings
              </Button>
              <Button size="sm" disabled={!isTauri} onClick={() => run("f4", () => backend.openFolder("appData"))}>
                App data
              </Button>
            </div>
            <Button
              size="sm"
              variant="danger"
              className="w-full"
              disabled={!isTauri || busy !== null}
              onClick={() => run("clearlogs", () => backend.clearRobloxLogs().then((n) => `Removed ${n} log file(s).`))}
            >
              Clear Roblox logs
            </Button>
            {latest ? (
              <p className="break-all font-mono-ui text-[10px] text-ink-faint">{latest.path}</p>
            ) : null}
          </div>
        </Panel>
      </div>
    </div>
  );
}

type AppSettingsPriority = "normal" | "above_normal" | "high" | "below_normal" | "low";
