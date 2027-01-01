import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/ui/Card";
import { Badge, Button, EmptyState, Stat, StatusDot } from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import {
  useFlagStatus,
  useFpsStats,
  useGameActivity,
  useGameHistory,
  useProcessStatus,
  useRpcStatus,
} from "@/hooks/useRoblox";
import { useSystemInfo } from "@/hooks/useSystemInfo";
import { backend, isTauri } from "@/lib/tauri";
import { formatClock, formatDuration } from "@/lib/settings";
import type { RobloxDeployment } from "@/types";

function useTicker(active: boolean): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    if (!active) return;
    setNow(Math.floor(Date.now() / 1000));
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

export function Home() {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const process = useProcessStatus();
  const activity = useGameActivity();
  const fps = useFpsStats();
  const rpc = useRpcStatus();
  const flagStatus = useFlagStatus();
  const { history } = useGameHistory();
  const { info: systemInfo } = useSystemInfo();
  const now = useTicker(activity.inGame);

  const [deployment, setDeployment] = useState<RobloxDeployment | null>(null);
  const [deploymentError, setDeploymentError] = useState<string | null>(null);
  const [checkingDeployment, setCheckingDeployment] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const checkDeployment = () => {
    if (!isTauri) return;
    setCheckingDeployment(true);
    setDeploymentError(null);
    backend
      .getRobloxDeployment()
      .then(setDeployment)
      .catch((e) => setDeploymentError(e instanceof Error ? e.message : String(e)))
      .finally(() => setCheckingDeployment(false));
  };

  useEffect(() => {
    checkDeployment();
  }, []);

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key);
    setNotice(null);
    try {
      const result = await action();
      if (typeof result === "string") setNotice(result);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const elapsed =
    activity.inGame && activity.startedAt ? Math.max(0, now - activity.startedAt) : 0;
  const recent = history.slice(0, 5);

  const flagsHint = flagStatus.error
    ? flagStatus.error
    : !flagStatus.enabled
      ? "FastFlags disabled — Roblox untouched"
      : flagStatus.applied
        ? `Written to ${flagStatus.versions.length} version${flagStatus.versions.length === 1 ? "" : "s"}`
        : flagStatus.flagCount === 0
          ? "No flags in the active profile"
          : "Not written yet";

  const rpcHint = rpc.connected
    ? rpc.activity?.details
      ? `${rpc.activity.details}${rpc.activity.state ? ` · ${rpc.activity.state}` : ""}`
      : "Connected — idle presence"
    : rpc.enabled
      ? rpc.error ?? "Waiting for Discord"
      : "Disabled";

  return (
    <div>
      <PageHeader
        title="Home"
        description="Live state of Roblox, FastFlags, HUDs, Discord Rich Presence and playtime."
        actions={
          <Button
            variant="primary"
            onClick={() => run("launch", () => backend.launchRoblox())}
            disabled={!isTauri || busy !== null}
          >
            {busy === "launch" ? "Launching…" : "Launch Roblox"}
          </Button>
        }
      />

      {notice ? (
        <div className="mb-4 border border-line-strong bg-bg-2 px-3 py-2 text-xs text-ink-dim">
          {notice}
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <Stat
          label="Roblox"
          value={
            <span className="flex items-center gap-2">
              <StatusDot on={process.robloxRunning} pulse />
              {process.robloxRunning ? "RUNNING" : "OFFLINE"}
            </span>
          }
          hint={
            process.pids.length > 0
              ? `PID ${process.pids.join(", ")}${process.studioRunning ? " · Studio open" : ""}`
              : process.studioRunning
                ? "Roblox Studio is open"
                : "Player not running"
          }
        />
        <Stat
          label="In game"
          value={
            activity.inGame ? (
              <span className="block truncate text-base">{activity.name ?? "Roblox"}</span>
            ) : (
              "—"
            )
          }
          hint={
            activity.inGame
              ? `${activity.creator ? `by ${activity.creator} · ` : ""}${formatDuration(elapsed)}`
              : "Browsing or idle"
          }
        />
        <Stat
          label="FPS"
          value={fps.fps != null ? Math.round(fps.fps) : "—"}
          hint={
            fps.capturing
              ? `${fps.frameTimeMs != null ? `${fps.frameTimeMs.toFixed(1)} ms · ` : ""}${fps.source === "dxgi" ? "DXGI displayed frames" : "Live capture"}`
              : fps.error
                ? fps.error
                : fps.robloxRunning
                  ? "Waiting for Roblox window"
                  : "Roblox not running"
          }
        />
        <Stat
          label="FastFlags"
          value={flagStatus.enabled ? `${flagStatus.flagCount} FLAGS` : "OFF"}
          hint={flagsHint}
        />
        <Stat
          label="Discord RPC"
          value={
            <span className="flex items-center gap-2">
              <StatusDot on={rpc.connected} pulse={rpc.connected} />
              {rpc.connected ? "CONNECTED" : rpc.enabled ? "WAITING" : "OFF"}
            </span>
          }
          hint={<span className="line-clamp-2">{rpcHint}</span>}
        />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Button onClick={() => navigate("/fastflags")}>FastFlags</Button>
        <Button
          onClick={() =>
            run("fps", async () => {
              await backend.toggleFpsHud();
            })
          }
          disabled={!isTauri}
        >
          {settings.hud.enabled ? "Hide HUD" : "Show HUD"}
        </Button>
        <Button
          onClick={() =>
            run("lyrics", async () => {
              await backend.toggleLyricsHud();
            })
          }
          disabled={!isTauri}
        >
          {settings.overlay.visible ? "Hide Lyrics HUD" : "Show Lyrics HUD"}
        </Button>
        <Button onClick={() => navigate("/rpc")}>Rich Presence</Button>
        <Button onClick={() => navigate("/history")}>History</Button>
        <Button onClick={() => navigate("/themes")}>Themes</Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="border border-line bg-bg-1 lg:col-span-2">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="font-mono-ui text-[10px] uppercase tracking-[0.18em] text-ink-faint">
                Playtime
              </p>
              <h2 className="text-[13px] font-semibold text-ink">Recent sessions</h2>
            </div>
            <Button size="sm" variant="ghost" onClick={() => navigate("/history")}>
              View all
            </Button>
          </header>
          <div className="p-2">
            {recent.length === 0 ? (
              <EmptyState>
                No sessions recorded yet. Launch Roblox and join an experience — Larpblox reads the
                Roblox player log and tracks the session automatically.
              </EmptyState>
            ) : (
              <ul>
                {recent.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center gap-3 border-b border-line px-2 py-2.5 last:border-b-0"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                      {entry.iconUrl ? (
                        <img src={entry.iconUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="font-mono-ui text-[10px] text-ink-faint">RB</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">
                        {entry.name ?? (entry.placeId ? `Place ${entry.placeId}` : "Roblox")}
                      </p>
                      <p className="truncate text-[11px] text-ink-dim">
                        {entry.creator ?? "Unknown creator"} · {formatClock(entry.startedAt)}
                      </p>
                    </div>
                    {entry.ongoing ? <Badge tone="solid">LIVE</Badge> : null}
                    <span className="font-mono-ui w-16 shrink-0 text-right text-[11px] tabular-nums text-ink-dim">
                      {formatDuration(entry.durationSecs)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="border border-line bg-bg-1">
          <header className="border-b border-line px-4 py-3">
            <p className="font-mono-ui text-[10px] uppercase tracking-[0.18em] text-ink-faint">
              Installation
            </p>
            <h2 className="text-[13px] font-semibold text-ink">Roblox client</h2>
          </header>
          <div className="space-y-3 p-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono-ui text-[10px] uppercase tracking-[0.14em] text-ink-faint">
                  Latest installed
                </p>
                <p className="mt-0.5 break-all font-mono-ui text-[11px] text-ink">
                  {deployment?.installedFolder ?? "—"}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={checkDeployment} disabled={checkingDeployment}>
                <RefreshCw size={11} className={checkingDeployment ? "animate-spin" : ""} />
                Check
              </Button>
            </div>

            {deploymentError ? (
              <p className="text-bad">{deploymentError}</p>
            ) : deployment ? (
              <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                <div className="min-w-0">
                  <p className="font-mono-ui text-[10px] uppercase tracking-[0.14em] text-ink-faint">
                    Deployed channel
                  </p>
                  <p className="mt-0.5 font-mono-ui text-[11px] text-ink-dim">
                    {deployment.version || deployment.clientVersionUpload || "Unknown"}
                  </p>
                </div>
                {deployment.updateAvailable ? (
                  <Badge tone="warn">UPDATE</Badge>
                ) : (
                  <Badge tone="ok">UP TO DATE</Badge>
                )}
              </div>
            ) : null}

            {systemInfo ? (
              <div className="space-y-1 border-t border-line pt-3 text-[11px] text-ink-dim">
                <p className="truncate">
                  <span className="text-ink-faint">OS </span>
                  {systemInfo.osName} {systemInfo.osVersion}
                </p>
                <p className="truncate">
                  <span className="text-ink-faint">CPU </span>
                  {systemInfo.cpuBrand}
                </p>
                {systemInfo.totalMemoryMb > 0 ? (
                  <p>
                    <span className="text-ink-faint">RAM </span>
                    {(systemInfo.usedMemoryMb / 1024).toFixed(1)} /{" "}
                    {(systemInfo.totalMemoryMb / 1024).toFixed(1)} GB
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
