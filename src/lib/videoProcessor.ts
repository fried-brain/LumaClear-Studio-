import { ExportPresetConfig, PixelScrubLevel, PixelScrubMetrics, StarViewSpot } from '../types/studio';
import { createVideoPixelScrubPipeline } from './pixelScrub';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface FrameData {
  x0: number;
  y0: number;
  w: number;
  h: number;
  buf: Uint8Array;
  Y: Uint8Array;
  U: Uint8Array;
  V: Uint8Array;
  color: any;
  white: number;
}

export interface VideoSession {
  input: any;
  v: any;
  a: any;
  n: number;
  fps: number;
  rate: number;
  w: number;
  h: number;
  white: number;
  first: FrameData;
  times: number[];
  durs: number[];
  kept: FrameData[] | null;
  done?: boolean;
  plan?: any;
  watch?: any;
  job: (name: string, ...args: any[]) => Promise<any>;
  idle: () => Promise<void> | null;
  each: (
    from: number,
    to: number,
    fn: (F: FrameData, i: number) => Promise<void> | void
  ) => Promise<void>;
}

export interface EncodedResult {
  blob: Blob;
  soundLost: boolean;
  sound: boolean;
  codec: string;
  bitrate: number;
  width: number;
  height: number;
  pixelScrubMetrics?: PixelScrubMetrics | null;
}

export interface TapHint {
  cx: number;
  cy: number;
  i: number;
}

export interface PlanCounts {
  stamps: number;
  drawn: number;
  total: number;
}

declare global {
  interface Window {
    MB: any;
    __LUMA_ENGINE__: {
      STAR_WHITE: number;
      even: (v: number) => number;
      clamp: (v: number, a: number, b: number) => number;
      makePlan: (
        V: VideoSession,
        tick: (p: number) => Promise<void> | void | null,
        tap: TapHint | null
      ) => Promise<any>;
      cleanFrame: (F: FrameData, i: number, plan: any, white: number) => void;
      JOBS: Record<string, (...args: any[]) => any>;
    };
  }
}

export function isWebCodecsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'VideoDecoder' in window &&
    'VideoEncoder' in window
  );
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Instagram|FBAN|FBAV|FB_IAB/i.test(navigator.userAgent);
}

export function hasEngineLoaded(): boolean {
  return (
    typeof window !== 'undefined' && !!window.MB && !!window.__LUMA_ENGINE__
  );
}

let pool: Worker[] | null = null;
let poolWorkerCount = 0;
const waiting: Array<{
  name: string;
  a: any[];
  ok: (v: any) => void;
  no: (e: any) => void;
}> = [];
let busy = 0;
const freed: Array<() => void> = [];

function runHere(j: (typeof waiting)[number]) {
  try {
    j.ok(window.__LUMA_ENGINE__.JOBS[j.name](...j.a));
  } catch (e) {
    j.no(e);
  }
}

function dispatchNext() {
  while (waiting.length) {
    if (!pool || !pool.length) {
      busy--;
      runHere(waiting.shift()!);
      continue;
    }
    const w = pool.find((wk) => (wk as any)._free);
    if (!w) break;
    const j = waiting.shift()!;
    (w as any)._free = false;
    (w as any)._now = j;
    w.postMessage([1, j.name, j.a]);
  }
  if (waiting.length < 3) {
    freed.splice(0).forEach((fn) => fn());
  }
}

function getJobRunner(requestedWorkers?: number) {
  const targetCount = Math.max(
    1,
    Math.min(6, requestedWorkers || (navigator.hardwareConcurrency || 4) - 1)
  );
  if (!pool || poolWorkerCount !== targetCount) {
    if (pool) {
      pool.forEach((w) => w.terminate());
    }
    pool = [];
    poolWorkerCount = targetCount;
    try {
      for (let i = 0; i < targetCount; i++) {
        const workerUrl = new URL('vendor/star-worker.js', document.baseURI).href;
        const w = new Worker(workerUrl);
        (w as any)._free = true;
        w.onmessage = (e) => {
          const j = (w as any)._now;
          (w as any)._now = null;
          (w as any)._free = true;
          busy--;
          if (j) {
            e.data[2] ? j.no(new Error(e.data[2])) : j.ok(e.data[1]);
          }
          dispatchNext();
        };
        w.onerror = (e) => {
          e.preventDefault();
          const j = (w as any)._now;
          (w as any)._now = null;
          if (pool) {
            const idx = pool.indexOf(w);
            if (idx >= 0) pool.splice(idx, 1);
          }
          busy--;
          if (j) runHere(j);
          dispatchNext();
        };
        pool.push(w);
      }
    } catch {
      pool = [];
    }
  }
  return (name: string, ...a: any[]) =>
    new Promise((ok, no) => {
      waiting.push({ name, a, ok, no });
      busy++;
      dispatchNext();
    });
}

const idleWait = () =>
  waiting.length < 3 ? null : new Promise<void>((r) => freed.push(r));

async function readFrame(f: VideoFrame): Promise<FrameData> {
  const { even, STAR_WHITE } = window.__LUMA_ENGINE__;
  const r = f.visibleRect!;
  const w = even(r.width);
  const h = even(r.height);
  const opt: any = { rect: { x: r.x, y: r.y, width: w, height: h } };
  let fmt = f.format;
  if (fmt !== 'I420' && fmt !== 'NV12') {
    fmt = 'RGBA';
    opt.format = 'RGBA';
  }
  const b = new Uint8Array(f.allocationSize(opt));
  const L = await f.copyTo(b, opt);
  const n = w * h;
  const buf = new Uint8Array(n * 1.5);
  const F: FrameData = {
    x0: 0,
    y0: 0,
    w,
    h,
    buf,
    Y: buf.subarray(0, n),
    U: buf.subarray(n, n * 1.25),
    V: buf.subarray(n * 1.25),
    color: null,
    white: STAR_WHITE,
  };
  const W = w / 2;
  const H = h / 2;
  if (fmt === 'RGBA') {
    const { offset: o, stride: st } = L[0];
    for (let y = 0; y < h; y++) {
      for (let x = 0, q = o + y * st; x < w; x++, q += 4) {
        F.Y[y * w + x] =
          16.5 + 0.18259 * b[q] + 0.61423 * b[q + 1] + 0.06201 * b[q + 2];
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let R = 0;
        let G = 0;
        let B = 0;
        for (const q of [0, 4, st, st + 4]) {
          const idx = o + 2 * y * st + 8 * x + q;
          R += b[idx];
          G += b[idx + 1];
          B += b[idx + 2];
        }
        F.U[y * W + x] = 128.5 + (-0.10064 * R - 0.33857 * G + 0.43922 * B) / 4;
        F.V[y * W + x] = 128.5 + (0.43922 * R - 0.39894 * G - 0.04027 * B) / 4;
      }
    }
    F.color = {
      primaries: 'bt709',
      transfer: 'bt709',
      matrix: 'bt709',
      fullRange: false,
    };
    F.white = STAR_WHITE;
    return F;
  }
  for (let y = 0; y < h; y++) {
    F.Y.set(
      b.subarray(L[0].offset + y * L[0].stride, L[0].offset + y * L[0].stride + w),
      y * w
    );
  }
  if (fmt === 'I420') {
    for (const [A, p] of [
      [F.U, L[1]],
      [F.V, L[2]],
    ] as const) {
      for (let y = 0; y < H; y++) {
        A.set(b.subarray(p.offset + y * p.stride, p.offset + y * p.stride + W), y * W);
      }
    }
  } else {
    for (let y = 0; y < H; y++) {
      for (let x = 0, q = L[1].offset + y * L[1].stride, i = y * W; x < W; x++, q += 2, i++) {
        F.U[i] = b[q];
        F.V[i] = b[q + 1];
      }
    }
  }
  F.color = f.colorSpace.toJSON();
  F.white = f.colorSpace.fullRange
    ? ((STAR_WHITE - 16) * 255) / 219
    : STAR_WHITE;
  return F;
}

export function asVideoFrame(F: FrameData, time: number, dur: number): VideoFrame {
  return new VideoFrame(F.buf, {
    format: 'I420',
    codedWidth: F.w,
    codedHeight: F.h,
    timestamp: time,
    duration: dur || undefined,
    colorSpace: F.color,
  });
}

function copyFrame(F: FrameData): FrameData {
  const buf = F.buf.slice();
  const n = F.w * F.h;
  return {
    ...F,
    buf,
    Y: buf.subarray(0, n),
    U: buf.subarray(n, n * 1.25),
    V: buf.subarray(n * 1.25),
  };
}

export function copyCanvasFromFrame(
  src: VideoFrame,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')?.drawImage(src, 0, 0, w, h);
  return c;
}

export async function openVideoSession(
  file: File,
  workerThreads?: number
): Promise<VideoSession> {
  if (!hasEngineLoaded()) {
    throw new Error('engine_missing');
  }
  const MB = window.MB;
  const { clamp } = window.__LUMA_ENGINE__;
  const input = new MB.Input({
    source: new MB.BlobSource(file),
    formats: [MB.MP4, MB.QTFF, MB.WEBM],
  });
  const v = await input.getPrimaryVideoTrack();
  const a = await input.getPrimaryAudioTrack();
  if (!v) throw new Error('novideo');
  if (!(await v.canDecode())) throw new Error('codec');

  const st = await v.computePacketStats();
  const sink = new MB.VideoSampleSink(v);
  const V: VideoSession = {
    input,
    v,
    a,
    n: st.packetCount,
    fps: clamp(st.averagePacketRate || 24, 5, 120),
    rate: st.averageBitrate || 6_000_000,
    w: 0,
    h: 0,
    white: window.__LUMA_ENGINE__.STAR_WHITE,
    first: null as any,
    times: [],
    durs: [],
    kept: null,
    job: getJobRunner(workerThreads),
    idle: idleWait,
    each: async () => {},
  };

  let F0: FrameData | null = null;
  for await (const s of sink.samples()) {
    const f = s.toVideoFrame();
    F0 = await readFrame(f);
    f.close();
    s.close();
    break;
  }
  if (!F0) throw new Error('codec');

  V.w = F0.w;
  V.h = F0.h;
  V.white = F0.white;
  V.first = F0;

  const devMem = (navigator as any).deviceMemory || 4;
  if (F0.buf.length * V.n < Math.min(500, devMem * 64) * 1e6) {
    V.kept = [];
  }

  V.each = async (from, to, fn) => {
    if (V.done && V.kept) {
      for (let i = Math.max(0, from); i < Math.min(to, V.n); i++) {
        await fn(V.kept[i], i);
      }
      return;
    }
    const start = Math.max(0, from);
    if (V.done && start >= V.n) return;
    let i = start;
    const iter = start ? sink.samples(V.times[start]) : sink.samples();
    for await (const s of iter) {
      if (i >= to) {
        s.close();
        break;
      }
      const f = s.toVideoFrame();
      try {
        const F = await readFrame(f);
        if (F.w === V.w && F.h === V.h) {
          if (!V.done) {
            V.times[i] = s.timestamp;
            V.durs[i] = s.duration;
            if (V.kept) V.kept[i] = F;
          }
          await fn(F, i++);
        }
      } finally {
        f.close();
        s.close();
      }
    }
    if (!V.done && start === 0 && to >= 1e9) {
      V.n = i;
      V.done = true;
    }
  };

  return V;
}

export function countPlanStars(P: any): PlanCounts {
  if (!P) return { stamps: 0, drawn: 0, total: 0 };
  const stamps = P.stamps.length;
  const drawn = P.stars.filter(
    (T: any, n: number) =>
      !T.seed.dir &&
      !(
        T.tr.size === 0 &&
        P.stars.some(
          (o: any, m: number) =>
            m !== n &&
            [...T.all].some(([i, p]: [number, any]) => {
              const q = o.all.get(i);
              return q && Math.hypot(q.cx - p.cx, q.cy - p.cy) < 30 * q.k + 12;
            })
        )
      )
  ).length;
  return { stamps, drawn, total: stamps + drawn };
}

export function pickShowcaseMoment(
  V: VideoSession,
  P: any
): { showAt: number; views: StarViewSpot[]; view: StarViewSpot } {
  const at = (i: number) => [
    ...P.stamps
      .filter((t: any) => t.on[i])
      .map((t: any) => ({ cx: t.cx, cy: t.cy, k: t.k, s: t.mult * 0.3 })),
    ...P.stars
      .map((T: any) => T.tr.get(i) || T.dots.get(i))
      .filter((p: any) => p && p.cx < V.w && p.cy < V.h),
  ];

  let best = -1;
  let showAt = 0;
  for (let i = 0; i < V.n; i++) {
    const score = at(i).reduce(
      (acc: number, p: any) => acc + (p.s > 0.12 ? 1 + p.s * p.k : 0),
      0
    );
    if (score > best + 0.05) {
      best = score;
      showAt = i;
    }
  }

  let views: StarViewSpot[] = at(showAt)
    .filter((p: any) => p.s > 0.12 || !p.s)
    .map((p: any) => ({ x: p.cx, y: p.cy, size: 48 * p.k }));

  if (!views.length) {
    views = [{ x: V.w / 2, y: V.h / 2, size: 48 }];
  }

  const xs = views.flatMap((v) => [v.x - v.size, v.x + v.size]);
  const ys = views.flatMap((v) => [v.y - v.size, v.y + v.size]);
  const x1 = Math.min(...xs);
  const x2 = Math.max(...xs);
  const y1 = Math.min(...ys);
  const y2 = Math.max(...ys);

  return {
    showAt,
    views,
    view: {
      x: (x1 + x2) / 2,
      y: (y1 + y2) / 2,
      size: Math.max(x2 - x1, y2 - y1) * 1.7,
    },
  };
}

export async function runStarPlan(
  V: VideoSession,
  onProgress: (p: number, stage: 'analyzing' | 'tracking' | 'repairing') => void,
  tap: TapHint | null
): Promise<any> {
  let last = 0;
  const breathe = () =>
    performance.now() - last > 40
      ? new Promise<void>((r) =>
          setTimeout(() => {
            last = performance.now();
            r();
          })
        )
      : null;

  return window.__LUMA_ENGINE__.makePlan(
    V,
    (p: number) => {
      const stage = p < 0.6 ? 'analyzing' : p < 0.88 ? 'tracking' : 'repairing';
      onProgress(p, stage);
      return breathe();
    },
    tap
  );
}

export async function writeCleanMp4(
  V: VideoSession,
  plan: any,
  preset: ExportPresetConfig,
  showAt: number,
  onShow: (frame: VideoFrame, isBefore: boolean) => void,
  onProgress: (p: number) => void,
  pixelScrubLevel: PixelScrubLevel = 'off'
): Promise<EncodedResult> {
  const MB = window.MB;
  const { cleanFrame, even } = window.__LUMA_ENGINE__;
  const { w, h } = V;

  // Determine output resolution when targetMaxHeight is set (handles both landscape & portrait)
  const shortSide = Math.min(w, h);
  let outW = w;
  let outH = h;
  if (preset.targetMaxHeight && shortSide > preset.targetMaxHeight) {
    const scale = preset.targetMaxHeight / shortSide;
    outW = Math.max(2, even(Math.round(w * scale)));
    outH = Math.max(2, even(Math.round(h * scale)));
  }
  const needsScale = outW !== w || outH !== h;
  const areaRatio = (outW * outH) / Math.max(1, w * h);

  const baseBitrate = Math.max(V.rate * 1.5, w * h * V.fps * 0.36);
  const bitrate =
    preset.id === 'custom'
      ? Math.round(Math.min(60e6, Math.max(1e6, preset.bitrateMbps * 1e6)))
      : Math.round(
          Math.min(
            60e6,
            Math.max(1.2e6, baseBitrate * preset.bitrateFactor * areaRatio)
          )
        );

  const codecOrder =
    preset.codec === 'auto'
      ? ['avc', 'hevc', 'vp9', 'av1']
      : [preset.codec, 'avc', 'hevc', 'vp9', 'av1'].filter(
          (c, i, arr) => arr.indexOf(c) === i
        );

  let codec: string | null = null;
  for (const c of codecOrder) {
    if (await MB.canEncodeVideo(c, { width: outW, height: outH, bitrate })) {
      codec = c;
      break;
    }
  }
  if (!codec) throw new Error('enc');

  let scaleCanvas: HTMLCanvasElement | null = null;
  let scaleCtx: CanvasRenderingContext2D | null = null;
  if (needsScale) {
    scaleCanvas = document.createElement('canvas');
    scaleCanvas.width = outW;
    scaleCanvas.height = outH;
    scaleCtx = scaleCanvas.getContext('2d');
    if (scaleCtx) {
      scaleCtx.imageSmoothingEnabled = true;
      scaleCtx.imageSmoothingQuality = 'high';
    }
  }

  const scrubPipeline = createVideoPixelScrubPipeline(
    outW,
    outH,
    pixelScrubLevel
  );
  let pixelScrubMetrics: PixelScrubMetrics | null = null;

  const target = new MB.BufferTarget();
  const format = new MB.Mp4OutputFormat({ fastStart: preset.fastStart });
  const out = new MB.Output({ format, target });
  const src = new MB.VideoSampleSource({
    codec,
    bitrate,
    keyFrameInterval: 2,
    latencyMode: 'quality',
  });

  const rotation = V.v.getRotation ? await V.v.getRotation() : V.v.rotation;
  out.addVideoTrack(src, { rotation });

  const ac = V.a ? (V.a.getCodec ? await V.a.getCodec() : V.a.codec) : null;
  let au: any = null;
  if (
    preset.keepAudio &&
    ac &&
    format.getSupportedAudioCodecs().includes(ac)
  ) {
    au = new MB.EncodedAudioPacketSource(ac);
    out.addAudioTrack(au);
  }

  await out.start();

  const soundTask = (async () => {
    if (!au) return;
    const meta = { decoderConfig: await V.a.getDecoderConfig() };
    for await (const p of new MB.EncodedPacketSink(V.a).packets()) {
      if (p.timestamp >= 0) await au.add(p, meta);
    }
    au.close();
  })();

  await V.each(0, 1e9, async (F, i) => {
    const time = Math.round(V.times[i] * 1e6);
    const dur = Math.round(V.durs[i] * 1e6);
    const has =
      plan.stamps.some((t: any) => t.on[i]) || plan.fix.has(i);
    let G = F;
    if (i === showAt) {
      const f = asVideoFrame(F, time, dur);
      onShow(f, true);
      f.close();
    }
    if (has) {
      G = copyFrame(F);
      cleanFrame(G, i, plan, V.white);
    }
    const g = asVideoFrame(G, time, dur);
    if (i === showAt) {
      onShow(g, false);
    }
    let encodeFrame: VideoFrame = g;
    if (needsScale && scaleCanvas && scaleCtx) {
      scaleCtx.drawImage(g, 0, 0, outW, outH);
      encodeFrame = new VideoFrame(scaleCanvas, {
        timestamp: time,
        duration: dur || undefined,
      });
    }
    let scrubbedFrame: VideoFrame | null = null;
    if (scrubPipeline) {
      const shouldMeasure = i === showAt || (pixelScrubMetrics === null && i === 0);
      const res = scrubPipeline.processFrame(
        encodeFrame,
        time,
        dur || undefined,
        shouldMeasure,
        i
      );
      scrubbedFrame = res.frame;
      if (res.metrics) pixelScrubMetrics = res.metrics;
    }
    const finalFrame = scrubbedFrame || encodeFrame;
    const sample = new MB.VideoSample(finalFrame);
    await src.add(sample);
    sample.close();
    if (scrubbedFrame) scrubbedFrame.close();
    if (encodeFrame !== g) encodeFrame.close();
    g.close();
    onProgress((i + 1) / Math.max(1, V.n));
  });

  src.close();
  await soundTask;
  await out.finalize();

  return {
    blob: new Blob([target.buffer], { type: 'video/mp4' }),
    soundLost: preset.keepAudio && !!V.a && !au,
    sound: !!au,
    codec,
    bitrate,
    width: outW,
    height: outH,
    pixelScrubMetrics,
  };
}
