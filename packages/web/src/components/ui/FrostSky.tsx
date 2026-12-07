import { useEffect, useRef } from 'react';
import { useWinterEvent } from '../../hooks/useWinterEvent';
import { motionAllowed, watchMotion } from './WinterAtmosphere';
import sleighUrl from '../../assets/winter/frost/sleigh.webp';
import goldUrl from '../../assets/winter/frost/firework-gold.webp';
import roseUrl from '../../assets/winter/frost/firework-rose.webp';
import snowflakeUrl from '../../assets/winter/frost/snowflake.webp';

interface Burst { image: HTMLImageElement; x: number; y: number; size: number; born: number }
interface Crystal { x: number; y: number; size: number; speed: number; phase: number; angle: number; spin: number }
interface Spark { x: number; y: number; vx: number; vy: number; born: number; life: number; r: number }

const SLEIGH_FIRST = [25_000, 60_000] as const;
const SLEIGH_EVERY = [180_000, 300_000] as const;
const FIREWORK_EVERY = [11_000, 24_000] as const;
const FLIGHT_MS = 16_000;
const LAUNCH_MS = 700;
const BURST_MS = 2600;

const between = ([min, max]: readonly [number, number]) => min + Math.random() * (max - min);
const loadImage = (src: string) => { const image = new Image(); image.src = src; return image; };

/**
 * Painted sky behind a channel header: drifting aurora, twinkling stars, hanging ornaments,
 * rare fireworks over the town and Ded Moroz's sleigh every 3-5 minutes with a golden trail.
 * Purely decorative, sits under the header controls and never takes pointer events.
 */
export function FrostSky() {
  const enabled = useWinterEvent();
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const host = hostRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!enabled || !host || !canvas || !context) return;
    const sleigh = loadImage(sleighUrl);
    const shells = [loadImage(goldUrl), loadImage(roseUrl)];
    const flake = loadImage(snowflakeUrl);
    let crystals: Crystal[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let running = false;
    let flight: { start: number; rise: number; lane: number } | null = null;
    let bursts: Burst[] = [];
    let sparks: Spark[] = [];
    const timers = new Set<number>();

    const later = (delay: number, run: () => void) => {
      const id = window.setTimeout(() => { timers.delete(id); run(); }, delay);
      timers.add(id);
    };
    const resize = () => {
      const rect = host.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      crystals = Array.from({ length: width < 600 ? 2 : 5 }, () => newCrystal(true));
    };
    const newCrystal = (anywhere: boolean): Crystal => ({
      x: width * (0.25 + Math.random() * 0.7), y: anywhere ? Math.random() * height : -16, size: 9 + Math.random() * 8,
      speed: 9 + Math.random() * 8, phase: Math.random() * 6.3, angle: Math.random() * 3.1, spin: (Math.random() - 0.5) * 0.5,
    });
    let last = 0;

    const draw = (now: number) => {
      const delta = Math.min((now - (last || now)) / 1000, 0.05);
      last = now;
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = 'lighter';
      if (flake.complete && flake.naturalWidth) {
        for (let index = 0; index < crystals.length; index++) {
          const crystal = crystals[index]!;
          crystal.y += crystal.speed * delta;
          crystal.phase += delta * 0.6;
          crystal.angle += crystal.spin * delta;
          if (crystal.y > height + 16) crystals[index] = newCrystal(false);
          context.save();
          context.globalAlpha = 0.6;
          context.translate(crystal.x + Math.sin(crystal.phase) * 10, crystal.y);
          context.rotate(crystal.angle);
          context.drawImage(flake, -crystal.size / 2, -crystal.size / 2, crystal.size, crystal.size);
          context.restore();
        }
      }
      bursts = bursts.filter(burst => now - burst.born < LAUNCH_MS + BURST_MS);
      for (const burst of bursts) {
        const age = now - burst.born;
        if (age < 0) continue;
        if (age < LAUNCH_MS) {
          const t = age / LAUNCH_MS;
          const y = height + 6 - (height + 6 - burst.y) * (1 - (1 - t) ** 2);
          context.globalAlpha = 0.9;
          context.fillStyle = '#ffe3a1';
          context.beginPath();
          context.arc(burst.x, y, 1.4, 0, Math.PI * 2);
          context.fill();
          context.globalAlpha = 0.25;
          context.fillRect(burst.x - 0.5, y, 1, Math.min(18, height - y));
          continue;
        }
        const t = (age - LAUNCH_MS) / BURST_MS;
        const scale = 0.25 + 0.75 * (1 - (1 - Math.min(t * 2.2, 1)) ** 3);
        context.globalAlpha = Math.min(1, t * 6) * (1 - t) ** 1.4;
        const size = burst.size * scale;
        if (burst.image.complete && burst.image.naturalWidth) {
          context.drawImage(burst.image, burst.x - size / 2, burst.y - size / 2 + t * 8, size, size);
        }
      }
      if (flight) {
        const t = (now - flight.start) / FLIGHT_MS;
        if (t >= 1) flight = null;
        else if (sleigh.complete && sleigh.naturalWidth) {
          const w = Math.min(230, Math.max(150, width * 0.17));
          const h = w * sleigh.naturalHeight / sleigh.naturalWidth;
          const x = -w + (width + w * 2) * t;
          const y = flight.lane - flight.rise * t + Math.sin(t * Math.PI * 2) * 4;
          const fade = Math.min(1, t * 10, (1 - t) * 10);
          for (let i = 0; i < 2; i++) {
            sparks.push({
              x: x + w * (0.18 + Math.random() * 0.08), y: y + h * (0.62 + Math.random() * 0.12),
              vx: -12 - Math.random() * 18, vy: 4 + Math.random() * 10, born: now, life: 1100 + Math.random() * 1300, r: 0.6 + Math.random() * 1.3,
            });
          }
          context.globalCompositeOperation = 'source-over';
          context.globalAlpha = 0.92 * fade;
          context.drawImage(sleigh, x, y, w, h);
          context.globalCompositeOperation = 'lighter';
        }
      }
      sparks = sparks.filter(spark => now - spark.born < spark.life);
      context.fillStyle = '#ffd98a';
      for (const spark of sparks) {
        const age = (now - spark.born) / 1000;
        const t = (now - spark.born) / spark.life;
        context.globalAlpha = (1 - t) * (0.55 + 0.45 * Math.sin(now / 70 + spark.x));
        context.beginPath();
        context.arc(spark.x + spark.vx * age, spark.y + spark.vy * age, spark.r, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
      frame = requestAnimationFrame(draw);
    };
    const start = () => {
      if (running) return;
      running = true;
      last = 0;
      frame = requestAnimationFrame(draw);
      later(between([4_000, 9_000]), launchFirework);
      later(between(SLEIGH_FIRST), flySleigh);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      flight = null;
      bursts = [];
      sparks = [];
      context.clearRect(0, 0, width, height);
    };

    const launchFirework = () => {
      later(between(FIREWORK_EVERY), launchFirework);
      if (width < 360) return;
      // Over the mountains and the ice castle: high in the sky, clear of the title row and the controls.
      const count = Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const size = Math.min(height * 1.05, 150) * (0.7 + Math.random() * 0.4);
        bursts.push({
          image: shells[Math.random() < 0.6 ? 0 : 1]!, size, born: performance.now() + i * 450,
          x: width * (0.32 + Math.random() * 0.4), y: height * (0.18 + Math.random() * 0.14),
        });
      }
    };
    const flySleigh = () => {
      later(between(SLEIGH_EVERY), flySleigh);
      if (width < 360) return;
      flight = { start: performance.now(), lane: height * (0.12 + Math.random() * 0.12), rise: height * 0.1 };
    };

    const sync = () => {
      if (motionAllowed(root) && !document.hidden) start();
      else stop();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const unwatch = watchMotion(root, sync);
    sync();
    return () => {
      stop();
      observer.disconnect();
      unwatch();
    };
  }, [enabled]);

  if (!enabled) return null;
  return <div ref={hostRef} className="frost-sky" aria-hidden="true">
    <i className="frost-sky-aurora" />
    <i className="frost-sky-stars" />
    <i className="frost-sky-stars frost-sky-stars-b" />
    <canvas ref={canvasRef} />
    <i className="frost-sky-scrim" />
    <i className="frost-branch frost-branch-tl" />
    <i className="frost-branch frost-branch-tr" />
    <i className="frost-pendant frost-pendant-star" />
    <i className="frost-pendant frost-pendant-lantern" />
    <i className="frost-pendant frost-pendant-star frost-pendant-small" />
  </div>;
}
