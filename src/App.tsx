import { useEffect, useState } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { LyricsHudWindow } from "@/components/layout/LyricsHudWindow";
import { FpsHudWindow } from "@/components/layout/FpsHudWindow";
import { SettingsProvider } from "@/hooks/useSettings";
import { Launcher } from "@/pages/Launcher";
import { Home } from "@/pages/Home";
import { RobloxPage } from "@/pages/Roblox";
import { FastFlagsPage } from "@/pages/FastFlags";
import { FpsHudPage } from "@/pages/FpsHud";
import { CrosshairPage } from "@/pages/Crosshair";
import { OptimizationPage } from "@/pages/Optimization";
import { AccountsPage } from "@/pages/Accounts";
import { CustomizePage } from "@/pages/Customize";
import { TroubleshootPage } from "@/pages/Troubleshoot";
import { AboutPage } from "@/pages/About";
import { WelcomeModal } from "@/components/WelcomeModal";
import { RpcPage } from "@/pages/Rpc";
import { HistoryPage } from "@/pages/History";
import { MusicPage } from "@/pages/Music";
import { LyricsPage } from "@/pages/Lyrics";
import { ThemesPage } from "@/pages/Themes";
import { SettingsPage } from "@/pages/Settings";

function MainApp() {
  return (
    <SettingsProvider>
      <WelcomeModal />
      <HashRouter>
        <Routes>
          <Route path="/" element={<AppLayout />}>
            <Route index element={<Launcher />} />
            <Route path="home" element={<Home />} />
            <Route path="launch" element={<RobloxPage />} />
            <Route path="optimize" element={<OptimizationPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="customize" element={<CustomizePage />} />
            <Route path="troubleshoot" element={<TroubleshootPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="fastflags" element={<FastFlagsPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="fps" element={<FpsHudPage />} />
            <Route path="crosshair" element={<CrosshairPage />} />
            <Route path="lyrics" element={<LyricsPage />} />
            <Route path="music" element={<MusicPage />} />
            <Route path="rpc" element={<RpcPage />} />
            <Route path="themes" element={<ThemesPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </SettingsProvider>
  );
}

export default function App() {
  const [windowLabel, setWindowLabel] = useState<string>("main");
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      setChecking(false);
      return;
    }
    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => getCurrentWindow().label)
      .then(setWindowLabel)
      .catch(() => setWindowLabel("main"))
      .finally(() => setChecking(false));
  }, []);

  if (checking) return null;
  if (windowLabel === "lyrics-hud") return <LyricsHudWindow />;
  if (windowLabel === "fps-hud") return <FpsHudWindow />;
  return <MainApp />;
}
