"use client";

import { useEffect, useRef } from "react";

const LINES = 18;
const SAMPLES = 168;
const TURN = Math.PI * 2;

/**
 * A living banknote rosette. It ripples on its own, and each of its six parts swells as a passcode digit is typed.
 * Drawn on a canvas at 30 frames a second, which is smooth for slow movement and easy on the battery.
 */
export function Engraving({ filled = 0 }: { filled?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef(filled);
  const redraw = useRef<() => void>(undefined);
  useEffect(() => {
    target.current = filled;
    redraw.current?.();
  }, [filled]);

  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const level = Array<number>(6).fill(0);
    const field = Array<number>(SAMPLES).fill(0);
    let frame = 0;
    let before = 0;

    const draw = (ms: number) => {
      const t = ms / 1000;
      const size = el.clientWidth;
      if (!size) return;
      const scale = Math.min(2, devicePixelRatio || 1) * size;
      if (el.width !== Math.round(scale)) el.width = el.height = Math.round(scale);
      const s = el.width;
      const ease = still ? 1 : 0.2;
      for (let i = 0; i < 6; i++) level[i] += ((i < target.current ? 1 : 0) - level[i]) * ease;
      for (let i = 0; i < SAMPLES; i++) {
        const a = (i / SAMPLES) * TURN;
        const part = (i / SAMPLES) * 6;
        let typed = 0;
        for (let k = 0; k < 6; k++) {
          const gap = Math.abs(part - k - 0.5);
          typed += level[k] * Math.exp(-((Math.min(gap, 6 - gap) / 0.46) ** 2));
        }
        const idle = 0.34 + 0.3 * Math.sin(3 * a + 0.9 * t) * Math.cos(2 * a - 0.6 * t) + 0.13 * Math.sin(7 * a - 1.3 * t);
        field[i] = Math.min(1.2, Math.max(0, idle) * 0.85 + typed * 0.6);
      }
      g.clearRect(0, 0, s, s);
      g.strokeStyle = getComputedStyle(el).color;
      g.lineWidth = Math.max(1, s * 0.0027);
      g.lineJoin = "round";
      for (let k = 0; k < LINES; k++) {
        const u = k / (LINES - 1);
        g.beginPath();
        for (let i = 0; i < SAMPLES; i++) {
          const a = (i / SAMPLES) * TURN - Math.PI / 2;
          const r = s * (0.285 + u * (0.065 + 0.105 * field[i]) + 0.006 * Math.sin(14 * a + u * 9 + 0.8 * t));
          g.lineTo(s / 2 + r * Math.cos(a), s / 2 + r * Math.sin(a));
        }
        g.closePath();
        g.stroke();
      }
    };

    if (still) {
      redraw.current = () => draw(0);
      draw(0);
      return () => { redraw.current = undefined; };
    }
    const loop = (ms: number) => {
      frame = requestAnimationFrame(loop);
      if (ms - before < 31) return;
      before = ms;
      draw(ms);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  return <canvas ref={canvas} className="engraving" aria-hidden="true" />;
}
