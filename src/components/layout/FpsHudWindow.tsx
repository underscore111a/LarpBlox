import { SettingsProvider, useSettings } from "@/hooks/useSettings";
import { useFpsStats, useHudInput } from "@/hooks/useRoblox";
import { HudModules, propsFromStats } from "@/components/hud/GameHud";

function GameHudContent() {
  const { settings } = useSettings();
  const stats = useFpsStats();
  const input = useHudInput();
  const live = propsFromStats(stats, input);

  return (
    <div
      className="relative h-screen w-screen select-none overflow-hidden"
      style={{ background: "transparent" }}
      title={stats.error ?? undefined}
    >
      <HudModules hud={settings.hud} {...live} />
    </div>
  );
}

/** Content of the transparent in-game HUD window attached to the Roblox client area. */
export function FpsHudWindow() {
  return (
    <SettingsProvider>
      <GameHudContent />
    </SettingsProvider>
  );
}
