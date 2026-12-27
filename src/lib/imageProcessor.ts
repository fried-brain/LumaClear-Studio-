import { ImageExportFormat, ImageRegionRect, ImageTapEntry, StarViewSpot } from '../types/studio';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface StarEngine {
  STAR_WHITE: number;
  even: (v: number) => number;
  clamp: (v: number, a: number, b: number) => number;
  starMap: (k: number, cx: number, cy: number, sharp?: boolean) => any;
  edges: (F: any, t: any, mult: number, white: number) => [number, number, number];
  lookEverywhere: (
    F: any,
    white: number,
    loose?: boolean,
    area?: { x0: number; y0: number; x1: number; y1: number },
    from?: number
  ) => any[];
}

export interface DetectedImageMark {
  cx: number;
  cy: number;
  k: number;
  mult: number;
  sharp: boolean;
  mode: 'alpha' | 'fill';
  source: 'auto' | 'tap';
  tapId?: string;
}

export interface ImageSession {
  width: number;
  height: number;
  sourceMime: string;
  original: ImageData;
  originalCanvas: HTMLCanvasElement;
  autoMarks: DetectedImageMark[];
}

export interface ImageRenderResult {
  canvas: HTMLCanvasElement;
  appliedMarks: DetectedImageMark[];
  autoCount: number;
  manualCount: number;
  regionCount: number;
  views: StarViewSpot[];
  view: StarViewSpot;
}

const FLAT = 0.3;

function getEngine(): StarEngine {
  const eng = (window as any).__LUMA_ENGINE__;
  if (!eng) throw new Error('engine_missing');
  return eng;
}

export function isImageFile(file: File): boolean {
  if (file.type && /^image\/(png|jpeg|webp)$/i.test(file.type)) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

export function normalizeImageMime(file: File): 'image/png' | 'image/jpeg' | 'image/webp' {
  const t = (file.type || '').toLowerCase();
  if (t === 'image/jpeg' || t === 'image/jpg') return 'image/jpeg';
  if (t === 'image/webp') return 'image/webp';
  if (t === 'image/png') return 'image/png';
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  return 'image/png';
}

export function imageOutputExtension(
  format: ImageExportFormat,
  sourceMime: string
): 'png' | 'jpg' | 'webp' {
  const mime = format === 'original' ? sourceMime : `image/${format}`;
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  return 'png';
}

export function imageOutputNameFor(
  fileName: string,
  format: ImageExportFormat,
  sourceMime: string
): string {
  const base = fileName.replace(/\.[^.]+$/, '') || 'image';
  return `${base}-no-star.${imageOutputExtension(format, sourceMime)}`;
}

// Build an even-dimension YUV frame compatible with star-engine.js detectors
function rgbaToYuvFrame(img: ImageData, white: number) {
  const { width, height, data } = img;
  const w = width & ~1;
  const h = height & ~1;
  const n = w * h;
  const Y = new Uint8Array(n);
  const W = w / 2;
  const H = h / 2;
  const U = new Uint8Array(W * H);
  const V = new Uint8Array(W * H);

  for (let y = 0; y < h; y++) {
    let di = y * width * 4;
    let yi = y * w;
    for (let x = 0; x < w; x++, di += 4, yi++) {
      Y[yi] = 16.5 + 0.18259 * data[di] + 0.61423 * data[di + 1] + 0.06201 * data[di + 2];
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let R = 0;
      let G = 0;
      let B = 0;
      for (const [oy, ox] of [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
      ]) {
        const idx = ((2 * y + oy) * width + (2 * x + ox)) * 4;
        R += data[idx];
        G += data[idx + 1];
        B += data[idx + 2];
      }
      const ci = y * W + x;
      U[ci] = 128.5 + (-0.10064 * R - 0.33857 * G + 0.43922 * B) / 4;
      V[ci] = 128.5 + (0.43922 * R - 0.39894 * G - 0.04027 * B) / 4;
    }
  }
  return { x0: 0, y0: 0, w, h, fw: w, fh: h, Y, U, V, white };
}

function scoreCandidate(
  eng: StarEngine,
  F: any,
  cx: number,
  cy: number,
  k: number,
  sharp: boolean
): { fit: number; mult: number; strength: number } | null {
  if (k < 0.25 || k > 4.5) return null;
  if (cx < 4 || cy < 4 || cx > F.w - 4 || cy > F.h - 4) return null;
  try {
    const map = eng.starMap(k, cx, cy, sharp);
    const [de, ee, dd] = eng.edges(F, map, 1, eng.STAR_WHITE);
    if (ee < 1e-4 || dd < 1e-4 || de <= 0) return null;
    const rawMult = de / ee;
    const fit = de / Math.sqrt(ee * dd);
    const mult = eng.clamp(rawMult, 0.35, 2.4);
    return { fit, mult, strength: mult * FLAT };
  } catch {
    return null;
  }
}

// Probe official Gemini image watermark coordinates first, then scan bottom-right
// corner and full image for resized/cropped/duplicate translucent Gemini stars.
function detectAutoMarks(eng: StarEngine, img: ImageData): DetectedImageMark[] {
  const F = rgbaToYuvFrame(img, eng.STAR_WHITE);
  const { w, h } = F;
  const S = Math.min(w, h);
  const found: DetectedImageMark[] = [];

  const isDuplicate = (cx: number, cy: number, k: number) =>
    found.some((m) => Math.hypot(m.cx - cx, m.cy - cy) < Math.max(18, 26 * Math.max(m.k, k)));

  // 1. Official Gemini still-image corner probes (48px@32px margin, 96px@64px margin, and video-frame scale)
  const b720 = S / 720;
  const officialProbes: Array<{ cx: number; cy: number; k: number; sharp: boolean }> = [
    // Modern large Gemini image (96x96 box, 64px margin)
    { cx: w - 112, cy: h - 112, k: 2.0, sharp: true },
    { cx: w - 112, cy: h - 112, k: 1.5, sharp: true },
    // Standard Gemini image (48x48 box, 32px margin)
    { cx: w - 56, cy: h - 56, k: 1.0, sharp: true },
    // Scaled proportional to 1024px / 720p frames
    { cx: w - 120 * b720, cy: h - 120 * b720, k: b720, sharp: false },
    { cx: w - 91 * b720, cy: h - 85 * b720, k: b720, sharp: false },
  ];

  // Pick the strongest official corner candidate if it clears edge correlation threshold
  let bestCorner: (DetectedImageMark & { fit: number }) | null = null;
  for (const p of officialProbes) {
    if (p.cx <= 8 || p.cy <= 8) continue;
    // Also test a tiny 1px-scaled fallback in case of slight resizing
    const score = scoreCandidate(eng, F, p.cx, p.cy, p.k, p.sharp);
    if (!score) continue;
    if (score.fit > 0.36 && score.strength >= 0.11 && score.strength <= 0.72) {
      if (!bestCorner || score.fit > bestCorner.fit) {
        bestCorner = {
          cx: p.cx,
          cy: p.cy,
          k: p.k,
          mult: score.mult,
          sharp: p.sharp,
          mode: 'alpha',
          source: 'auto',
          fit: score.fit,
        };
      }
    }
  }
  if (bestCorner) {
    const { fit: _fit, ...mark } = bestCorner;
    void _fit;
    found.push(mark);
  }

  // 2. Scan bottom-right quadrant (catches cropped or non-standard resized Gemini images)
  const brArea = {
    x0: Math.floor(w * 0.55),
    y0: Math.floor(h * 0.55),
    x1: w,
    y1: h,
  };
  try {
    const brHits = eng
      .lookEverywhere(F, eng.STAR_WHITE, false, brArea)
      .filter((f: any) => f.c > 0.88 && f.s > 0.14 && f.s < 0.72 && (f.part ?? 1) > 0.85)
      .sort((a: any, b: any) => b.c - a.c);
    for (const hit of brHits) {
      if (isDuplicate(hit.cx, hit.cy, hit.k)) continue;
      // Compare sharp vs soft edge fit
      const sSharp = scoreCandidate(eng, F, hit.cx, hit.cy, hit.k, true);
      const sSoft = scoreCandidate(eng, F, hit.cx, hit.cy, hit.k, false);
      const useSharp = !!(sSharp && (!sSoft || sSharp.fit >= sSoft.fit));
      const best = useSharp ? sSharp : sSoft;
      if (best && best.fit > 0.42) {
        found.push({
          cx: hit.cx,
          cy: hit.cy,
          k: hit.k,
          mult: best.mult,
          sharp: useSharp,
          mode: 'alpha',
          source: 'auto',
        });
      }
      if (found.length >= 3) break;
    }
  } catch {
    // non-fatal; keep whatever was already found
  }

  // 3. If nothing in corner yet, do a full-image pass for strongly matching Gemini stars
  if (found.length === 0) {
    try {
      const hits = eng
        .lookEverywhere(F, eng.STAR_WHITE, false)
        .filter((f: any) => f.c > 0.93 && f.s > 0.18 && f.s < 0.68 && (f.part ?? 1) > 0.92)
        .sort((a: any, b: any) => b.c - a.c);
      for (const hit of hits) {
        if (isDuplicate(hit.cx, hit.cy, hit.k)) continue;
        const sSharp = scoreCandidate(eng, F, hit.cx, hit.cy, hit.k, true);
        const sSoft = scoreCandidate(eng, F, hit.cx, hit.cy, hit.k, false);
        const useSharp = !!(sSharp && (!sSoft || sSharp.fit >= sSoft.fit));
        const best = useSharp ? sSharp : sSoft;
        if (best && best.fit > 0.55) {
          found.push({
            cx: hit.cx,
            cy: hit.cy,
            k: hit.k,
            mult: best.mult,
            sharp: useSharp,
            mode: 'alpha',
            source: 'auto',
          });
        }
        if (found.length >= 2) break;
      }
    } catch {
      // ignore
    }
  }

  return found;
}

// Invert semi-transparent white Gemini star watermark directly on RGBA pixels
function applyAlphaInvertRgba(
  eng: StarEngine,
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mark: DetectedImageMark
) {
  const map = eng.starMap(mark.k, mark.cx, mark.cy, mark.sharp);
  const { a, n, x0, y0 } = map;
  const mult = mark.mult;

  for (let y = 0; y < n; y++) {
    const yy = y0 + y;
    if (yy < 0 || yy >= height) continue;
    for (let x = 0; x < n; x++) {
      const xx = x0 + x;
      if (xx < 0 || xx >= width) continue;
      const rawA = a[y * n + x] * mult;
      if (rawA < 0.004) continue;
      const s = Math.min(0.92, rawA);
      const inv = 1 - s;
      const idx = (yy * width + xx) * 4;
      data[idx] = eng.clamp((data[idx] - s * 255) / inv, 0, 255);
      data[idx + 1] = eng.clamp((data[idx + 1] - s * 255) / inv, 0, 255);
      data[idx + 2] = eng.clamp((data[idx + 2] - s * 255) / inv, 0, 255);
      // preserve original alpha channel data[idx + 3]
    }
  }
}

// Smooth harmonic fill inside a 4-point star mask for opaque / heavily compressed tapped stars
function applyStarFillRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number
) {
  const pad = Math.ceil(radius * 1.35) + 4;
  const bx0 = Math.max(0, Math.floor(cx - pad));
  const by0 = Math.max(0, Math.floor(cy - pad));
  const bx1 = Math.min(width - 1, Math.ceil(cx + pad));
  const by1 = Math.min(height - 1, Math.ceil(cy + pad));
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  if (bw < 4 || bh < 4) return;

  const size = bw * bh;
  const mask = new Uint8Array(size);
  const R = new Float32Array(size);
  const G = new Float32Array(size);
  const B = new Float32Array(size);

  // Build soft-expanded 4-point star mask so full star + halo are filled cleanly
  for (let y = 0; y < bh; y++) {
    const py = by0 + y + 0.5 - cy;
    for (let x = 0; x < bw; x++) {
      const px = bx0 + x + 0.5 - cx;
      const ax = Math.abs(px) / radius;
      const ay = Math.abs(py) / radius;
      // Astroid-like concave 4-point star profile matching Gemini sparkle geometry
      const d = Math.pow(ax, 0.55) + Math.pow(ay, 0.55);
      const q = y * bw + x;
      const idx = ((by0 + y) * width + (bx0 + x)) * 4;
      R[q] = data[idx];
      G[q] = data[idx + 1];
      B[q] = data[idx + 2];
      if (d <= 1.12 || Math.hypot(px, py) <= radius * 0.28) {
        mask[q] = 1;
      }
    }
  }

  // Dilate 1px ring for clean seam coverage
  const grown = new Uint8Array(mask);
  for (let y = 1; y < bh - 1; y++) {
    for (let x = 1; x < bw - 1; x++) {
      const q = y * bw + x;
      if (!mask[q] && (mask[q - 1] || mask[q + 1] || mask[q - bw] || mask[q + bw])) {
        grown[q] = 1;
      }
    }
  }

  const unknown: number[] = [];
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let count = 0;
  for (let y = 1; y < bh - 1; y++) {
    for (let x = 1; x < bw - 1; x++) {
      const q = y * bw + x;
      if (!grown[q]) continue;
      unknown.push(q);
      for (const j of [q - 1, q + 1, q - bw, q + bw]) {
        if (!grown[j]) {
          sumR += R[j];
          sumG += G[j];
          sumB += B[j];
          count++;
        }
      }
    }
  }

  if (!unknown.length) return;
  const avgR = count ? sumR / count : 128;
  const avgG = count ? sumG / count : 128;
  const avgB = count ? sumB / count : 128;
  for (const q of unknown) {
    R[q] = avgR;
    G[q] = avgG;
    B[q] = avgB;
  }

  // Gauss-Seidel harmonic diffusion (fast convergence on small star patch)
  for (let iter = 0; iter < 160; iter++) {
    for (let i = 0; i < unknown.length; i++) {
      const q = unknown[i];
      R[q] = (R[q - 1] + R[q + 1] + R[q - bw] + R[q + bw]) * 0.25;
      G[q] = (G[q - 1] + G[q + 1] + G[q - bw] + G[q + bw]) * 0.25;
      B[q] = (B[q - 1] + B[q + 1] + B[q - bw] + B[q + bw]) * 0.25;
    }
  }

  for (const q of unknown) {
    const y = Math.floor(q / bw);
    const x = q - y * bw;
    const idx = ((by0 + y) * width + (bx0 + x)) * 4;
    data[idx] = Math.round(R[q]);
    data[idx + 1] = Math.round(G[q]);
    data[idx + 2] = Math.round(B[q]);
  }
}

// Smooth harmonic diffusion fill inside a user-drawn rectangular region for corner logos/badges
function applyRegionFillRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  region: ImageRegionRect
) {
  const pad = 2;
  const rx0 = Math.max(0, Math.floor(region.x));
  const ry0 = Math.max(0, Math.floor(region.y));
  const rx1 = Math.min(width - 1, Math.ceil(region.x + region.width));
  const ry1 = Math.min(height - 1, Math.ceil(region.y + region.height));
  if (rx1 - rx0 < 2 || ry1 - ry0 < 2) return;

  const bx0 = Math.max(0, rx0 - pad);
  const by0 = Math.max(0, ry0 - pad);
  const bx1 = Math.min(width - 1, rx1 + pad);
  const by1 = Math.min(height - 1, ry1 + pad);
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  const size = bw * bh;

  const R = new Float32Array(size);
  const G = new Float32Array(size);
  const B = new Float32Array(size);
  const mask = new Uint8Array(size);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let bCount = 0;

  for (let y = 0; y < bh; y++) {
    const gy = by0 + y;
    for (let x = 0; x < bw; x++) {
      const gx = bx0 + x;
      const q = y * bw + x;
      const idx = (gy * width + gx) * 4;
      R[q] = data[idx];
      G[q] = data[idx + 1];
      B[q] = data[idx + 2];
      const inside = gx >= rx0 && gx <= rx1 && gy >= ry0 && gy <= ry1;
      // Keep outermost 1px boundary of buffer clamped as Dirichlet edge
      if (inside && y > 0 && y < bh - 1 && x > 0 && x < bw - 1) {
        mask[q] = 1;
      } else if (!inside) {
        sumR += R[q];
        sumG += G[q];
        sumB += B[q];
        bCount++;
      }
    }
  }

  const unknown: number[] = [];
  const avgR = bCount ? sumR / bCount : 128;
  const avgG = bCount ? sumG / bCount : 128;
  const avgB = bCount ? sumB / bCount : 128;

  for (let q = 0; q < size; q++) {
    if (mask[q]) {
      unknown.push(q);
      // Warm-start with bilinear-like distance blend of top/bottom/left/right edge pixels
      const y = Math.floor(q / bw);
      const x = q - y * bw;
      const topQ = x;
      const botQ = (bh - 1) * bw + x;
      const leftQ = y * bw;
      const rightQ = y * bw + (bw - 1);
      const tx = bw > 1 ? x / (bw - 1) : 0.5;
      const ty = bh > 1 ? y / (bh - 1) : 0.5;
      const wL = 1 - tx;
      const wR = tx;
      const wT = 1 - ty;
      const wB = ty;
      const wt = wL + wR + wT + wB || 1;
      R[q] = (R[leftQ] * wL + R[rightQ] * wR + R[topQ] * wT + R[botQ] * wB) / wt || avgR;
      G[q] = (G[leftQ] * wL + G[rightQ] * wR + G[topQ] * wT + G[botQ] * wB) / wt || avgG;
      B[q] = (B[leftQ] * wL + B[rightQ] * wR + B[topQ] * wT + B[botQ] * wB) / wt || avgB;
    }
  }

  // Adaptive iterations proportional to box size, capped for instant responsiveness
  const maxDim = Math.max(rx1 - rx0, ry1 - ry0);
  const iters = Math.min(260, Math.max(80, Math.round(maxDim * 1.4)));
  for (let iter = 0; iter < iters; iter++) {
    for (let i = 0; i < unknown.length; i++) {
      const q = unknown[i];
      R[q] = (R[q - 1] + R[q + 1] + R[q - bw] + R[q + bw]) * 0.25;
      G[q] = (G[q - 1] + G[q + 1] + G[q - bw] + G[q + bw]) * 0.25;
      B[q] = (B[q - 1] + B[q + 1] + B[q - bw] + B[q + bw]) * 0.25;
    }
  }

  // Write back with a subtle 2px soft feather around edges so seams disappear
  for (let i = 0; i < unknown.length; i++) {
    const q = unknown[i];
    const y = Math.floor(q / bw);
    const x = q - y * bw;
    const gx = bx0 + x;
    const gy = by0 + y;
    const edgeDist = Math.min(gx - rx0, rx1 - gx, gy - ry0, ry1 - gy);
    const blend = edgeDist <= 0 ? 0.55 : edgeDist === 1 ? 0.85 : 1;
    const idx = (gy * width + gx) * 4;
    data[idx] = Math.round(data[idx] * (1 - blend) + R[q] * blend);
    data[idx + 1] = Math.round(data[idx + 1] * (1 - blend) + G[q] * blend);
    data[idx + 2] = Math.round(data[idx + 2] * (1 - blend) + B[q] * blend);
  }
}

function resolveTapMark(
  eng: StarEngine,
  currentData: ImageData,
  tap: ImageTapEntry
): DetectedImageMark {
  const F = rgbaToYuvFrame(currentData, eng.STAR_WHITE);
  const { w, h } = F;
  const S = Math.min(w, h);
  const searchR = Math.max(40, Math.round(S * 0.08));

  const area = {
    x0: Math.max(0, Math.floor(tap.cx - searchR)),
    y0: Math.max(0, Math.floor(tap.cy - searchR)),
    x1: Math.min(w, Math.ceil(tap.cx + searchR)),
    y1: Math.min(h, Math.ceil(tap.cy + searchR)),
  };

  // Try snapping onto a translucent Gemini star near the tap point
  let bestHit: DetectedImageMark | null = null;
  let bestFit = 0;

  try {
    const hits = eng
      .lookEverywhere(F, eng.STAR_WHITE, true, area)
      .filter(
        (f: any) =>
          f.c > 0.78 &&
          f.s > 0.08 &&
          f.s < 0.85 &&
          Math.hypot(f.cx - tap.cx, f.cy - tap.cy) < Math.max(22, 26 * f.k)
      )
      .sort((a: any, b: any) => b.c - a.c);

    if (hits.length > 0) {
      const hit = hits[0];
      const sSharp = scoreCandidate(eng, F, hit.cx, hit.cy, hit.k, true);
      const sSoft = scoreCandidate(eng, F, hit.cx, hit.cy, hit.k, false);
      const useSharp = !!(sSharp && (!sSoft || sSharp.fit >= sSoft.fit));
      const best = useSharp ? sSharp : sSoft;
      if (best && best.fit > 0.34) {
        bestHit = {
          cx: hit.cx,
          cy: hit.cy,
          k: hit.k,
          mult: best.mult,
          sharp: useSharp,
          mode: 'alpha',
          source: 'tap',
          tapId: tap.id,
        };
        bestFit = best.fit;
      }
    }
  } catch {
    // fallback below
  }

  // Also test official corner scales directly centered on tap point if very close
  if (!bestHit || bestFit < 0.5) {
    for (const [k, sharp] of [
      [S > 1024 ? 1.5 : 1.0, true],
      [2.0, true],
      [S / 720, false],
    ] as const) {
      const s = scoreCandidate(eng, F, tap.cx, tap.cy, k, sharp);
      if (s && s.fit > Math.max(0.36, bestFit) && s.strength >= 0.08 && s.strength <= 0.82) {
        bestHit = {
          cx: tap.cx,
          cy: tap.cy,
          k,
          mult: s.mult,
          sharp,
          mode: 'alpha',
          source: 'tap',
          tapId: tap.id,
        };
        bestFit = s.fit;
      }
    }
  }

  if (bestHit) return bestHit;

  // Fallback for opaque / heavily compressed stars: harmonic 4-point star fill
  const fillK = Math.max(0.6, Math.min(2.2, S / 1000));
  return {
    cx: tap.cx,
    cy: tap.cy,
    k: fillK,
    mult: 1,
    sharp: true,
    mode: 'fill',
    source: 'tap',
    tapId: tap.id,
  };
}

export async function openImageSession(file: File): Promise<ImageSession> {
  const eng = getEngine();
  const sourceMime = normalizeImageMime(file);
  const url = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('img_decode'));
      el.src = url;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!width || !height) throw new Error('img_decode');

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('img_decode');
    ctx.drawImage(img, 0, 0, width, height);

    const original = ctx.getImageData(0, 0, width, height);
    const autoMarks = detectAutoMarks(eng, original);

    return {
      width,
      height,
      sourceMime,
      original,
      originalCanvas: canvas,
      autoMarks,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function renderCleanImage(
  session: ImageSession,
  taps: ImageTapEntry[],
  regions: ImageRegionRect[] = []
): ImageRenderResult {
  const eng = getEngine();
  const { width, height } = session;
  const workingData = new Uint8ClampedArray(session.original.data);
  const appliedMarks: DetectedImageMark[] = [];

  // 1. Apply auto-detected Gemini star watermarks via exact alpha inversion
  for (const mark of session.autoMarks) {
    applyAlphaInvertRgba(eng, workingData, width, height, mark);
    appliedMarks.push(mark);
  }

  // 2. Apply manual taps in order on top of the current working buffer (non-destructive stack)
  for (const tap of taps) {
    const snapshot = new ImageData(new Uint8ClampedArray(workingData), width, height);
    const resolved = resolveTapMark(eng, snapshot, tap);
    if (resolved.mode === 'alpha') {
      applyAlphaInvertRgba(eng, workingData, width, height, resolved);
    } else {
      const radius = Math.max(18, Math.min(82, 24 * resolved.k));
      applyStarFillRgba(workingData, width, height, resolved.cx, resolved.cy, radius);
    }
    appliedMarks.push(resolved);
  }

  // 3. Apply manual rectangular corner-logo eraser regions (non-destructive stack)
  for (const region of regions) {
    applyRegionFillRgba(workingData, width, height, region);
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const ctx = outCanvas.getContext('2d');
  if (ctx) {
    ctx.putImageData(new ImageData(workingData, width, height), 0, 0);
  }

  let views: StarViewSpot[] = [
    ...appliedMarks.map((m) => ({
      x: m.cx,
      y: m.cy,
      size: 48 * m.k,
    })),
    ...regions.map((r) => ({
      x: r.x + r.width / 2,
      y: r.y + r.height / 2,
      size: Math.max(r.width, r.height) * 1.15,
    })),
  ];
  if (!views.length) {
    views = [{ x: width / 2, y: height / 2, size: Math.min(width, height) * 0.25 }];
  }
  const xs = views.flatMap((v) => [v.x - v.size, v.x + v.size]);
  const ys = views.flatMap((v) => [v.y - v.size, v.y + v.size]);
  const x1 = Math.min(...xs);
  const x2 = Math.max(...xs);
  const y1 = Math.min(...ys);
  const y2 = Math.max(...ys);

  return {
    canvas: outCanvas,
    appliedMarks,
    autoCount: session.autoMarks.length,
    manualCount: taps.length,
    regionCount: regions.length,
    views,
    view: {
      x: (x1 + x2) / 2,
      y: (y1 + y2) / 2,
      size: Math.max(x2 - x1, y2 - y1) * 1.7,
    },
  };
}

export async function encodeImageBlob(
  canvas: HTMLCanvasElement,
  sourceMime: string,
  format: ImageExportFormat,
  qualityPct: number
): Promise<{ blob: Blob; mime: string; codecLabel: string }> {
  const targetMime =
    format === 'original'
      ? sourceMime === 'image/jpeg' || sourceMime === 'image/webp'
        ? sourceMime
        : 'image/png'
      : format === 'jpeg'
      ? 'image/jpeg'
      : format === 'webp'
      ? 'image/webp'
      : 'image/png';

  const quality = Math.max(0.5, Math.min(1, qualityPct / 100));

  let exportCanvas = canvas;
  if (targetMime === 'image/jpeg') {
    // Flatten transparent PNG/WebP pixels onto clean white before JPEG encoding
    exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ctx = exportCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(canvas, 0, 0);
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    exportCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('img_encode'))),
      targetMime,
      targetMime === 'image/png' ? undefined : quality
    );
  });

  const codecLabel =
    targetMime === 'image/jpeg'
      ? 'jpeg'
      : targetMime === 'image/webp'
      ? 'webp'
      : 'png';

  return { blob, mime: targetMime, codecLabel };
}
