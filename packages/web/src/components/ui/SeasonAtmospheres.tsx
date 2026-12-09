/** Summer Neon and Halloween layers. Always mounted; styles/seasonEvents.css shows each only while its event runs. */
const FIREFLIES = Array.from({ length: 16 }, (_, i) => ({
  left: (i * 41) % 100,
  delay: -((i * 1.9) % 12),
  duration: 12 + ((i * 7) % 10),
  size: 4 + ((i * 3) % 5),
  hue: i % 3,
  drift: ((i % 2) ? 1 : -1) * (20 + ((i * 13) % 60)),
}));

const BATS = Array.from({ length: 5 }, (_, i) => ({
  top: 8 + ((i * 17) % 50),
  delay: -((i * 7.3) % 30),
  duration: 22 + ((i * 5) % 12),
  size: 22 + ((i * 7) % 16),
}));

export function SeasonAtmospheres() {
  return (
    <>
      <div className="season-summer" aria-hidden="true">
        {FIREFLIES.map((fly, index) => (
          <i key={index} data-hue={fly.hue} style={{
            left: `${fly.left}%`, width: fly.size, height: fly.size,
            animationDelay: `${fly.delay}s, ${fly.delay / 3}s`, animationDuration: `${fly.duration}s, 2.4s`,
            '--fly-drift': `${fly.drift}px`,
          } as React.CSSProperties} />
        ))}
      </div>
      <div className="season-halloween" aria-hidden="true">
        {BATS.map((bat, index) => (
          <i key={index} style={{
            top: `${bat.top}%`, width: bat.size, height: bat.size / 2,
            animationDelay: `${bat.delay}s, ${bat.delay / 4}s`, animationDuration: `${bat.duration}s, 0.5s`,
          } as React.CSSProperties} />
        ))}
      </div>
    </>
  );
}
