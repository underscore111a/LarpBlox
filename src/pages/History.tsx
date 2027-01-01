import { useState } from "react";
import { PageHeader, Panel } from "@/components/ui/Card";
import { Badge, Button, EmptyState, Stat } from "@/components/ui/Controls";
import { useGameHistory } from "@/hooks/useRoblox";
import { isTauri } from "@/lib/tauri";
import { formatClock, formatDuration } from "@/lib/settings";

export function HistoryPage() {
  const { history, stats, loading, error, refresh, clear } = useGameHistory();
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const onClear = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 4000);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await clear();
      setConfirmClear(false);
      setNotice("History cleared.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const maxTop = Math.max(1, ...stats.topGames.map((g) => g.seconds));

  return (
    <div>
      <PageHeader
        title="History"
        description="Every Roblox session is detected from the local player log and stored in a local SQLite database. Playtime is saved the moment you leave an experience."
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={refresh} disabled={!isTauri}>
              Refresh
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={onClear}
              disabled={!isTauri || busy || history.length === 0}
            >
              {confirmClear ? "Confirm clear?" : "Clear history"}
            </Button>
          </>
        }
      />

      {notice ? (
        <div className="mb-4 border border-line-strong bg-bg-2 px-3 py-2 text-xs text-ink-dim">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 border border-bad/60 bg-bg-2 px-3 py-2 text-xs text-bad">{error}</div>
      ) : null}

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Total playtime" value={formatDuration(stats.totalSeconds)} hint="Across all tracked sessions" />
        <Stat label="Sessions" value={stats.sessionCount} hint="Recorded joins" />
        <Stat label="Experiences" value={stats.distinctGames} hint="Distinct games or places" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-1" eyebrow="Stats" title="Most played" bodyClassName="p-4">
          {stats.topGames.length === 0 ? (
            <EmptyState>No playtime tracked yet.</EmptyState>
          ) : (
            <div className="space-y-3">
              {stats.topGames.map((game, index) => (
                <div key={`${game.placeId ?? game.name}-${index}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-xs text-ink">{game.name}</p>
                    <span className="font-mono-ui shrink-0 text-[11px] tabular-nums text-ink-dim">
                      {formatDuration(game.seconds)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 w-full bg-bg-3">
                    <div
                      className="h-full bg-accent"
                      style={{ width: `${Math.max(3, (game.seconds / maxTop) * 100)}%` }}
                    />
                  </div>
                  <p className="mt-1 font-mono-ui text-[9px] uppercase tracking-[0.12em] text-ink-faint">
                    {game.sessions} session{game.sessions === 1 ? "" : "s"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-2"
          eyebrow="Log"
          title="Session history"
          subtitle={`${history.length} session${history.length === 1 ? "" : "s"} stored locally`}
          bodyClassName="p-0"
        >
          {loading && history.length === 0 ? (
            <p className="p-6 text-center text-xs text-ink-faint">Loading history…</p>
          ) : history.length === 0 ? (
            <div className="p-4">
              <EmptyState>
                Nothing here yet. Join an experience in Roblox while Larpblox is running and it will
                appear here with its name, creator, icon and duration.
              </EmptyState>
            </div>
          ) : (
            <div className="max-h-[560px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-bg-1">
                  <tr className="border-b border-line font-mono-ui text-[9px] uppercase tracking-[0.14em] text-ink-faint">
                    <th className="px-4 py-2 font-normal">Experience</th>
                    <th className="px-3 py-2 font-normal">Started</th>
                    <th className="px-3 py-2 text-right font-normal">Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry) => (
                    <tr key={entry.id} className="border-b border-line last:border-b-0">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                            {entry.iconUrl ? (
                              <img
                                src={entry.iconUrl}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <span className="font-mono-ui text-[9px] text-ink-faint">RB</span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 truncate font-medium text-ink">
                              <span className="truncate">
                                {entry.name ?? (entry.placeId ? `Place ${entry.placeId}` : "Roblox")}
                              </span>
                              {entry.ongoing ? <Badge tone="solid">LIVE</Badge> : null}
                            </p>
                            <p className="truncate text-[11px] text-ink-dim">
                              {entry.creator ?? "Unknown creator"}
                              {entry.placeId ? ` · place ${entry.placeId}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono-ui text-[11px] text-ink-dim">
                        {formatClock(entry.startedAt)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono-ui text-[11px] tabular-nums text-ink">
                        {formatDuration(entry.durationSecs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
