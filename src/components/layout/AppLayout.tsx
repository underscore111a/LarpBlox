import { useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useSettings } from "@/hooks/useSettings";
import { Sidebar } from "./Sidebar";
import { TitleBar } from "./TitleBar";

const TITLES: Record<string, string> = {
  "/": "Launcher",
  "/home": "Dashboard",
  "/launch": "Launch",
  "/optimize": "Optimization",
  "/accounts": "Accounts",
  "/customize": "Customize",
  "/troubleshoot": "Troubleshooting",
  "/about": "About",
  "/fastflags": "FastFlags",
  "/history": "History",
  "/fps": "HUD",
  "/crosshair": "Crosshair",
  "/lyrics": "Lyrics HUD",
  "/music": "Music",
  "/rpc": "Rich Presence",
  "/themes": "Themes",
  "/settings": "Settings",
};

const LAST_PAGE_KEY = "larpblox.lastPage";

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, loading } = useSettings();
  const title = TITLES[location.pathname] ?? "Larpblox";
  const isLauncher = location.pathname === "/";
  const scrollRef = useRef<HTMLElement | null>(null);
  const restoredRef = useRef(false);

  // Each tab starts at the top instead of inheriting the previous page's scroll position.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  // "Remember last opened settings page": restore once after settings finish loading.
  useEffect(() => {
    if (loading || restoredRef.current) return;
    restoredRef.current = true;
    if (!settings.general.rememberLastPage) return;
    if (location.pathname !== "/") return;
    try {
      const saved = localStorage.getItem(LAST_PAGE_KEY);
      if (saved && saved !== "/" && TITLES[saved]) navigate(saved, { replace: true });
    } catch {
      // localStorage unavailable — ignore
    }
  }, [loading, settings.general.rememberLastPage, location.pathname, navigate]);

  useEffect(() => {
    if (settings.general.rememberLastPage && !isLauncher) {
      try {
        localStorage.setItem(LAST_PAGE_KEY, location.pathname);
      } catch {
        // ignore
      }
    }
  }, [location.pathname, isLauncher, settings.general.rememberLastPage]);

  const backgroundImage = settings.appearance.backgroundImage.trim();
  const backgroundDim = settings.appearance.backgroundDim;

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-bg text-ink">
      <TitleBar pageTitle={title} />
      {isLauncher ? (
        <main ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      ) : (
        <div className="relative flex min-h-0 flex-1">
          {backgroundImage ? (
            <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
              <img
                src={backgroundImage}
                alt=""
                className="h-full w-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <div
                className="absolute inset-0"
                style={{ background: `rgb(var(--bg) / ${backgroundDim})` }}
              />
            </div>
          ) : null}
          <div className="relative z-10 flex h-full shrink-0">
            <Sidebar />
          </div>
          <main ref={scrollRef} className="relative z-10 min-w-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1280px] px-6 py-6 animate-fade-in">
              <Outlet />
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
