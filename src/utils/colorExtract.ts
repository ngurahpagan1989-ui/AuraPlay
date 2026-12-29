import type { AdaptivePalette } from '../types';

export const DEFAULT_PALETTE: AdaptivePalette = {
  primary: '#8b5cf6',
  secondary: '#06b6d4',
  tertiary: '#ec4899',
  primaryRgb: '139, 92, 246',
  secondaryRgb: '6, 182, 212',
  tertiaryRgb: '236, 72, 153',
};

const FALLBACK_PALETTES: AdaptivePalette[] = [
  DEFAULT_PALETTE,
  {
    primary: '#f97316',
    secondary: '#ec4899',
    tertiary: '#eab308',
    primaryRgb: '249, 115, 22',
    secondaryRgb: '236, 72, 153',
    tertiaryRgb: '234, 179, 8',
  },
  {
    primary: '#10b981',
    secondary: '#06b6d4',
    tertiary: '#3b82f6',
    primaryRgb: '16, 185, 129',
    secondaryRgb: '6, 182, 212',
    tertiaryRgb: '59, 130, 246',
  },
  {
    primary: '#6366f1',
    secondary: '#a855f7',
    tertiary: '#38bdf8',
    primaryRgb: '99, 102, 241',
    secondaryRgb: '168, 85, 247',
    tertiaryRgb: '56, 189, 248',
  },
  {
    primary: '#f43f5e',
    secondary: '#8b5cf6',
    tertiary: '#fb7185',
    primaryRgb: '244, 63, 94',
    secondaryRgb: '139, 92, 246',
    tertiaryRgb: '251, 113, 133',
  },
];

export function getSeededPalette(seed: string): AdaptivePalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function boostForDarkGlass(r: number, g: number, b: number): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  // Ensure luminous, rich accent colors on dark background
  const boostedS = Math.max(0.58, Math.min(0.92, s * 1.15));
  const boostedL = Math.max(0.5, Math.min(0.66, l < 0.35 ? 0.56 : l));
  return hslToRgb(h, boostedS, boostedL);
}

export async function extractPaletteFromImage(
  imageDataUrl: string,
  fallbackSeed = 'auraplay'
): Promise<AdaptivePalette> {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return getSeededPalette(fallbackSeed);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (pal: AdaptivePalette) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      resolve(pal);
    };
    const timer = globalThis.setTimeout(() => finish(getSeededPalette(fallbackSeed)), 5000);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 40;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(getSeededPalette(fallbackSeed));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize into 12 hue buckets + track best vibrant color per bucket
        const buckets = new Map<
          number,
          { count: number; rSum: number; gSum: number; bSum: number; score: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 120) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.1 || l > 0.92 || s < 0.14) continue;

          const bucketKey = Math.floor(h / 30) % 12;
          const weight = (0.4 + s * 1.4) * (1 - Math.abs(l - 0.5) * 1.1);
          const existing = buckets.get(bucketKey);
          if (existing) {
            existing.count += 1;
            existing.rSum += r;
            existing.gSum += g;
            existing.bSum += b;
            existing.score += weight;
          } else {
            buckets.set(bucketKey, { count: 1, rSum: r, gSum: g, bSum: b, score: weight });
          }
        }

        const sorted = Array.from(buckets.entries()).sort((a, b) => b[1].score - a[1].score);
        if (sorted.length === 0) {
          finish(getSeededPalette(fallbackSeed));
          return;
        }

        const primaryBucket = sorted[0][1];
        const pRgb = boostForDarkGlass(
          primaryBucket.rSum / primaryBucket.count,
          primaryBucket.gSum / primaryBucket.count,
          primaryBucket.bSum / primaryBucket.count
        );

        let sRgb: [number, number, number];
        const distinctSecond = sorted.find(
          ([k]) => Math.min(Math.abs(k - sorted[0][0]), 12 - Math.abs(k - sorted[0][0])) >= 2
        );
        if (distinctSecond) {
          const b2 = distinctSecond[1];
          sRgb = boostForDarkGlass(b2.rSum / b2.count, b2.gSum / b2.count, b2.bSum / b2.count);
        } else {
          const [ph, ps, pl] = rgbToHsl(...pRgb);
          sRgb = hslToRgb(ph + 52, Math.min(0.9, ps), Math.min(0.64, pl));
        }

        let tRgb: [number, number, number];
        if (sorted.length >= 3) {
          const b3 = sorted[2][1];
          tRgb = boostForDarkGlass(b3.rSum / b3.count, b3.gSum / b3.count, b3.bSum / b3.count);
        } else {
          const [ph, ps, pl] = rgbToHsl(...pRgb);
          tRgb = hslToRgb(ph - 48, Math.min(0.88, ps), Math.min(0.62, pl));
        }

        finish({
          primary: rgbToHex(...pRgb),
          secondary: rgbToHex(...sRgb),
          tertiary: rgbToHex(...tRgb),
          primaryRgb: `${pRgb[0]}, ${pRgb[1]}, ${pRgb[2]}`,
          secondaryRgb: `${sRgb[0]}, ${sRgb[1]}, ${sRgb[2]}`,
          tertiaryRgb: `${tRgb[0]}, ${tRgb[1]}, ${tRgb[2]}`,
        });
      } catch {
        finish(getSeededPalette(fallbackSeed));
      }
    };
    img.onerror = () => finish(getSeededPalette(fallbackSeed));
    img.src = imageDataUrl;
  });
}
