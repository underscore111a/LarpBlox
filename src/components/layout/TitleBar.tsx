import { useEffect, useState } from "react";
import type { Window as TauriWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { isTauri } from "@/lib/tauri";
import { useSettings } from "@/hooks/useSettings";

export function TitleBar({ pageTitle }: { pageTitle?: string }) {
  const { saving, savedAt, error } = useSettings();
  const [win, setWin] = useState<TauriWindow | null>(null);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauri) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        const w = getCurrentWindow();
        if (!alive) return;
        setWin(w);
        w.isMaximized().then((m) => alive && setMaximized(m)).catch(() => undefined);
        return w
          .onResized(() => {
            w.isMaximized().then((m) => alive && setMaximized(m)).catch(() => undefined);
          })
          .then((fn) => {
            if (alive) unlisten = fn;
            else fn();
          });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      unlisten?.();
    };
  }, []);

  const minimize = () => void win?.minimize().catch(() => undefined);
  const toggleMaximize = () => {
    if (!win) return;
    win
      .toggleMaximize()
      .then(() => win.isMaximized().then(setMaximized).catch(() => undefined))
      .catch(() => undefined);
  };
  const close = () => void win?.close().catch(() => undefined);

  return (
    <div
      data-tauri-drag-region
      onDoubleClick={toggleMaximize}
      className="relative flex h-8 shrink-0 select-none items-center justify-between border-b border-line bg-bg"
    >
      <div data-tauri-drag-region className="flex min-w-0 items-center gap-2.5 pl-3">
        <span className="flex h-4 w-4 items-center justify-center bg-ink font-mono-ui text-[10px] font-bold leading-none text-bg">
          L
        </span>
        <span className="font-mono-ui text-[10px] font-semibold uppercase tracking-[0.22em] text-ink">
          Larpblox
        </span>
        {pageTitle ? (
          <>
            <span className="text-ink-faint">/</span>
            <span className="truncate text-[11px] text-ink-dim">{pageTitle}</span>
          </>
        ) : null}
      </div>

      <div
        data-tauri-drag-region
        className="pointer-events-none absolute left-1/2 top-0 hidden max-w-[560px] -translate-x-1/2 items-center gap-2 sm:flex"
        style={{ height: "100%" }}
      >
        <span
          title={error ?? undefined}
          className="truncate font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint"
        >
          {error
            ? `SAVE ERROR · ${error}`
            : saving
              ? "SAVING…"
              : savedAt
                ? "SYNCED"
                : "READY"}
        </span>
      </div>

      <div className="flex h-full shrink-0 items-stretch">
        <button
          type="button"
          aria-label="Minimize"
          onClick={minimize}
          disabled={!win}
          className="flex w-11 items-center justify-center text-ink-dim transition-colors hover:bg-bg-3 hover:text-ink disabled:opacity-30"
        >
          <Minus size={14} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          aria-label={maximized ? "Restore" : "Maximize"}
          onClick={toggleMaximize}
          disabled={!win}
          className="flex w-11 items-center justify-center text-ink-dim transition-colors hover:bg-bg-3 hover:text-ink disabled:opacity-30"
        >
          <Square size={11} strokeWidth={1.6} />
        </button>
        <button
          type="button"
          aria-label="Close"
          onClick={close}
          disabled={!win}
          className="flex w-11 items-center justify-center text-ink-dim transition-colors hover:bg-bad hover:text-bg disabled:opacity-30"
        >
          <X size={15} strokeWidth={1.6} />
        </button>
      </div>
    </div>
  );
}
