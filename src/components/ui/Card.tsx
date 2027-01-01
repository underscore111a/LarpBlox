import React from "react";

export function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`border border-line bg-bg-1 ${className}`}>{children}</div>;
}

export function Panel({
  title,
  eyebrow,
  subtitle,
  actions,
  children,
  className = "",
  bodyClassName = "p-4",
}: {
  title?: string;
  eyebrow?: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`border border-line bg-bg-1 ${className}`}>
      {(title || eyebrow || actions) && (
        <header className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {eyebrow ? (
              <p className="font-mono-ui text-[10px] uppercase tracking-[0.18em] text-ink-faint">
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h2 className="truncate text-[13px] font-semibold tracking-tight text-ink">{title}</h2>
            ) : null}
            {subtitle ? <p className="mt-0.5 text-xs text-ink-dim">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-[13px] text-ink-dim">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Label({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint ${className}`}
    >
      {children}
    </span>
  );
}
