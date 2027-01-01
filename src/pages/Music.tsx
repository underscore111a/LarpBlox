import { useMemo, useState } from "react";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Select,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useMedia } from "@/hooks/useMedia";
import { backend, isTauri } from "@/lib/tauri";
import { formatMs } from "@/lib/settings";

const SOURCE_OPTIONS = [
  { value: "auto", label: "Automatic (system active session)" },
  { value: "spotify", label: "Spotify" },
  { value: "youtube-music", label: "YouTube Music" },
  { value: "browser", label: "Any browser" },
  { value: "youtube", label: "YouTube" },
  { value: "soundcloud", label: "SoundCloud" },
  { value: "twitch", label: "Twitch" },
  { value: "other", label: "Other apps" },
];

export function MusicPage() {
  const { settings, update } = useSettings();
  const {
    snapshot,
    activeSession,
    usingFallbackSource,
    history,
    loading,
    error,
    busyAction,
    control,
    refreshHistory,
    clearHistory,
  } = useMedia();
  const [notice, setNotice] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const progressPct = useMemo(() => {
    const pos = activeSession?.positionMs;
    const dur = activeSession?.durationMs;
    if (pos == null || dur == null || dur <= 0) return 0;
    return Math.min(100, Math.max(0, (pos / dur) * 100));
  }, [activeSession?.positionMs, activeSession?.durationMs]);

  const onClearHistory = async () => {
    setClearing(true);
    setNotice(null);
    try {
      await clearHistory();
      setNotice("Played history cleared.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setClearing(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Music"
        description="Now playing from the Windows Global System Media Transport Controls session — no Spotify or browser login required. Whatever your system exposes is shown here and feeds the Lyrics HUD."
        actions={
          <Button size="sm" variant="ghost" onClick={() => void refreshHistory()}>
            Refresh history
          </Button>
        }
      />

      {notice ? (
        <div className="mb-4 border border-line-strong bg-bg-2 px-3 py-2 text-xs text-ink-dim">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 border border-bad/60 bg-bg-2 px-3 py-2 text-xs text-bad">{error}</div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel eyebrow="Active session" title="Now playing">
            {!activeSession || !activeSession.title ? (
              <EmptyState>
                {loading
                  ? "Reading media sessions…"
                  : "No music is playing. Start playback in Spotify, a browser, VLC or any app with Windows media controls."}
              </EmptyState>
            ) : (
              <div>
                <div className="flex items-start gap-4">
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                    {activeSession.artwork ? (
                      <img
                        src={activeSession.artwork}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-mono-ui text-[10px] uppercase tracking-[0.2em] text-ink-faint">
                        ART
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-lg font-semibold text-ink">
                        {activeSession.title}
                      </h3>
                      <Badge tone={activeSession.playbackStatus === "playing" ? "ok" : "neutral"}>
                        {activeSession.playbackStatus}
                      </Badge>
                      <Badge>{activeSession.source}</Badge>
                      {usingFallbackSource ? <Badge tone="warn">fallback</Badge> : null}
                    </div>
                    <p className="mt-1 truncate text-sm text-ink-dim">
                      {activeSession.artist ?? "Unknown artist"}
                      {activeSession.album ? ` — ${activeSession.album}` : ""}
                    </p>
                    <p className="mt-1 truncate font-mono-ui text-[10px] text-ink-faint">
                      {activeSession.sourceAppId}
                    </p>

                    <div className="mt-4">
                      <div className="mb-1 flex justify-between font-mono-ui text-[10px] tabular-nums text-ink-faint">
                        <span>{formatMs(activeSession.positionMs)}</span>
                        <span>{formatMs(activeSession.durationMs)}</span>
                      </div>
                      <div className="h-1 w-full bg-bg-3">
                        <div
                          className="h-full bg-accent transition-[width] duration-700 ease-linear"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <Button
                    disabled={!activeSession.canPrevious || busyAction !== null}
                    onClick={() => void control("previous")}
                  >
                    <SkipBack size={12} /> Previous
                  </Button>
                  <Button
                    variant="primary"
                    disabled={!activeSession.canPlay || busyAction !== null}
                    onClick={() => void control("toggle")}
                  >
                    {activeSession.playbackStatus === "playing" ? (
                      <>
                        <Pause size={12} /> {busyAction === "toggle" ? "Working…" : "Pause"}
                      </>
                    ) : (
                      <>
                        <Play size={12} /> {busyAction === "toggle" ? "Working…" : "Play"}
                      </>
                    )}
                  </Button>
                  <Button
                    disabled={!activeSession.canNext || busyAction !== null}
                    onClick={() => void control("next")}
                  >
                    Next <SkipForward size={12} />
                  </Button>
                  <span className="ml-auto font-mono-ui text-[10px] text-ink-faint">
                    {activeSession.positionAvailable
                      ? "TIMELINE AVAILABLE"
                      : "TIMELINE NOT EXPOSED BY SOURCE"}
                  </span>
                </div>
              </div>
            )}
          </Panel>

          <Panel
            eyebrow="GSMTC"
            title="All media sessions"
            subtitle={`${snapshot.sessions.length} session${snapshot.sessions.length === 1 ? "" : "s"} visible to Windows`}
            bodyClassName="p-0"
          >
            {snapshot.sessions.length === 0 ? (
              <div className="p-4">
                <EmptyState>No media sessions are currently published by Windows.</EmptyState>
              </div>
            ) : (
              <ul className="max-h-[320px] overflow-y-auto">
                {snapshot.sessions.map((session) => {
                  const isActive = session.id === activeSession?.id;
                  return (
                    <li
                      key={session.id}
                      className={`flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0 ${
                        isActive ? "bg-bg-2" : ""
                      }`}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                        {session.artwork ? (
                          <img src={session.artwork} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="font-mono-ui text-[9px] text-ink-faint">♪</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-ink">
                          {session.title ?? "No title published"}
                        </p>
                        <p className="truncate text-[11px] text-ink-dim">
                          {session.artist ?? "Unknown artist"} · {session.source}
                        </p>
                      </div>
                      <Badge tone={session.playbackStatus === "playing" ? "ok" : "neutral"}>
                        {session.playbackStatus}
                      </Badge>
                      {isActive ? <Badge tone="solid">ACTIVE</Badge> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel eyebrow="Selection" title="Source preference">
            <div className="space-y-2">
              <p className="text-[13px] font-medium text-ink">Preferred source</p>
              <p className="text-xs leading-relaxed text-ink-dim">
                Which session Larpblox follows. If the chosen kind is not playing, it falls back
                to the system active session and marks it.
              </p>
              <Select
                className="w-full"
                label="Preferred source"
                value={settings.music.preferredSource}
                options={SOURCE_OPTIONS}
                onChange={(value) =>
                  update((prev) => ({
                    ...prev,
                    music: { ...prev.music, preferredSource: value },
                  }))
                }
              />
            </div>
            <div className="flex items-center justify-between pt-3 text-xs">
              <span className="text-ink-dim">Active session source</span>
              <span className="font-mono-ui text-[11px] text-ink">
                {activeSession ? activeSession.source : "—"}
              </span>
            </div>
            <p className="mt-3 border-l-2 border-line-strong bg-bg-2 px-3 py-2 text-[11px] leading-relaxed text-ink-dim">
              Sources are read from each app's Windows App User Model ID. Browsers report the
              browser itself; Spotify, YouTube and SoundCloud are identified when the app publishes
              them.
            </p>
          </Panel>

          <Panel
            eyebrow="Local"
            title="Played history"
            actions={
              <Button
                size="sm"
                variant="danger"
                disabled={!isTauri || clearing || history.length === 0}
                onClick={onClearHistory}
              >
                {clearing ? "Clearing…" : "Clear"}
              </Button>
            }
            bodyClassName="p-0"
          >
            {history.length === 0 ? (
              <div className="p-4">
                <EmptyState>No tracks recorded yet.</EmptyState>
              </div>
            ) : (
              <ul className="max-h-[420px] overflow-y-auto">
                {history.map((entry) => (
                  <li key={entry.id} className="border-b border-line px-4 py-2.5 last:border-b-0">
                    <p className="truncate text-xs font-medium text-ink">{entry.title}</p>
                    <p className="truncate text-[11px] text-ink-dim">
                      {entry.artist}
                      {entry.album ? ` — ${entry.album}` : ""}
                    </p>
                    <p className="mt-0.5 flex justify-between font-mono-ui text-[10px] text-ink-faint">
                      <span>{entry.source ?? "Unknown source"}</span>
                      <span>{entry.playedAt}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
