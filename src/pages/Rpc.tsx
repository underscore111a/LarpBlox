import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Notice,
  SettingRow,
  StatusDot,
  Toggle,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { useRpcStatus } from "@/hooks/useRoblox";
import { DEFAULT_RPC_CLIENT_ID } from "@/lib/settings";
import { isTauri } from "@/lib/tauri";

export function RpcPage() {
  const { settings, update } = useSettings();
  const status = useRpcStatus();
  const rpc = settings.rpc;

  const updateRpc = (patch: Partial<typeof rpc>) => {
    update((prev) => ({ ...prev, rpc: { ...prev.rpc, ...patch } }));
  };

  const activity = status.activity;
  const startedAt = activity?.timestamps?.start;
  const largeImage = activity?.assets?.large_image;
  const isUrlImage = typeof largeImage === "string" && largeImage.startsWith("http");

  return (
    <div>
      <PageHeader
        title="Discord Rich Presence"
        description="Shows what you are playing on Roblox in Discord, live from the Roblox player log. Uses Discord's local IPC pipe directly — Discord must be running on this PC."
        actions={
          <Button
            variant={rpc.enabled ? "secondary" : "primary"}
            onClick={() => updateRpc({ enabled: !rpc.enabled })}
          >
            {rpc.enabled ? "Disable RPC" : "Enable RPC"}
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel eyebrow="Configuration" title="Presence settings">
            <SettingRow
              title="Enable Rich Presence"
              description="Connects to Discord if it is running. Reconnects automatically if Discord restarts."
              control={
                <Toggle
                  label="Enable Rich Presence"
                  checked={rpc.enabled}
                  onChange={(value) => updateRpc({ enabled: value })}
                />
              }
            />
            <SettingRow
              title="Show game name"
              description="Off: always shows 'Playing Roblox' instead of the experience name. On: shows the game name (e.g. Adopt Me)."
              control={
                <Toggle
                  label="Show game name"
                  checked={rpc.showGameName}
                  onChange={(value) => updateRpc({ showGameName: value })}
                />
              }
            />
            <SettingRow
              title="Show elapsed time"
              description="Starts a live timer on your Discord status from the moment the session joined."
              control={
                <Toggle
                  label="Show elapsed time"
                  checked={rpc.showElapsed}
                  onChange={(value) => updateRpc({ showElapsed: value })}
                />
              }
            />
            <SettingRow
              title="Show buttons"
              description="Adds a 'View on Roblox' button linking to the experience page."
              control={
                <Toggle
                  label="Show buttons"
                  checked={rpc.showButtons}
                  onChange={(value) => updateRpc({ showButtons: value })}
                />
              }
            />
            <SettingRow
              title="Show game icon"
              description="Uses the experience's icon as the large image, with the Roblox badge as the small image."
              control={
                <Toggle
                  label="Show game icon"
                  checked={rpc.showIcon}
                  onChange={(value) => updateRpc({ showIcon: value })}
                />
              }
            />
            <SettingRow
              title="Show while browsing"
              description="When Roblox is open but you're not in an experience, shows 'Roblox · In the app'."
              control={
                <Toggle
                  label="Show while browsing"
                  checked={rpc.showWhenBrowsing}
                  onChange={(value) => updateRpc({ showWhenBrowsing: value })}
                />
              }
            />
            <SettingRow
              title="Show Roblox Studio activity"
              description="When Studio is open (and no Player session is active), shows 'Roblox Studio — Building & scripting'."
              control={
                <Toggle
                  label="Show Roblox Studio activity"
                  checked={rpc.showStudio}
                  onChange={(value) => updateRpc({ showStudio: value })}
                />
              }
            />
            <SettingRow
              title="Discord application ID"
              description="Default is Bloxstrap's application ID, which Discord displays as 'Roblox'. You can use any Discord application you own."
              control={
                <div className="flex items-center gap-2">
                  <Input
                    label="Discord application ID"
                    value={rpc.clientId}
                    onChange={(value) => updateRpc({ clientId: value })}
                    placeholder={DEFAULT_RPC_CLIENT_ID}
                    className="w-52"
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => updateRpc({ clientId: DEFAULT_RPC_CLIENT_ID })}
                  >
                    Reset
                  </Button>
                </div>
              }
            />
          </Panel>

          <Panel eyebrow="Protocol" title="How it works">
            <ul className="space-y-2 text-xs leading-relaxed text-ink-dim">
              <li>
                <span className="text-ink">Game detection</span> — Larpblox tails the newest
                Roblox player log, parses the join, universe and disconnect lines, then resolves the
                name, creator and icon from Roblox's public APIs. No injection into Roblox.
              </li>
              <li>
                <span className="text-ink">Discord transport</span> — speaks the Discord IPC
                protocol over <span className="font-mono-ui">\\.\pipe\discord-ipc-0…9</span>: JSON
                handshake v1, then SET_ACTIVITY frames with the activity document.
              </li>
              <li>
                <span className="text-ink">Custom presence</span> — lines printed by games with the{" "}
                <span className="font-mono-ui">[BloxstrapRPC]</span> SetRichPresence command are
                honoured and override the default details/state until you leave.
              </li>
            </ul>
            <Notice className="mt-4">
              Discord only accepts rich presence from running desktop clients. Keep Discord open on
              this machine; Larpblox retries the pipe every few seconds.
            </Notice>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel eyebrow="Connection" title="Live status">
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">RPC enabled</span>
                <Badge tone={rpc.enabled ? "ok" : "neutral"}>{rpc.enabled ? "ON" : "OFF"}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Discord pipe</span>
                <span className="flex items-center gap-2">
                  <StatusDot on={status.connected} pulse={status.connected} />
                  <Badge tone={status.connected ? "ok" : "neutral"}>
                    {status.connected ? "CONNECTED" : rpc.enabled ? "WAITING" : "OFF"}
                  </Badge>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Active client</span>
                <span className="font-mono-ui truncate text-[10px] text-ink">
                  {status.connected ? rpc.clientId || "—" : "—"}
                </span>
              </div>
              {status.error ? (
                <p className="border-l-2 border-warn bg-bg-2 px-3 py-2 text-[11px] text-ink-dim">
                  {status.error}
                </p>
              ) : null}
              {!isTauri ? (
                <p className="text-[11px] text-ink-faint">Preview mode — IPC is disabled.</p>
              ) : null}
            </div>
          </Panel>

          <Panel eyebrow="Preview" title="Discord activity">
            {activity ? (
              <div className="border border-line bg-bg p-3.5">
                <p className="font-mono-ui text-[9px] uppercase tracking-[0.22em] text-ink-faint">
                  Playing a game
                </p>
                <div className="mt-3 flex gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                    {isUrlImage ? (
                      <img
                        src={largeImage}
                        alt=""
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <span className="font-mono-ui text-xs uppercase tracking-[0.2em] text-ink-faint">
                        RBLX
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {activity.details ?? "Roblox"}
                    </p>
                    {activity.state ? (
                      <p className="truncate text-xs text-ink-dim">{activity.state}</p>
                    ) : null}
                    {startedAt ? (
                      <p className="mt-1 font-mono-ui text-[10px] text-ink-faint">
                        Elapsed{" "}
                        {Math.max(
                          0,
                          Math.floor(Date.now() / 1000) - startedAt
                        ) >= 60
                          ? `${Math.floor((Math.floor(Date.now() / 1000) - startedAt) / 60)}m`
                          : `${Math.max(0, Math.floor(Date.now() / 1000) - startedAt)}s`}
                      </p>
                    ) : null}
                    {activity.buttons && activity.buttons.length > 0 ? (
                      <p className="mt-2 inline-block border border-line-strong px-2 py-1 text-[10px] text-ink">
                        {activity.buttons[0].label}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState>
                {rpc.enabled
                  ? status.connected
                    ? "Connected. Start Roblox or join an experience and the presence appears here."
                    : "Waiting for Discord. Open Discord on this PC to connect."
                  : "Rich Presence is disabled."}
              </EmptyState>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
