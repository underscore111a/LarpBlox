export type AllowlistState = "yes" | "no" | "unverified";

export interface FlagInfo {
  key: string;
  label: string;
  description: string;
  category: "Performance" | "Display" | "Graphics" | "Privacy";
  type: "bool" | "int";
  allowlist: AllowlistState;
  suggestions?: string[];
}

/**
 * Built-in catalog of Roblox FastFlags.
 *
 * Roblox introduced a signed FastFlag allowlist in late 2025: only flags on that
 * list are honored when they appear in ClientAppSettings.json. Any other flag is
 * still read from the file but the client logs
 *   [FlagFetchingStarterModule] Denied local configuration for: <flag>
 * and ignores it.
 *
 * "yes" = accepted by the installed Roblox Player 0.751 build (verified from its
 *         own logs on this machine).
 * "no"  = explicitly denied by the same build's allowlist.
 * "unverified" = not tested / may be added or removed from the allowlist at any time.
 *
 * Larpblox still writes every flag in the active profile exactly as configured.
 * After each Roblox launch the FastFlags page reads the client's log and shows
 * which flags it accepted and which it denied.
 */
export const FLAG_CATALOG: FlagInfo[] = [
  {
    key: "DFIntDebugFRMQualityLevelOverride",
    label: "Graphics quality override",
    description: "Forces the Roblox graphics quality level. 1 is lowest, 21 is maximum. Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "int",
    allowlist: "yes",
    suggestions: ["1", "5", "10", "15", "21"],
  },
  {
    key: "FIntDebugForceMSAASamples",
    label: "MSAA samples",
    description: "Forces multisample anti-aliasing. 1 disables MSAA (fastest), 4 is maximum smoothing. Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "int",
    allowlist: "yes",
    suggestions: ["1", "2", "4"],
  },
  {
    key: "DFFlagTextureQualityOverrideEnabled",
    label: "Enable texture quality override",
    description: "Turns on the texture quality override below. Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "DFIntTextureQualityOverride",
    label: "Texture quality",
    description: "0 = lowest, 1 = low, 2 = medium, 3 = high. Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "int",
    allowlist: "yes",
    suggestions: ["0", "1", "2", "3"],
  },
  {
    key: "FFlagHandleAltEnterFullscreenManually",
    label: "Manual Alt+Enter fullscreen",
    description: "Lets Roblox handle Alt+Enter fullscreen switching itself. Accepted by Roblox's allowlist.",
    category: "Display",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "DFFlagDisableDPIScale",
    label: "Disable DPI scaling",
    description: "Turns off Windows DPI scaling for the Roblox client. Accepted by Roblox's allowlist.",
    category: "Display",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "FFlagDebugSkyGray",
    label: "Gray sky",
    description: "Replaces the sky with flat gray (debug flag). Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "DFFlagDebugPauseVoxelizer",
    label: "Pause voxelizer",
    description: "Pauses the voxelizer (debug flag). Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "FFlagDebugGraphicsPreferD3D11",
    label: "Prefer Direct3D 11",
    description: "Forces the Direct3D 11 rendering API. Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "FFlagDebugGraphicsPreferVulkan",
    label: "Prefer Vulkan",
    description: "Forces the Vulkan rendering API (may not work on every driver/GPU). Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "FFlagDebugGraphicsPreferOpenGL",
    label: "Prefer OpenGL",
    description: "Forces the OpenGL rendering API. Accepted by Roblox's allowlist.",
    category: "Graphics",
    type: "bool",
    allowlist: "yes",
  },
  {
    key: "FIntFRMMaxGrassDistance",
    label: "Max grass distance",
    description: "Maximum draw distance for grass. Lower = faster. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["0", "50", "100"],
  },
  {
    key: "FIntFRMMinGrassDistance",
    label: "Min grass distance",
    description: "Minimum draw distance for grass. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["0", "25", "50"],
  },
  {
    key: "FIntGrassMovementReducedMotionFactor",
    label: "Grass motion reduction",
    description: "Reduces or disables grass swaying for motion sensitivity / performance. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["0", "1", "2"],
  },
  {
    key: "DFIntCSGLevelOfDetailSwitchingDistance",
    label: "CSG LOD distance",
    description: "Distance at which CSG solids switch to lower detail. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["50", "100", "250"],
  },
  {
    key: "DFIntCSGLevelOfDetailSwitchingDistanceL12",
    label: "CSG LOD distance L12",
    description: "Distance for CSG LOD level 1 to 2. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["100", "200"],
  },
  {
    key: "DFIntCSGLevelOfDetailSwitchingDistanceL23",
    label: "CSG LOD distance L23",
    description: "Distance for CSG LOD level 2 to 3. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["150", "300"],
  },
  {
    key: "DFIntCSGLevelOfDetailSwitchingDistanceL34",
    label: "CSG LOD distance L34",
    description: "Distance for CSG LOD level 3 to 4. Accepted by Roblox's allowlist.",
    category: "Performance",
    type: "int",
    allowlist: "yes",
    suggestions: ["200", "400"],
  },
  {
    key: "FFlagDisablePostFx",
    label: "Disable post-processing",
    description:
      "Turns off post-processing effects (bloom, depth of field, sun rays, colour grading). Noticeable visual simplification that helps low-end GPUs. Not yet verified against the installed build's allowlist — check the verification panel to see whether Roblox accepted it.",
    category: "Graphics",
    type: "bool",
    allowlist: "unverified",
  },
  {
    key: "FFlagDebugDisplayFPS",
    label: "Roblox in-game FPS counter",
    description:
      "Roblox's own debug FPS readout. Denied by the allowlist on Roblox 0.751 and later — use the Larpblox FPS HUD instead, which measures real composited frames.",
    category: "Display",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "DFIntTaskSchedulerTargetFps",
    label: "FPS cap",
    description:
      "Community FPS target flag. Denied by the allowlist on Roblox 0.751 (the client ignores it), so it cannot raise the frame cap.",
    category: "Performance",
    type: "int",
    allowlist: "no",
    suggestions: ["60", "120", "144", "240"],
  },
  {
    key: "FFlagTaskSchedulerLimitTargetFpsTo2402",
    label: "Allow FPS targets above 240",
    description: "Community flag paired with the FPS cap. Denied by Roblox 0.751's allowlist.",
    category: "Performance",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FIntDebugFRMQualityLevelOverride",
    label: "Graphics quality override (int)",
    description: "Integer variant of the quality override. Denied by Roblox 0.751's allowlist — use DFIntDebugFRMQualityLevelOverride.",
    category: "Graphics",
    type: "int",
    allowlist: "no",
    suggestions: ["1", "10", "21"],
  },
  {
    key: "FFlagDebugDisableTelemetryEphemeralCounter",
    label: "Telemetry: ephemeral counter",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FFlagDebugDisableTelemetryEphemeralStat",
    label: "Telemetry: ephemeral stat",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FFlagDebugDisableTelemetryEventIngest",
    label: "Telemetry: event ingest",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FFlagDebugDisableTelemetryPoint",
    label: "Telemetry: points",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FFlagDebugDisableTelemetryV2Counter",
    label: "Telemetry: V2 counter",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FFlagDebugDisableTelemetryV2Event",
    label: "Telemetry: V2 event",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
  {
    key: "FFlagDebugDisableTelemetryV2Stat",
    label: "Telemetry: V2 stat",
    description: "Popular telemetry-off flag. Denied by Roblox 0.751's allowlist.",
    category: "Privacy",
    type: "bool",
    allowlist: "no",
  },
];

export const TELEMETRY_FLAGS = FLAG_CATALOG.filter((f) => f.category === "Privacy").map((f) => f.key);

export const FLAG_INFO: Record<string, FlagInfo> = Object.fromEntries(
  FLAG_CATALOG.map((info) => [info.key, info])
);

export function allowlistFor(key: string): AllowlistState {
  return FLAG_INFO[key]?.allowlist ?? "unverified";
}

export interface FlagPreset {
  name: string;
  description: string;
  flags: Record<string, string>;
}

/**
 * Presets only use flags accepted by the current allowlist, so every preset
 * measurably changes the client.
 */
export const FLAG_PRESETS: FlagPreset[] = [
  {
    name: "Performance",
    description: "Lower graphics quality, no MSAA, low textures, no grass, aggressive CSG LOD. All allowlisted.",
    flags: {
      DFIntDebugFRMQualityLevelOverride: "5",
      FIntDebugForceMSAASamples: "1",
      DFFlagTextureQualityOverrideEnabled: "true",
      DFIntTextureQualityOverride: "1",
      FIntFRMMaxGrassDistance: "0",
      FIntFRMMinGrassDistance: "0",
      FIntGrassMovementReducedMotionFactor: "0",
      DFIntCSGLevelOfDetailSwitchingDistance: "50",
      DFIntCSGLevelOfDetailSwitchingDistanceL12: "100",
      DFIntCSGLevelOfDetailSwitchingDistanceL23: "150",
      DFIntCSGLevelOfDetailSwitchingDistanceL34: "200",
    },
  },
  {
    name: "Low End",
    description: "Minimum graphics load for weak hardware: lowest quality, lowest textures, no MSAA, no grass, voxelizer paused.",
    flags: {
      DFIntDebugFRMQualityLevelOverride: "1",
      FIntDebugForceMSAASamples: "1",
      DFFlagTextureQualityOverrideEnabled: "true",
      DFIntTextureQualityOverride: "0",
      FIntFRMMaxGrassDistance: "0",
      FIntFRMMinGrassDistance: "0",
      FIntGrassMovementReducedMotionFactor: "0",
      DFFlagDebugPauseVoxelizer: "true",
      DFFlagDisableDPIScale: "true",
    },
  },
  {
    name: "High Quality",
    description: "Maximum graphics quality, 4x MSAA, high textures, full grass distance.",
    flags: {
      DFIntDebugFRMQualityLevelOverride: "21",
      FIntDebugForceMSAASamples: "4",
      DFFlagTextureQualityOverrideEnabled: "true",
      DFIntTextureQualityOverride: "3",
      FIntFRMMaxGrassDistance: "100",
    },
  },
  {
    name: "Direct3D 11",
    description: "Forces the Direct3D 11 renderer instead of whatever Roblox picks.",
    flags: {
      FFlagDebugGraphicsPreferD3D11: "true",
    },
  },
  {
    name: "Fullscreen fix",
    description: "Lets Roblox handle Alt+Enter fullscreen switching itself.",
    flags: {
      FFlagHandleAltEnterFullscreenManually: "true",
    },
  },
];

export function newProfileId(): string {
  return `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
