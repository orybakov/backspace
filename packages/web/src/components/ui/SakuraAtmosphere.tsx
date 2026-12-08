/** Spring event petals. Always mounted; styles/sakuraBloom.css shows them only while the event runs. */
const PETALS = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: -((i * 2.3) % 14),
  duration: 11 + ((i * 5) % 9),
  size: 8 + ((i * 3) % 7),
  drift: ((i % 2) ? 1 : -1) * (30 + ((i * 11) % 50)),
}));

export function SakuraAtmosphere() {
  return (
    <div className="sakura-atmosphere" aria-hidden="true">
      {PETALS.map((petal, index) => (
        <i key={index} style={{
          left: `${petal.left}%`, width: petal.size, height: petal.size * 0.8,
          animationDelay: `${petal.delay}s`, animationDuration: `${petal.duration}s`,
          '--petal-drift': `${petal.drift}px`,
        } as React.CSSProperties} />
      ))}
    </div>
  );
}
