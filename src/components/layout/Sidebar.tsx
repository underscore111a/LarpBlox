import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Crosshair,
  Gauge,
  History,
  Home,
  Info,
  Mic2,
  Music,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Paintbrush,
  Play,
  Radio,
  Rocket,
  Settings,
  SlidersHorizontal,
  Users,
  Wrench,
  Zap,
} from "lucide-react";
import { useSettings } from "@/hooks/useSettings";
import { useProcessStatus } from "@/hooks/useRoblox";
import { backend } from "@/lib/tauri";

const NAV_GROUPS: {
  label: string;
  items: { to: string; label: string; icon: typeof Home; end?: boolean }[];
}[] = [
  {
    label: "Play",
    items: [
      { to: "/", label: "Launcher", icon: Rocket, end: true },
      { to: "/home", label: "Dashboard", icon: Home },
      { to: "/launch", label: "Launch", icon: Play },
      { to: "/optimize", label: "Optimization", icon: Zap },
      { to: "/fastflags", label: "FastFlags", icon: SlidersHorizontal },
      { to: "/history", label: "History", icon: History },
    ],
  },
  {
    label: "Overlay",
    items: [
      { to: "/fps", label: "HUD", icon: Gauge },
      { to: "/crosshair", label: "Crosshair", icon: Crosshair },
      { to: "/lyrics", label: "Lyrics HUD", icon: Mic2 },
      { to: "/music", label: "Music", icon: Music },
    ],
  },
  {
    label: "Accounts",
    items: [{ to: "/accounts", label: "Accounts & Games", icon: Users }],
  },
  {
    label: "Discord",
    items: [{ to: "/rpc", label: "Rich Presence", icon: Radio }],
  },
  {
    label: "Client",
    items: [
      { to: "/customize", label: "Customize & Mods", icon: Paintbrush },
      { to: "/themes", label: "Themes", icon: Palette },
      { to: "/troubleshoot", label: "Troubleshooting", icon: Wrench },
      { to: "/settings", label: "Settings", icon: Settings },
      { to: "/about", label: "About", icon: Info },
    ],
  },
];

export function Sidebar() {
  const { settings, update } = useSettings();
  const process = useProcessStatus();
  const collapsed = settings.appearance.sidebarCollapsed;
  const [version, setVersion] = useState("");

  useEffect(() => {
    backend
      .getAppVersion()
      .then(setVersion)
      .catch(() => undefined);
  }, []);

  return (
    <aside
      className={`flex h-full shrink-0 flex-col border-r border-line bg-bg transition-[width] duration-150 ease-out ${
        collapsed ? "w-[52px]" : "w-[204px]"
      }`}
    >
      <nav className="flex-1 overflow-y-auto py-3">
        {NAV_GROUPS.map((group, gi) => (
          <div key={group.label} className={gi > 0 ? "mt-4" : ""}>
            {!collapsed ? (
              <p className="px-4 pb-1.5 font-mono-ui text-[9px] uppercase tracking-[0.22em] text-ink-faint">
                {group.label}
              </p>
            ) : gi > 0 ? (
              <div className="mx-auto mb-2 h-px w-5 bg-line" />
            ) : null}
            <div className="flex flex-col">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  title={collapsed ? label : undefined}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 border-l-2 py-2 text-[12.5px] transition-colors duration-100 ${
                      collapsed ? "justify-center px-0" : "px-4"
                    } ${
                      isActive
                        ? "border-accent bg-bg-2 font-medium text-ink"
                        : "border-transparent text-ink-dim hover:bg-bg-1 hover:text-ink"
                    }`
                  }
                >
                  <Icon size={15} strokeWidth={1.6} className="shrink-0" />
                  {!collapsed ? <span className="truncate">{label}</span> : null}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-2">
        {!collapsed ? (
          <div className="mb-2 flex items-center justify-between px-2 pt-1">
            <span className="flex items-center gap-1.5 font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-faint">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  process.robloxRunning ? "bg-ok" : "bg-ink-faint"
                }`}
              />
              {process.robloxRunning ? "Roblox running" : "Roblox idle"}
            </span>
            <span className="font-mono-ui text-[9px] text-ink-faint">{version || "0.3.0"}</span>
          </div>
        ) : null}
        <button
          type="button"
          onClick={() =>
            update((prev) => ({
              ...prev,
              appearance: { ...prev.appearance, sidebarCollapsed: !prev.appearance.sidebarCollapsed },
            }))
          }
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`flex w-full items-center gap-2 border border-line px-2.5 py-1.5 text-[11px] text-ink-dim transition-colors hover:border-line-strong hover:text-ink ${
            collapsed ? "justify-center" : ""
          }`}
        >
          {collapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
          {!collapsed ? <span>Collapse</span> : null}
        </button>
      </div>
    </aside>
  );
}
