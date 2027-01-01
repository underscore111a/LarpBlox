import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  ColorField,
  EmptyState,
  Notice,
  SettingRow,
  Toggle,
  ValueSlider,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useMedia } from "@/hooks/useMedia";
import { useLyrics } from "@/hooks/useLyrics";
import { backend, isTauri } from "@/lib/tauri";
import { formatMs } from "@/lib/settings";

export function LyricsPage() {
  const { settings, update } = useSettings();
  const overlay = settings.overlay;
  const { activeSession, control, busyAction, loading: mediaLoading, error: mediaError } = useMedia();
  const {
    lyrics,
    loading: lyricsLoading,
    error: lyricsError,
    currentIndex,
    timedLines,
  } = useLyrics(activeSession);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const lyricListRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const updateOverlay = (patch: Partial<typeof overlay>) => {
    update((prev) => ({ ...prev, overlay: { ...prev.overlay, ...patch } }));
  };

  const runHud = async (key: "show" | "hide" | "toggle") => {
    setBusy(true);
    setNotice(null);
    try {
      if (key === "show") await backend.showLyricsHud();
      else if (key === "hide") await backend.hideLyricsHud();
      else await backend.toggleLyricsHud();
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  const progressPct = useMemo(() => {
    const pos = activeSession?.positionMs;
    const dur = activeSession?.durationMs;
    if (pos == null || dur == null || dur <= 0) return 0;
    return Math.min(100, Math.max(0, (pos / dur) * 100));
  }, [activeSession?.positionMs, activeSession?.durationMs]);

  const plainLines = useMemo(
    () => lyrics.lines.filter((l) => l.text.trim().length > 0),
    [lyrics.lines]
  );

  useEffect(() => {
    if (currentIndex < 0 || lyrics.syncType === "plain") return;
    const list = lyricListRef.current;
    const el = lineRefs.current[currentIndex];
    if (!list || !el) return;
    const target = el.offsetTop - list.clientHeight / 2 + el.clientHeight / 2;
    list.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [currentIndex, lyrics.syncType, timedLines]);

  const hasTrack = Boolean(activeSession?.title);
  const showLyrics = lyrics.found && lyrics.syncType !== "none" && lyrics.lines.length > 0;

  return (
    <div>
      <PageHeader
        title="Lyrics HUD"
        description="A borderless, always-on-top lyrics window that follows whatever is playing on Windows. Lyrics come from LRCLIB with line- and word-level timing."
        actions={
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={!isTauri || busy || overlay.visible}
              onClick={() => runHud("show")}
            >
              Show HUD
            </Button>
            <Button
              size="sm"
              disabled={!isTauri || busy || !overlay.visible}
              onClick={() => runHud("hide")}
            >
              Hide HUD
            </Button>
          </>
        }
      />

      {notice ? (
        <div
          className={`mb-4 border px-3 py-2 text-xs ${
            notice.error ? "border-bad/60 bg-bg-2 text-bad" : "border-line-strong bg-bg-2 text-ink-dim"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone={overlay.visible ? "ok" : "neutral"}>
          {overlay.visible ? "HUD VISIBLE" : "HUD HIDDEN"}
        </Badge>
        <Badge>{settings.shortcuts.toggleOverlay || "NO SHORTCUT"}</Badge>
        <span className="text-xs text-ink-dim">
          Toggle the HUD any time from the global shortcut or the buttons above. It is click-through
          only for dragging — use its header to move it and × to close.
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel eyebrow="Now playing" title="Media session" bodyClassName="p-4">
            {!activeSession || !hasTrack ? (
              <EmptyState>
                {mediaLoading
                  ? "Reading Windows media sessions…"
                  : mediaError ?? "Nothing is playing. Start music in Spotify, a browser, YouTube or any app that publishes to Windows media controls."}
              </EmptyState>
            ) : (
              <div>
                <div className="flex items-start gap-4">
                  <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                    {activeSession.artwork ? (
                      <img src={activeSession.artwork} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="font-mono-ui text-[10px] uppercase tracking-[0.2em] text-ink-faint">
                        ART
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-ink">
                        {activeSession.title}
                      </h3>
                      <Badge tone={activeSession.playbackStatus === "playing" ? "ok" : "neutral"}>
                        {activeSession.playbackStatus}
                      </Badge>
                      <Badge>{activeSession.source}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-sm text-ink-dim">
                      {activeSession.artist ?? "Unknown artist"}
                      {activeSession.album ? ` — ${activeSession.album}` : ""}
                    </p>
                    <div className="mt-3">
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

                <div className="mt-4 flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={!activeSession.canPrevious || busyAction !== null}
                    onClick={() => void control("previous")}
                  >
                    <SkipBack size={12} /> Prev
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!activeSession.canPlay || busyAction !== null}
                    onClick={() => void control("toggle")}
                  >
                    {activeSession.playbackStatus === "playing" ? (
                      <>
                        <Pause size={12} /> Pause
                      </>
                    ) : (
                      <>
                        <Play size={12} /> Play
                      </>
                    )}
                  </Button>
                  <Button
                    size="sm"
                    disabled={!activeSession.canNext || busyAction !== null}
                    onClick={() => void control("next")}
                  >
                    Next <SkipForward size={12} />
                  </Button>
                  <span className="ml-auto font-mono-ui text-[10px] text-ink-faint">
                    {activeSession.positionAvailable
                      ? "POSITION LIVE"
                      : activeSession.playbackStatus !== "playing"
                        ? "PAUSED"
                        : "NO TIMELINE FROM SOURCE"}
                  </span>
                </div>
              </div>
            )}
          </Panel>

          <Panel
            eyebrow="LRCLIB"
            title="Synced lyrics"
            subtitle={
              lyrics.found
                ? `${lyrics.artist ?? ""}${lyrics.album ? ` — ${lyrics.album}` : ""}`
                : undefined
            }
            actions={
              lyrics.found ? (
                <>
                  <Badge>
                    {lyrics.syncType === "word"
                      ? "WORD SYNC"
                      : lyrics.syncType === "line"
                        ? "LINE SYNC"
                        : "PLAIN"}
                  </Badge>
                  {lyrics.cached ? <Badge>cached</Badge> : null}
                </>
              ) : null
            }
            bodyClassName="p-0"
          >
            {!hasTrack ? (
              <div className="p-4">
                <EmptyState>Lyrics will appear when a media session with a title is active.</EmptyState>
              </div>
            ) : lyricsLoading ? (
              <p className="p-6 text-center font-mono-ui text-[11px] uppercase tracking-[0.14em] text-ink-faint">
                Searching LRCLIB for “{activeSession?.title}”…
              </p>
            ) : lyricsError ? (
              <p className="p-6 text-center text-xs text-bad">{lyricsError}</p>
            ) : lyrics.instrumental ? (
              <p className="p-6 text-center text-xs text-ink-dim">
                This track is marked instrumental — no lyrics to show.
              </p>
            ) : !showLyrics ? (
              <p className="p-6 text-center text-xs text-ink-dim">
                {lyrics.message ?? "No lyrics found on LRCLIB for this track."}
              </p>
            ) : lyrics.syncType === "plain" ? (
              <div className="max-h-[460px] space-y-2 overflow-y-auto p-4">
                {plainLines.map((line, i) => (
                  <p key={i} className="text-sm leading-relaxed text-ink-dim">
                    {line.text}
                  </p>
                ))}
              </div>
            ) : (
              <div ref={lyricListRef} className="max-h-[460px] overflow-y-auto py-2">
                {timedLines.map((line, i) => {
                  const isCurrent = i === currentIndex;
                  return (
                    <div
                      key={i}
                      ref={(el) => {
                        lineRefs.current[i] = el;
                      }}
                      className={`border-l-2 px-4 py-2 transition-colors ${
                        isCurrent ? "border-accent bg-bg-2" : "border-transparent"
                      }`}
                    >
                      <p
                        className={`text-sm leading-snug ${
                          isCurrent ? "font-semibold text-ink" : "text-ink-faint"
                        }`}
                      >
                        {isCurrent && line.words && line.words.length > 0
                          ? line.words.map((word, wi) => {
                              const active =
                                activeSession?.positionMs != null &&
                                word.startMs <= activeSession.positionMs;
                              return (
                                <span
                                  key={wi}
                                  className={active ? "text-ink" : "text-ink-faint"}
                                >
                                  {word.text}
                                </span>
                              );
                            })
                          : line.text}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel eyebrow="HUD window" title="Appearance">
            <SettingRow
              title="Show album art"
              description="Displays the current track artwork in the HUD header."
              control={
                <Toggle
                  label="Show album art"
                  checked={overlay.showAlbumArt}
                  onChange={(value) => updateOverlay({ showAlbumArt: value })}
                />
              }
            />
            <SettingRow
              title="Compact mode"
              description="Shows only the current lyric line instead of the three-line rolling view."
              control={
                <Toggle
                  label="Compact mode"
                  checked={overlay.compactMode}
                  onChange={(value) => updateOverlay({ compactMode: value })}
                />
              }
            />
            <div className="border-b border-line py-3">
              <ValueSlider
                label="Background opacity"
                value={overlay.opacity}
                min={0.2}
                max={1}
                step={0.02}
                onChange={(value) => updateOverlay({ opacity: value })}
                format={(v) => `${Math.round(v * 100)}%`}
              />
            </div>
            <div className="border-b border-line py-3">
              <ValueSlider
                label="Font size"
                value={overlay.fontSize}
                min={10}
                max={48}
                step={1}
                onChange={(value) => updateOverlay({ fontSize: value })}
                format={(v) => `${v}px`}
              />
            </div>
            <SettingRow
              title="Text color"
              description="Inactive lines, artist and secondary text."
              control={
                <ColorField
                  label="Text color"
                  value={overlay.textColor}
                  onChange={(value) => updateOverlay({ textColor: value })}
                />
              }
            />
            <SettingRow
              title="Highlight color"
              description="Current line and sung words."
              control={
                <ColorField
                  label="Highlight color"
                  value={overlay.highlightColor}
                  onChange={(value) => updateOverlay({ highlightColor: value })}
                />
              }
            />
            <SettingRow
              title="Background color"
              description="Panel color behind the lyrics."
              control={
                <ColorField
                  label="Background color"
                  value={overlay.backgroundColor}
                  onChange={(value) => updateOverlay({ backgroundColor: value })}
                />
              }
            />
            <div className="pt-3">
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  updateOverlay({
                    textColor: "#FFFFFF",
                    highlightColor: "#FFFFFF",
                    backgroundColor: "#000000",
                    opacity: 0.9,
                    fontSize: 20,
                  })
                }
              >
                Reset HUD style
              </Button>
            </div>
          </Panel>

          <Notice>
            Position and size of the Lyrics HUD are saved automatically when you drag or resize the
            window. Double-click its header area to drag it over Roblox; the HUD is always on top
            and skips the taskbar.
          </Notice>
        </div>
      </div>
    </div>
  );
}
