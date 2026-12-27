import { PixelScrubLevel, PixelScrubMetrics } from '../types/studio';

export interface PixelScrubPreset {
  id: PixelScrubLevel;
  label: string;
  shortLabel: string;
  cropPct: number; // edge micro-crop percentage (e.g. 0.5 = 0.5% per edge)
  rotationDeg: number; // subtle rotation in degrees
  resampleScale: number; // intermediate soft downscale factor (e.g. 0.94)
  grainSigma: number; // approximate per-channel Gaussian std dev (0-255 scale)
  description: string;
  recipe: string;
}

export const PIXEL_SCRUB_ORDER: PixelScrubLevel[] = [
  'off',
  'light',
  'medium',
  'strong',
];

export const PIXEL_SCRUB_PRESETS: Record<PixelScrubLevel, PixelScrubPreset> = {
  off: {
    id: 'off',
    label: 'Off (Pixels untouched)',
    shortLabel: 'Off',
    cropPct: 0,
    rotationDeg: 0,
    resampleScale: 1,
    grainSigma: 0,
    description: 'Keeps repaired pixels bit-clean. Header/metadata SynthID tags are still stripped.',
    recipe: 'No pixel perturbation',
  },
  light: {
    id: 'light',
    label: 'Light',
    shortLabel: 'Light',
    cropPct: 0.5,
    rotationDeg: 0,
    resampleScale: 0.97,
    grainSigma: 1.0,
    description: 'Subtle resampling and faint grain dither with minimal visible change.',
    recipe: 'crop 0.5% · resample 0.97× · grain σ=1.0',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    shortLabel: 'Medium',
    cropPct: 1.2,
    rotationDeg: 0.15,
    resampleScale: 0.94,
    grainSigma: 2.2,
    description: 'Balanced spatial shift, micro-rotation, resample, and grain dither.',
    recipe: 'crop 1.2% · rot 0.15° · resample 0.94× · grain σ=2.2',
  },
  strong: {
    id: 'strong',
    label: 'Strong',
    shortLabel: 'Strong',
    cropPct: 2.0,
    rotationDeg: 0.35,
    resampleScale: 0.9,
    grainSigma: 3.8,
    description: 'Stronger spatial and high-frequency perturbation; slight softening visible.',
    recipe: 'crop 2.0% · rot 0.35° · resample 0.90× · grain σ=3.8',
  },
};

// Fast deterministic PRNG (mulberry32) so scrub output is repeatable per frame
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Compute real before-vs-after RGB pixel delta metrics
export function measurePixelDelta(
  before: Uint8ClampedArray,
  after: Uint8ClampedArray,
  level: Exclude<PixelScrubLevel, 'off'>,
  sampledFrameIndex?: number
): PixelScrubMetrics {
  const cfg = PIXEL_SCRUB_PRESETS[level];
  const pixelCount = Math.floor(Math.min(before.length, after.length) / 4);
  if (pixelCount <= 0) {
    return {
      level,
      status: 'unverified_best_effort',
      meanAbsDelta: 0,
      psnrDb: 99.9,
      changedPixelPct: 0,
      recipe: cfg.recipe,
      cropPct: cfg.cropPct,
      rotationDeg: cfg.rotationDeg,
      resampleScale: cfg.resampleScale,
      grainSigma: cfg.grainSigma,
      ...(sampledFrameIndex !== undefined ? { sampledFrameIndex } : {}),
    };
  }

  let sumAbs = 0;
  let sumSq = 0;
  let changedPixels = 0;

  for (let i = 0; i < pixelCount * 4; i += 4) {
    const dr = after[i] - before[i];
    const dg = after[i + 1] - before[i + 1];
    const db = after[i + 2] - before[i + 2];
    if (dr !== 0 || dg !== 0 || db !== 0) {
      changedPixels++;
    }
    sumAbs += Math.abs(dr) + Math.abs(dg) + Math.abs(db);
    sumSq += dr * dr + dg * dg + db * db;
  }

  const totalChannels = pixelCount * 3;
  const meanAbsDelta = sumAbs / totalChannels;
  const mse = sumSq / totalChannels;
  const psnrDb =
    mse <= 1e-6 ? 99.9 : Math.min(99.9, 10 * Math.log10((255 * 255) / mse));
  const changedPixelPct = (changedPixels / pixelCount) * 100;

  return {
    level,
    status: 'unverified_best_effort',
    meanAbsDelta: Number(meanAbsDelta.toFixed(2)),
    psnrDb: Number(psnrDb.toFixed(1)),
    changedPixelPct: Number(changedPixelPct.toFixed(1)),
    recipe: cfg.recipe,
    cropPct: cfg.cropPct,
    rotationDeg: cfg.rotationDeg,
    resampleScale: cfg.resampleScale,
    grainSigma: cfg.grainSigma,
    ...(sampledFrameIndex !== undefined ? { sampledFrameIndex } : {}),
  };
}

// Compute minimum uniform zoom so a rotated + cropped image fills the canvas with zero blank corners
function computeCoverScale(
  width: number,
  height: number,
  cropPct: number,
  rotationRad: number
): number {
  const cropZoom = 1 / Math.max(0.5, 1 - (cropPct / 100) * 2);
  if (Math.abs(rotationRad) < 1e-6) return cropZoom;
  const c = Math.abs(Math.cos(rotationRad));
  const s = Math.abs(Math.sin(rotationRad));
  const rotZoomW = (width * c + height * s) / Math.max(1, width);
  const rotZoomH = (width * s + height * c) / Math.max(1, height);
  return Math.max(cropZoom, rotZoomW, rotZoomH) * 1.002;
}

function drawPerturbedPass(
  source: CanvasImageSource,
  width: number,
  height: number,
  cfg: PixelScrubPreset,
  midCanvas: HTMLCanvasElement,
  midCtx: CanvasRenderingContext2D,
  outCanvas: HTMLCanvasElement,
  outCtx: CanvasRenderingContext2D,
  seed: number,
  preserveAlpha?: Uint8ClampedArray | null
): void {
  const rotRad = (cfg.rotationDeg * Math.PI) / 180;
  const scale = computeCoverScale(width, height, cfg.cropPct, rotRad);

  // Step 1: Micro-crop + micro-rotation + soft downscale into intermediate canvas
  const midW = midCanvas.width;
  const midH = midCanvas.height;
  midCtx.save();
  midCtx.clearRect(0, 0, midW, midH);
  midCtx.imageSmoothingEnabled = true;
  midCtx.imageSmoothingQuality = 'high';
  midCtx.translate(midW / 2, midH / 2);
  if (rotRad !== 0) midCtx.rotate(rotRad);
  midCtx.scale(scale, scale);
  midCtx.drawImage(source, -midW / 2, -midH / 2, midW, midH);
  midCtx.restore();

  // Step 2: Resample back up to exact target dimensions
  outCtx.save();
  outCtx.clearRect(0, 0, width, height);
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(midCanvas, 0, 0, width, height);
  outCtx.restore();

  // Step 3: Subtle deterministic film-grain dither on RGB (triangular sum approximates Gaussian)
  if (cfg.grainSigma > 0) {
    const img = outCtx.getImageData(0, 0, width, height);
    const data = img.data;
    const rng = createRng(seed);
    // For sum of 3 uniform [-0.5, 0.5], variance = 3 * (1/12) = 0.25 -> std = 0.5
    // Multiply by 2 * sigma to hit requested per-channel std dev
    const amp = cfg.grainSigma * 2.0;

    for (let i = 0; i < data.length; i += 4) {
      // Tiny shared luma + independent chroma jitter keeps grain natural and unobtrusive
      const luma = (rng() + rng() + rng() - 1.5) * amp * 0.72;
      const cr = (rng() + rng() - 1.0) * amp * 0.42;
      const cg = (rng() + rng() - 1.0) * amp * 0.36;
      const cb = (rng() + rng() - 1.0) * amp * 0.42;

      const r = data[i] + luma + cr;
      const g = data[i + 1] + luma + cg;
      const b = data[i + 2] + luma + cb;

      data[i] = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
      data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
      data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
      if (preserveAlpha) {
        data[i + 3] = preserveAlpha[i + 3];
      }
    }
    outCtx.putImageData(img, 0, 0);
  }
}

// One-shot still-image pixel scrub pass with exact before/after metrics
export function applyPixelScrubToCanvas(
  sourceCanvas: HTMLCanvasElement,
  level: PixelScrubLevel,
  seed = 1337
): { canvas: HTMLCanvasElement; metrics: PixelScrubMetrics | null } {
  if (level === 'off') {
    return { canvas: sourceCanvas, metrics: null };
  }
  const cfg = PIXEL_SCRUB_PRESETS[level];
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const beforeData = srcCtx
    ? srcCtx.getImageData(0, 0, width, height).data
    : null;

  const midCanvas = document.createElement('canvas');
  midCanvas.width = Math.max(16, Math.round(width * cfg.resampleScale));
  midCanvas.height = Math.max(16, Math.round(height * cfg.resampleScale));
  const midCtx = midCanvas.getContext('2d');

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });

  if (!midCtx || !outCtx) {
    return { canvas: sourceCanvas, metrics: null };
  }

  drawPerturbedPass(
    sourceCanvas,
    width,
    height,
    cfg,
    midCanvas,
    midCtx,
    outCanvas,
    outCtx,
    seed,
    beforeData
  );

  let metrics: PixelScrubMetrics | null = null;
  if (beforeData) {
    const afterData = outCtx.getImageData(0, 0, width, height).data;
    metrics = measurePixelDelta(beforeData, afterData, level);
  }

  return { canvas: outCanvas, metrics };
}

export interface VideoPixelScrubPipeline {
  level: Exclude<PixelScrubLevel, 'off'>;
  processFrame: (
    frame: VideoFrame,
    timestamp: number,
    duration: number | undefined,
    measure: boolean,
    frameIndex: number
  ) => { frame: VideoFrame; metrics: PixelScrubMetrics | null };
}

// Reusable per-frame canvas pipeline for MP4 video encoding (avoids per-frame allocation)
export function createVideoPixelScrubPipeline(
  width: number,
  height: number,
  level: PixelScrubLevel
): VideoPixelScrubPipeline | null {
  if (level === 'off') return null;
  const cfg = PIXEL_SCRUB_PRESETS[level];

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });

  const midCanvas = document.createElement('canvas');
  midCanvas.width = Math.max(16, Math.round(width * cfg.resampleScale));
  midCanvas.height = Math.max(16, Math.round(height * cfg.resampleScale));
  const midCtx = midCanvas.getContext('2d');

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });

  if (!srcCtx || !midCtx || !outCtx) return null;

  return {
    level,
    processFrame(frame, timestamp, duration, measure, frameIndex) {
      let beforeData: Uint8ClampedArray | null = null;
      if (measure) {
        srcCtx.clearRect(0, 0, width, height);
        srcCtx.drawImage(frame, 0, 0, width, height);
        beforeData = srcCtx.getImageData(0, 0, width, height).data;
      }

      drawPerturbedPass(
        measure ? srcCanvas : frame,
        width,
        height,
        cfg,
        midCanvas,
        midCtx,
        outCanvas,
        outCtx,
        1901 + frameIndex * 7919,
        null
      );

      let metrics: PixelScrubMetrics | null = null;
      if (measure && beforeData) {
        const afterData = outCtx.getImageData(0, 0, width, height).data;
        metrics = measurePixelDelta(beforeData, afterData, level, frameIndex);
      }

      const scrubbedFrame = new VideoFrame(outCanvas, {
        timestamp,
        duration: duration || undefined,
      });

      return { frame: scrubbedFrame, metrics };
    },
  };
}

export function formatPixelScrubSummary(
  metrics: PixelScrubMetrics | null | undefined
): string {
  if (!metrics) {
    return 'Pixel SynthID: Unverified · scrub off (pixels untouched)';
  }
  const label = PIXEL_SCRUB_PRESETS[metrics.level].shortLabel;
  return `Pixel SynthID: Unverified (best-effort scrub: ${label}) · Δ ${metrics.meanAbsDelta.toFixed(2)}/255 · PSNR ${metrics.psnrDb.toFixed(1)} dB · ${metrics.changedPixelPct.toFixed(1)}% px changed`;
}
