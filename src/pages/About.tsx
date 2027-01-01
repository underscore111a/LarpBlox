import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PageHeader, Panel } from "@/components/ui/Card";
import { Badge, Notice } from "@/components/ui/Controls";
import { backend } from "@/lib/tauri";

const CREDITS: {
  name: string;
  handle: string;
  role: string;
  contribution: string;
  image: string;
}[] = [
  {
    name: "Fiuu",
    handle: "@saiffiuu",
    role: "Owner",
    contribution: "Created the client and made the first prototype",
    image: "/credits/fiuu.png",
  },
  {
    name: "Underscore_",
    handle: "underscore111_",
    role: "Owner",
    contribution: "Added a lot of features to the client and UI changes",
    image: "/credits/underscore.png",
  },
];

export function AboutPage() {
  const [version, setVersion] = useState("");

  useEffect(() => {
    backend
      .getAppVersion()
      .then(setVersion)
      .catch(() => undefined);
  }, []);

  return (
    <div>
      <PageHeader
        title="About"
        description="Credits, version information and what Larpblox is."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel eyebrow="Credits" title="Owners">
          <div className="space-y-3">
            {CREDITS.map((person) => (
              <div
                key={person.handle}
                className="flex items-start gap-4 border border-line bg-bg p-4"
              >
                <img
                  src={person.image}
                  alt={`${person.name} profile`}
                  className="h-16 w-16 shrink-0 border border-line-strong bg-bg-2 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink">{person.name}</p>
                    <Badge tone="solid">{person.role.toUpperCase()}</Badge>
                  </div>
                  <p className="mt-0.5 font-mono-ui text-[11px] text-ink-dim">{person.handle}</p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-dim">{person.contribution}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-ink-dim">
            If you have any bugs or questions, DM on Discord.
          </p>
        </Panel>

        <div className="space-y-4">
          <Panel eyebrow="Client" title={`Larpblox ${version || ""}`}>
            <div className="space-y-3 text-xs leading-relaxed text-ink-dim">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="ok">
                  <ShieldCheck size={11} /> COMPLIES WITH ROBLOX TOS
                </Badge>
                <Badge tone="warn">EARLY STAGES</Badge>
              </div>
              <p>
                A Windows desktop companion for Roblox built with Tauri 2 and React. It runs
                entirely outside the Roblox process: fast flags, launcher and accounts, in-game
                HUD, Discord Rich Presence, lyrics overlay, optimization presets, mods and
                diagnostics.
              </p>
              <Notice tone="warn">
                This client is in early stages. Expect bugs.
              </Notice>
              <p className="text-[11px] text-ink-faint">
                (Client complies with Roblox TOS)
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
