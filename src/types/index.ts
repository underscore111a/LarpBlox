export type ThemeId = "mono" | "amoled" | "paper" | "graphite" | "cobalt" | "crimson";

export type ThemeVar =
  | "bg"
  | "bg1"
  | "bg2"
  | "bg3"
  | "border"
  | "borderStrong"
  | "ink"
  | "inkDim"
  | "inkFaint"
  | "accent"
  | "accentFg"
  | "ok"
  | "warn"
  | "bad";

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  mode: "dark" | "light";
  colors: Record<ThemeVar, string>;
}

export interface FastFlagProfile {
  id: string;
  name: string;
  flags: Record<string, string>;
}

export type HudCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";
export type CrosshairStyle = "cross" | "cross-dot" | "dot" | "circle" | "t-cross";

export interface HudBindings {
  up: string;
  left: string;
  down: string;
  right: string;
  jump: string;
  sprint: string;
  attack: string;
  use: string;
}

export interface HudSettings {
  enabled: boolean;
  showFps: boolean;
  showKeystrokes: boolean;
  showCps: boolean;
  showCrosshair: boolean;
  opacity: number;
  scale: number;
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fpsPosition: HudCorner;
  keystrokesPosition: HudCorner;
  cpsPosition: HudCorner;
  showFrameTime: boolean;
  showFpsLabel: boolean;
  keystrokes: {
    keySize: number;
    showSpace: boolean;
    showMouse: boolean;
    showSprint: boolean;
    bindings: HudBindings;
  };
  cps: {
    showLabels: boolean;
    showTotal: boolean;
  };
  crosshair: {
    style: CrosshairStyle;
    color: string;
    size: number;
    gap: number;
    thickness: number;
    outline: boolean;
    opacity: number;
  };
}

export interface SavedAccount {
  id: string;
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  cookie: string;
  addedAt: number;
}

export interface GameShortcut {
  id: string;
  placeId: string;
  universeId: number | null;
  name: string;
  iconUrl: string | null;
}

export interface AccountInfo {
  userId: number;
  name: string;
  displayName: string;
  avatarUrl: string;
}

export interface FriendInfo {
  id: number;
  name: string;
  displayName: string;
  avatarUrl: string;
}

export interface PlaceInfo {
  placeId: string;
  universeId: number | null;
  name: string;
  creator: string | null;
  iconUrl: string | null;
}

export interface ProcessMemoryInfo {
  name: string;
  pid: number;
  workingSetMb: number;
  virtualMb: number;
}

export interface MemoryReport {
  processes: ProcessMemoryInfo[];
  robloxWorkingSetMb: number;
  robloxVirtualMb: number;
  systemTotalMb: number;
  systemUsedMb: number;
  updatedAt: number;
}

export interface RobloxSetting {
  name: string;
  kind: string;
  value: string;
}

export interface ModTarget {
  id: string;
  label: string;
  description: string;
  path: string;
  kind: string;
  extensions: string[];
}

export interface InstalledMod {
  path: string;
  label: string;
  size: number;
  installedAt: number;
  versions: number;
}

export interface ModsState {
  targets: ModTarget[];
  installed: InstalledMod[];
  versions: number;
}

export interface ProtocolStatus {
  player: string | null;
  studio: string | null;
}

export interface ChannelDeployment {
  channel: string;
  version: string | null;
  clientVersionUpload: string | null;
  error: string | null;
}

export interface Diagnostics {
  robloxRoot: string;
  versionsFolder: string;
  logsFolder: string;
  playerVersions: number;
  studioVersions: number;
  updatesBlocked: boolean;
  latestVersion: string | null;
  latestDeployment: string | null;
  flagFileCount: number;
  protocol: ProtocolStatus;
  robloxRunning: boolean;
  logsCount: number;
  discordPipe: boolean;
}

export interface BootstrapperSource {
  name: string;
  path: string;
  flagCount: number;
}

export interface BootstrapperImport {
  sources: BootstrapperSource[];
  flags: Record<string, string>;
}

export interface AppSettings {
  appearance: {
    theme: ThemeId;
    useCustomAccent: boolean;
    customAccent: string;
    uiScale: number;
    fontFamily: "Inter" | "Segoe UI" | "Mono";
    customFont: string;
    backgroundImage: string;
    backgroundDim: number;
    sidebarCollapsed: boolean;
  };
  general: {
    launchOnStartup: boolean;
    rememberLastPage: boolean;
  };
  overlay: {
    visible: boolean;
    opacity: number;
    compactMode: boolean;
    showAlbumArt: boolean;
    fontSize: number;
    textColor: string;
    highlightColor: string;
    backgroundColor: string;
  };
  hud: HudSettings;
  music: {
    preferredSource: string;
    showHistory: boolean;
  };
  lyrics: {
    showTimestamps: boolean;
    cacheEnabled: boolean;
  };
  rpc: {
    enabled: boolean;
    clientId: string;
    showGameName: boolean;
    showElapsed: boolean;
    showButtons: boolean;
    showIcon: boolean;
    showWhenBrowsing: boolean;
    showStudio: boolean;
  };
  launch: {
    processPriority: "normal" | "above_normal" | "high" | "below_normal" | "low";
    customArgs: string;
  };
  fastFlags: {
    enabled: boolean;
    profiles: FastFlagProfile[];
    activeProfileId: string;
  };
  accounts: {
    activeId: string | null;
    accounts: SavedAccount[];
    shortcuts: GameShortcut[];
  };
  shortcuts: {
    toggleOverlay: string;
    toggleFpsHud: string;
  };
}

export interface SystemInfo {
  osName: string;
  osVersion: string;
  hostname: string;
  cpuBrand: string;
  totalMemoryMb: number;
  usedMemoryMb: number;
}

export interface RobloxInstallInfo {
  installed: boolean;
  playerPath: string | null;
  studioPath: string | null;
}

export interface RobloxVersion {
  folder: string;
  path: string;
  playerExe: string | null;
  studioExe: string | null;
  modified: number;
  isLatest: boolean;
  hasFlagsFile: boolean;
  flagsPath: string;
}

export interface RobloxDeployment {
  version: string;
  clientVersionUpload: string;
  installedFolder: string | null;
  updateAvailable: boolean;
}

export interface ServerInfo {
  id: string;
  playing: number;
  maxPlayers: number;
  ping: number | null;
  fps: number | null;
}

export interface FlagApplyStatus {
  enabled: boolean;
  applied: boolean;
  flagCount: number;
  versions: string[];
  paths: string[];
  error: string | null;
  updatedAt: number;
}

/**
 * Result of reading the newest Roblox Player log after a launch:
 * which locally written flags the client loaded and which it denied via
 * Roblox's FastFlag allowlist.
 */
export interface FlagVerification {
  logFile: string | null;
  logModified: number;
  loaded: string[];
  denied: string[];
  applied: string[];
  verifiedAt: number;
}

export interface GameActivity {
  inGame: boolean;
  placeId: number | null;
  universeId: number | null;
  jobId: string | null;
  serverIp: string | null;
  startedAt: number | null;
  name: string | null;
  creator: string | null;
  verified: boolean;
  iconUrl: string | null;
  playing: number | null;
  customDetails: string | null;
  customState: string | null;
  updatedAt: number;
}

export interface ProcessStatus {
  robloxRunning: boolean;
  studioRunning: boolean;
  pids: number[];
  updatedAt: number;
}

export interface FpsStats {
  fps: number | null;
  frameTimeMs: number | null;
  capturing: boolean;
  robloxRunning: boolean;
  error: string | null;
  updatedAt: number;
  foreground: boolean;
  attached: boolean;
  source: string;
  pressedKeys: string[];
  cpsLeft: number;
  cpsRight: number;
}

export interface HudInputEvent {
  pressedKeys: string[];
  cpsLeft: number;
  cpsRight: number;
}

export interface RpcActivity {
  details?: string;
  state?: string;
  timestamps?: { start?: number };
  assets?: {
    large_image?: string;
    large_text?: string;
    small_image?: string;
    small_text?: string;
  };
  buttons?: { label: string; url: string }[];
}

export interface RpcStatus {
  enabled: boolean;
  connected: boolean;
  clientId: string;
  activity: RpcActivity | null;
  error: string | null;
  updatedAt: number;
}

export interface GameHistoryEntry {
  id: number;
  placeId: number | null;
  universeId: number | null;
  name: string | null;
  creator: string | null;
  iconUrl: string | null;
  startedAt: number;
  endedAt: number | null;
  durationSecs: number;
  ongoing: boolean;
}

export interface TopGame {
  name: string;
  placeId: number | null;
  seconds: number;
  sessions: number;
}

export interface GameStats {
  totalSeconds: number;
  sessionCount: number;
  distinctGames: number;
  topGames: TopGame[];
}

export interface MediaSession {
  id: string;
  sourceAppId: string;
  source: string;
  sourceKind: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  artwork: string | null;
  playbackStatus: "playing" | "paused" | "stopped" | "unknown" | string;
  positionMs: number | null;
  durationMs: number | null;
  isSystemCurrent: boolean;
  canPlay: boolean;
  canPause: boolean;
  canPrevious: boolean;
  canNext: boolean;
  metadataAvailable: boolean;
  positionAvailable: boolean;
}

export interface MediaSnapshot {
  sessions: MediaSession[];
  activeSessionId: string | null;
  updatedAt: number;
  error: string | null;
}

export interface MediaHistoryEntry {
  id: number;
  title: string;
  artist: string;
  album: string | null;
  source: string | null;
  playedAt: string;
}

export interface LyricWord {
  text: string;
  startMs: number;
  endMs: number | null;
}

export interface LyricLine {
  text: string;
  startMs: number | null;
  endMs: number | null;
  words: LyricWord[] | null;
}

export interface LyricsResult {
  found: boolean;
  provider: string;
  syncType: "word" | "line" | "plain" | "none" | string;
  title: string | null;
  artist: string | null;
  album: string | null;
  lines: LyricLine[];
  instrumental: boolean;
  cached: boolean;
  message: string | null;
}

export interface ShortcutResult {
  ok: boolean;
  message: string;
}

export interface ShortcutStatuses {
  toggleOverlay: ShortcutResult;
  toggleFpsHud: ShortcutResult;
}
