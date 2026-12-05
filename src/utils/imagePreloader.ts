/**
 * Aggressive background image preloader & memory cache.
 * Keeps decoded HTMLImageElement instances in memory so transitions across
 * Scenes 1-7 render instantaneously with zero network delay or decode flicker.
 */

const decodedImageCache = new Map<string, HTMLImageElement>();
const inFlightPromises = new Map<string, Promise<void>>();

export function preloadImage(src: string): Promise<void> {
  if (decodedImageCache.has(src)) {
    return Promise.resolve();
  }

  const existing = inFlightPromises.get(src);
  if (existing) {
    return existing;
  }

  const promise = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';

    const finalize = () => {
      decodedImageCache.set(src, img);
      inFlightPromises.delete(src);
      resolve();
    };

    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // Ignore decode rejection if image already loaded cleanly
      }
      finalize();
    };

    img.onerror = () => {
      inFlightPromises.delete(src);
      resolve();
    };

    img.src = src;
  });

  inFlightPromises.set(src, promise);
  return promise;
}

export function preloadAllSceneImages(urls: string[]): void {
  const uniqueUrls = Array.from(new Set(urls));
  uniqueUrls.forEach((url) => {
    void preloadImage(url);
  });
}

export function isImageCached(src: string): boolean {
  return decodedImageCache.has(src);
}
