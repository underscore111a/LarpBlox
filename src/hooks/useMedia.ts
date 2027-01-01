import { useCallback, useEffect, useMemo, useState } from "react";
import { backend } from "@/lib/tauri";
import { useSettings } from "@/hooks/useSettings";
import type { MediaHistoryEntry, MediaSession, MediaSnapshot } from "@/types";

const EMPTY_SNAPSHOT: MediaSnapshot = {
  sessions: [],
  activeSessionId: null,
  updatedAt: 0,
  error: null,
};

export function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
    : `${mins}:${String(secs).padStart(2, "0")}`;
}

function selectActiveSession(
  snapshot: MediaSnapshot,
  preferred: string
): { session: MediaSession | null; fallback: boolean } {
  if (snapshot.sessions.length === 0) return { session: null, fallback: false };
  const auto =
    snapshot.sessions.find((s) => s.id === snapshot.activeSessionId) ??
    snapshot.sessions.find((s) => s.title) ??
    snapshot.sessions[0];

  if (preferred === "auto") return { session: auto, fallback: false };

  const matches = snapshot.sessions.filter((s) => {
    if (preferred === "browser") {
      return ["chrome", "edge", "firefox", "browser"].includes(s.sourceKind);
    }
    if (preferred === "youtube-music") {
      return s.sourceKind === "youtube" || s.source.toLowerCase().includes("youtube music");
    }
    return s.sourceKind === preferred;
  });
  const chosen = matches.find((s) => s.playbackStatus === "playing" && s.title) ?? matches[0];
  return chosen ? { session: chosen, fallback: false } : { session: auto, fallback: true };
}

export function useMedia() {
  const { settings } = useSettings();
  const [snapshot, setSnapshot] = useState<MediaSnapshot>(EMPTY_SNAPSHOT);
  const [history, setHistory] = useState<MediaHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await backend.getMediaHistory(50));
    } catch {
      // History is optional; do not show an error if the DB is unavailable.
    }
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([backend.getMediaSessions(), backend.getMediaHistory(50)])
      .then(([snap, hist]) => {
        if (!alive) return;
        setSnapshot(snap);
        setHistory(hist);
        setError(snap.error);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Failed to read media sessions");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    let unlistenSnapshot: (() => void) | undefined;
    let unlistenHistory: (() => void) | undefined;
    import("@tauri-apps/api/event")
      .then(({ listen }) =>
        Promise.all([
          listen<MediaSnapshot>("media://snapshot", (event) => {
            if (!alive) return;
            setSnapshot(event.payload);
            setError(event.payload.error);
          }),
          listen("history://changed", () => {
            if (alive) void refreshHistory();
          }),
        ])
      )
      .then(([fn1, fn2]) => {
        if (!alive) {
          fn1();
          fn2();
        } else {
          unlistenSnapshot = fn1;
          unlistenHistory = fn2;
        }
      })
      .catch(() => undefined);

    return () => {
      alive = false;
      unlistenSnapshot?.();
      unlistenHistory?.();
    };
  }, [refreshHistory]);

  const selection = useMemo(
    () => selectActiveSession(snapshot, settings.music.preferredSource),
    [snapshot, settings.music.preferredSource]
  );

  const control = useCallback(
    async (action: "toggle" | "next" | "previous") => {
      const session = selection.session;
      if (!session) return false;
      setBusyAction(action);
      try {
        const ok = await backend.mediaControl(session.id, action);
        setSnapshot(await backend.getMediaSessions());
        return ok;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Media control failed");
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [selection.session]
  );

  const clearHistory = useCallback(async () => {
    await backend.clearMediaHistory();
    setHistory([]);
  }, []);

  return {
    snapshot,
    activeSession: selection.session,
    usingFallbackSource: selection.fallback,
    history,
    loading,
    error,
    busyAction,
    control,
    refreshHistory,
    clearHistory,
  };
}
