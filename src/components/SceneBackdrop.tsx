import { useMemo, useState } from 'react';
import { SCENE_VISUALS, SceneId } from '../types/story';
import { ParallaxOffset } from '../hooks/useParallax';

interface SceneBackdropProps {
  sceneId: Exclude<SceneId, 8>;
  parallax: ParallaxOffset;
}

export function SceneBackdrop({ sceneId, parallax }: SceneBackdropProps) {
  const activeConfig = SCENE_VISUALS[sceneId];
  const [failedSrcs, setFailedSrcs] = useState<Record<string, boolean>>({});

  // Deduplicate unique scene paintings so all 5 stay mounted & GPU-decoded for instant 0.3s CSS opacity crossfade
  const uniqueScenes = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ src: string; alt: string }> = [];
    Object.values(SCENE_VISUALS).forEach((item) => {
      if (!seen.has(item.imageSrc)) {
        seen.add(item.imageSrc);
        list.push({ src: item.imageSrc, alt: item.imageAlt });
      }
    });
    return list;
  }, []);

  // Subtle uncropped museum-frame shift (never scales or crops the 9:16 painting)
  const tx = parallax.x * -6;
  const ty = parallax.y * -4;

  return (
    <div className="fixed inset-0 z-0 flex items-center justify-center overflow-hidden bg-[#070506]">
      {/* Ambient gothic background radial glow behind the framed painting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 55% 70% at 50% 50%, rgba(74, 14, 23, 0.28), rgba(7, 5, 6, 0.96) 72%, #050304 100%)',
        }}
      />

      <div className="absolute inset-0 flex items-center justify-center p-0 sm:p-3">
        {/* Centered 9:16 Portrait Painting Frame — pristine, unstretched, uncropped */}
        <div
          className="relative flex aspect-[9/16] max-h-[100dvh] max-w-full items-center justify-center overflow-hidden border border-[#C5A059]/20 shadow-[0_24px_90px_rgba(0,0,0,0.95)] will-change-transform"
          style={{
            height: '100dvh',
            maxHeight: '100vh',
            maxWidth: '100%',
            transform: `translate3d(${tx}px, ${ty}px, 0)`,
          }}
        >
          {/* Fallback chiaroscuro crimson & gold gradient underneath */}
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center"
            style={{
              background:
                'radial-gradient(circle at 50% 35%, rgba(110, 22, 34, 0.55), rgba(14, 8, 9, 0.96) 70%)',
            }}
          />

          {/* Preloaded, hardware-accelerated 0.3s CSS opacity crossfade stack */}
          {uniqueScenes.map((item) => {
            const isActive = item.src === activeConfig.imageSrc;
            const hasFailed = Boolean(failedSrcs[item.src]);
            if (hasFailed) return null;

            return (
              <img
                key={item.src}
                src={item.src}
                alt={isActive ? item.alt : ''}
                aria-hidden={!isActive}
                referrerPolicy="no-referrer"
                loading="eager"
                decoding={isActive ? 'sync' : 'async'}
                onError={() =>
                  setFailedSrcs((prev) => ({
                    ...prev,
                    [item.src]: true,
                  }))
                }
                className={`absolute inset-0 m-auto block h-auto w-auto max-h-full max-w-full select-none transition-opacity duration-300 ease-in-out ${
                  isActive ? 'z-10 opacity-100' : 'z-0 opacity-0 pointer-events-none'
                }`}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100vh',
                  objectFit: 'contain',
                }}
                draggable={false}
              />
            );
          })}

          {/* Subtle oil-canvas linen glaze & warm candlelight inside painting boundaries */}
          <div
            aria-hidden="true"
            className="canvas-linen-overlay pointer-events-none absolute inset-0 z-20"
          />
          <div
            aria-hidden="true"
            className="candle-glow-layer pointer-events-none absolute inset-0 z-20"
            style={{
              background:
                'radial-gradient(ellipse 68% 48% at 50% 76%, rgba(235, 148, 56, 0.2), rgba(138, 34, 24, 0.1) 48%, transparent 78%)',
              mixBlendMode: 'screen',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[44%] bg-gradient-to-t from-[#070506]/85 via-[#070506]/35 to-transparent"
          />
        </div>
      </div>
    </div>
  );
}
