import { useEffect, useMemo, useState } from "react";
import { backend } from "@/lib/tauri";
import type { LyricsResult, MediaSession } from "@/types";

const EMPTY_LYRICS: LyricsResult = {
  found: false,
  provider: "LRCLIB",
  syncType: "none",
  title: null,
  artist: null,
  album: null,
  lines: [],
  instrumental: false,
  cached: false,
  message: null,
};

const SMOOTH_TICK_MS = 80;

export function useLyrics(
  session: MediaSession | null,
  options: { smooth?: boolean } = {}
) {
  const smooth = options.smooth ?? false;
  const [lyrics, setLyrics] = useState<LyricsResult>(EMPTY_LYRICS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trackKey = session?.title
    ? `${session.title}|${session.artist ?? ""}|${session.album ?? ""}`
    : null;

  useEffect(() => {
    if (!trackKey || !session?.title) {
      setLyrics(EMPTY_LYRICS);
      setLoading(false);
      setError(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    backend
      .getLyrics(session.title, session.artist, session.album, session.durationMs)
      .then((result) => {
        if (alive) setLyrics(result);
      })
      .catch((e) => {
        if (alive) {
          setLyrics(EMPTY_LYRICS);
          setError(e instanceof Error ? e.message : "Lyrics lookup failed");
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackKey, session?.durationMs]);

  // Timed lines are filtered once and every index (current line, HUD scroll,
  // lyrics page list) is computed against this exact array. Indexing a filtered
  // array with an index from the unfiltered `lyrics.lines` shifted the highlight
  // and made the HUD appear to skip lines.
  const timedLines = useMemo(
    () =>
      lyrics.lines.filter(
        (l) => l.startMs !== null && l.text.trim().length > 0
      ),
    [lyrics.lines]
  );

  const basePosition = session?.positionMs ?? null;
  const isPlaying = session?.playbackStatus === "playing";
  const durationMs = session?.durationMs ?? null;
  const sessionId = session?.id ?? null;

  // Smooth clock: extrapolate between GSMTC snapshots so line and word highlighting
  // advance continuously instead of stepping once per poll.
  const [clock, setClock] = useState<{ base: number | null; value: number | null }>({
    base: null,
    value: null,
  });

  useEffect(() => {
    setClock({ base: basePosition, value: basePosition });
    if (!smooth || basePosition === null || !isPlaying) return;
    const anchor = performance.now();
    const id = window.setInterval(() => {
      const elapsed = performance.now() - anchor;
      const next = basePosition + elapsed;
      setClock({
        base: basePosition,
        value: durationMs && durationMs > 0 ? Math.min(durationMs, next) : next,
      });
    }, SMOOTH_TICK_MS);
    return () => window.clearInterval(id);
  }, [basePosition, isPlaying, smooth, durationMs, sessionId, trackKey]);

  const positionMs =
    basePosition === null
      ? null
      : smooth && clock.base === basePosition && clock.value !== null
        ? clock.value
        : basePosition;

  const currentIndex = useMemo(() => {
    if (!lyrics.found || lyrics.syncType === "plain") return -1;
    if (positionMs == null) return -1;
    let idx = -1;
    for (let i = 0; i < timedLines.length; i++) {
      const start = timedLines[i].startMs;
      if (start !== null && start <= positionMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics.found, lyrics.syncType, timedLines, positionMs]);

  return { lyrics, loading, error, currentIndex, timedLines, positionMs };
}
