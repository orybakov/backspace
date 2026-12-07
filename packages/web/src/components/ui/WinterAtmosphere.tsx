import { useEffect, useRef } from 'react';
import { useWinterEvent } from '../../hooks/useWinterEvent';
import snowflakeUrl from '../../assets/winter/frost/snowflake.webp';

/** depth 0 = far haze, 1 = soft mid flakes, 2 = a few painted crystals close to the viewer. */
interface Flake { x: number; y: number; r: number; speed: number; sway: number; phase: number; alpha: number; depth: 0 | 1 | 2; spin: number; angle: number }

const QUIET_QUERIES = ['(prefers-reduced-motion: reduce)', '(forced-colors: active)'];

export function motionAllowed(root: HTMLElement) {
  return root.dataset.animations !== 'off' && !QUIET_QUERIES.some(query => window.matchMedia?.(query).matches);
}

export function watchMotion(root: HTMLElement, sync: () => void) {
  const observer = new MutationObserver(sync);
  observer.observe(root, { attributes: true, attributeFilter: ['data-animations'] });
  document.addEventListener('visibilitychange', sync);
  const queries = QUIET_QUERIES.map(query => window.matchMedia?.(query)).filter(Boolean) as MediaQueryList[];
  for (const query of queries) query.addEventListener?.('change', sync);
  return () => {
    for (const query of queries) query.removeEventListener?.('change', sync);
    observer.disconnect();
    document.removeEventListener('visibilitychange', sync);
  };
}

function makeFlake(width: number, height: number, depth: 0 | 1 | 2, anywhere: boolean): Flake {
  const near = depth === 2;
  return {
    depth,
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -20,
    r: depth === 0 ? 0.5 + Math.random() * 0.8 : depth === 1 ? 1.1 + Math.random() * 1.5 : 5 + Math.random() * 4,
    speed: depth === 0 ? 9 + Math.random() * 10 : depth === 1 ? 20 + Math.random() * 22 : 34 + Math.random() * 20,
    sway: depth === 0 ? 4 + Math.random() * 6 : 10 + Math.random() * 18,
    phase: Math.random() * Math.PI * 2,
    alpha: depth === 0 ? 0.18 + Math.random() * 0.22 : depth === 1 ? 0.35 + Math.random() * 0.35 : 0.45 + Math.random() * 0.25,
    spin: near ? (Math.random() - 0.5) * 0.6 : 0,
    angle: Math.random() * Math.PI,
  };
}

/** Event-only layered snowfall over the whole window; decorative, never interactive. */
export function WinterAtmosphere() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const enabled = useWinterEvent();

  useEffect(() => {
    const root = document.documentElement;
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!enabled || !canvas || !context) return;
    const sprite = new Image();
    sprite.src = snowflakeUrl;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const area = width * height;
      const far = Math.min(90, Math.round(area / 16000));
      const mid = Math.min(60, Math.round(area / 26000));
      const near = width < 700 ? 2 : Math.min(7, Math.round(area / 260000));
      flakes = [
        ...Array.from({ length: far }, () => makeFlake(width, height, 0, true)),
        ...Array.from({ length: mid }, () => makeFlake(width, height, 1, true)),
        ...Array.from({ length: near }, () => makeFlake(width, height, 2, true)),
      ];
    };

    const draw = (time: number) => {
      const delta = Math.min((time - last) / 1000, 0.05);
      last = time;
      context.clearRect(0, 0, width, height);
      context.fillStyle = '#eef8ff';
      for (let index = 0; index < flakes.length; index++) {
        let flake = flakes[index]!;
        flake.y += flake.speed * delta;
        flake.phase += delta * (0.5 + flake.depth * 0.2);
        flake.angle += flake.spin * delta;
        if (flake.y > height + 24) flake = flakes[index] = makeFlake(width, height, flake.depth, false);
        const x = flake.x + Math.sin(flake.phase) * flake.sway;
        context.globalAlpha = flake.alpha;
        if (flake.depth === 2 && sprite.complete && sprite.naturalWidth) {
          context.save();
          context.globalCompositeOperation = 'lighter';
          context.translate(x, flake.y);
          context.rotate(flake.angle);
          context.drawImage(sprite, -flake.r, -flake.r, flake.r * 2, flake.r * 2);
          context.restore();
        } else {
          context.beginPath();
          context.arc(x, flake.y, flake.r, 0, Math.PI * 2);
          context.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, width, height);
      if (document.hidden || !motionAllowed(root)) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };

    resize();
    sync();
    const onResize = () => { resize(); sync(); };
    const unwatch = watchMotion(root, sync);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      unwatch();
      window.removeEventListener('resize', onResize);
    };
  }, [enabled]);

  if (!enabled) return null;
  return <div className="winter-atmosphere" aria-hidden="true">
    <canvas ref={canvasRef} />
  </div>;
}
