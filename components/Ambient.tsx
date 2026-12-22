"use client";

import { useMemo } from "react";

/**
 * Subtle drifting stars / snowflakes. Purely decorative, pointer-events: none,
 * and switched off entirely by the prefers-reduced-motion CSS rules.
 */
export default function Ambient() {
  const flakes = useMemo(() => {
    // Deterministic pseudo-random layout so server and client markup agree.
    let seed = 20251225;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    return Array.from({ length: 16 }, (_, i) => ({
      id: i,
      left: Math.round(rand() * 100),
      size: 4 + Math.round(rand() * 6),
      duration: 26 + Math.round(rand() * 26),
      delay: -Math.round(rand() * 40),
      drift: Math.round((rand() - 0.5) * 80),
      opacity: 0.25 + rand() * 0.35,
    }));
  }, []);

  const stars = useMemo(() => {
    let seed = 777;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    return Array.from({ length: 14 }, (_, i) => ({
      id: i,
      left: Math.round(rand() * 96) + 2,
      top: Math.round(rand() * 55) + 2,
      size: 2 + Math.round(rand() * 3),
      duration: 4 + Math.round(rand() * 5),
      delay: Math.round(rand() * 6),
    }));
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {stars.map((s) => (
        <span
          key={`star-${s.id}`}
          className="ambient-star absolute rounded-full bg-lavender-300"
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            animationDuration: `${s.duration}s`,
            animationDelay: `${s.delay}s`,
          }}
        />
      ))}
      {flakes.map((f) => (
        <span
          key={`flake-${f.id}`}
          className="ambient-flake absolute top-0 rounded-full bg-white shadow-[0_0_6px_rgba(154,123,208,0.35)]"
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift-x": `${f.drift}px`,
              "--flake-opacity": f.opacity,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
