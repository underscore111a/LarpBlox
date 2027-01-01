import type {
  AppSettings,
  CrosshairStyle,
  FastFlagProfile,
  HudBindings,
  HudCorner,
  HudSettings,
  ThemeDefinition,
  ThemeId,
  ThemeVar,
} from "@/types";
import { FLAG_INFO } from "@/lib/fflags";

export const DEFAULT_HUD_BINDINGS: HudBindings = {
  up: "KeyW",
  left: "KeyA",
  down: "KeyS",
  right: "KeyD",
  jump: "Space",
  sprint: "ShiftLeft",
  attack: "MouseLeft",
  use: "MouseRight",
};

export const DEFAULT_HUD: HudSettings = {
  enabled: true,
  showFps: true,
  showKeystrokes: true,
  showCps: true,
  showCrosshair: true,
  opacity: 0.82,
  scale: 1,
  backgroundColor: "#000000",
  textColor: "#FFFFFF",
  accentColor: "#FFFFFF",
  fpsPosition: "top-right",
  keystrokesPosition: "bottom-left",
  cpsPosition: "bottom-right",
  showFrameTime: true,
  showFpsLabel: true,
  keystrokes: {
    keySize: 46,
    showSpace: true,
    showMouse: true,
    showSprint: true,
    bindings: { ...DEFAULT_HUD_BINDINGS },
  },
  cps: {
    showLabels: true,
    showTotal: false,
  },
  crosshair: {
    style: "cross",
    color: "#FFFFFF",
    size: 9,
    gap: 4,
    thickness: 2,
    outline: true,
    opacity: 0.95,
  },
};

export const DEFAULT_RPC_CLIENT_ID = "1005469189907173486";

export const THEMES: ThemeDefinition[] = [
  {
    id: "mono",
    name: "Mono",
    description: "Pure black and white. The default.",
    mode: "dark",
    colors: {
      bg: "0 0 0",
      bg1: "6 6 6",
      bg2: "12 12 12",
      bg3: "22 22 22",
      border: "34 34 34",
      borderStrong: "80 80 80",
      ink: "245 245 245",
      inkDim: "152 152 152",
      inkFaint: "92 92 92",
      accent: "255 255 255",
      accentFg: "0 0 0",
      ok: "236 236 236",
      warn: "176 176 176",
      bad: "120 120 120",
    },
  },
  {
    id: "amoled",
    name: "AMOLED",
    description: "True black panels, zero glow.",
    mode: "dark",
    colors: {
      bg: "0 0 0",
      bg1: "0 0 0",
      bg2: "5 5 5",
      bg3: "14 14 14",
      border: "24 24 24",
      borderStrong: "64 64 64",
      ink: "255 255 255",
      inkDim: "160 160 160",
      inkFaint: "95 95 95",
      accent: "255 255 255",
      accentFg: "0 0 0",
      ok: "255 255 255",
      warn: "170 170 170",
      bad: "110 110 110",
    },
  },
  {
    id: "paper",
    name: "Paper",
    description: "White background, black ink, black controls.",
    mode: "light",
    colors: {
      bg: "255 255 255",
      bg1: "250 250 250",
      bg2: "244 244 244",
      bg3: "233 233 233",
      border: "222 222 222",
      borderStrong: "150 150 150",
      ink: "10 10 10",
      inkDim: "92 92 92",
      inkFaint: "150 150 150",
      accent: "10 10 10",
      accentFg: "255 255 255",
      ok: "30 30 30",
      warn: "110 110 110",
      bad: "70 70 70",
    },
  },
  {
    id: "graphite",
    name: "Graphite",
    description: "Layered grays with soft contrast.",
    mode: "dark",
    colors: {
      bg: "17 17 17",
      bg1: "24 24 24",
      bg2: "32 32 32",
      bg3: "45 45 45",
      border: "56 56 56",
      borderStrong: "100 100 100",
      ink: "235 235 235",
      inkDim: "165 165 165",
      inkFaint: "108 108 108",
      accent: "228 228 228",
      accentFg: "17 17 17",
      ok: "224 224 224",
      warn: "176 176 176",
      bad: "128 128 128",
    },
  },
  {
    id: "cobalt",
    name: "Cobalt",
    description: "Deep navy black with an electric blue accent.",
    mode: "dark",
    colors: {
      bg: "4 6 12",
      bg1: "9 13 22",
      bg2: "15 21 35",
      bg3: "25 34 54",
      border: "40 51 78",
      borderStrong: "78 101 148",
      ink: "236 241 250",
      inkDim: "150 162 184",
      inkFaint: "98 112 138",
      accent: "92 152 255",
      accentFg: "4 8 16",
      ok: "148 214 178",
      warn: "232 184 110",
      bad: "240 120 120",
    },
  },
  {
    id: "crimson",
    name: "Crimson",
    description: "Near-black with a sharp red accent.",
    mode: "dark",
    colors: {
      bg: "10 4 4",
      bg1: "19 8 8",
      bg2: "29 13 13",
      bg3: "45 21 21",
      border: "68 31 31",
      borderStrong: "122 56 56",
      ink: "249 240 240",
      inkDim: "186 152 152",
      inkFaint: "132 102 102",
      accent: "236 72 72",
      accentFg: "12 4 4",
      ok: "170 210 170",
      warn: "230 182 110",
      bad: "236 72 72",
    },
  },
];

export const THEME_VAR_NAMES: Record<ThemeVar, string> = {
  bg: "--bg",
  bg1: "--bg-1",
  bg2: "--bg-2",
  bg3: "--bg-3",
  border: "--border",
  borderStrong: "--border-strong",
  ink: "--ink",
  inkDim: "--ink-dim",
  inkFaint: "--ink-faint",
  accent: "--accent",
  accentFg: "--accent-fg",
  ok: "--ok",
  warn: "--warn",
  bad: "--bad",
};

export function defaultProfile(): FastFlagProfile {
  return { id: "default", name: "Default", flags: {} };
}

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: {
    theme: "mono",
    useCustomAccent: false,
    customAccent: "#FFFFFF",
    uiScale: 1,
    fontFamily: "Inter",
    customFont: "",
    backgroundImage: "",
    backgroundDim: 0.55,
    sidebarCollapsed: false,
  },
  general: {
    launchOnStartup: false,
    rememberLastPage: false,
  },
  overlay: {
    visible: false,
    opacity: 0.9,
    compactMode: false,
    showAlbumArt: true,
    fontSize: 20,
    textColor: "#FFFFFF",
    highlightColor: "#FFFFFF",
    backgroundColor: "#000000",
  },
  hud: {
    ...DEFAULT_HUD,
    keystrokes: { ...DEFAULT_HUD.keystrokes, bindings: { ...DEFAULT_HUD_BINDINGS } },
    cps: { ...DEFAULT_HUD.cps },
    crosshair: { ...DEFAULT_HUD.crosshair },
  },
  music: {
    preferredSource: "auto",
    showHistory: true,
  },
  lyrics: {
    showTimestamps: false,
    cacheEnabled: true,
  },
  rpc: {
    enabled: true,
    clientId: DEFAULT_RPC_CLIENT_ID,
    showGameName: true,
    showElapsed: true,
    showButtons: true,
    showIcon: true,
    showWhenBrowsing: true,
    showStudio: true,
  },
  launch: {
    processPriority: "normal",
    customArgs: "",
  },
  fastFlags: {
    enabled: true,
    profiles: [defaultProfile()],
    activeProfileId: "default",
  },
  accounts: {
    activeId: null,
    accounts: [],
    shortcuts: [],
  },
  shortcuts: {
    toggleOverlay: "Ctrl+Shift+L",
    toggleFpsHud: "Ctrl+Shift+F",
  },
};

export function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return "255 255 255";
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

export function contrastFor(rgbTriplet: string): string {
  const parts = rgbTriplet.split(" ").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return "0 0 0";
  const [r, g, b] = parts;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 140 ? "0 0 0" : "255 255 255";
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return `rgba(0, 0, 0, ${alpha})`;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeProfiles(value: unknown, fallback: FastFlagProfile[]): FastFlagProfile[] {
  if (!Array.isArray(value)) return fallback;
  const profiles: FastFlagProfile[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" && item.id ? item.id : `profile-${profiles.length + 1}`;
    const name = typeof item.name === "string" && item.name ? item.name : "Profile";
    const flags: Record<string, string> = {};
    if (item.flags && typeof item.flags === "object") {
      for (const [key, val] of Object.entries(item.flags as Record<string, unknown>)) {
        if (!key.trim()) continue;
        if (typeof val === "string") flags[key] = val;
        else if (typeof val === "number" || typeof val === "boolean") flags[key] = String(val);
      }
    }
    profiles.push({ id, name, flags });
  }
  return profiles.length ? profiles : fallback;
}

const HUD_CORNERS: HudCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];
const CROSSHAIR_STYLES: CrosshairStyle[] = ["cross", "cross-dot", "dot", "circle", "t-cross"];

function sanitizeHud(base: HudSettings, incoming: unknown): HudSettings {
  const src = incoming && typeof incoming === "object" ? (incoming as Record<string, any>) : {};
  const kSrc =
    src.keystrokes && typeof src.keystrokes === "object"
      ? (src.keystrokes as Record<string, any>)
      : {};
  const bSrc =
    kSrc.bindings && typeof kSrc.bindings === "object"
      ? (kSrc.bindings as Record<string, unknown>)
      : {};
  const cSrc = src.cps && typeof src.cps === "object" ? (src.cps as Record<string, any>) : {};
  const xSrc =
    src.crosshair && typeof src.crosshair === "object"
      ? (src.crosshair as Record<string, any>)
      : {};

  const color = (value: unknown, fallback: string): string =>
    typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)
      ? value.toUpperCase()
      : fallback;
  const corner = (value: unknown, fallback: HudCorner): HudCorner =>
    HUD_CORNERS.includes(value as HudCorner) ? (value as HudCorner) : fallback;
  const keyName = (value: unknown, fallback: string): string =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, 32) : fallback;
  const bool = (value: unknown, fallback: boolean): boolean =>
    typeof value === "boolean" ? value : fallback;

  return {
    enabled: bool(src.enabled, base.enabled),
    showFps: bool(src.showFps, base.showFps),
    showKeystrokes: bool(src.showKeystrokes, base.showKeystrokes),
    showCps: bool(src.showCps, base.showCps),
    showCrosshair: bool(src.showCrosshair, base.showCrosshair),
    opacity: clamp(Number(src.opacity) || base.opacity, 0.15, 1),
    scale: clamp(Number(src.scale) || base.scale, 0.7, 1.6),
    backgroundColor: color(src.backgroundColor, base.backgroundColor),
    textColor: color(src.textColor, base.textColor),
    accentColor: color(src.accentColor, base.accentColor),
    fpsPosition: corner(src.fpsPosition, base.fpsPosition),
    keystrokesPosition: corner(src.keystrokesPosition, base.keystrokesPosition),
    cpsPosition: corner(src.cpsPosition, base.cpsPosition),
    showFrameTime: bool(src.showFrameTime, base.showFrameTime),
    showFpsLabel: bool(src.showFpsLabel, base.showFpsLabel),
    keystrokes: {
      keySize: clamp(Number(kSrc.keySize) || base.keystrokes.keySize, 30, 76),
      showSpace: bool(kSrc.showSpace, base.keystrokes.showSpace),
      showMouse: bool(kSrc.showMouse, base.keystrokes.showMouse),
      showSprint: bool(kSrc.showSprint, base.keystrokes.showSprint),
      bindings: {
        up: keyName(bSrc.up, base.keystrokes.bindings.up),
        left: keyName(bSrc.left, base.keystrokes.bindings.left),
        down: keyName(bSrc.down, base.keystrokes.bindings.down),
        right: keyName(bSrc.right, base.keystrokes.bindings.right),
        jump: keyName(bSrc.jump, base.keystrokes.bindings.jump),
        sprint: keyName(bSrc.sprint, base.keystrokes.bindings.sprint),
        attack: keyName(bSrc.attack, base.keystrokes.bindings.attack),
        use: keyName(bSrc.use, base.keystrokes.bindings.use),
      },
    },
    cps: {
      showLabels: bool(cSrc.showLabels, base.cps.showLabels),
      showTotal: bool(cSrc.showTotal, base.cps.showTotal),
    },
    crosshair: {
      style: CROSSHAIR_STYLES.includes(xSrc.style as CrosshairStyle)
        ? (xSrc.style as CrosshairStyle)
        : base.crosshair.style,
      color: color(xSrc.color, base.crosshair.color),
      size: clamp(Number(xSrc.size) || base.crosshair.size, 2, 40),
      gap: clamp(Number(xSrc.gap ?? base.crosshair.gap), 0, 24),
      thickness: clamp(Number(xSrc.thickness) || base.crosshair.thickness, 1, 8),
      outline: bool(xSrc.outline, base.crosshair.outline),
      opacity: clamp(Number(xSrc.opacity) || base.crosshair.opacity, 0.2, 1),
    },
  };
}

function sanitizeAccounts(value: unknown, fallback: AppSettings["accounts"]): AppSettings["accounts"] {
  if (!value || typeof value !== "object") return fallback;
  const src = value as Record<string, unknown>;
  const accounts: AppSettings["accounts"]["accounts"] = [];
  if (Array.isArray(src.accounts)) {
    const seen = new Set<string>();
    for (const raw of src.accounts) {
      if (!raw || typeof raw !== "object") continue;
      const a = raw as Record<string, unknown>;
      const id = typeof a.id === "string" && a.id ? a.id : "";
      const userId = Number(a.userId);
      const username = typeof a.username === "string" ? a.username.trim() : "";
      const cookie = typeof a.cookie === "string" ? a.cookie.trim() : "";
      if (!id || seen.has(id) || !Number.isFinite(userId) || userId <= 0 || !username || !cookie) {
        continue;
      }
      seen.add(id);
      accounts.push({
        id,
        userId,
        username,
        displayName:
          typeof a.displayName === "string" && a.displayName.trim() ? a.displayName.trim() : username,
        avatarUrl:
          typeof a.avatarUrl === "string" && a.avatarUrl
            ? a.avatarUrl
            : `https://www.roblox.com/headshot-thumbnail/image?userId=${userId}&width=150&height=150&format=png`,
        cookie,
        addedAt: Number(a.addedAt) || Date.now(),
      });
    }
  }
  const shortcuts: AppSettings["accounts"]["shortcuts"] = [];
  if (Array.isArray(src.shortcuts)) {
    const seen = new Set<string>();
    for (const raw of src.shortcuts) {
      if (!raw || typeof raw !== "object") continue;
      const s = raw as Record<string, unknown>;
      const id = typeof s.id === "string" && s.id ? s.id : "";
      const placeId = typeof s.placeId === "string" ? s.placeId : String(s.placeId ?? "");
      const name = typeof s.name === "string" && s.name.trim() ? s.name.trim() : "";
      if (!id || seen.has(id) || !/^\d+$/.test(placeId) || !name) continue;
      seen.add(id);
      shortcuts.push({
        id,
        placeId,
        universeId: Number.isFinite(Number(s.universeId)) ? Number(s.universeId) : null,
        name,
        iconUrl: typeof s.iconUrl === "string" && s.iconUrl ? s.iconUrl : null,
      });
    }
  }
  let activeId = typeof src.activeId === "string" ? src.activeId : null;
  if (!activeId || !accounts.some((a) => a.id === activeId)) activeId = null;
  return { activeId, accounts, shortcuts };
}

export function mergeSettings(base: AppSettings, incoming: unknown): AppSettings {
  if (!incoming || typeof incoming !== "object") return base;
  const src = incoming as Record<string, any>;
  const legacySchema =
    !("fastFlags" in src) && !("fpsHud" in src) && !("rpc" in src);
  const merged: AppSettings = {
    appearance: { ...base.appearance, ...(src.appearance ?? {}) },
    general: { ...base.general, ...(src.general ?? {}) },
    overlay: { ...base.overlay, ...(src.overlay ?? {}) },
    hud: base.hud,
    music: { ...base.music, ...(src.music ?? {}) },
    lyrics: { ...base.lyrics, ...(src.lyrics ?? {}) },
    rpc: { ...base.rpc, ...(src.rpc ?? {}) },
    launch: { ...base.launch, ...(src.launch ?? {}) },
    fastFlags: { ...base.fastFlags, ...(src.fastFlags ?? {}) },
    accounts: sanitizeAccounts(src.accounts, base.accounts),
    shortcuts: { ...base.shortcuts, ...(src.shortcuts ?? {}) },
  };

  if (legacySchema) {
    // Older Larpblox builds stored a purple theme and purple HUD colors.
    // Upgrade cleanly to the monochrome defaults while keeping functional preferences.
    merged.appearance = { ...base.appearance };
    merged.overlay = {
      ...base.overlay,
      visible: Boolean(src.overlay?.visible),
    };
  }

  if (!THEMES.some((t) => t.id === merged.appearance.theme)) {
    merged.appearance.theme = base.appearance.theme;
  }
  merged.appearance.uiScale = clamp(Number(merged.appearance.uiScale) || 1, 0.85, 1.25);
  merged.appearance.useCustomAccent = Boolean(merged.appearance.useCustomAccent);
  if (typeof merged.appearance.customAccent !== "string") {
    merged.appearance.customAccent = base.appearance.customAccent;
  }
  merged.appearance.sidebarCollapsed = Boolean(merged.appearance.sidebarCollapsed);
  merged.appearance.customFont =
    typeof merged.appearance.customFont === "string"
      ? merged.appearance.customFont.trim().slice(0, 160)
      : "";
  merged.appearance.backgroundImage =
    typeof merged.appearance.backgroundImage === "string"
      ? merged.appearance.backgroundImage.trim().slice(0, 2000)
      : "";
  merged.appearance.backgroundDim = clamp(
    Number.isFinite(Number(merged.appearance.backgroundDim))
      ? Number(merged.appearance.backgroundDim)
      : base.appearance.backgroundDim,
    0,
    0.95
  );
  if (!["Inter", "Segoe UI", "Mono"].includes(merged.appearance.fontFamily)) {
    merged.appearance.fontFamily = base.appearance.fontFamily;
  }

  merged.general.launchOnStartup = Boolean(merged.general.launchOnStartup);
  merged.general.rememberLastPage = Boolean(merged.general.rememberLastPage);

  merged.overlay.visible = Boolean(merged.overlay.visible);
  merged.overlay.opacity = clamp(Number(merged.overlay.opacity) || 0.9, 0.2, 1);
  merged.overlay.fontSize = clamp(Number(merged.overlay.fontSize) || 20, 10, 48);
  merged.overlay.compactMode = Boolean(merged.overlay.compactMode);
  merged.overlay.showAlbumArt = merged.overlay.showAlbumArt !== false;

  // HUD schema. Older builds only had fpsHud.enabled; carry that over as the master switch.
  const legacyHudEnabled =
    src.fpsHud && typeof src.fpsHud === "object" && typeof src.fpsHud.enabled === "boolean"
      ? src.fpsHud.enabled
      : undefined;
  merged.hud = sanitizeHud(
    base.hud,
    src.hud ?? (legacyHudEnabled !== undefined ? { enabled: legacyHudEnabled } : undefined)
  );

  merged.rpc.enabled = Boolean(merged.rpc.enabled);
  if (typeof merged.rpc.clientId !== "string" || !merged.rpc.clientId.trim()) {
    merged.rpc.clientId = DEFAULT_RPC_CLIENT_ID;
  }
  merged.rpc.showGameName = merged.rpc.showGameName !== false;
  merged.rpc.showElapsed = merged.rpc.showElapsed !== false;
  merged.rpc.showButtons = merged.rpc.showButtons !== false;
  merged.rpc.showIcon = merged.rpc.showIcon !== false;
  merged.rpc.showWhenBrowsing = merged.rpc.showWhenBrowsing !== false;
  merged.rpc.showStudio = merged.rpc.showStudio !== false;

  if (!["normal", "above_normal", "high", "below_normal", "low"].includes(merged.launch.processPriority)) {
    merged.launch.processPriority = "normal";
  }
  merged.launch.customArgs =
    typeof merged.launch.customArgs === "string" ? merged.launch.customArgs.trim().slice(0, 500) : "";

  merged.fastFlags.enabled = Boolean(merged.fastFlags.enabled);
  merged.fastFlags.profiles = sanitizeProfiles(merged.fastFlags.profiles, base.fastFlags.profiles);
  if (!merged.fastFlags.profiles.some((p) => p.id === merged.fastFlags.activeProfileId)) {
    merged.fastFlags.activeProfileId = merged.fastFlags.profiles[0].id;
  }

  merged.shortcuts.toggleOverlay =
    typeof merged.shortcuts.toggleOverlay === "string" && merged.shortcuts.toggleOverlay.trim()
      ? merged.shortcuts.toggleOverlay.trim()
      : base.shortcuts.toggleOverlay;
  merged.shortcuts.toggleFpsHud =
    typeof merged.shortcuts.toggleFpsHud === "string" && merged.shortcuts.toggleFpsHud.trim()
      ? merged.shortcuts.toggleFpsHud.trim()
      : base.shortcuts.toggleFpsHud;

  return merged;
}

export function activeProfile(settings: AppSettings): FastFlagProfile {
  return (
    settings.fastFlags.profiles.find((p) => p.id === settings.fastFlags.activeProfileId) ??
    settings.fastFlags.profiles[0]
  );
}

export interface EffectiveFlags {
  flags: Record<string, string>;
  fromProfile: number;
  /** Effective flags that Roblox's allowlist will actually honor (based on the built-in catalog). */
  allowlisted: number;
  denied: number;
}

export function computeEffectiveFlags(settings: AppSettings): EffectiveFlags {
  const flags: Record<string, string> = {};
  if (!settings.fastFlags.enabled) {
    return { flags, fromProfile: 0, allowlisted: 0, denied: 0 };
  }
  const profile = activeProfile(settings);
  let fromProfile = 0;
  let allowlisted = 0;
  let denied = 0;
  for (const [key, value] of Object.entries(profile?.flags ?? {})) {
    if (!key.trim()) continue;
    flags[key] = String(value);
    fromProfile += 1;
    const state = FLAG_INFO[key]?.allowlist ?? "unverified";
    if (state === "yes") allowlisted += 1;
    else if (state === "no") denied += 1;
  }
  return { flags, fromProfile, allowlisted, denied };
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "0s";
  const seconds = Math.floor(totalSeconds);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function formatMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  return formatDuration(ms / 1000);
}

export function formatClock(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function resolveTheme(themeId: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === themeId) ?? THEMES[0];
}
