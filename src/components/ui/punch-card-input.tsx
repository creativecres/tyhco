"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import "@/theme/punch-card.css";

/* ═════════════════════════════════════════════════════════════════════
   Punch Card Input
   A text field that punches a real 80-column card as you type.

   - Authentic IBM 029 keypunch (Hollerith) encoding: every character
     punches the exact rows a 1964 keypunch would.
   - Characters with no code "lace" the column (all 12 rows punched),
     exactly the prank that jammed real card readers. Ours jams too.
   - Feed the card to a photocell reader: light passes through each
     hole, column by column, then the card gets stamped.
   - Chad physics, synthesized keypunch audio (off by default), haptics.
   ═════════════════════════════════════════════════════════════════════ */

/* ─────────────────────────── Hollerith code ─────────────────────────── */

export const ROW_LABELS = ["12", "11", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
const ri = (label: string) => ROW_LABELS.indexOf(label);

const SPECIAL: { [ch: string]: string } = {
  "&": "12", "-": "11", "/": "0-1",
  "¢": "12-2-8", ".": "12-3-8", "<": "12-4-8", "(": "12-5-8", "+": "12-6-8", "|": "12-7-8",
  "!": "11-2-8", "$": "11-3-8", "*": "11-4-8", ")": "11-5-8", ";": "11-6-8", "¬": "11-7-8",
  ",": "0-3-8", "%": "0-4-8", "_": "0-5-8", ">": "0-6-8", "?": "0-7-8",
  ":": "2-8", "#": "3-8", "@": "4-8", "'": "5-8", "=": "6-8", '"': "7-8",
};

export type Punch = { rows: number[]; lace: boolean; glyph: string };

const ALL_ROWS = ROW_LABELS.map((_, i) => i);

/** IBM 029 keypunch code for one character. Unknown characters lace the column. */
export function encodeChar(ch: string): Punch {
  const c = ch.toUpperCase();
  const code = c.charCodeAt(0);
  if (c === " ") return { rows: [], lace: false, glyph: " " };
  if (c >= "0" && c <= "9" && c.length === 1) return { rows: [ri(c)], lace: false, glyph: c };
  if (c.length === 1 && code >= 65 && code <= 73) return { rows: [0, ri(String(code - 64))], lace: false, glyph: c }; // A–I: 12 + 1–9
  if (c.length === 1 && code >= 74 && code <= 82) return { rows: [1, ri(String(code - 73))], lace: false, glyph: c }; // J–R: 11 + 1–9
  if (c.length === 1 && code >= 83 && code <= 90) return { rows: [2, ri(String(code - 81))], lace: false, glyph: c }; // S–Z: 0 + 2–9
  const sp = SPECIAL[c];
  if (sp) return { rows: sp.split("-").map(ri), lace: false, glyph: c };
  return { rows: ALL_ROWS, lace: true, glyph: "▒" };
}

export function codeLabel(p: Punch): string {
  if (p.lace) return "ENLAZADA";
  if (p.rows.length === 0) return "blanco";
  return p.rows.map((i) => ROW_LABELS[i]).join("-");
}

/* ─────────────────────────── Card geometry ─────────────────────────── */
// Real card proportions in hundredths of an inch: 7.375" × 3.25".

const CARD_W = 738;
const CARD_H = 325;
const COLS = 80;
const COL_X0 = 25.1;
const PITCH = 8.7;
const ROW_Y0 = 25;
const ROW_PITCH = 25;
const HOLE_W = 5.5;
const HOLE_H = 12.5;
const VB = { x: -14, y: -34, w: 766, h: 392 };

const colX = (c: number) => COL_X0 + c * PITCH;
const rowY = (r: number) => ROW_Y0 + r * ROW_PITCH;

export const STOCKS = {
  manila: { paper: "#f1e2bd", edge: "#d9c597", ink: "#7a5a33", chad: "#ecdcb2" },
  salmon: { paper: "#f3cdb6", edge: "#dfae93", ink: "#8a4a2c", chad: "#efc3a9" },
  sky: { paper: "#cfe0ef", edge: "#a9c2d9", ink: "#2f4f72", chad: "#c4d8ea" },
  mint: { paper: "#d3e8c8", edge: "#b0cfa2", ink: "#3c5e33", chad: "#c8e0bb" },
};
export type CardStock = keyof typeof STOCKS;

/* ─────────────────────────── Audio ─────────────────────────── */

function noiseBuffer(ctx: AudioContext, seconds: number) {
  const b = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function thunk(ctx: AudioContext, at: number, heavy = false) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 0.05);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = heavy ? 900 : 1700;
  bp.Q.value = 1.4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(heavy ? 0.5 : 0.32, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(at);
  const o = ctx.createOscillator();
  const og = ctx.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(heavy ? 95 : 140, at);
  o.frequency.exponentialRampToValueAtTime(50, at + 0.06);
  og.gain.setValueAtTime(heavy ? 0.35 : 0.2, at);
  og.gain.exponentialRampToValueAtTime(0.0001, at + 0.07);
  o.connect(og).connect(ctx.destination);
  o.start(at);
  o.stop(at + 0.08);
}

function tone(
  ctx: AudioContext,
  at: number,
  f0: number,
  f1: number,
  dur: number,
  gain: number,
  type: OscillatorType = "sine",
) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/* ─────────────────────────── Component ─────────────────────────── */

type Phase = "idle" | "reading" | "jammed" | "accepted" | "rejected";

type Chad = { x: number; y: number; vx: number; vy: number; r: number; vr: number; t: number; life: number };

export interface PunchCardInputProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called after the reader scans a clean card. Return false (or a message) to reject. */
  onRead?: (value: string) => boolean | string | Promise<boolean | string>;
  /** Max columns to punch (1–80). */
  maxLength?: number;
  label?: React.ReactNode;
  placeholder?: string;
  /** Card stock colour. */
  stock?: CardStock;
  /** Printed in the card's left margin. */
  formLabel?: string;
  sound?: boolean;
  haptics?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  name?: string;
  id?: string;
  className?: string;
  acceptedStamp?: string;
  rejectedStamp?: string;
  newCardLabel?: string;
  feedReaderLabel?: string;
  readingLabel?: string;
}

export function PunchCardInput({
  value: valueProp,
  defaultValue = "",
  onValueChange,
  onRead,
  maxLength = COLS,
  label = "Perfora tu tarjeta",
  placeholder = "Empieza a escribir para perforar…",
  stock = "manila",
  formLabel = "TYHCO IBM-029",
  sound = false,
  haptics = true,
  disabled,
  autoFocus,
  name,
  id: idProp,
  className,
  acceptedStamp = "ACEPTADA",
  rejectedStamp = "RECHAZADA",
  newCardLabel = "Nueva tarjeta",
  feedReaderLabel = "Pasar por lector",
  readingLabel = "Leyendo…",
}: PunchCardInputProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const u = (s: string) => `${s}-${uid}`;
  const inputId = idProp ?? `punch-${uid}`;
  const max = Math.max(1, Math.min(COLS, maxLength));
  const S = STOCKS[stock] ?? STOCKS.manila;

  const [inner, setInner] = React.useState(defaultValue.slice(0, max));
  const value = (valueProp ?? inner).slice(0, max);
  const [focused, setFocused] = React.useState(false);
  const [hoverCol, setHoverCol] = React.useState<number | null>(null);
  const [phase, setPhase] = React.useState<Phase>("idle");
  const [readCol, setReadCol] = React.useState(-1);
  const [jamCol, setJamCol] = React.useState(-1);
  const [message, setMessage] = React.useState("");
  const [cardGen, setCardGen] = React.useState(0);
  const [ejecting, setEjecting] = React.useState(false);

  const punches = React.useMemo(() => Array.from(value).map(encodeChar), [value]);
  const cursor = Math.min(value.length, max - 1);
  const full = value.length >= max;
  const last = punches[punches.length - 1];

  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const headRef = React.useRef<SVGGElement | null>(null);
  const chads = React.useRef<Chad[]>([]);
  const chadRaf = React.useRef(0);
  const audio = React.useRef<AudioContext | null>(null);
  const reduced = React.useRef(false);
  const readRaf = React.useRef(0);
  const whirr = React.useRef<{ stop: () => void } | null>(null);
  const punchedAt = React.useRef<number[]>([]);
  const prevValue = React.useRef(value);
  const soundRef = React.useRef(sound);
  soundRef.current = sound;

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduced.current = mq.matches;
    const on = () => {
      reduced.current = mq.matches;
    };
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  /* ── audio + haptics ── */
  const ctx = () => {
    if (!soundRef.current || typeof window === "undefined") return null;
    if (!audio.current) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      audio.current = new AC();
    }
    if (audio.current.state === "suspended") void audio.current.resume();
    return audio.current;
  };
  const buzz = (p: number | number[]) => {
    if (!haptics || typeof navigator === "undefined" || !("vibrate" in navigator)) return;
    try {
      navigator.vibrate(p);
    } catch {
      /* unsupported */
    }
  };

  /* ── chad particles (canvas overlay, own rAF, idle when empty) ── */
  const drawChads = React.useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const now = performance.now();
    const g = cv.getContext("2d");
    if (!g) return;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const sx = w / VB.w;
    const sy = h / VB.h;
    const list = chads.current;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      const age = (now - c.t) / 1000;
      if (age < 0) continue;
      if (age > c.life) {
        list.splice(i, 1);
        continue;
      }
      const x = c.x + c.vx * age;
      const y = c.y + c.vy * age + 0.5 * 1400 * age * age;
      const rot = c.r + c.vr * age;
      const k = age / c.life;
      const scale = 1 + 0.5 * Math.min(1, age * 5);
      g.save();
      g.translate((x - VB.x) * sx, (y - VB.y) * sy);
      g.rotate(rot);
      g.scale(scale, scale * Math.abs(Math.cos(rot * 1.7)) * 0.7 + 0.3);
      g.globalAlpha = Math.max(0, 1 - k * k);
      g.fillStyle = S.chad;
      g.strokeStyle = S.edge;
      g.lineWidth = 0.6;
      g.beginPath();
      g.rect((-HOLE_W / 2) * sx, (-HOLE_H / 2) * sy, HOLE_W * sx, HOLE_H * sy);
      g.fill();
      g.stroke();
      g.restore();
    }
    if (list.length) chadRaf.current = requestAnimationFrame(drawChads);
    else chadRaf.current = 0;
  }, [S.chad, S.edge]);

  const spawnChads = (col: number, rows: number[], delayMs: number) => {
    if (reduced.current) return;
    const t = performance.now() + delayMs;
    for (const r of rows) {
      chads.current.push({
        x: colX(col),
        y: rowY(r),
        vx: (Math.random() - 0.5) * 70,
        vy: -60 - Math.random() * 80,
        r: (Math.random() - 0.5) * 0.6,
        vr: (Math.random() - 0.5) * 18,
        t,
        life: 0.55 + Math.random() * 0.35,
      });
    }
    if (chads.current.length > 260) chads.current.splice(0, chads.current.length - 260);
    if (!chadRaf.current) chadRaf.current = requestAnimationFrame(drawChads);
  };

  React.useEffect(() => {
    return () => {
      cancelAnimationFrame(chadRaf.current);
      cancelAnimationFrame(readRaf.current);
      whirr.current?.stop();
    };
  }, []);

  /* ── punch new columns when value grows ── */
  React.useEffect(() => {
    const prev = prevValue.current;
    prevValue.current = value;
    if (value === prev) return;
    let start = 0;
    while (start < prev.length && start < value.length && prev[start] === value[start]) start++;
    const added = value.length - start;
    if (added <= 0) {
      if (phase !== "idle" && phase !== "reading") {
        setPhase("idle");
        setJamCol(-1);
        setReadCol(-1);
        setMessage("");
      }
      return;
    }
    const stagger = added > 1 ? Math.min(32, 900 / added) : 0;
    const c = ctx();
    const now = performance.now();
    for (let k = 0; k < added; k++) {
      const col = start + k;
      const p = encodeChar(value[col]);
      punchedAt.current[col] = now + k * stagger;
      spawnChads(col, p.rows, k * stagger);
      if (c && (added < 12 || k % 2 === 0)) {
        thunk(c, c.currentTime + (k * stagger) / 1000, p.lace);
      }
    }
    buzz(last?.lace ? [12, 20, 12] : 6);
    const head = headRef.current;
    if (head && !reduced.current) {
      head.classList.remove(u("strike"));
      void head.getBoundingClientRect();
      head.classList.add(u("strike"));
    }
    if (phase !== "idle" && phase !== "reading") {
      setPhase("idle");
      setJamCol(-1);
      setReadCol(-1);
      setMessage("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const update = (v: string) => {
    const next = v.replace(/[\r\n\t]/g, " ").slice(0, max);
    if (valueProp === undefined) setInner(next);
    onValueChange?.(next);
  };

  /* ── reader ── */
  const stopWhirr = () => {
    whirr.current?.stop();
    whirr.current = null;
  };
  const startWhirr = () => {
    const c = ctx();
    if (!c) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c, 1);
    src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = "bandpass";
    lp.frequency.value = 520;
    lp.Q.value = 0.9;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.14, c.currentTime + 0.08);
    src.connect(lp).connect(g).connect(c.destination);
    src.start();
    whirr.current = {
      stop: () => {
        g.gain.cancelScheduledValues(c.currentTime);
        g.gain.setValueAtTime(g.gain.value, c.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.08);
        src.stop(c.currentTime + 0.1);
      },
    };
  };

  const finish = async () => {
    stopWhirr();
    let verdict: boolean | string = true;
    try {
      verdict = onRead ? await onRead(value) : true;
    } catch (e) {
      verdict = e instanceof Error ? e.message : "Error de lectura";
    }
    const ok = verdict === true;
    setPhase(ok ? "accepted" : "rejected");
    setMessage(ok ? "Tarjeta aceptada" : typeof verdict === "string" ? verdict : "Tarjeta rechazada");
    const c = ctx();
    if (c) {
      const t = c.currentTime;
      if (ok) {
        tone(c, t, 880, 880, 0.09, 0.12);
        tone(c, t + 0.1, 1320, 1320, 0.16, 0.12);
      } else {
        tone(c, t, 330, 160, 0.28, 0.16, "triangle");
      }
      thunk(c, t + 0.02, true);
    }
    buzz(ok ? [8, 40, 14] : [30, 40, 30]);
  };

  const read = () => {
    if (disabled || phase === "reading" || ejecting) return;
    if (!value.trim()) {
      setPhase("rejected");
      setMessage("Tarjeta en blanco. Perfora un código primero.");
      const c = ctx();
      if (c) tone(c, c.currentTime, 260, 180, 0.2, 0.12, "triangle");
      return;
    }
    setJamCol(-1);
    setMessage("");
    setPhase("reading");
    const laceAt = punches.findIndex((p) => p.lace);
    const end = laceAt >= 0 ? laceAt : COLS - 1;
    if (reduced.current) {
      setReadCol(end);
      if (laceAt >= 0) jam(laceAt);
      else void finish();
      return;
    }
    startWhirr();
    const msPerCol = 13;
    const t0 = performance.now();
    const tick = (now: number) => {
      const col = Math.min(end, Math.floor((now - t0) / msPerCol));
      setReadCol(col);
      if (col >= end) {
        if (laceAt >= 0) jam(laceAt);
        else void finish();
        return;
      }
      readRaf.current = requestAnimationFrame(tick);
    };
    readRaf.current = requestAnimationFrame(tick);
  };

  const jam = (col: number) => {
    stopWhirr();
    setJamCol(col);
    setPhase("jammed");
    setMessage(`Atasco en lector: columna enlazada ${col + 1}`);
    const c = ctx();
    if (c) {
      tone(c, c.currentTime, 72, 60, 0.32, 0.22, "square");
      thunk(c, c.currentTime, true);
    }
    buzz([40, 30, 40]);
    const el = wrapRef.current;
    if (el && !reduced.current) {
      el.classList.remove(u("jam"));
      void el.offsetWidth;
      el.classList.add(u("jam"));
    }
  };

  const newCard = () => {
    if (ejecting) return;
    cancelAnimationFrame(readRaf.current);
    stopWhirr();
    const done = () => {
      update("");
      punchedAt.current = [];
      chads.current = [];
      setPhase("idle");
      setReadCol(-1);
      setJamCol(-1);
      setMessage("");
      setCardGen((g) => g + 1);
      setEjecting(false);
      inputRef.current?.focus();
    };
    if (reduced.current) {
      done();
      return;
    }
    setEjecting(true);
    const c = ctx();
    if (c) tone(c, c.currentTime, 600, 200, 0.18, 0.06, "sawtooth");
    window.setTimeout(done, 260);
  };

  /* ── hover → column ── */
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = VB.x + ((e.clientX - r.left) / r.width) * VB.w;
    const c = Math.round((x - COL_X0) / PITCH);
    setHoverCol(c >= 0 && c < COLS && x > 0 && x < CARD_W ? c : null);
  };

  /* ── static printed card face (memoised) ── */
  const face = React.useMemo(() => {
    const xs = Array.from({ length: COLS }, (_, c) => colX(c).toFixed(2)).join(" ");
    return (
      <g aria-hidden="true">
        <g
          fontFamily="var(--font-mono, ui-monospace), SFMono-Regular, Menlo, monospace"
          fontSize="7.2"
          fontWeight="500"
          fill={S.ink}
          fillOpacity=".72"
          textAnchor="middle"
        >
          {Array.from({ length: 10 }, (_, d) => (
            <text key={d} x={xs} y={rowY(d + 2) + 2.6} style={{ whiteSpace: "pre" }}>
              {String(d).repeat(COLS)}
            </text>
          ))}
        </g>
        <g
          fontFamily="var(--font-mono, ui-monospace), monospace"
          fontSize="3.3"
          fill={S.ink}
          fillOpacity=".6"
          textAnchor="middle"
        >
          {Array.from({ length: COLS }, (_, c) => (
            <React.Fragment key={c}>
              <text x={colX(c)} y={rowY(2) + 13.5}>
                {c + 1}
              </text>
              <text x={colX(c)} y={rowY(11) + 13.5}>
                {c + 1}
              </text>
            </React.Fragment>
          ))}
        </g>
        {Array.from({ length: 7 }, (_, k) => (
          <line
            key={k}
            x1={colX((k + 1) * 10) - PITCH / 2}
            x2={colX((k + 1) * 10) - PITCH / 2}
            y1={rowY(2) - 9}
            y2={CARD_H - 4}
            stroke={S.ink}
            strokeOpacity=".14"
            strokeWidth=".5"
          />
        ))}
        <text
          x="11"
          y={CARD_H / 2}
          transform={`rotate(-90 11 ${CARD_H / 2})`}
          fontFamily="var(--font-mono, ui-monospace), monospace"
          fontSize="6"
          letterSpacing="2.2"
          fill={S.ink}
          fillOpacity=".55"
          textAnchor="middle"
        >
          {formLabel}
        </text>
      </g>
    );
  }, [S.ink, formLabel]);

  /* ── derived display ── */
  const lit = phase === "reading" || phase === "accepted" || phase === "jammed";
  const showHead = phase === "idle" && !full;
  const hovered = hoverCol !== null ? punches[hoverCol] : undefined;
  const cardClass = ejecting ? u("out") : u("in");

  const status =
    phase === "reading"
      ? `Leyendo · col ${String(readCol + 1).padStart(2, "0")}`
      : phase === "jammed"
        ? message
        : phase === "accepted"
          ? message
          : phase === "rejected"
            ? message
            : full
              ? `Tarjeta llena · ${max} col`
              : `Listo · col ${String(cursor + 1).padStart(2, "0")} / ${max}`;

  const isError = phase === "jammed" || phase === "rejected";

  return (
    <div className={cn("ccr-punch-root", className)}>
      <style>{`
        @keyframes ${u("pop")}{0%{transform:scale(.2);opacity:0}60%{transform:scale(1.25);opacity:1}100%{transform:scale(1)}}
        .${u("hole")}{transform-box:fill-box;transform-origin:center;animation:${u("pop")} 220ms cubic-bezier(.34,1.56,.64,1) both}
        @keyframes ${u("ink")}{0%{opacity:0;transform:translateY(-3px)}100%{opacity:1;transform:none}}
        .${u("glyph")}{animation:${u("ink")} 240ms ease-out both}
        @keyframes ${u("strikeK")}{0%{transform:translateY(0)}35%{transform:translateY(5px)}100%{transform:translateY(0)}}
        .${u("strike")} .${u("die")}{animation:${u("strikeK")} 140ms cubic-bezier(.3,.7,.4,1)}
        @keyframes ${u("jamK")}{0%,100%{transform:translateX(0)}12%{transform:translateX(-9px) rotate(-.5deg)}30%{transform:translateX(8px) rotate(.4deg)}48%{transform:translateX(-5px)}66%{transform:translateX(3px)}84%{transform:translateX(-1px)}}
        .${u("jam")}{animation:${u("jamK")} 480ms cubic-bezier(.36,.07,.19,.97)}
        @keyframes ${u("inK")}{from{transform:translateY(26px) rotate(.6deg);opacity:0}to{transform:none;opacity:1}}
        @keyframes ${u("outK")}{to{transform:translateY(-40px) rotate(-1.2deg);opacity:0}}
        .${u("in")}{animation:${u("inK")} 420ms cubic-bezier(.22,1,.36,1) both}
        .${u("out")}{animation:${u("outK")} 260ms cubic-bezier(.55,0,.75,.2) both}
        @keyframes ${u("stampK")}{0%{transform:scale(1.9) rotate(-4deg);opacity:0}55%{transform:scale(.94) rotate(-9deg);opacity:1}100%{transform:scale(1) rotate(-8deg);opacity:1}}
        .${u("stamp")}{transform-box:fill-box;transform-origin:center;animation:${u("stampK")} 360ms cubic-bezier(.2,.9,.3,1.2) both}
        @keyframes ${u("blink")}{50%{opacity:.25}}
        .${u("blink")}{animation:${u("blink")} 1s steps(1) infinite}
        @media (prefers-reduced-motion: reduce){
          .${u("hole")},.${u("glyph")},.${u("in")},.${u("out")},.${u("stamp")},.${u("jam")},.${u("strike")} .${u("die")}{animation:none!important}
          .${u("blink")}{animation:none}
        }
      `}</style>

      <div className="ccr-punch-label-row">
        <label htmlFor={inputId} className="ccr-punch-label">
          {label}
        </label>
        <span className="ccr-punch-col-count">
          {value.length}/{max} col
        </span>
      </div>

      <div
        ref={wrapRef}
        className="ccr-punch-card-wrap"
        onPointerMove={onMove}
        onPointerLeave={() => setHoverCol(null)}
      >
        <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="ccr-punch-svg" aria-hidden="true">
          <defs>
            <filter id={u("paper")} x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" seed="4" />
              <feColorMatrix type="saturate" values="0" />
              <feComponentTransfer>
                <feFuncA type="table" tableValues="0 .5" />
              </feComponentTransfer>
            </filter>
            <filter id={u("ink")} x="-10%" y="-30%" width="120%" height="160%">
              <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="9" result="n" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 1.75" result="m" />
              <feComposite in="SourceGraphic" in2="m" operator="in" />
            </filter>
            <filter id={u("glow")} x="-200%" y="-60%" width="500%" height="220%">
              <feGaussianBlur stdDeviation="2.4" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id={u("shadow")} x="-10%" y="-10%" width="120%" height="140%">
              <feDropShadow dx="0" dy="10" stdDeviation="11" floodColor="#000" floodOpacity=".32" />
            </filter>
            <linearGradient id={u("beam")} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fbbf24" stopOpacity="0" />
              <stop offset=".5" stopColor="#fde68a" stopOpacity=".55" />
              <stop offset="1" stopColor="#fbbf24" stopOpacity="0" />
            </linearGradient>
            <linearGradient id={u("sheen")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity=".35" />
              <stop offset=".12" stopColor="#fff" stopOpacity="0" />
              <stop offset=".9" stopColor="#000" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity=".1" />
            </linearGradient>
            <linearGradient id={u("steel")} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#52575f" />
              <stop offset=".35" stopColor="#e9ecf0" />
              <stop offset=".65" stopColor="#a3a9b2" />
              <stop offset="1" stopColor="#4b5058" />
            </linearGradient>
            <linearGradient id={u("housing")} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3a3d43" />
              <stop offset="1" stopColor="#1d1f23" />
            </linearGradient>
            <clipPath id={u("card")}>
              <path d={`M 22 0 H ${CARD_W} V ${CARD_H} H 0 V 22 Z`} />
            </clipPath>
          </defs>

          <g key={cardGen} className={cardClass}>
            <path d={`M 22 0 H ${CARD_W} V ${CARD_H} H 0 V 22 Z`} fill={S.paper} filter={`url(#${u("shadow")})`} />
            <g clipPath={`url(#${u("card")})`}>
              <rect
                x="0"
                y="0"
                width={CARD_W}
                height={CARD_H}
                filter={`url(#${u("paper")})`}
                opacity=".14"
                style={{ mixBlendMode: "multiply" }}
              />
              <rect x="0" y="0" width={CARD_W} height={CARD_H} fill={`url(#${u("sheen")})`} />
            </g>
            <path d={`M 22 0 H ${CARD_W} V ${CARD_H} H 0 V 22 Z`} fill="none" stroke={S.edge} strokeWidth="1" />

            {face}

            {focused && showHead && (
              <rect x={colX(cursor) - PITCH / 2} y="1" width={PITCH} height={CARD_H - 2} fill={S.ink} opacity=".07" />
            )}
            {hoverCol !== null && (
              <rect x={colX(hoverCol) - PITCH / 2} y="1" width={PITCH} height={CARD_H - 2} fill={S.ink} opacity=".1" />
            )}

            <g
              fontFamily="var(--font-mono, ui-monospace), SFMono-Regular, Menlo, monospace"
              fontSize="9"
              fontWeight="600"
              textAnchor="middle"
            >
              {punches.map((p, c) => (
                <text
                  key={`g${c}-${value[c]}`}
                  x={colX(c)}
                  y="13"
                  className={u("glyph")}
                  fill={p.lace ? "#b91c1c" : "#1c1917"}
                  fillOpacity=".86"
                >
                  {p.glyph === " " ? "" : p.glyph}
                </text>
              ))}
            </g>

            {punches.map((p, c) => {
              const isLit = lit && c <= readCol && !(phase === "jammed" && c === jamCol);
              const isJam = phase === "jammed" && c === jamCol;
              return p.rows.map((r) => (
                <rect
                  key={`h${c}-${r}-${value[c]}`}
                  className={u("hole")}
                  x={colX(c) - HOLE_W / 2}
                  y={rowY(r) - HOLE_H / 2}
                  width={HOLE_W}
                  height={HOLE_H}
                  rx=".7"
                  fill={isJam ? "#ef4444" : isLit ? "#fde68a" : "#17130d"}
                  filter={isLit || isJam ? `url(#${u("glow")})` : undefined}
                  style={{
                    animationDelay: `${Math.max(0, (punchedAt.current[c] ?? 0) - performance.now())}ms`,
                    transition: "fill 120ms",
                  }}
                />
              ));
            })}

            {phase === "reading" && (
              <rect x={colX(readCol) - 14} y="-6" width="28" height={CARD_H + 12} fill={`url(#${u("beam")})`} />
            )}
            {phase === "jammed" && jamCol >= 0 && (
              <g>
                <rect
                  x={colX(jamCol) - PITCH / 2 - 1}
                  y="-3"
                  width={PITCH + 2}
                  height={CARD_H + 6}
                  rx="2"
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="1.4"
                  strokeDasharray="3 2"
                />
              </g>
            )}

            {(phase === "accepted" || phase === "rejected") && (
              <g className={u("stamp")} filter={`url(#${u("ink")})`}>
                <g transform={`translate(${CARD_W * 0.62} ${CARD_H * 0.55})`}>
                  <rect
                    x="-118"
                    y="-34"
                    width="236"
                    height="68"
                    rx="7"
                    fill="none"
                    stroke={phase === "accepted" ? "#15803d" : "#b91c1c"}
                    strokeWidth="5"
                  />
                  <rect
                    x="-110"
                    y="-26"
                    width="220"
                    height="52"
                    rx="4"
                    fill="none"
                    stroke={phase === "accepted" ? "#15803d" : "#b91c1c"}
                    strokeWidth="1.6"
                  />
                  <text
                    x="0"
                    y="11"
                    textAnchor="middle"
                    fontFamily="var(--font-mono, ui-monospace), monospace"
                    fontWeight="800"
                    fontSize="32"
                    letterSpacing="5"
                    fill={phase === "accepted" ? "#15803d" : "#b91c1c"}
                  >
                    {phase === "accepted" ? acceptedStamp : rejectedStamp}
                  </text>
                </g>
              </g>
            )}
          </g>

          <g
            ref={headRef}
            style={{
              transform: `translateX(${colX(cursor)}px)`,
              transition: reduced.current ? undefined : "transform 260ms cubic-bezier(.34,1.56,.64,1), opacity 200ms",
              opacity: showHead && !ejecting ? 1 : 0,
            }}
          >
            <g className={u("die")}>
              <rect
                x="-11"
                y="-33"
                width="22"
                height="17"
                rx="3.5"
                fill={`url(#${u("housing")})`}
                stroke="#000"
                strokeOpacity=".5"
                strokeWidth=".6"
              />
              <rect x="-10.4" y="-32.4" width="20.8" height="3" rx="1.5" fill="#fff" opacity=".12" />
              <rect
                x="-2.75"
                y="-16.5"
                width="5.5"
                height="11"
                rx=".8"
                fill={`url(#${u("steel")})`}
                stroke="#000"
                strokeOpacity=".35"
                strokeWidth=".4"
              />
              <circle cx="0" cy="-24.5" r="2.6" fill="#000" opacity=".55" />
              <circle
                cx="0"
                cy="-24.5"
                r="1.9"
                fill={focused ? "#fbbf24" : "#57534e"}
                filter={focused ? `url(#${u("glow")})` : undefined}
                className={focused ? u("blink") : undefined}
              />
            </g>
          </g>
        </svg>

        <canvas ref={canvasRef} aria-hidden="true" className="ccr-punch-canvas" />

        {hoverCol !== null && (
          <div
            className={cn("ccr-punch-hover-tip", hoverCol < 10 ? "is-left" : hoverCol > 69 ? "is-right" : "")}
            style={{ left: `${((colX(hoverCol) - VB.x) / VB.w) * 100}%` }}
          >
            <span className="ccr-punch-hover-muted">COL {String(hoverCol + 1).padStart(2, "0")}</span>
            {hovered ? (
              <>
                <span className="ccr-punch-hover-sep">·</span>
                <span className={hovered.lace ? "ccr-punch-hover-laced" : ""}>
                  {hovered.glyph === " " ? "␠" : hovered.lace ? value[hoverCol] : hovered.glyph}
                </span>
                <span className="ccr-punch-hover-sep">→</span>
                <span className={hovered.lace ? "ccr-punch-hover-laced" : ""}>{codeLabel(hovered)}</span>
              </>
            ) : (
              <span className="ccr-punch-hover-muted" style={{ marginLeft: 6 }}>
                sin perforar
              </span>
            )}
          </div>
        )}

        <input
          ref={inputRef}
          id={inputId}
          name={name}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          maxLength={max}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-describedby={`${inputId}-status`}
          onChange={(e) => update(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSelect={(e) => {
            const el = e.currentTarget;
            const end = el.value.length;
            if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              read();
            }
            if (e.key === "Escape" && value) {
              e.preventDefault();
              newCard();
            }
          }}
          className="ccr-punch-hidden-input"
        />
      </div>

      <div
        className={cn(
          "ccr-punch-readout",
          focused && "is-focused",
          isError ? "is-error" : phase === "accepted" ? "is-accepted" : "",
        )}
        onClick={() => inputRef.current?.focus()}
      >
        <span aria-hidden="true" className="ccr-punch-prompt">
          &gt;
        </span>
        <span className="ccr-punch-readout-text">
          {value ? (
            Array.from(value).map((ch, i) =>
              punches[i].lace ? (
                <span key={i} className="ccr-punch-laced-char">
                  {ch}
                </span>
              ) : (
                <React.Fragment key={i}>{punches[i].glyph}</React.Fragment>
              ),
            )
          ) : (
            <span className="ccr-punch-placeholder">{placeholder}</span>
          )}
          {focused && phase === "idle" && !full && (
            <span aria-hidden="true" className={cn("ccr-punch-caret", u("blink"))} />
          )}
        </span>
        {last && phase === "idle" && (
          <span className="ccr-punch-last-code">
            {last.glyph === " " ? "␠" : last.glyph} → {codeLabel(last)}
          </span>
        )}
      </div>

      <div className="ccr-punch-footer">
        <span
          id={`${inputId}-status`}
          aria-live="polite"
          className={cn(
            "ccr-punch-status",
            phase === "accepted"
              ? "is-accepted"
              : isError
                ? "is-error"
                : phase === "reading"
                  ? "is-reading"
                  : "",
          )}
        >
          <span className={cn("ccr-punch-status-dot", phase === "reading" && u("blink"))} />
          <span className="ccr-punch-status-text">{status}</span>
        </span>
        <div className="ccr-punch-actions">
          <button
            type="button"
            onClick={newCard}
            disabled={disabled || (!value && phase === "idle")}
            className="ccr-punch-btn-secondary"
          >
            {newCardLabel}
            <kbd className="ccr-punch-kbd">esc</kbd>
          </button>
          <button
            type="button"
            onClick={read}
            disabled={disabled || phase === "reading"}
            className="ccr-punch-btn-primary"
          >
            <span>{phase === "reading" ? readingLabel : feedReaderLabel}</span>
            <kbd className="ccr-punch-kbd">⏎</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}

export default PunchCardInput;
