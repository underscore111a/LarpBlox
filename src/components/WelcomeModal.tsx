import { useEffect, useState } from "react";
import { Badge, Button } from "@/components/ui/Controls";

const WELCOME_EVENT = "larpblox:welcome";

/** Opens the Welcome popup. The popup is also shown automatically on every app start. */
export function showWelcomePopup() {
  window.dispatchEvent(new Event(WELCOME_EVENT));
}

export function WelcomeModal() {
  // Open on every launch of the app — deliberately not persisted anywhere.
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const openModal = () => setOpen(true);
    window.addEventListener(WELCOME_EVENT, openModal);
    return () => window.removeEventListener(WELCOME_EVENT, openModal);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to LarpBlox"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="w-full max-w-[520px] border border-line-strong bg-bg-1 shadow-2xl animate-fade-in">
        <div className="border-b border-line px-6 py-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono-ui text-[10px] uppercase tracking-[0.26em] text-ink-faint">
              Larpblox
            </p>
            <Badge tone="ok">ROBLOX TOS COMPLIANT</Badge>
          </div>
          <h2 className="mt-2 font-mono-ui text-[26px] font-extrabold uppercase leading-none tracking-[-0.02em] text-ink">
            Welcome to LarpBlox
          </h2>
        </div>

        <div className="space-y-3.5 px-6 py-5 text-[13px] leading-relaxed text-ink-dim">
          <p>
            This client is made by{" "}
            <span className="font-medium text-ink">Fiuu</span>{" "}
            <span className="font-mono-ui text-[12px] text-ink-dim">(@saiffiuu)</span> and{" "}
            <span className="font-medium text-ink">Underscore_</span>{" "}
            <span className="font-mono-ui text-[12px] text-ink-dim">(underscore111_)</span>.
          </p>
          <p>If you have any bugs or questions, DM on Discord.</p>
          <p>This client is in early stages. Expect bugs.</p>
          <p className="border-l-2 border-line-strong bg-bg-2 px-3 py-2 text-[11px] text-ink-dim">
            (Client complies with Roblox TOS)
          </p>
        </div>

        <div className="border-t border-line px-6 py-4">
          <Button variant="primary" size="md" className="w-full" onClick={() => setOpen(false)}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
