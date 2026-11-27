/**
 * Client-side image compression and resizing utility.
 * Shrinks uploaded images to web-optimized dimensions and file size (<100KB),
 * preventing storage quota exhaustion while maintaining crisp visual quality.
 */

export interface CompressOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  mimeType?: 'image/webp' | 'image/jpeg' | 'image/png';
  maxBytes?: number;
  timeoutMs?: number;
}

const getDataUrlByteLength = (dataUrl: string): number => {
  if (!dataUrl) return 0;
  try {
    return new TextEncoder().encode(dataUrl).length;
  } catch (_) {
    return dataUrl.length;
  }
};

export const compressImageFile = (
  file: File,
  options: CompressOptions = {}
): Promise<string> => {
  const {
    maxWidth = 900,
    maxHeight = 1000,
    quality = 0.72,
    mimeType = 'image/jpeg',
    maxBytes = 100_000,
    timeoutMs = 10_000,
  } = options;

  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      return reject(new Error('Selected file is not an image.'));
    }

    let settled = false;
    const objectUrl = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(file) : null;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(new Error('Image processing timed out. Please try a smaller JPG or PNG photo.'));
      }
    }, timeoutMs);

    const finish = (err: Error | null, result?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch (_) {}
      }
      if (err) {
        reject(err);
      } else {
        resolve(result || '');
      }
    };

    const loadImageFromSrc = (src: string) => {
      const img = new Image();
      img.onerror = () => finish(new Error('Unsupported or corrupted image file. Please try JPG or PNG.'));
      img.onload = () => {
        try {
          const origWidth = img.naturalWidth || img.width;
          const origHeight = img.naturalHeight || img.height;
          if (!origWidth || !origHeight) {
            return finish(new Error('Image has invalid dimensions.'));
          }

          let targetMaxW = maxWidth;
          let targetMaxH = maxHeight;
          let currentQuality = quality;
          let bestDataUrl = '';

          const renderPass = (limitW: number, limitH: number, q: number): string => {
            let width = origWidth;
            let height = origHeight;
            const scale = Math.min(1, limitW / width, limitH / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              throw new Error('Canvas 2D context not available.');
            }
            if (mimeType === 'image/jpeg') {
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, width, height);
            }
            ctx.drawImage(img, 0, 0, width, height);
            return canvas.toDataURL(mimeType, q);
          };

          // Adaptive pass: keep stepping quality and dimensions until output fits inside maxBytes
          for (let attempt = 0; attempt < 5; attempt++) {
            const candidate = renderPass(targetMaxW, targetMaxH, currentQuality);
            bestDataUrl = candidate;
            if (getDataUrlByteLength(candidate) <= maxBytes) {
              return finish(null, candidate);
            }
            if (currentQuality > 0.48) {
              currentQuality = Math.max(0.45, Number((currentQuality - 0.12).toFixed(2)));
            } else {
              targetMaxW = Math.max(360, Math.round(targetMaxW * 0.78));
              targetMaxH = Math.max(360, Math.round(targetMaxH * 0.78));
            }
          }

          finish(null, bestDataUrl);
        } catch (err: any) {
          finish(err instanceof Error ? err : new Error(String(err || 'Image compression failed')));
        }
      };
      img.src = src;
    };

    if (objectUrl) {
      loadImageFromSrc(objectUrl);
    } else {
      const reader = new FileReader();
      reader.onerror = () => finish(new Error('Failed to read image file.'));
      reader.onload = (e) => loadImageFromSrc((e.target?.result as string) || '');
      reader.readAsDataURL(file);
    }
  });
};

