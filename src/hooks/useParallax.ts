import { useEffect, useRef, useState } from 'react';

export interface ParallaxOffset {
  x: number; // -1 to 1
  y: number; // -1 to 1
}

export function useParallax(enabled = true) {
  const [offset, setOffset] = useState<ParallaxOffset>({ x: 0, y: 0 });
  const targetRef = useRef<ParallaxOffset>({ x: 0, y: 0 });
  const currentRef = useRef<ParallaxOffset>({ x: 0, y: 0 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      targetRef.current = {
        x: Math.max(-1, Math.min(1, nx)),
        y: Math.max(-1, Math.min(1, ny)),
      };
    };

    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      // Gamma: left/right tilt (-45..45), Beta: front/back tilt (centered around ~45deg phone hold)
      const nx = Math.max(-1, Math.min(1, e.gamma / 30));
      const ny = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
      targetRef.current = { x: nx, y: ny };
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('deviceorientation', handleOrientation, { passive: true });

    const tick = () => {
      const curr = currentRef.current;
      const tgt = targetRef.current;
      const dx = tgt.x - curr.x;
      const dy = tgt.y - curr.y;

      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        currentRef.current = {
          x: curr.x + dx * 0.075,
          y: curr.y + dy * 0.075,
        };
        setOffset({ ...currentRef.current });
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('deviceorientation', handleOrientation);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [enabled]);

  return offset;
}

export async function requestGyroPermissionIfNeeded(): Promise<void> {
  try {
    const devOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      await devOrient.requestPermission();
    }
  } catch {
    // Ignore when permission API is unavailable or declined
  }
}
