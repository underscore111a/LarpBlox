import type { AppSettings } from "@/types";

export const OPT_FLAGS = {
  quality: "DFIntDebugFRMQualityLevelOverride",
  msaa: "FIntDebugForceMSAASamples",
  texEnabled: "DFFlagTextureQualityOverrideEnabled",
  texture: "DFIntTextureQualityOverride",
  grassMax: "FIntFRMMaxGrassDistance",
  grassMin: "FIntFRMMinGrassDistance",
  grassMotion: "FIntGrassMovementReducedMotionFactor",
  csg: "DFIntCSGLevelOfDetailSwitchingDistance",
  csg12: "DFIntCSGLevelOfDetailSwitchingDistanceL12",
  csg23: "DFIntCSGLevelOfDetailSwitchingDistanceL23",
  csg34: "DFIntCSGLevelOfDetailSwitchingDistanceL34",
  voxelizer: "DFFlagDebugPauseVoxelizer",
  d3d11: "FFlagDebugGraphicsPreferD3D11",
  postFx: "FFlagDisablePostFx",
} as const;

export const OPTIMIZATION_MANAGED_KEYS: string[] = Object.values(OPT_FLAGS);

export type OptimizationModeId = "low" | "balanced" | "high";
export type OptimizationState = OptimizationModeId | "custom" | "none";

export interface OptimizationMode {
  id: OptimizationModeId;
  name: string;
  tagline: string;
  description: string;
  visualImpact: string;
  bestFor: string;
  flags: Record<string, string>;
}

/**
 * Every preset is a complete set of optimization-managed flags. Applying a preset
 * first removes all previously managed keys, so switching from Low End to High End
 * cannot leave aggressive low-end flags behind.
 *
 * All keys except FFlagDisablePostFx are verified allowlisted on Roblox 0.751.
 * FFlagDisablePostFx is experimental/unverified and only used by Low End; the
 * FastFlags verification panel reports whether Roblox actually accepted it.
 */
export const OPTIMIZATION_MODES: OptimizationMode[] = [
  {
    id: "low",
    name: "Low End",
    tagline: "Maximum FPS",
    description:
      "Strips the renderer down to the floor: lowest geometry quality, no MSAA, lowest-resolution textures, no grass, aggressive CSG level-of-detail, paused voxelizer and post-processing disabled.",
    visualImpact: "Clearly visible: blocky distant geometry, no antialiasing, low-res textures, no grass or post effects.",
    bestFor: "Integrated graphics, old laptops, 60 Hz office PCs, high-ping or thermal-throttled machines.",
    flags: {
      [OPT_FLAGS.quality]: "1",
      [OPT_FLAGS.msaa]: "1",
      [OPT_FLAGS.texEnabled]: "true",
      [OPT_FLAGS.texture]: "0",
      [OPT_FLAGS.grassMax]: "0",
      [OPT_FLAGS.grassMin]: "0",
      [OPT_FLAGS.grassMotion]: "0",
      [OPT_FLAGS.csg]: "50",
      [OPT_FLAGS.csg12]: "100",
      [OPT_FLAGS.csg23]: "150",
      [OPT_FLAGS.csg34]: "200",
      [OPT_FLAGS.voxelizer]: "true",
      [OPT_FLAGS.d3d11]: "true",
      [OPT_FLAGS.postFx]: "true",
    },
  },
  {
    id: "balanced",
    name: "Balanced",
    tagline: "Smooth + sharp",
    description:
      "Cuts the expensive stuff while keeping the scene recognisable: medium-low geometry quality, MSAA off, low textures, short grass draw distance with reduced sway, moderate CSG LOD and Direct3D 11.",
    visualImpact: "Noticeable on close inspection: softer edges, lower texture detail, thinner grass.",
    bestFor: "Mid-range GPUs, 120+ Hz displays, players who want stable frames without turning the game into a potato.",
    flags: {
      [OPT_FLAGS.quality]: "8",
      [OPT_FLAGS.msaa]: "1",
      [OPT_FLAGS.texEnabled]: "true",
      [OPT_FLAGS.texture]: "1",
      [OPT_FLAGS.grassMax]: "50",
      [OPT_FLAGS.grassMin]: "25",
      [OPT_FLAGS.grassMotion]: "1",
      [OPT_FLAGS.csg]: "100",
      [OPT_FLAGS.csg12]: "200",
      [OPT_FLAGS.csg23]: "300",
      [OPT_FLAGS.csg34]: "400",
      [OPT_FLAGS.d3d11]: "true",
    },
  },
  {
    id: "high",
    name: "High End",
    tagline: "Barely noticeable cuts",
    description:
      "Keeps the game looking high-end and only trims the last few percent: quality 18 instead of 21, 2x MSAA instead of 4x, high (not ultra) textures, slightly shorter grass distance with calmer sway, a touch more aggressive CSG LOD and Direct3D 11. No post-processing removal, no voxelizer pause.",
    visualImpact: "Barely noticeable: nearly identical visuals, only slight texture/edge softening and slightly shorter grass.",
    bestFor: "RTX / RX class GPUs, high-refresh or 1440p/4K displays, competitive players chasing every frame with zero visible downgrade.",
    flags: {
      [OPT_FLAGS.quality]: "18",
      [OPT_FLAGS.msaa]: "2",
      [OPT_FLAGS.texEnabled]: "true",
      [OPT_FLAGS.texture]: "2",
      [OPT_FLAGS.grassMax]: "75",
      [OPT_FLAGS.grassMin]: "40",
      [OPT_FLAGS.grassMotion]: "1",
      [OPT_FLAGS.csg]: "150",
      [OPT_FLAGS.csg12]: "250",
      [OPT_FLAGS.csg23]: "350",
      [OPT_FLAGS.csg34]: "500",
      [OPT_FLAGS.d3d11]: "true",
    },
  },
];

export function getOptimizationMode(id: OptimizationModeId): OptimizationMode {
  return OPTIMIZATION_MODES.find((mode) => mode.id === id) ?? OPTIMIZATION_MODES[1];
}

/** Replaces every optimizer-managed flag with the preset's exact values. */
export function applyModeToProfileFlags(
  current: Record<string, string>,
  modeId: OptimizationModeId
): Record<string, string> {
  const mode = getOptimizationMode(modeId);
  const next: Record<string, string> = { ...current };
  for (const key of OPTIMIZATION_MANAGED_KEYS) delete next[key];
  for (const [key, value] of Object.entries(mode.flags)) next[key] = value;
  return next;
}

/** True when the profile's managed flags are exactly one of the presets. */
export function detectOptimizationMode(flags: Record<string, string>): OptimizationState {
  for (const mode of OPTIMIZATION_MODES) {
    const exact = OPTIMIZATION_MANAGED_KEYS.every(
      (key) => (flags[key] ?? undefined) === (mode.flags[key] ?? undefined)
    );
    if (exact) return mode.id;
  }
  return OPTIMIZATION_MANAGED_KEYS.some((key) => key in flags) ? "custom" : "none";
}

export function optimizationFlagsIn(flags: Record<string, string>): [string, string][] {
  return OPTIMIZATION_MANAGED_KEYS.filter((key) => key in flags).map((key) => [key, flags[key]]);
}

/** Applies a preset to the active FastFlags profile and makes sure the engine is on. */
export function settingsWithOptimizationMode(
  settings: AppSettings,
  modeId: OptimizationModeId
): AppSettings {
  return {
    ...settings,
    fastFlags: {
      ...settings.fastFlags,
      enabled: true,
      profiles: settings.fastFlags.profiles.map((profile) =>
        profile.id === settings.fastFlags.activeProfileId
          ? { ...profile, flags: applyModeToProfileFlags(profile.flags, modeId) }
          : profile
      ),
    },
  };
}

export function clearOptimizationFlags(flags: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = { ...flags };
  for (const key of OPTIMIZATION_MANAGED_KEYS) delete next[key];
  return next;
}

/** Number of allowlisted vs unverified flags inside a preset. */
export function modeFlagCounts(mode: OptimizationMode): { allowlisted: number; unverified: number } {
  let allowlisted = 0;
  let unverified = 0;
  for (const key of Object.keys(mode.flags)) {
    if (key === OPT_FLAGS.postFx) unverified += 1;
    else allowlisted += 1;
  }
  return { allowlisted, unverified };
}
