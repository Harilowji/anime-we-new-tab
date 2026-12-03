const FALLBACK_RGB = '255, 255, 255';

let sampleCanvas = null;
let sampleCtx = null;

function ensureSampler() {
  if (!sampleCanvas) {
    sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 16;
    sampleCanvas.height = 16;
    sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  }
  return sampleCtx;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / delta + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / delta + 2;
  } else {
    h = (rn - gn) / delta + 4;
  }
  h /= 6;
  return { h, s, l };
}

function hueToRgb(p, q, t) {
  let tn = t;
  if (tn < 0) tn += 1;
  if (tn > 1) tn -= 1;
  if (tn < 1 / 6) return p + (q - p) * 6 * tn;
  if (tn < 1 / 2) return q;
  if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hueToRgb(p, q, h + 1 / 3) * 255),
    Math.round(hueToRgb(p, q, h) * 255),
    Math.round(hueToRgb(p, q, h - 1 / 3) * 255)
  ];
}

export function extractAccentRgb(mediaEl) {
  try {
    const ctx = ensureSampler();
    if (!ctx || !mediaEl) {
      return FALLBACK_RGB;
    }

    const isVideo = mediaEl.tagName === 'VIDEO';
    if (isVideo && (mediaEl.readyState < 2 || mediaEl.videoWidth === 0)) {
      return FALLBACK_RGB;
    }
    if (!isVideo && (!mediaEl.complete || mediaEl.naturalWidth === 0)) {
      return FALLBACK_RGB;
    }

    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(mediaEl, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;

    const bucketR = new Float64Array(12);
    const bucketG = new Float64Array(12);
    const bucketB = new Float64Array(12);
    const bucketWeight = new Float64Array(12);

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) {
        continue;
      }

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const { h, s, l } = rgbToHsl(r, g, b);

      if (l < 0.22 || l > 0.82 || s < 0.22) {
        continue;
      }

      const bucket = Math.min(11, Math.floor(h * 12));
      const weight = s * s * (1 - Math.abs(l - 0.52) * 0.6);

      bucketR[bucket] += r * weight;
      bucketG[bucket] += g * weight;
      bucketB[bucket] += b * weight;
      bucketWeight[bucket] += weight;
    }

    let bestBucket = -1;
    let bestWeight = 0;
    for (let idx = 0; idx < 12; idx += 1) {
      if (bucketWeight[idx] > bestWeight) {
        bestWeight = bucketWeight[idx];
        bestBucket = idx;
      }
    }

    if (bestBucket === -1 || bestWeight <= 0) {
      return FALLBACK_RGB;
    }

    const avgR = bucketR[bestBucket] / bestWeight;
    const avgG = bucketG[bestBucket] / bestWeight;
    const avgB = bucketB[bestBucket] / bestWeight;
    const hsl = rgbToHsl(avgR, avgG, avgB);

    const normL = Math.min(0.72, Math.max(0.58, hsl.l));
    const normS = Math.min(0.75, hsl.s);
    const [outR, outG, outB] = hslToRgb(hsl.h, normS, normL);

    return `${outR}, ${outG}, ${outB}`;
  } catch {
    return FALLBACK_RGB;
  }
}

export function disposeColorExtractor() {
  sampleCanvas = null;
  sampleCtx = null;
}
