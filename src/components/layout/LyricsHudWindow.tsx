import { useMemo } from "react";
import { Disc3, X } from "lucide-react";
import { SettingsProvider, useSettings } from "@/hooks/useSettings";
import { useMedia } from "@/hooks/useMedia";
import { useLyrics } from "@/hooks/useLyrics";
import { backend } from "@/lib/tauri";
import { hexToRgba } from "@/lib/settings";
import type { LyricLine } from "@/types";

function HudContent() {
  const { settings } = useSettings();
  const overlay = settings.overlay;
  const { activeSession } = useMedia();
  const { lyrics, loading, error, currentIndex, timedLines, positionMs } = useLyrics(
    activeSession,
    { smooth: true }
  );

  const plainLines = useMemo(
    () => lyrics.lines.filter((l) => l.text.trim().length > 0).slice(0, 4),
    [lyrics.lines]
  );

  const fontSize = overlay.fontSize;
  const lineHeight = Math.round(fontSize * 1.55);
  const showLyrics = lyrics.found && lyrics.syncType !== "none" && lyrics.lines.length > 0;
  const isTimed = showLyrics && lyrics.syncType !== "plain" && timedLines.length > 0;
  const displayIndex = isTimed
    ? Math.min(Math.max(0, currentIndex), timedLines.length - 1)
    : 0;
  const currentLine = timedLines[displayIndex] ?? null;
  const playbackPos = positionMs ?? 0;

  const progressPct = useMemo(() => {
    const pos = positionMs;
    const dur = activeSession?.durationMs;
    if (pos == null || dur == null || dur <= 0) return 0;
    return Math.min(100, Math.max(0, (pos / dur) * 100));
  }, [positionMs, activeSession?.durationMs]);

  function renderWordLine(line: LyricLine, key: number, isCurrent: boolean) {
    const words = line.words && line.words.length > 0 ? line.words : null;
    if (words && isCurrent) {
      return (
        <div
          key={key}
          className="flex items-center whitespace-pre font-semibold leading-none"
          style={{ height: `${lineHeight}px`, fontSize: `${fontSize}px` }}
        >
          <span className="truncate">
            {words.map((word, wi) => {
              const active = word.startMs <= playbackPos;
              return (
                <span
                  key={wi}
                  style={{
                    color: active ? overlay.highlightColor : hexToRgba(overlay.textColor, 0.45),
                  }}
                >
                  {word.text}
                </span>
              );
            })}
          </span>
        </div>
      );
    }
    return (
      <div
        key={key}
        className={`flex items-center whitespace-nowrap leading-none ${
          isCurrent ? "font-semibold" : "font-medium"
        }`}
        style={{
          height: `${lineHeight}px`,
          fontSize: isCurrent ? `${fontSize}px` : `${Math.max(11, fontSize - 2)}px`,
          color: isCurrent ? overlay.highlightColor : overlay.textColor,
          opacity: isCurrent ? 1 : 0.32,
        }}
      >
        <span className="truncate">{line.text || "·"}</span>
      </div>
    );
  }

  return (
    <div
      className="flex h-screen w-screen select-none overflow-hidden p-[6px]"
      style={{ background: "transparent" }}
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden border"
        style={{
          backgroundColor: hexToRgba(overlay.backgroundColor, overlay.opacity),
          borderColor: hexToRgba(overlay.textColor, 0.2),
          color: overlay.textColor,
          borderRadius: "2px",
        }}
      >
        {/* Header — drag handle + track metadata */}
        <div
          data-tauri-drag-region
          className="flex shrink-0 items-center gap-2.5 px-3.5 pb-2 pt-2.5"
        >
          {overlay.showAlbumArt ? (
            <div
              data-tauri-drag-region
              className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden border"
              style={{ borderColor: hexToRgba(overlay.textColor, 0.22) }}
            >
              {activeSession?.artwork ? (
                <img
                  src={activeSession.artwork}
                  alt=""
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Disc3 size={14} style={{ color: overlay.textColor, opacity: 0.5 }} />
              )}
            </div>
          ) : null}

          <div data-tauri-drag-region className="min-w-0 flex-1">
            <p
              data-tauri-drag-region
              className="truncate text-[12px] font-semibold leading-tight"
              style={{ color: overlay.textColor }}
            >
              {activeSession?.title ?? "Larpblox Lyrics HUD"}
            </p>
            <p
              data-tauri-drag-region
              className="mt-0.5 truncate font-mono-ui text-[10px] uppercase tracking-[0.08em]"
              style={{ color: overlay.textColor, opacity: 0.55 }}
            >
              {activeSession?.artist
                ? `${activeSession.artist}${activeSession.album ? ` — ${activeSession.album}` : ""}`
                : "Waiting for a media session"}
            </p>
          </div>

          {lyrics.found ? (
            <span
              data-tauri-drag-region
              className="hidden shrink-0 border px-1.5 py-0.5 font-mono-ui text-[8px] uppercase tracking-[0.16em] sm:inline-block"
              style={{
                color: overlay.textColor,
                opacity: 0.6,
                borderColor: hexToRgba(overlay.textColor, 0.24),
              }}
            >
              {lyrics.syncType === "word" ? "WORD SYNC" : lyrics.syncType === "line" ? "LINE SYNC" : "PLAIN"}
            </span>
          ) : null}

          <button
            type="button"
            aria-label="Hide Lyrics HUD"
            onClick={() => void backend.hideLyricsHud()}
            className="flex h-6 w-6 shrink-0 items-center justify-center border transition-colors"
            style={{
              color: overlay.textColor,
              opacity: 0.6,
              borderColor: hexToRgba(overlay.textColor, 0.2),
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.opacity = "1";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = "0.6";
            }}
          >
            <X size={12} />
          </button>
        </div>

        {/* Lyrics body */}
        <div
          data-tauri-drag-region
          className="min-h-0 flex-1 overflow-hidden px-4"
          style={{ fontSize: `${fontSize}px` }}
        >
          {!activeSession?.title ? (
            <p className="pt-1 text-xs opacity-50" style={{ color: overlay.textColor }}>
              Play music in any app and its synced lyrics will appear here.
            </p>
          ) : loading ? (
            <p
              className="pt-1 font-mono-ui text-[11px] uppercase tracking-[0.12em]"
              style={{ color: overlay.textColor, opacity: 0.5 }}
            >
              Searching LRCLIB…
            </p>
          ) : !showLyrics ? (
            <p className="pt-1 text-xs opacity-55" style={{ color: overlay.textColor }}>
              {lyrics.message ?? error ?? "No lyrics found for this track."}
            </p>
          ) : isTimed ? (
            overlay.compactMode ? (
              <div style={{ height: `${lineHeight}px` }}>
                {currentLine ? renderWordLine(currentLine, displayIndex, true) : null}
              </div>
            ) : (
              <div
                data-tauri-drag-region
                className="overflow-hidden"
                style={{ height: `${lineHeight * 3}px` }}
              >
                <div
                  data-tauri-drag-region
                  className="transition-transform duration-300 ease-out"
                  style={{
                    transform: `translateY(-${displayIndex * lineHeight}px)`,
                    paddingTop: `${lineHeight}px`,
                  }}
                >
                  {timedLines.map((line, i) => renderWordLine(line, i, i === displayIndex))}
                </div>
              </div>
            )
          ) : (
            <div className="space-y-1 pt-0.5">
              {plainLines.map((line, i) => (
                <p
                  key={i}
                  className="truncate font-medium leading-snug"
                  style={{
                    color: i === 0 ? overlay.highlightColor : overlay.textColor,
                    fontSize: `${Math.max(11, fontSize - 3)}px`,
                    opacity: i === 0 ? 1 : 0.4,
                  }}
                >
                  {line.text}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Progress bar */}
        <div
          className="h-[2px] w-full shrink-0"
          style={{ backgroundColor: hexToRgba(overlay.textColor, 0.12) }}
        >
          <div
            className="h-full transition-[width] duration-150 ease-linear"
            style={{
              width: `${progressPct}%`,
              backgroundColor: overlay.highlightColor,
              opacity: 0.85,
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function LyricsHudWindow() {
  return (
    <SettingsProvider>
      <HudContent />
    </SettingsProvider>
  );
}
