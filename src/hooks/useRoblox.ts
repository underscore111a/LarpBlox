import { useCallback, useEffect, useRef, useState } from "react";
import { backend, isTauri } from "@/lib/tauri";
import type {
  FlagApplyStatus,
  FpsStats,
  GameActivity,
  GameHistoryEntry,
  GameStats,
  HudInputEvent,
  MemoryReport,
  ProcessStatus,
  RpcStatus,
} from "@/types";

/** Subscribes to a Tauri backend event for the lifetime of the component. */
export function useTauriEvent<T>(eventName: string, handler: (payload: T) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/event")
      .then(({ listen }) => listen<T>(eventName, (event) => handlerRef.current(event.payload)))
      .then((fn) => {
        if (alive) unlisten = fn;
        else fn();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [eventName]);
}

const EMPTY_PROCESS: ProcessStatus = {
  robloxRunning: false,
  studioRunning: false,
  pids: [],
  updatedAt: 0,
};

const EMPTY_ACTIVITY: GameActivity = {
  inGame: false,
  placeId: null,
  universeId: null,
  jobId: null,
  serverIp: null,
  startedAt: null,
  name: null,
  creator: null,
  verified: false,
  iconUrl: null,
  playing: null,
  customDetails: null,
  customState: null,
  updatedAt: 0,
};

const EMPTY_FPS: FpsStats = {
  fps: null,
  frameTimeMs: null,
  capturing: false,
  robloxRunning: false,
  error: null,
  updatedAt: 0,
  foreground: false,
  attached: false,
  source: "none",
  pressedKeys: [],
  cpsLeft: 0,
  cpsRight: 0,
};

const EMPTY_RPC: RpcStatus = {
  enabled: false,
  connected: false,
  clientId: "",
  activity: null,
  error: null,
  updatedAt: 0,
};

const EMPTY_FLAGS: FlagApplyStatus = {
  enabled: false,
  applied: false,
  flagCount: 0,
  versions: [],
  paths: [],
  error: null,
  updatedAt: 0,
};

const EMPTY_STATS: GameStats = {
  totalSeconds: 0,
  sessionCount: 0,
  distinctGames: 0,
  topGames: [],
};

export function useProcessStatus(): ProcessStatus {
  const [status, setStatus] = useState<ProcessStatus>(EMPTY_PROCESS);
  useEffect(() => {
    let alive = true;
    backend
      .getProcessStatus()
      .then((value) => alive && setStatus(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useTauriEvent<ProcessStatus>("roblox://process", setStatus);
  return status;
}

export function useGameActivity(): GameActivity {
  const [activity, setActivity] = useState<GameActivity>(EMPTY_ACTIVITY);
  useEffect(() => {
    let alive = true;
    backend
      .getGameActivity()
      .then((value) => alive && setActivity(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useTauriEvent<GameActivity>("roblox://activity", setActivity);
  return activity;
}

export function useFpsStats(): FpsStats {
  const [stats, setStats] = useState<FpsStats>(EMPTY_FPS);
  useEffect(() => {
    let alive = true;
    backend
      .getFpsStats()
      .then((value) => alive && setStats(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useTauriEvent<FpsStats>("fps://stats", setStats);
  return stats;
}

const EMPTY_HUD_INPUT: HudInputEvent = { pressedKeys: [], cpsLeft: 0, cpsRight: 0 };

/** Low-latency key/mouse state for the in-game HUD (pressed keys and CPS). */
export function useHudInput(): HudInputEvent {
  const [input, setInput] = useState<HudInputEvent>(EMPTY_HUD_INPUT);
  useTauriEvent<HudInputEvent>("hud://input", setInput);
  return input;
}

export function useRpcStatus(): RpcStatus {
  const [status, setStatus] = useState<RpcStatus>(EMPTY_RPC);
  useEffect(() => {
    let alive = true;
    backend
      .getRpcStatus()
      .then((value) => alive && setStatus(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useTauriEvent<RpcStatus>("rpc://status", setStatus);
  return status;
}

export function useFlagStatus(): FlagApplyStatus {
  const [status, setStatus] = useState<FlagApplyStatus>(EMPTY_FLAGS);
  useEffect(() => {
    let alive = true;
    backend
      .getFlagStatus()
      .then((value) => alive && setStatus(value))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useTauriEvent<FlagApplyStatus>("flags://status", setStatus);
  return status;
}

export function useGameHistory() {
  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [stats, setStats] = useState<GameStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useTauriEvent<unknown>("history://changed", refresh);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([backend.getGameHistory(200), backend.getGameStats()])
      .then(([list, st]) => {
        if (!alive) return;
        setHistory(list);
        setStats(st);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Failed to load game history");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [version]);

  const clear = useCallback(async () => {
    await backend.clearGameHistory();
    setVersion((v) => v + 1);
  }, []);

  return { history, stats, loading, error, refresh, clear };
}

const EMPTY_MEMORY: MemoryReport = {
  processes: [],
  robloxWorkingSetMb: 0,
  robloxVirtualMb: 0,
  systemTotalMb: 0,
  systemUsedMb: 0,
  updatedAt: 0,
};

/** Live Roblox process memory + system RAM totals, refreshed on an interval. */
export function useRobloxMemory(intervalMs = 3000): MemoryReport {
  const [report, setReport] = useState<MemoryReport>(EMPTY_MEMORY);
  useEffect(() => {
    let alive = true;
    const load = () => {
      backend
        .getRobloxMemory()
        .then((value) => {
          if (alive) setReport(value);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, intervalMs);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [intervalMs]);
  return report;
}
