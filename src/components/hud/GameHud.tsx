import type { CSSProperties, ReactNode } from "react";
import { useMemo } from "react";
import type { FpsStats, HudCorner, HudSettings } from "@/types";
import { hexToRgba } from "@/lib/settings";

const MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, monospace";

/** Turns a KeyboardEvent.code or HUD mouse key into a short key-cap label. */
export function keyLabel(code: string): string {
  if (!code) return "—";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "NUM" + code.slice(6);
  if (code.startsWith("Mouse")) {
    const mouse: Record<string, string> = {
      MouseLeft: "LMB",
      MouseRight: "RMB",
      MouseMiddle: "MMB",
      Mouse4: "M4",
      Mouse5: "M5",
    };
    return mouse[code] ?? "MOUSE";
  }
  const named: Record<string, string> = {
    Space: "SPACE",
    ShiftLeft: "SHIFT",
    ShiftRight: "SHIFT",
    ControlLeft: "CTRL",
    ControlRight: "CTRL",
    AltLeft: "ALT",
    AltRight: "ALT",
    ArrowUp: "UP",
    ArrowDown: "DOWN",
    ArrowLeft: "LEFT",
    ArrowRight: "RIGHT",
    Enter: "ENTER",
    Tab: "TAB",
    Backspace: "BKSP",
    CapsLock: "CAPS",
    Escape: "ESC",
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Insert: "INS",
    Delete: "DEL",
    Home: "HOME",
    End: "END",
    PageUp: "PGUP",
    PageDown: "PGDN",
  };
  return named[code] ?? code.toUpperCase();
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return 0;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastText(hex: string): string {
  return luminance(hex) > 140 ? "#000000" : "#FFFFFF";
}

export interface HudModulesProps {
  hud: HudSettings;
  fps: number | null;
  frameTimeMs: number | null;
  pressedKeys: string[];
  cpsLeft: number;
  cpsRight: number;
  /** Preview mode shrinks everything slightly so the whole HUD fits a settings stage. */
  preview?: boolean;
}

/**
 * The exact HUD rendered inside the transparent overlay window that is attached
 * to the Roblox client area, and reused for the live preview in the settings pages.
 */
export function HudModules({
  hud,
  fps,
  frameTimeMs,
  pressedKeys,
  cpsLeft,
  cpsRight,
  preview = false,
}: HudModulesProps) {
  const s = hud.scale * (preview ? 0.9 : 1);
  const pressed = useMemo(() => new Set(pressedKeys), [pressedKeys]);
  const bg = hexToRgba(hud.backgroundColor, hud.opacity);
  const text = hud.textColor;
  const accent = hud.accentColor;
  const accentInk = contrastText(accent);
  const border = hexToRgba(text, 0.22);
  const panelShadow = `0 ${2 * s}px 0 rgba(0,0,0,0.35)`;

  const corners: Record<HudCorner, ReactNode[]> = {
    "top-left": [],
    "top-right": [],
    "bottom-left": [],
    "bottom-right": [],
  };

  if (hud.showFps) {
    corners[hud.fpsPosition].push(
      <FpsModule
        key="fps"
        hud={hud}
        fps={fps}
        frameTimeMs={frameTimeMs}
        s={s}
        bg={bg}
        text={text}
        border={border}
        shadow={panelShadow}
      />
    );
  }
  if (hud.showKeystrokes) {
    corners[hud.keystrokesPosition].push(
      <KeystrokesModule
        key="keys"
        hud={hud}
        pressed={pressed}
        s={s}
        bg={bg}
        text={text}
        border={border}
        accent={accent}
        accentInk={accentInk}
      />
    );
  }
  if (hud.showCps) {
    corners[hud.cpsPosition].push(
      <CpsModule
        key="cps"
        hud={hud}
        pressed={pressed}
        cpsLeft={cpsLeft}
        cpsRight={cpsRight}
        s={s}
        bg={bg}
        text={text}
        border={border}
        accent={accent}
        shadow={panelShadow}
      />
    );
  }

  const cornersList: HudCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
        userSelect: "none",
        fontFamily: MONO,
      }}
    >
      {cornersList.map((corner) => {
        const items = corners[corner];
        if (items.length === 0) return null;
        const left = corner.endsWith("left");
        const top = corner.startsWith("top");
        const style: CSSProperties = {
          position: "absolute",
          display: "flex",
          flexDirection: "column",
          gap: 8 * s,
          alignItems: left ? "flex-start" : "flex-end",
          padding: 14 * s,
          left: left ? 0 : undefined,
          right: left ? undefined : 0,
          top: top ? 0 : undefined,
          bottom: top ? undefined : 0,
          maxWidth: "60%",
        };
        return (
          <div key={corner} style={style}>
            {items}
          </div>
        );
      })}

      {hud.showCrosshair ? <Crosshair crosshair={hud.crosshair} s={s} /> : null}
    </div>
  );
}

function FpsModule({
  hud,
  fps,
  frameTimeMs,
  s,
  bg,
  text,
  border,
  shadow,
}: {
  hud: HudSettings;
  fps: number | null;
  frameTimeMs: number | null;
  s: number;
  bg: string;
  text: string;
  border: string;
  shadow: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 6 * s,
        padding: `${7 * s}px ${11 * s}px`,
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: 4 * s,
        boxShadow: shadow,
      }}
    >
      <span
        style={{
          fontFamily: MONO,
          fontSize: 28 * s,
          fontWeight: 800,
          lineHeight: 0.9,
          color: text,
          fontVariantNumeric: "tabular-nums",
          textShadow: `0 ${2 * s}px 0 rgba(0,0,0,0.55)`,
        }}
      >
        {fps != null ? String(Math.round(fps)) : "—"}
      </span>
      {hud.showFpsLabel ? (
        <span
          style={{
            fontFamily: MONO,
            fontSize: 10 * s,
            fontWeight: 700,
            letterSpacing: "0.16em",
            color: hexToRgba(text, 0.72),
          }}
        >
          FPS
        </span>
      ) : null}
      {hud.showFrameTime ? (
        <span
          style={{
            fontFamily: MONO,
            fontSize: 9.5 * s,
            fontWeight: 600,
            color: hexToRgba(text, 0.5),
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {frameTimeMs != null ? `${frameTimeMs.toFixed(1)}ms` : "— ms"}
        </span>
      ) : null}
    </div>
  );
}

function KeystrokesModule({
  hud,
  pressed,
  s,
  bg,
  text,
  border,
  accent,
  accentInk,
}: {
  hud: HudSettings;
  pressed: Set<string>;
  s: number;
  bg: string;
  text: string;
  border: string;
  accent: string;
  accentInk: string;
}) {
  const size = hud.keystrokes.keySize * s;
  const gap = 4 * s;
  const b = hud.keystrokes.bindings;

  const keyStyle = (down: boolean, w: number, h: number, fontSize = 13): CSSProperties => ({
    width: w,
    height: h,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    borderRadius: 4 * s,
    background: down ? accent : bg,
    border: `1px solid ${down ? accent : border}`,
    color: down ? accentInk : text,
    boxShadow: `0 ${(down ? 1 : 2) * s}px 0 rgba(0,0,0,0.4)`,
    transform: down ? `translateY(${1 * s}px)` : undefined,
    fontFamily: MONO,
    fontWeight: 800,
    fontSize: fontSize * s,
    letterSpacing: "0.04em",
    textShadow: down ? "none" : `0 ${1 * s}px 0 rgba(0,0,0,0.5)`,
    transition: "background-color 45ms linear, color 45ms linear, transform 45ms linear",
    boxSizing: "border-box",
  });

  const row: CSSProperties = { display: "flex", gap, justifyContent: "center" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap }}>
      <div style={row}>
        <div style={keyStyle(pressed.has(b.up), size, size)}>{keyLabel(b.up)}</div>
      </div>
      <div style={row}>
        {[b.left, b.down, b.right].map((code, index) => (
          <div key={`${index}-${code}`} style={keyStyle(pressed.has(code), size, size)}>
            {keyLabel(code)}
          </div>
        ))}
      </div>
      {hud.keystrokes.showSpace ? (
        <div style={keyStyle(pressed.has(b.jump), size * 3 + gap * 2, size * 0.62, 11)}>
          {keyLabel(b.jump)}
        </div>
      ) : null}
      {hud.keystrokes.showSprint || hud.keystrokes.showMouse ? (
        <div style={row}>
          {hud.keystrokes.showSprint ? (
            <div style={keyStyle(pressed.has(b.sprint), size * 1.15, size * 0.5, 9)}>SPRINT</div>
          ) : null}
          {hud.keystrokes.showMouse ? (
            <div style={keyStyle(pressed.has(b.attack), size * 0.86, size * 0.5, 9.5)}>
              {keyLabel(b.attack)}
            </div>
          ) : null}
          {hud.keystrokes.showMouse ? (
            <div style={keyStyle(pressed.has(b.use), size * 0.86, size * 0.5, 9.5)}>
              {keyLabel(b.use)}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CpsModule({
  hud,
  pressed,
  cpsLeft,
  cpsRight,
  s,
  bg,
  text,
  border,
  accent,
  shadow,
}: {
  hud: HudSettings;
  pressed: Set<string>;
  cpsLeft: number;
  cpsRight: number;
  s: number;
  bg: string;
  text: string;
  border: string;
  accent: string;
  shadow: string;
}) {
  const boxes = [
    { label: "LMB", code: "MouseLeft", value: cpsLeft },
    { label: "RMB", code: "MouseRight", value: cpsRight },
  ];
  return (
    <div style={{ display: "flex", gap: 4 * s, alignItems: "stretch" }}>
      {boxes.map((box) => {
        const down = pressed.has(box.code);
        return (
          <div
            key={box.label}
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 5 * s,
              padding: `${5 * s}px ${9 * s}px`,
              background: bg,
              border: `1px solid ${down ? accent : border}`,
              borderRadius: 4 * s,
              boxShadow: shadow,
            }}
          >
            {hud.cps.showLabels ? (
              <span
                style={{
                  fontFamily: MONO,
                  fontSize: 9 * s,
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                  color: hexToRgba(text, 0.68),
                }}
              >
                {box.label}
              </span>
            ) : null}
            <span
              style={{
                fontFamily: MONO,
                fontSize: 18 * s,
                fontWeight: 800,
                lineHeight: 1,
                color: text,
                fontVariantNumeric: "tabular-nums",
                textShadow: `0 ${1 * s}px 0 rgba(0,0,0,0.5)`,
              }}
            >
              {box.value}
            </span>
            <span
              style={{
                fontFamily: MONO,
                fontSize: 8.5 * s,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: hexToRgba(text, 0.5),
              }}
            >
              CPS
            </span>
          </div>
        );
      })}
      {hud.cps.showTotal ? (
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 5 * s,
            padding: `${5 * s}px ${9 * s}px`,
            background: bg,
            border: `1px solid ${border}`,
            borderRadius: 4 * s,
            boxShadow: shadow,
          }}
        >
          <span
            style={{
              fontFamily: MONO,
              fontSize: 9 * s,
              fontWeight: 700,
              letterSpacing: "0.12em",
              color: hexToRgba(text, 0.68),
            }}
          >
            TOTAL
          </span>
          <span
            style={{
              fontFamily: MONO,
              fontSize: 18 * s,
              fontWeight: 800,
              lineHeight: 1,
              color: text,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {cpsLeft + cpsRight}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Crosshair({ crosshair, s }: { crosshair: HudSettings["crosshair"]; s: number }) {
  const t = Math.max(1, crosshair.thickness * s);
  const arm = crosshair.size * s;
  const gap = crosshair.gap * s;
  const pad = crosshair.outline ? Math.max(2, 2 * s) : 0;
  const color = crosshair.color;
  const style = crosshair.style;

  const outer = gap + arm + t / 2;
  const dim = Math.ceil(outer * 2 + pad * 2 + 4);
  const c = dim / 2;
  const circleRadius = Math.max(4 * s, arm + gap);
  const dotRadius = Math.max(1.6 * s, t * 0.9);

  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (style === "cross" || style === "cross-dot") {
    lines.push(
      { x1: c, y1: c - gap - arm, x2: c, y2: c - gap },
      { x1: c, y1: c + gap, x2: c, y2: c + gap + arm },
      { x1: c - gap - arm, y1: c, x2: c - gap, y2: c },
      { x1: c + gap, y1: c, x2: c + gap + arm, y2: c }
    );
  } else if (style === "t-cross") {
    lines.push(
      { x1: c - gap - arm, y1: c, x2: c - gap, y2: c },
      { x1: c + gap, y1: c, x2: c + gap + arm, y2: c },
      { x1: c, y1: c + gap, x2: c, y2: c + gap + arm }
    );
  }

  const isCircle = style === "circle";
  const isDot = style === "dot";
  const hasDot = style === "dot" || style === "cross-dot";

  return (
    <svg
      width={dim}
      height={dim}
      viewBox={`0 0 ${dim} ${dim}`}
      aria-hidden
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        opacity: crosshair.opacity,
        overflow: "visible",
      }}
      shapeRendering="crispEdges"
    >
      {crosshair.outline ? (
        <g>
          {lines.map((line, index) => (
            <line
              key={`o-${index}`}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#000000"
              strokeOpacity={0.72}
              strokeWidth={t + pad * 2}
              strokeLinecap="butt"
            />
          ))}
          {isCircle ? (
            <circle
              cx={c}
              cy={c}
              r={circleRadius}
              fill="none"
              stroke="#000000"
              strokeOpacity={0.72}
              strokeWidth={t + pad * 2}
            />
          ) : null}
          {hasDot ? (
            <circle cx={c} cy={c} r={dotRadius + pad * 0.8} fill="#000000" fillOpacity={0.72} />
          ) : null}
        </g>
      ) : null}

      <g>
        {lines.map((line, index) => (
          <line
            key={`c-${index}`}
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
            stroke={color}
            strokeWidth={t}
            strokeLinecap="butt"
          />
        ))}
        {isCircle ? (
          <circle cx={c} cy={c} r={circleRadius} fill="none" stroke={color} strokeWidth={t} />
        ) : null}
        {hasDot ? <circle cx={c} cy={c} r={dotRadius} fill={color} /> : null}
        {isDot ? <circle cx={c} cy={c} r={dotRadius} fill={color} /> : null}
      </g>
    </svg>
  );
}

/** Convenience: maps live backend stats/input to HudModules props. */
export function propsFromStats(
  stats: FpsStats,
  input: { pressedKeys: string[]; cpsLeft: number; cpsRight: number }
): Pick<HudModulesProps, "fps" | "frameTimeMs" | "pressedKeys" | "cpsLeft" | "cpsRight"> {
  return {
    fps: stats.fps,
    frameTimeMs: stats.frameTimeMs,
    pressedKeys: input.pressedKeys.length ? input.pressedKeys : stats.pressedKeys,
    cpsLeft: input.cpsLeft || stats.cpsLeft,
    cpsRight: input.cpsRight || stats.cpsRight,
  };
}
