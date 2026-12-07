import { useEffect, useRef } from 'react';

interface Flake { x: number; y: number; r: number; speed: number; sway: number; phase: number; alpha: number }

const QUIET_QUERIES = ['(prefers-reduced-motion: reduce)', '(forced-colors: active)'];

function motionAllowed(root: HTMLElement) {
  return root.dataset.animations !== 'off' && !QUIET_QUERIES.some(query => window.matchMedia?.(query).matches);
}

/** Event-only snowfall and the occasional sleigh; decorative and never interactive. */
export function WinterAtmosphere() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const root = document.documentElement;
  const enabled = root.dataset.event === 'winter-lights';

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!enabled || !canvas || !context) return;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * ratio;
      canvas.height = window.innerHeight * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.min(140, Math.round(window.innerWidth * window.innerHeight / 9000));
      flakes = Array.from({ length: count }, () => {
        const depth = Math.random();
        return {
          x: Math.random() * window.innerWidth, y: Math.random() * window.innerHeight,
          r: 0.6 + depth * 2.2, speed: 12 + depth * 38, sway: 6 + depth * 18,
          phase: Math.random() * Math.PI * 2, alpha: 0.25 + depth * 0.55,
        };
      });
    };

    const draw = (time: number) => {
      const delta = Math.min((time - last) / 1000, 0.05);
      last = time;
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const flake of flakes) {
        flake.y += flake.speed * delta;
        flake.phase += delta * 0.8;
        if (flake.y > window.innerHeight + 4) { flake.y = -4; flake.x = Math.random() * window.innerWidth; }
        context.globalAlpha = flake.alpha;
        context.beginPath();
        context.arc(flake.x + Math.sin(flake.phase) * flake.sway, flake.y, flake.r, 0, Math.PI * 2);
        context.fill();
      }
      frame = requestAnimationFrame(draw);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (document.hidden || !motionAllowed(root)) return;
      context.fillStyle = '#f2fbff';
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };

    resize();
    sync();
    const onResize = () => { resize(); sync(); };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-animations'] });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', sync);
    const queries = QUIET_QUERIES.map(query => window.matchMedia?.(query)).filter(Boolean) as MediaQueryList[];
    for (const query of queries) query.addEventListener?.('change', sync);
    return () => {
      for (const query of queries) query.removeEventListener?.('change', sync);
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [enabled, root]);

  if (!enabled) return null;
  return <div className="winter-atmosphere" aria-hidden="true">
    <canvas ref={canvasRef} />
    <div className="winter-sleigh" />
  </div>;
}
