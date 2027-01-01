import type {
  AccountInfo,
  BootstrapperImport,
  ChannelDeployment,
  Diagnostics,
  FlagApplyStatus,
  FlagVerification,
  FriendInfo,
  FpsStats,
  GameActivity,
  GameHistoryEntry,
  GameStats,
  LyricsResult,
  MediaHistoryEntry,
  MediaSnapshot,
  MemoryReport,
  ModsState,
  PlaceInfo,
  ProcessStatus,
  ProtocolStatus,
  RobloxDeployment,
  RobloxInstallInfo,
  RobloxSetting,
  RobloxVersion,
  RpcStatus,
  ServerInfo,
  SystemInfo,
} from "@/types";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri) {
    throw new Error("Tauri runtime unavailable");
  }
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(command, args);
}

const LOCAL_SETTINGS_KEY = "larpblox.preview.settings";

const EMPTY_FLAG_STATUS: FlagApplyStatus = {
  enabled: false,
  applied: false,
  flagCount: 0,
  versions: [],
  paths: [],
  error: null,
  updatedAt: 0,
};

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

const EMPTY_STATS: GameStats = {
  totalSeconds: 0,
  sessionCount: 0,
  distinctGames: 0,
  topGames: [],
};

export interface LaunchOptions {
  versionFolder?: string | null;
  placeId?: string | null;
  jobId?: string | null;
  url?: string | null;
}

export const backend = {
  async loadSettings(): Promise<unknown> {
    if (isTauri) return invoke<unknown>("get_settings");
    const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
    return raw ? JSON.parse(raw) : {};
  },
  async saveSettings(settings: unknown): Promise<void> {
    if (isTauri) {
      await invoke<void>("save_settings", { settings });
    } else {
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
    }
  },
  async getSystemInfo(): Promise<SystemInfo> {
    if (isTauri) return invoke<SystemInfo>("get_system_info");
    return {
      osName: navigator.platform || "Browser preview",
      osVersion: "—",
      hostname: "—",
      cpuBrand: `${navigator.hardwareConcurrency || "?"} logical cores`,
      totalMemoryMb: 0,
      usedMemoryMb: 0,
    };
  },
  async detectRoblox(): Promise<RobloxInstallInfo> {
    if (isTauri) return invoke<RobloxInstallInfo>("detect_roblox");
    return { installed: false, playerPath: null, studioPath: null };
  },
  async getAppVersion(): Promise<string> {
    if (isTauri) return invoke<string>("get_app_version");
    return "0.3.0-preview";
  },
  async getRobloxVersions(): Promise<RobloxVersion[]> {
    if (isTauri) return invoke<RobloxVersion[]>("get_roblox_versions");
    return [];
  },
  async getFlagStatus(): Promise<FlagApplyStatus> {
    if (isTauri) return invoke<FlagApplyStatus>("get_flag_status");
    return EMPTY_FLAG_STATUS;
  },
  async applyFlagsNow(): Promise<FlagApplyStatus> {
    if (isTauri) return invoke<FlagApplyStatus>("apply_flags_now");
    throw new Error("FastFlag sync is available in the desktop app.");
  },
  async readAppliedFlags(): Promise<Record<string, string> | null> {
    if (isTauri) return invoke<Record<string, string> | null>("read_applied_flags");
    return null;
  },
  async getFlagVerification(): Promise<FlagVerification> {
    if (isTauri) return invoke<FlagVerification>("get_flag_verification");
    return {
      logFile: null,
      logModified: 0,
      loaded: [],
      denied: [],
      applied: [],
      verifiedAt: 0,
    };
  },
  async getRobloxDeployment(channel?: string): Promise<RobloxDeployment> {
    if (isTauri) return invoke<RobloxDeployment>("get_roblox_deployment", { channel: channel ?? null });
    throw new Error("Deployment lookup is available in the desktop app.");
  },
  async fetchServers(placeId: string): Promise<ServerInfo[]> {
    if (isTauri) return invoke<ServerInfo[]>("fetch_servers", { placeId });
    throw new Error("Server browser is available in the desktop app.");
  },
  async launchRoblox(options?: LaunchOptions): Promise<string> {
    if (isTauri) return invoke<string>("launch_roblox", { options: options ?? null });
    throw new Error("Roblox launcher is available in the desktop app.");
  },
  async applyRobloxPriority(priority: string): Promise<string> {
    if (isTauri) return invoke<string>("apply_roblox_priority", { priority });
    return "Process priority is available in the desktop app.";
  },
  async getRobloxMemory(): Promise<MemoryReport> {
    if (isTauri) return invoke<MemoryReport>("get_roblox_memory");
    return {
      processes: [],
      robloxWorkingSetMb: 0,
      robloxVirtualMb: 0,
      systemTotalMb: 0,
      systemUsedMb: 0,
      updatedAt: 0,
    };
  },
  async trimRobloxMemory(): Promise<string> {
    if (isTauri) return invoke<string>("trim_roblox_memory");
    throw new Error("Memory trimming is available in the desktop app.");
  },
  async scanBootstrapperFlags(): Promise<BootstrapperImport> {
    if (isTauri) return invoke<BootstrapperImport>("scan_bootstrapper_flags");
    return { sources: [], flags: {} };
  },
  async validateRobloxAccount(cookie: string): Promise<AccountInfo> {
    if (isTauri) return invoke<AccountInfo>("validate_roblox_account", { cookie });
    throw new Error("Account validation is available in the desktop app.");
  },
  async fetchRobloxFriends(userId: number, cookie: string): Promise<FriendInfo[]> {
    if (isTauri) return invoke<FriendInfo[]>("fetch_roblox_friends", { userId, cookie });
    return [];
  },
  async fetchPlaceInfo(placeId: string): Promise<PlaceInfo> {
    if (isTauri) return invoke<PlaceInfo>("fetch_place_info", { placeId });
    throw new Error("Place lookup is available in the desktop app.");
  },
  async launchRobloxAs(
    cookie: string,
    placeId: string | null,
    jobId?: string | null
  ): Promise<string> {
    if (isTauri) {
      return invoke<string>("launch_roblox_as", { cookie, placeId, jobId: jobId ?? null });
    }
    throw new Error("Account launching is available in the desktop app.");
  },
  async getRobloxMods(): Promise<ModsState> {
    if (isTauri) return invoke<ModsState>("get_roblox_mods");
    return { targets: [], installed: [], versions: 0 };
  },
  async installRobloxMod(path: string, label: string | null, dataBase64: string): Promise<ModsState> {
    if (isTauri) return invoke<ModsState>("install_roblox_mod", { path, label, dataBase64 });
    throw new Error("Mods are available in the desktop app.");
  },
  async restoreRobloxMod(path: string): Promise<ModsState> {
    if (isTauri) return invoke<ModsState>("restore_roblox_mod", { path });
    throw new Error("Mods are available in the desktop app.");
  },
  async restoreAllRobloxMods(): Promise<ModsState> {
    if (isTauri) return invoke<ModsState>("restore_all_roblox_mods");
    throw new Error("Mods are available in the desktop app.");
  },
  async getRobloxSettings(): Promise<RobloxSetting[]> {
    if (isTauri) return invoke<RobloxSetting[]>("get_roblox_settings");
    return [];
  },
  async saveRobloxSetting(name: string, kind: string, value: string): Promise<RobloxSetting[]> {
    if (isTauri) return invoke<RobloxSetting[]>("save_roblox_setting", { name, kind, value });
    throw new Error("The Roblox settings editor is available in the desktop app.");
  },
  async getProtocolHandlers(): Promise<ProtocolStatus> {
    if (isTauri) return invoke<ProtocolStatus>("get_protocol_handlers");
    return { player: null, studio: null };
  },
  async getUpdatesBlocked(): Promise<boolean> {
    if (isTauri) return invoke<boolean>("get_updates_blocked");
    return false;
  },
  async setUpdatesBlocked(enabled: boolean): Promise<string> {
    if (isTauri) return invoke<string>("set_updates_blocked", { enabled });
    throw new Error("The update blocker is available in the desktop app.");
  },
  async fetchChannelDeployment(channel: string): Promise<ChannelDeployment> {
    if (isTauri) return invoke<ChannelDeployment>("fetch_channel_deployment", { channel });
    throw new Error("Update channel lookup is available in the desktop app.");
  },
  async runDiagnostics(): Promise<Diagnostics> {
    if (isTauri) return invoke<Diagnostics>("run_diagnostics");
    throw new Error("Diagnostics are available in the desktop app.");
  },
  async launchStudio(): Promise<string> {
    if (isTauri) return invoke<string>("launch_studio");
    throw new Error("Roblox Studio is available in the desktop app.");
  },
  async killRoblox(): Promise<string> {
    if (isTauri) return invoke<string>("kill_roblox");
    throw new Error("Process control is available in the desktop app.");
  },
  async openFolder(kind: "versions" | "logs" | "clientSettings" | "appData"): Promise<string> {
    if (isTauri) return invoke<string>("open_folder", { kind });
    throw new Error("Folder shortcuts are available in the desktop app.");
  },
  async clearRobloxLogs(): Promise<number> {
    if (isTauri) return invoke<number>("clear_roblox_logs");
    return 0;
  },
  async getProcessStatus(): Promise<ProcessStatus> {
    if (isTauri) return invoke<ProcessStatus>("get_process_status");
    return EMPTY_PROCESS;
  },
  async getGameActivity(): Promise<GameActivity> {
    if (isTauri) return invoke<GameActivity>("get_game_activity");
    return EMPTY_ACTIVITY;
  },
  async getGameHistory(limit = 100): Promise<GameHistoryEntry[]> {
    if (isTauri) return invoke<GameHistoryEntry[]>("get_game_history", { limit });
    return [];
  },
  async clearGameHistory(): Promise<void> {
    if (isTauri) await invoke<void>("clear_game_history");
  },
  async getGameStats(): Promise<GameStats> {
    if (isTauri) return invoke<GameStats>("get_game_stats");
    return EMPTY_STATS;
  },
  async getRpcStatus(): Promise<RpcStatus> {
    if (isTauri) return invoke<RpcStatus>("get_rpc_status");
    return EMPTY_RPC;
  },
  async getFpsStats(): Promise<FpsStats> {
    if (isTauri) return invoke<FpsStats>("get_fps_stats");
    return EMPTY_FPS;
  },
  async getMediaSessions(): Promise<MediaSnapshot> {
    if (isTauri) return invoke<MediaSnapshot>("get_media_sessions");
    return { sessions: [], activeSessionId: null, updatedAt: 0, error: null };
  },
  async mediaControl(sessionId: string, action: "toggle" | "next" | "previous"): Promise<boolean> {
    if (isTauri) return invoke<boolean>("media_control", { sessionId, action });
    throw new Error("Media controls are available in the desktop app.");
  },
  async getMediaHistory(limit = 50): Promise<MediaHistoryEntry[]> {
    if (isTauri) return invoke<MediaHistoryEntry[]>("get_media_history", { limit });
    return [];
  },
  async clearMediaHistory(): Promise<void> {
    if (isTauri) await invoke<void>("clear_media_history");
  },
  async getLyrics(
    title: string,
    artist: string | null,
    album: string | null,
    durationMs: number | null
  ): Promise<LyricsResult> {
    if (isTauri) {
      return invoke<LyricsResult>("get_lyrics", { title, artist, album, durationMs });
    }
    return {
      found: false,
      provider: "LRCLIB",
      syncType: "none",
      title: null,
      artist: null,
      album: null,
      lines: [],
      instrumental: false,
      cached: false,
      message: "Lyrics lookup is available in the desktop app.",
    };
  },
  async clearLyricsCache(): Promise<void> {
    if (isTauri) await invoke<void>("clear_lyrics_cache");
  },
  async showLyricsHud(): Promise<void> {
    if (isTauri) return invoke<void>("show_lyrics_hud_command");
  },
  async hideLyricsHud(): Promise<void> {
    if (isTauri) return invoke<void>("hide_lyrics_hud_command");
  },
  async toggleLyricsHud(): Promise<void> {
    if (isTauri) return invoke<void>("toggle_lyrics_hud_command");
  },
  async toggleFpsHud(): Promise<void> {
    if (isTauri) return invoke<void>("toggle_fps_hud_command");
  },
};
