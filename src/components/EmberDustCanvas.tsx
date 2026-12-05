import { useEffect, useRef } from 'react';

interface EmberDustCanvasProps {
  emberIntensity: number;
  dustIntensity: number;
  rainVisible: boolean;
  parallaxX: number;
  parallaxY: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  kind: 'dust' | 'ember' | 'rain';
}

export function EmberDustCanvas({
  emberIntensity,
  dustIntensity,
  rainVisible,
  parallaxX,
  parallaxY,
}: EmberDustCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const configRef = useRef({ emberIntensity, dustIntensity, rainVisible, parallaxX, parallaxY });

  useEffect(() => {
    configRef.current = { emberIntensity, dustIntensity, rainVisible, parallaxX, parallaxY };
  }, [emberIntensity, dustIntensity, rainVisible, parallaxX, parallaxY]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const dustCount = 44;
    const emberCount = 28;
    const rainCount = 48;

    const particles: Particle[] = [];

    for (let i = 0; i < dustCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.18,
        vy: -0.06 - Math.random() * 0.14,
        size: 1 + Math.random() * 2.2,
        alpha: 0.15 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        kind: 'dust',
      });
    }

    for (let i = 0; i < emberCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: height * (0.45 + Math.random() * 0.55),
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.4 - Math.random() * 0.85,
        size: 1.2 + Math.random() * 2.4,
        alpha: 0.3 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        kind: 'ember',
      });
    }

    for (let i = 0; i < rainCount; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: -1.4,
        vy: 9 + Math.random() * 5,
        size: 10 + Math.random() * 14,
        alpha: 0.08 + Math.random() * 0.14,
        phase: Math.random() * Math.PI * 2,
        kind: 'rain',
      });
    }

    let rafId = 0;
    let frame = 0;

    const render = () => {
      frame += 0.018;
      ctx.clearRect(0, 0, width, height);

      const { emberIntensity: eInt, dustIntensity: dInt, rainVisible: rVis, parallaxX: px, parallaxY: py } =
        configRef.current;

      for (const p of particles) {
        if (p.kind === 'dust') {
          p.x += p.vx + Math.sin(frame + p.phase) * 0.14;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;

          if (dInt <= 0.02) continue;
          const drawX = p.x - px * 18;
          const drawY = p.y - py * 18;
          const pulse = 0.65 + 0.35 * Math.sin(frame * 1.4 + p.phase);
          ctx.beginPath();
          ctx.arc(drawX, drawY, p.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(245, 224, 185, ${p.alpha * dInt * pulse})`;
          ctx.fill();
        } else if (p.kind === 'ember') {
          p.x += p.vx + Math.sin(frame * 2 + p.phase) * 0.28;
          p.y += p.vy;
          if (p.y < height * 0.15) {
            p.y = height + 8;
            p.x = width * (0.2 + Math.random() * 0.65);
          }

          if (eInt <= 0.02) continue;
          const drawX = p.x - px * 26;
          const drawY = p.y - py * 26;
          const fade = Math.max(0, Math.min(1, (p.y - height * 0.15) / (height * 0.45)));
          const glow = 0.65 + 0.35 * Math.sin(frame * 4 + p.phase);
          const grad = ctx.createRadialGradient(drawX, drawY, 0, drawX, drawY, p.size * 3.2);
          grad.addColorStop(0, `rgba(255, 206, 120, ${p.alpha * eInt * fade * glow})`);
          grad.addColorStop(0.45, `rgba(214, 84, 34, ${p.alpha * 0.65 * eInt * fade * glow})`);
          grad.addColorStop(1, 'rgba(74, 14, 23, 0)');
          ctx.beginPath();
          ctx.arc(drawX, drawY, p.size * 3.2, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
        } else if (p.kind === 'rain' && rVis) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y > height + 20) {
            p.y = -20;
            p.x = Math.random() * (width + 120);
          }
          const drawX = p.x - px * 32;
          const drawY = p.y - py * 12;
          ctx.beginPath();
          ctx.moveTo(drawX, drawY);
          ctx.lineTo(drawX - 2.5, drawY + p.size);
          ctx.strokeStyle = `rgba(184, 198, 220, ${p.alpha})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 h-full w-full"
    />
  );
}
