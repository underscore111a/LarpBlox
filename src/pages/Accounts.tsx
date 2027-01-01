import { useState } from "react";
import {
  Check,
  Gamepad2,
  Play,
  Plus,
  Star,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Notice,
  SettingRow,
} from "@/components/ui/Controls";
import { useSettings } from "@/hooks/useSettings";
import { backend, isTauri } from "@/lib/tauri";
import type { FriendInfo, GameShortcut, SavedAccount } from "@/types";

function newId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export function AccountsPage() {
  const { settings, update } = useSettings();
  const accounts = settings.accounts.accounts;
  const shortcuts = settings.accounts.shortcuts;
  const active = accounts.find((a) => a.id === settings.accounts.activeId) ?? null;

  const [cookie, setCookie] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [friends, setFriends] = useState<FriendInfo[] | null>(null);
  const [friendsFor, setFriendsFor] = useState<number | null>(null);
  const [placeInput, setPlaceInput] = useState("");
  const [launchPlace, setLaunchPlace] = useState("");
  const [shortcutInput, setShortcutInput] = useState("");

  const updateAccounts = (mutator: (prev: AppSettingsAccounts) => AppSettingsAccounts) =>
    update((prev) => ({ ...prev, accounts: mutator(prev.accounts) }));

  const report = (text: string, error = false) => setNotice({ text, error });

  const addAccount = async () => {
    if (!cookie.trim()) {
      report("Paste your .ROBLOSECURITY cookie first.", true);
      return;
    }
    setAdding(true);
    report("");
    try {
      const info = await backend.validateRobloxAccount(cookie);
      if (accounts.some((a) => a.userId === info.userId)) {
        updateAccounts((prev) => ({
          ...prev,
          accounts: prev.accounts.map((a) =>
            a.userId === info.userId ? { ...a, cookie: cookie.trim() } : a
          ),
        }));
        report(`Cookie refreshed for @${info.name}.`);
      } else {
        const account: SavedAccount = {
          id: newId("acct"),
          userId: info.userId,
          username: info.name,
          displayName: info.displayName,
          avatarUrl: info.avatarUrl,
          cookie: cookie.trim(),
          addedAt: Date.now(),
        };
        updateAccounts((prev) => ({
          ...prev,
          activeId: prev.activeId ?? account.id,
          accounts: [...prev.accounts, account],
        }));
        report(`Added @${info.name} (${info.displayName}).`);
      }
      setCookie("");
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setAdding(false);
    }
  };

  const removeAccount = (account: SavedAccount) => {
    updateAccounts((prev) => {
      const next = prev.accounts.filter((a) => a.id !== account.id);
      return {
        ...prev,
        accounts: next,
        activeId: prev.activeId === account.id ? (next[0]?.id ?? null) : prev.activeId,
      };
    });
    if (friendsFor === account.userId) {
      setFriends(null);
      setFriendsFor(null);
    }
    report(`Removed @${account.username}.`);
  };

  const setActive = (account: SavedAccount) => {
    updateAccounts((prev) => ({ ...prev, activeId: account.id }));
    report(`@${account.username} is now the active account for launches.`);
  };

  const loadFriends = async (account: SavedAccount) => {
    setBusy(`friends-${account.id}`);
    report("");
    try {
      const list = await backend.fetchRobloxFriends(account.userId, account.cookie);
      setFriends(list);
      setFriendsFor(account.userId);
      report(`Loaded ${list.length} friend(s) for @${account.username}.`);
    } catch (e) {
      setFriends(null);
      setFriendsFor(null);
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const launchAs = async (account: SavedAccount, placeId: string) => {
    if (!isTauri) {
      report("Launching is available in the desktop app.", true);
      return;
    }
    setBusy(`launch-${account.id}`);
    report("");
    try {
      const cleanPlace = placeId.trim() || null;
      const message = await backend.launchRobloxAs(account.cookie, cleanPlace);
      report(`${message} New FastFlags load on start.`);
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const addShortcut = async () => {
    if (!shortcutInput.trim()) {
      report("Paste a Roblox game link or place ID.", true);
      return;
    }
    setBusy("shortcut");
    report("");
    try {
      const info = await backend.fetchPlaceInfo(shortcutInput);
      if (shortcuts.some((s) => s.placeId === info.placeId)) {
        report(`${info.name} is already in your shortcuts.`, true);
        return;
      }
      const shortcut: GameShortcut = {
        id: newId("game"),
        placeId: info.placeId,
        universeId: info.universeId,
        name: info.name,
        iconUrl: info.iconUrl,
      };
      updateAccounts((prev) => ({ ...prev, shortcuts: [...prev.shortcuts, shortcut] }));
      setShortcutInput("");
      report(`Added shortcut: ${info.name}.`);
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  const removeShortcut = (shortcut: GameShortcut) => {
    updateAccounts((prev) => ({
      ...prev,
      shortcuts: prev.shortcuts.filter((s) => s.id !== shortcut.id),
    }));
  };

  const playShortcut = async (shortcut: GameShortcut) => {
    setBusy(`game-${shortcut.id}`);
    report("");
    try {
      if (active) {
        const message = await backend.launchRobloxAs(active.cookie, shortcut.placeId);
        report(`${message} Joined ${shortcut.name} as @${active.username}.`);
      } else {
        const message = await backend.launchRoblox({ placeId: shortcut.placeId });
        report(`${message} Join ${shortcut.name} loads on start.`);
      }
    } catch (e) {
      report(e instanceof Error ? e.message : String(e), true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Accounts"
        description="Built-in account manager, quick switching and launch-as-account, friends list, and one-click game shortcuts. Cookies stay in your local Larpblox database on this PC only."
      />

      {notice && notice.text ? (
        <div
          className={`mb-4 border px-3 py-2 text-xs ${
            notice.error ? "border-bad/60 bg-bg-2 text-bad" : "border-line-strong bg-bg-2 text-ink"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Panel
            eyebrow="Account manager"
            title="Saved accounts"
            subtitle="Set an active account to launch Roblox signed in as that account using a Roblox auth ticket. Roblox's own saved login is never modified."
          >
            {accounts.length === 0 ? (
              <EmptyState>
                No accounts saved yet. Paste a .ROBLOSECURITY cookie on the right to add one.
              </EmptyState>
            ) : (
              <div className="space-y-2.5">
                {accounts.map((account) => {
                  const isActive = account.id === settings.accounts.activeId;
                  return (
                    <div
                      key={account.id}
                      className={`flex flex-wrap items-center gap-3 border p-3 ${
                        isActive ? "border-accent bg-bg-2" : "border-line bg-bg"
                      }`}
                    >
                      <img
                        src={account.avatarUrl}
                        alt=""
                        className="h-11 w-11 shrink-0 border border-line bg-bg-2 object-cover"
                        onError={(e) => {
                          e.currentTarget.style.visibility = "hidden";
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-ink">
                            {account.displayName}
                          </span>
                          <span className="font-mono-ui text-[11px] text-ink-dim">
                            @{account.username}
                          </span>
                          {isActive ? <Badge tone="ok">ACTIVE</Badge> : null}
                        </div>
                        <p className="mt-0.5 font-mono-ui text-[10px] text-ink-faint">
                          User ID {account.userId}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isActive ? (
                          <Button size="sm" onClick={() => setActive(account)}>
                            <Star size={12} /> Set active
                          </Button>
                        ) : (
                          <Badge tone="solid">
                            <Check size={11} /> Using for launches
                          </Badge>
                        )}
                        <Button
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => loadFriends(account)}
                        >
                          <Users size={12} /> Friends
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => launchAs(account, launchPlace)}
                        >
                          <Play size={12} /> Launch as
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeAccount(account)}
                        >
                          <Trash2 size={12} /> Remove
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {active ? (
              <div className="mt-4 border-t border-line pt-3">
                <p className="mb-2 font-mono-ui text-[9px] uppercase tracking-[0.2em] text-ink-faint">
                  Launch as @{active.username}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    label="Place ID or URL for launch-as"
                    value={launchPlace}
                    onChange={setLaunchPlace}
                    placeholder="Place ID or game URL (optional — opens Roblox home)"
                    className="min-w-[260px] flex-1"
                  />
                  <Button
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => launchAs(active, launchPlace)}
                  >
                    <Play size={13} /> Launch as {active.displayName}
                  </Button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-dim">
                  Larpblox requests a fresh Roblox authentication ticket for this account and
                  launches Roblox with it. Leave the place empty to open Roblox without joining an
                  experience.
                </p>
              </div>
            ) : null}
          </Panel>

          <Panel
            eyebrow="Game shortcuts"
            title="One-click games"
            subtitle="Save experiences and launch them instantly. If an active account is set, shortcuts launch signed in as that account."
          >
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Input
                label="Add game shortcut"
                value={shortcutInput}
                onChange={setShortcutInput}
                placeholder="Paste a game URL or place ID"
                className="min-w-[260px] flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter") addShortcut();
                }}
              />
              <Button variant="primary" onClick={addShortcut} disabled={busy !== null}>
                <Plus size={13} /> {busy === "shortcut" ? "Looking up…" : "Add shortcut"}
              </Button>
            </div>

            {shortcuts.length === 0 ? (
              <EmptyState>
                No shortcuts yet. Paste any game URL (for example https://www.roblox.com/games/…)
                and press Add shortcut.
              </EmptyState>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {shortcuts.map((shortcut) => (
                  <div
                    key={shortcut.id}
                    className="flex items-center gap-3 border border-line bg-bg p-2.5"
                  >
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border border-line bg-bg-2">
                      {shortcut.iconUrl ? (
                        <img
                          src={shortcut.iconUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <Gamepad2 size={18} className="text-ink-faint" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-ink">{shortcut.name}</p>
                      <p className="font-mono-ui text-[10px] text-ink-faint">
                        Place {shortcut.placeId}
                      </p>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy !== null}
                          onClick={() => playShortcut(shortcut)}
                        >
                          <Play size={11} />
                          {busy === `game-${shortcut.id}`
                            ? "Launching…"
                            : active
                              ? `Play as @${active.username}`
                              : "Play"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeShortcut(shortcut)}
                        >
                          <Trash2 size={12} />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel eyebrow="Add account" title="Account cookie">
            <p className="text-[11px] leading-relaxed text-ink-dim">
              Get the <span className="font-mono-ui text-ink">.ROBLOSECURITY</span> cookie from a
              browser session where you are logged into the account, then paste it here. Larpblox
              validates it with Roblox and stores it only in the local database.
            </p>
            <div className="mt-3 space-y-2">
              <Input
                label=".ROBLOSECURITY cookie"
                type="password"
                value={cookie}
                onChange={setCookie}
                placeholder="_|WARNING:-DO-NOT-SHARE-THIS..."
              />
              <Button
                variant="primary"
                className="w-full"
                onClick={addAccount}
                disabled={adding}
              >
                <UserPlus size={13} /> {adding ? "Checking with Roblox…" : "Check & add account"}
              </Button>
              <p className="text-[10px] leading-relaxed text-ink-faint">
                Never share this cookie with anyone — it is a full login token for the account.
                Removing an account deletes it from Larpblox.
              </p>
            </div>
          </Panel>

          <Panel eyebrow="Friends" title="Friends list">
            {friends === null ? (
              <p className="text-xs leading-relaxed text-ink-dim">
                Select <span className="text-ink">Friends</span> on an account to load its friends
                from Roblox.
              </p>
            ) : friends.length === 0 ? (
              <EmptyState>No friends returned for that account.</EmptyState>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {friends.map((friend) => (
                  <div key={friend.id} className="flex items-center gap-2.5">
                    <img
                      src={friend.avatarUrl}
                      alt=""
                      className="h-8 w-8 shrink-0 border border-line bg-bg-2 object-cover"
                      onError={(e) => {
                        e.currentTarget.style.visibility = "hidden";
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-ink">{friend.displayName}</p>
                      <p className="truncate font-mono-ui text-[10px] text-ink-faint">
                        @{friend.name}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel eyebrow="Quick switch" title="How switching works">
            <SettingRow
              title="Active account"
              description="Used by game shortcuts and the launch-as button."
              control={
                <span className="font-mono-ui text-[11px] text-ink">
                  {active ? `@${active.username}` : "None"}
                </span>
              }
            />
            <SettingRow
              title="Launch method"
              description="Roblox auth ticket + roblox-player launch URI. No Roblox files or saved logins are changed."
              control={<Badge tone="neutral">AUTH TICKET</Badge>}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}

type AppSettingsAccounts = ReturnType<typeof useSettings>["settings"]["accounts"];
