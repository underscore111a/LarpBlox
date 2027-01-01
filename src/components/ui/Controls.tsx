import React from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg border-accent hover:opacity-85",
  secondary: "bg-transparent text-ink border-line-strong hover:bg-bg-3 hover:border-ink-dim",
  ghost: "bg-transparent text-ink-dim border-transparent hover:text-ink hover:bg-bg-2",
  danger: "bg-transparent text-bad border-bad/60 hover:bg-bad/10",
};

const SIZES: Record<Size, string> = {
  sm: "h-7 px-2.5 text-[10px]",
  md: "h-8 px-3 text-[11px]",
  lg: "h-9 px-4 text-[11px]",
};

export function Button({
  children,
  onClick,
  variant = "secondary",
  size = "md",
  disabled = false,
  title,
  type = "button",
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: Variant;
  size?: Size;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`font-mono-ui inline-flex shrink-0 select-none items-center justify-center gap-1.5 border uppercase tracking-[0.12em] transition-colors duration-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-35 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[18px] w-[34px] shrink-0 items-center border p-[2px] transition-colors duration-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 ${
        checked ? "border-accent bg-accent" : "border-line-strong bg-bg"
      }`}
    >
      <span
        className={`block h-[12px] w-[12px] transition-transform duration-100 ${
          checked ? "translate-x-[16px] bg-accent-fg" : "translate-x-0 bg-ink-faint"
        }`}
      />
    </button>
  );
}

export function SettingRow({
  title,
  description,
  control,
  className = "",
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  control: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-6 border-b border-line py-3 last:border-b-0 ${className}`}
    >
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink">{title}</p>
        {description ? (
          <p className="mt-0.5 max-w-2xl text-xs leading-relaxed text-ink-dim">{description}</p>
        ) : null}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

export function ValueSlider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <div className="w-full">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs text-ink-dim">{label}</span>
        <span className="font-mono-ui text-[11px] text-ink">
          {format ? format(value) : value}
        </span>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none bg-bg-3 accent-[rgb(var(--accent))]"
      />
    </div>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={`font-mono-ui h-8 border border-line bg-bg px-2 text-[11px] uppercase tracking-wide text-ink outline-none transition-colors focus:border-line-strong ${className}`}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function Input({
  value,
  onChange,
  placeholder,
  label,
  mono = true,
  type = "text",
  className = "",
  onKeyDown,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  mono?: boolean;
  type?: string;
  className?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <input
      type={type}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      spellCheck={false}
      autoComplete="off"
      className={`h-8 w-full border border-line bg-bg px-2.5 text-[12px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-line-strong ${
        mono ? "font-mono-ui" : ""
      } ${className}`}
    />
  );
}

export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const pickerValue = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#ffffff";
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={label}
        value={pickerValue}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="h-8 w-9 shrink-0 cursor-pointer border border-line bg-bg p-0.5"
      />
      <Input label={label} value={value} onChange={(v) => onChange(v.toUpperCase())} className="w-28" />
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "solid" | "ok" | "warn" | "bad";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-line text-ink-dim",
    solid: "border-accent bg-accent text-accent-fg",
    ok: "border-ok/50 text-ok",
    warn: "border-warn/60 text-warn",
    bad: "border-bad/60 text-bad",
  };
  return (
    <span
      className={`font-mono-ui inline-flex items-center border px-1.5 py-0.5 text-[9px] uppercase leading-none tracking-[0.14em] ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Notice({
  children,
  tone = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "warn" | "bad" | "ok";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-line-strong text-ink-dim",
    warn: "border-warn text-ink-dim",
    bad: "border-bad text-bad",
    ok: "border-ok text-ink-dim",
  };
  return (
    <div
      className={`border-l-2 bg-bg-2 px-3 py-2 text-xs leading-relaxed ${tones[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  className = "",
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`border border-line bg-bg-1 p-4 ${className}`}>
      <p className="font-mono-ui text-[10px] uppercase tracking-[0.16em] text-ink-faint">{label}</p>
      <p className="mt-1.5 font-mono-ui text-2xl font-semibold leading-none tracking-tight text-ink">
        {value}
      </p>
      {hint ? <p className="mt-2 text-[11px] text-ink-dim">{hint}</p> : null}
    </div>
  );
}

export function StatusDot({ on, pulse = false }: { on: boolean; pulse?: boolean }) {
  return (
    <span
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
        on ? "bg-ok" : "bg-ink-faint"
      } ${on && pulse ? "animate-pulse" : ""}`}
    />
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-dashed border-line px-4 py-8 text-center text-xs text-ink-faint">
      {children}
    </div>
  );
}
