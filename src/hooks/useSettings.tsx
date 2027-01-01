import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { backend, isTauri } from "@/lib/tauri";
import {
  contrastFor,
  DEFAULT_SETTINGS,
  hexToRgbTriplet,
  mergeSettings,
  resolveTheme,
  THEME_VAR_NAMES,
} from "@/lib/settings";
import type { AppSettings, ShortcutStatuses, ThemeVar } from "@/types";

interface SettingsContextValue {
  settings: AppSettings;
  loading: boolean;
  error: string | null;
  savedAt: number | null;
  saving: boolean;
  shortcutStatus: ShortcutStatuses | null;
  update: (updater: (prev: AppSettings) => AppSettings) => void;
  updateAndSave: (updater: (prev: AppSettings) => AppSettings) => Promise<AppSettings>;
  saveNow: () => Promise<void>;
  reload: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

const messageFrom = (e: unknown, fallback: string): string => {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === "string" && e.trim()) return e.trim();
  return fallback;
};

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [shortcutStatus, setShortcutStatus] = useState<ShortcutStatuses | null>(null);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const reload = useCallback(async () => {
    const raw = await backend.loadSettings();
    const merged = mergeSettings(DEFAULT_SETTINGS, raw);
    setSettings(merged);
    setError(null);
  }, []);

  useEffect(() => {
    let alive = true;
    backend
      .loadSettings()
      .then((raw) => {
        if (!alive) return;
        const rawObj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
        const merged = mergeSettings(DEFAULT_SETTINGS, raw);
        setSettings(merged);
        // First run or upgrade from an older schema: persist the merged defaults so the
        // backend applies FastFlags, HUD visibility, RPC and shortcut registration.
        const hasSchema =
          "fastFlags" in rawObj &&
          "hud" in rawObj &&
          "rpc" in rawObj &&
          "launch" in rawObj &&
          "accounts" in rawObj;
        if (!hasSchema) {
          backend.saveSettings(merged).catch(() => undefined);
        }
      })
      .catch((e) => {
        if (alive) setError(messageFrom(e, "Failed to load settings"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Backend-originated changes (tray/shortcut toggles, HUD close buttons, other windows).
  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    let unlistenChanged: (() => void) | undefined;
    let unlistenShortcut: (() => void) | undefined;
    import("@tauri-apps/api/event")
      .then(({ listen }) =>
        Promise.all([
          listen("settings://changed", () => {
            if (!alive || dirtyRef.current) return;
            backend
              .loadSettings()
              .then((raw) => {
                if (alive && !dirtyRef.current) {
                  setSettings(mergeSettings(DEFAULT_SETTINGS, raw));
                }
              })
              .catch(() => undefined);
          }),
          listen<ShortcutStatuses>("shortcut://status", (event) => {
            if (alive) setShortcutStatus(event.payload);
          }),
        ])
      )
      .then(([fn1, fn2]) => {
        if (!alive) {
          fn1();
          fn2();
        } else {
          unlistenChanged = fn1;
          unlistenShortcut = fn2;
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      unlistenChanged?.();
      unlistenShortcut?.();
    };
  }, []);

  // Apply theme variables, font, scale and color scheme.
  useEffect(() => {
    const root = document.documentElement;
    const theme = resolveTheme(settings.appearance.theme);
    const colors = theme.colors;

    (Object.keys(THEME_VAR_NAMES) as ThemeVar[]).forEach((key) => {
      root.style.setProperty(THEME_VAR_NAMES[key], colors[key]);
    });

    if (settings.appearance.useCustomAccent) {
      const triplet = hexToRgbTriplet(settings.appearance.customAccent);
      root.style.setProperty("--accent", triplet);
      root.style.setProperty("--accent-fg", contrastFor(triplet));
    }

    root.style.colorScheme = theme.mode;
    root.style.fontSize = `${Math.round(16 * settings.appearance.uiScale)}px`;

    const customFont = settings.appearance.customFont.trim();
    const family = customFont
      ? customFont.includes(",") || customFont.includes("'") || customFont.includes('"')
        ? customFont
        : `'${customFont}', Inter, 'Segoe UI', system-ui, sans-serif`
      : settings.appearance.fontFamily === "Segoe UI"
        ? "'Segoe UI', system-ui, sans-serif"
        : settings.appearance.fontFamily === "Mono"
          ? "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace"
          : "Inter, 'Segoe UI', system-ui, sans-serif";
    document.body.style.fontFamily = family;
  }, [settings.appearance]);

  // Debounced persistence.
  useEffect(() => {
    if (loading || !dirty) return;
    dirtyRef.current = true;
    setSaving(true);
    const snapshot = settings;
    const timer = window.setTimeout(() => {
      backend
        .saveSettings(snapshot)
        .then(() => {
          setSavedAt(Date.now());
          setError(null);
          if (settingsRef.current === snapshot) {
            setDirty(false);
            dirtyRef.current = false;
            setSaving(false);
          }
        })
        .catch((e) => {
          if (settingsRef.current === snapshot) {
            dirtyRef.current = false;
            setSaving(false);
          }
          setError(messageFrom(e, "Failed to save settings"));
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [settings, loading, dirty]);

  const update = useCallback((updater: (prev: AppSettings) => AppSettings) => {
    dirtyRef.current = true;
    setDirty(true);
    setSettings((prev) => updater(prev));
  }, []);

  const saveNow = useCallback(async () => {
    const snapshot = settingsRef.current;
    try {
      await backend.saveSettings(snapshot);
      setSavedAt(Date.now());
      setError(null);
      if (settingsRef.current === snapshot) {
        setDirty(false);
        dirtyRef.current = false;
        setSaving(false);
      }
    } catch (e) {
      setError(messageFrom(e, "Failed to save settings"));
      throw e;
    }
  }, []);

  // Applies an updater and immediately persists the resulting settings, so side effects
  // such as FastFlag syncing run with the new values without waiting for the debounce.
  const updateAndSave = useCallback(
    async (updater: (prev: AppSettings) => AppSettings) => {
      const next = updater(settingsRef.current);
      settingsRef.current = next;
      dirtyRef.current = false;
      setDirty(false);
      setSaving(true);
      setSettings(next);
      try {
        await backend.saveSettings(next);
        setSavedAt(Date.now());
        setError(null);
        if (settingsRef.current === next) setSaving(false);
      } catch (e) {
        if (settingsRef.current === next) setSaving(false);
        setError(messageFrom(e, "Failed to save settings"));
        throw e;
      }
      return next;
    },
    []
  );

  const value = useMemo(
    () => ({
      settings,
      loading,
      error,
      savedAt,
      saving,
      shortcutStatus,
      update,
      updateAndSave,
      saveNow,
      reload,
    }),
    [settings, loading, error, savedAt, saving, shortcutStatus, update, updateAndSave, saveNow, reload]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}
