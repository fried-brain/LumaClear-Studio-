import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Crosshair,
  Download,
  Hand,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PixelScrubMetrics, StarViewSpot, VideoJobRecord } from '../types/studio';
import { formatBitrate, formatBytes, formatDuration } from '../lib/defaults';
import { TapHint } from '../lib/videoProcessor';
import { formatPixelScrubSummary } from '../lib/pixelScrub';

export interface ActiveStageItem {
  job: VideoJobRecord;
  mediaType?: 'video' | 'image';
  file: File;
  width: number;
  height: number;
  progress: number;
  statusText: string;
  statusTone: 'neutral' | 'ok' | 'warn';
  busy: boolean;
  pickMode: boolean;
  done: boolean;
  hasSound: boolean;
  beforeUrl: string | null;
  afterUrl: string | null;
  beforeCanvas: HTMLCanvasElement | null;
  afterCanvas: HTMLCanvasElement | null;
  views: StarViewSpot[];
  view: StarViewSpot | null;
  times: number[];
  revealNonce: number;
  outputBlob: Blob | null;
  manualTapCount?: number;
  manualRegionCount?: number;
  footprintCount?: number;
  footprintAiCount?: number;
  footprintSummary?: string;
  stripBusy?: boolean;
  pixelScrub?: PixelScrubMetrics | null;
}

interface VideoStageProps {
  item: ActiveStageItem;
  reduceMotion: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  onSaveMp4: () => void;
  onReplayReveal: () => void;
  onManualTap: (hint: TapHint) => void;
  onReExportPreset: () => void;
  onInspectFootprints?: () => void;
  onStripMetadataOnly?: () => void;
}

type CompareMode = 'split' | 'hold';

const easeIO = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;

function starPath(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number
) {
  const c = r * 0.25;
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + c, y - c, x + r, y);
  g.quadraticCurveTo(x + c, y + c, x, y + r);
  g.quadraticCurveTo(x - c, y + c, x - r, y);
  g.quadraticCurveTo(x - c, y - c, x, y - r);
  g.closePath();
}

function formatTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  item,
  reduceMotion,
  isMuted,
  onToggleMute,
  onSaveMp4,
  onReplayReveal,
  onManualTap,
  onReExportPreset,
  onInspectFootprints,
  onStripMetadataOnly,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const afterVideoRef = useRef<HTMLVideoElement>(null);
  const beforeVideoRef = useRef<HTMLVideoElement>(null);
  const rafRef = useRef<number>(0);
  const holdTimerRef = useRef<number>(0);
  const downSpotRef = useRef<{ cx: number; cy: number } | null>(null);
  const viewRectRef = useRef({ x: 0, y: 0, w: item.width || 1, h: item.height || 1 });
  const heldRef = useRef(false);
  const draggingSplitRef = useRef(false);

  const [showingBefore, setShowingBefore] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [compareMode, setCompareMode] = useState<CompareMode>('split');
  const [splitPct, setSplitPct] = useState(50);
  const [manualTapArmed, setManualTapArmed] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [tagLabel, setTagLabel] = useState<{ text: string; good: boolean } | null>(
    null
  );

  const w = item.width || 1280;
  const h = item.height || 720;
  const fps = Math.max(1, item.job.fps || 24);
  const frameStep = 1 / fps;
  const pickActive = item.pickMode || manualTapArmed;
  const totalFrames =
    item.times.length > 0
      ? item.times.length
      : item.job.frameCount > 0
      ? item.job.frameCount
      : Math.max(1, Math.round((duration || item.job.durationSec) * fps));

  const getFrameIndex = (timeSec: number): number => {
    const T = item.times;
    if (!T.length) return Math.max(0, Math.min(totalFrames - 1, Math.round(timeSec * fps)));
    const target = timeSec + (T[0] || 0);
    let idx = 0;
    while (idx < T.length - 1 && T[idx + 1] <= target + 0.001) idx++;
    return idx;
  };

  const fitCanvas = () => {
    const c = canvasRef.current;
    const st = stageRef.current;
    if (!c || !st || !w || !h) return;
    const rc = st.getBoundingClientRect();
    const d = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(rc.width * d));
    const H = Math.max(1, Math.round((rc.width * d * h) / w));
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
  };

  const drawRect = (
    v: { x: number; y: number; w: number; h: number },
    useBefore: boolean
  ) => {
    const c = canvasRef.current;
    if (!c) return;
    const g = c.getContext('2d');
    const src = useBefore ? item.beforeCanvas : item.afterCanvas;
    if (!g || !src) return;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(src, v.x, v.y, v.w, v.h, 0, 0, c.width, c.height);
    viewRectRef.current = v;
  };

  const syncSeek = (nextTime: number) => {
    const a = afterVideoRef.current;
    const b = beforeVideoRef.current;
    const maxD = Number.isFinite(a?.duration) && (a?.duration || 0) > 0
      ? a!.duration
      : duration || item.job.durationSec || 0;
    const clamped = Math.max(0, Math.min(maxD || 0, nextTime));
    if (a) a.currentTime = clamped;
    if (b) b.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const playBoth = (resetStart = false) => {
    const a = afterVideoRef.current;
    const b = beforeVideoRef.current;
    if (!a || !b || !item.afterUrl) return;
    if (resetStart) {
      a.currentTime = 0;
      b.currentTime = 0;
      setCurrentTime(0);
    } else {
      b.currentTime = a.currentTime;
    }
    a.play()
      .then(() => setIsPlaying(true))
      .catch(() => {});
    b.play().catch(() => {});
  };

  const pauseBoth = () => {
    const a = afterVideoRef.current;
    const b = beforeVideoRef.current;
    a?.pause();
    b?.pause();
    if (a && b) b.currentTime = a.currentTime;
    setIsPlaying(false);
  };

  const togglePlayback = () => {
    if (!item.done || animating) return;
    if (isPlaying) pauseBoth();
    else playBoth(false);
  };

  const stepFrame = (delta: number) => {
    if (!item.done || animating) return;
    pauseBoth();
    const cur = afterVideoRef.current?.currentTime ?? currentTime;
    syncSeek(cur + delta * frameStep);
  };

  const runRevealAnimation = () => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (!item.done || !item.view || !item.beforeCanvas || !item.afterCanvas) {
      return;
    }
    const labelText =
      item.job.totalStarsRemoved === 1
        ? '1 star removed'
        : `${item.job.totalStarsRemoved} stars removed`;

    const sysReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion || sysReduced) {
      fitCanvas();
      drawRect({ x: 0, y: 0, w, h }, false);
      setTagLabel({ text: labelText, good: true });
      setAnimating(false);
      playBoth(true);
      return;
    }

    setAnimating(true);
    setShowingBefore(false);
    setIsPlaying(false);
    fitCanvas();
    const A = { x: 0, y: 0, w, h };
    const st = item.view;
    const kFit = Math.min(1, st.size / Math.min(w, h));
    const vwTarget = w * kFit;
    const vhTarget = h * kFit;
    const B = {
      x: Math.max(0, Math.min(w - vwTarget, st.x - vwTarget / 2)),
      y: Math.max(0, Math.min(h - vhTarget, st.y - vhTarget / 2)),
      w: vwTarget,
      h: vhTarget,
    };

    drawRect(A, true);
    setTagLabel({ text: 'Before', good: false });

    const zoomed = 1350;
    const burst = 2000;
    const burstEnd = 2700;
    const back = 3550;
    const end = 4300;
    const t0 = performance.now();
    const sparks = Array.from({ length: 18 }, (_, idx) => ({
      a: (idx / 18) * Math.PI * 2 + (idx % 3) * 0.09,
      d: 0.75 + ((idx * 7) % 5) * 0.13,
      r: 0.15 + ((idx * 5) % 4) * 0.05,
    }));
    let flipped = false;

    const tick = (now: number) => {
      const t = Math.max(0, now - t0);
      const c = canvasRef.current;
      const g = c?.getContext('2d');
      if (!c || !g) {
        setAnimating(false);
        return;
      }
      const m =
        t < 550
          ? 0
          : t < zoomed
          ? easeIO((t - 550) / (zoomed - 550))
          : t < back
          ? 1
          : 1 - easeIO(Math.min(1, (t - back) / (end - back)));
      const vw = A.w * (B.w / A.w) ** m;
      const q = A.w === B.w ? 0 : (A.w - vw) / (A.w - B.w);
      const cur = { x: B.x * q, y: B.y * q, w: vw, h: (vw * h) / w };
      drawRect(cur, t < burst);

      const k = c.width / vw;
      g.save();
      g.strokeStyle = g.fillStyle = '#F2C94C';
      for (const s of item.views) {
        const X = (s.x - cur.x) * k;
        const Y = (s.y - cur.y) * k;
        const R = (s.size / 2) * k;
        if (t >= zoomed && t < burst) {
          const u = (t - zoomed) / (burst - zoomed);
          g.globalAlpha = Math.min(1, u * 3);
          g.shadowColor = '#F2C94C';
          g.shadowBlur = R * 0.7 * u;
          g.lineWidth = Math.max(2, R * 0.06);
          starPath(g, X, Y, R * (1.03 + 0.06 * Math.sin(u * Math.PI * 3)));
          g.stroke();
        } else if (t >= burst && t < burstEnd) {
          const u = (t - burst) / (burstEnd - burst);
          const e = 1 - (1 - u) ** 3;
          g.globalAlpha = 1 - u;
          g.lineWidth = Math.max(1, R * 0.14 * (1 - u));
          g.beginPath();
          g.arc(X, Y, R * (0.5 + 1.3 * e), 0, Math.PI * 2);
          g.stroke();
          for (const sp of sparks) {
            starPath(
              g,
              X + Math.cos(sp.a) * R * sp.d * 2 * e,
              Y + Math.sin(sp.a) * R * sp.d * 2 * e,
              R * sp.r * (1 - u * 0.6)
            );
            g.fill();
          }
        }
      }
      g.restore();

      if (t >= burst && !flipped) {
        flipped = true;
        setTagLabel({ text: labelText, good: true });
      }
      if (t < end) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        drawRect(A, false);
        setAnimating(false);
        playBoth(true);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    setManualTapArmed(false);
    setShowingBefore(false);
    setCurrentTime(0);
    setDuration(item.job.durationSec || 0);
  }, [item.job.id]);

  useEffect(() => {
    if (item.revealNonce > 0 && item.done) {
      runRevealAnimation();
    }
    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.revealNonce]);

  useEffect(() => {
    if (!animating && (item.beforeCanvas || item.afterCanvas)) {
      fitCanvas();
      drawRect({ x: 0, y: 0, w, h }, !item.done);
    }
    if (pickActive) {
      setTagLabel({ text: 'Tap the star', good: false });
    } else if (!item.done && item.beforeCanvas) {
      setTagLabel({ text: 'Source preview', good: false });
    } else if (item.done && compareMode === 'split') {
      setTagLabel(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.beforeCanvas, item.afterCanvas, item.done, pickActive, compareMode, w, h]);

  useEffect(() => {
    if (afterVideoRef.current) {
      afterVideoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    const ro = new ResizeObserver(() => {
      if (!rafRef.current && (item.beforeCanvas || item.afterCanvas)) {
        fitCanvas();
        drawRect(viewRectRef.current, !item.done);
      }
    });
    ro.observe(st);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.beforeCanvas, item.afterCanvas, item.done, w, h]);

  // Periodically keep beforeVideo tightly synced with afterVideo while playing
  useEffect(() => {
    const a = afterVideoRef.current;
    if (!a) return;
    const onTimeUpdate = () => {
      setCurrentTime(a.currentTime);
      const b = beforeVideoRef.current;
      if (b && Math.abs(b.currentTime - a.currentTime) > 0.12) {
        b.currentTime = a.currentTime;
      }
    };
    const onLoaded = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        setDuration(a.duration);
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    a.addEventListener('timeupdate', onTimeUpdate);
    a.addEventListener('loadedmetadata', onLoaded);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    return () => {
      a.removeEventListener('timeupdate', onTimeUpdate);
      a.removeEventListener('loadedmetadata', onLoaded);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
    };
  }, [item.afterUrl]);

  // Video stage keyboard shortcuts: Space (play/pause), Left/Right (frame step), Esc (cancel tap mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isSlider =
        target?.getAttribute('role') === 'slider' ||
        (tag === 'input' && (target as HTMLInputElement).type === 'range');
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        tag === 'button' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape' && manualTapArmed) {
        e.preventDefault();
        setManualTapArmed(false);
        return;
      }

      if (!item.done || animating || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === ' ' && !isEditable && !isSlider) {
        e.preventDefault();
        togglePlayback();
      } else if (e.key === 'ArrowLeft' && !isEditable && !isSlider) {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === 'ArrowRight' && !isEditable && !isSlider) {
        e.preventDefault();
        stepFrame(1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.done, animating, manualTapArmed, isPlaying, currentTime, duration, fps]);

  const spotFromEvent = (e: React.PointerEvent) => {
    const st = stageRef.current!;
    const rc = st.getBoundingClientRect();
    const v = item.done ? { x: 0, y: 0, w, h } : viewRectRef.current;
    return {
      cx: v.x + ((e.clientX - rc.left) / rc.width) * v.w,
      cy: v.y + ((e.clientY - rc.top) / rc.height) * v.h,
    };
  };

  const updateSplitFromClientX = (clientX: number) => {
    const st = stageRef.current;
    if (!st) return;
    const rc = st.getBoundingClientRect();
    const pct = ((clientX - rc.left) / Math.max(1, rc.width)) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (item.busy || animating) return;

    if (pickActive) {
      const sp = spotFromEvent(e);
      const t = afterVideoRef.current?.currentTime ?? currentTime;
      setManualTapArmed(false);
      onManualTap({ ...sp, i: getFrameIndex(t) });
      return;
    }

    if (item.done && compareMode === 'split') {
      draggingSplitRef.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      updateSplitFromClientX(e.clientX);
      return;
    }

    if (item.done && afterVideoRef.current && beforeVideoRef.current) {
      afterVideoRef.current.pause();
      beforeVideoRef.current.pause();
      beforeVideoRef.current.currentTime = afterVideoRef.current.currentTime;
      downSpotRef.current = spotFromEvent(e);
      heldRef.current = false;
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = window.setTimeout(() => {
        heldRef.current = true;
        setShowingBefore(true);
        setTagLabel({ text: 'Before', good: false });
      }, 210);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    if (draggingSplitRef.current && compareMode === 'split' && !pickActive) {
      updateSplitFromClientX(e.clientX);
    }
  };

  const handleStagePointerRelease = (e: React.PointerEvent) => {
    if (draggingSplitRef.current) {
      draggingSplitRef.current = false;
      return;
    }
    if (!downSpotRef.current) return;
    window.clearTimeout(holdTimerRef.current);
    const pt = downSpotRef.current;
    downSpotRef.current = null;
    if (heldRef.current) {
      heldRef.current = false;
      setShowingBefore(false);
      setTagLabel({
        text:
          item.job.totalStarsRemoved === 1
            ? '1 star removed'
            : `${item.job.totalStarsRemoved} stars removed`,
        good: true,
      });
      playBoth(false);
    } else if (e.type === 'pointerup' && afterVideoRef.current) {
      const idx = getFrameIndex(afterVideoRef.current.currentTime);
      onManualTap({ ...pt, i: idx });
    } else {
      playBoth(false);
    }
  };

  const showVideos = item.done && !animating && !!item.afterUrl;
  const pct = Math.round(Math.max(0, Math.min(1, item.progress)) * 100);
  const effectiveDuration = Math.max(0.01, duration || item.job.durationSec || 0.01);
  const currentFrameDisplay = Math.min(totalFrames, getFrameIndex(currentTime) + 1);
  const splitActive = showVideos && compareMode === 'split' && !pickActive;

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Stage Viewport */}
      <div className="bg-[var(--bg-canvas)] p-3 sm:p-5 flex items-center justify-center border-b border-[var(--border-hairline)]">
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerRelease}
          onPointerLeave={handleStagePointerRelease}
          onPointerCancel={handleStagePointerRelease}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            aspectRatio: `${w} / ${h}`,
            width: `min(100%, calc(54vh * ${(w / h).toFixed(4)}))`,
          }}
          className={`relative rounded-lg overflow-hidden bg-black select-none touch-none ${
            pickActive
              ? 'cursor-crosshair ring-2 ring-[#F59E0B]'
              : splitActive
              ? 'cursor-ew-resize'
              : item.done
              ? 'cursor-pointer'
              : ''
          }`}
        >
          <canvas ref={canvasRef} className="block w-full h-full" />

          {item.afterUrl && (
            <video
              ref={afterVideoRef}
              src={item.afterUrl}
              playsInline
              loop
              muted={isMuted}
              className={`absolute inset-0 w-full h-full object-fill ${
                showVideos && (splitActive || !showingBefore)
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            />
          )}

          {item.beforeUrl && (
            <video
              ref={beforeVideoRef}
              src={item.beforeUrl}
              playsInline
              loop
              muted
              style={
                splitActive
                  ? { clipPath: `inset(0 ${100 - splitPct}% 0 0)` }
                  : undefined
              }
              className={`absolute inset-0 w-full h-full object-fill ${
                showVideos && (splitActive || showingBefore)
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            />
          )}

          {/* Split-Screen Wipe Handle */}
          {splitActive && (
            <>
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#F2C94C] shadow-[0_0_8px_rgba(242,201,76,0.7)]"
                style={{ left: `${splitPct}%`, transform: 'translateX(-50%)' }}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Before and after split comparison position"
                  aria-valuemin={2}
                  aria-valuemax={98}
                  aria-valuenow={Math.round(splitPct)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      setSplitPct((p) => Math.max(2, p - 4));
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      setSplitPct((p) => Math.min(98, p + 4));
                    }
                  }}
                  className="pointer-events-auto absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-12 w-12 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-[var(--accent-amber-fill)] text-[var(--accent-amber-ink)] shadow-lg ring-2 ring-[#0B0E14]/60 focus:outline-none focus:ring-4 focus:ring-white/80"
                >
                  <ChevronLeft className="h-3.5 w-3.5 -mr-0.5" />
                  <ChevronRight className="h-3.5 w-3.5 -ml-0.5" />
                </div>
              </div>
              <div className="pointer-events-none absolute top-3 left-3 rounded bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white">
                Before
              </div>
              <div className="pointer-events-none absolute top-3 right-3 rounded bg-[var(--accent-amber-fill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-amber-ink)]">
                Cleaned
              </div>
            </>
          )}

          {tagLabel && !splitActive && (
            <div
              className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] text-center px-3 py-1 rounded-md text-xs font-semibold tracking-wide ${
                tagLabel.good
                  ? 'bg-[var(--accent-amber-fill)] text-[var(--accent-amber-ink)]'
                  : 'bg-black/75 text-white'
              }`}
            >
              {tagLabel.text}
            </div>
          )}

          {pickActive && !item.busy && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] flex items-center justify-center gap-1.5 rounded-md bg-black/80 px-3 py-1.5 text-xs text-white text-center leading-tight">
              <Crosshair className="h-3.5 w-3.5 text-[#F2C94C] shrink-0" />
              <span>Tap the center of any visible star on this frame</span>
            </div>
          )}
        </div>
      </div>

      {/* Transport & Timeline Scrubber Bar */}
      {showVideos && (
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex flex-col gap-2.5">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={togglePlayback}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
              className="flex h-12 w-12 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] transition shrink-0"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>

            <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden shrink-0">
              <button
                type="button"
                onClick={() => stepFrame(-1)}
                aria-label="Previous frame"
                title="Previous frame"
                className="flex h-12 w-11 sm:h-8 sm:w-8 items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => stepFrame(1)}
                aria-label="Next frame"
                title="Next frame"
                className="flex h-12 w-11 sm:h-8 sm:w-8 items-center justify-center border-l border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={effectiveDuration}
              step={Math.min(0.05, frameStep / 2)}
              value={Math.min(effectiveDuration, currentTime)}
              onChange={(e) => {
                pauseBoth();
                syncSeek(Number(e.target.value));
              }}
              aria-label="Video timeline scrubber"
              className="flex-1 min-w-[60px] accent-[#F2C94C] cursor-pointer"
            />

            <div className="font-mono text-[11px] sm:text-xs text-[var(--text-secondary)] tabular-nums whitespace-nowrap shrink-0">
              <span>{formatTimecode(currentTime)}</span>
              <span className="text-[var(--text-muted)]"> / {formatTimecode(duration || item.job.durationSec)}</span>
              <span className="hidden sm:inline text-[var(--text-muted)]">
                {' · '}F{currentFrameDisplay}/{totalFrames}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2">
            {/* Compare Mode Toggle */}
            <div
              className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 sm:p-0.5 gap-1 sm:gap-0"
              role="group"
              aria-label="Comparison view mode"
            >
              <button
                type="button"
                onClick={() => {
                  setCompareMode('split');
                  setManualTapArmed(false);
                }}
                aria-pressed={compareMode === 'split' && !manualTapArmed}
                className={`inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 sm:py-1 text-xs font-medium transition leading-tight text-center ${
                  compareMode === 'split' && !manualTapArmed
                    ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5 shrink-0" />
                <span>Split Slider</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompareMode('hold');
                  setManualTapArmed(false);
                }}
                aria-pressed={compareMode === 'hold' && !manualTapArmed}
                className={`inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 sm:py-1 text-xs font-medium transition leading-tight text-center ${
                  compareMode === 'hold' && !manualTapArmed
                    ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Hand className="h-3.5 w-3.5 shrink-0" />
                <span>Hold Compare</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                pauseBoth();
                setManualTapArmed((v) => !v);
              }}
              className={`w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 sm:py-1 text-xs font-medium transition ${
                manualTapArmed
                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)]'
              }`}
            >
              <Crosshair className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>{manualTapArmed ? 'Cancel Tap Star' : 'Tap Missed Star'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Stage Metadata & Controls */}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text-primary)] truncate">
              {item.job.fileName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)] font-mono tabular-nums">
              <span>
                {item.job.width || w}×{item.job.height || h}
              </span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(item.job.fps || 24)} fps</span>
              <span aria-hidden="true">·</span>
              <span>{formatDuration(item.job.durationSec)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(item.job.outputBytes || item.job.inputBytes)}</span>
              {item.job.bitrateBps > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatBitrate(item.job.bitrateBps)}</span>
                </>
              )}
              {item.job.codec && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.job.codec.toUpperCase()}</span>
                </>
              )}
            </div>
          </div>
          <div className="text-xs font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
            {item.job.stampsRemoved} static · {item.job.drawnStarsRemoved} drawn
          </div>
        </div>

        {/* Progress Bar */}
        {item.busy && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>{item.statusText}</span>
              <span className="font-mono tabular-nums text-[var(--accent-amber)]">
                {pct}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-amber-fill)] transition-[width] duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {!item.busy && (
          <div className="space-y-1">
            <p
              className={`text-sm ${
                item.statusTone === 'ok'
                  ? 'text-[var(--status-ok)]'
                  : item.statusTone === 'warn'
                  ? 'text-[var(--status-warn)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {item.statusText}
            </p>
            {item.footprintSummary && (
              <p className="text-xs font-mono text-[var(--text-muted)] break-words">
                {item.footprintSummary}
              </p>
            )}
            <p
              className={`text-xs font-mono tabular-nums break-words ${
                item.pixelScrub
                  ? 'text-[var(--status-warn)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {formatPixelScrubSummary(item.pixelScrub)}
            </p>
          </div>
        )}

        {/* Action Controls (full-width stacked 48px Material buttons on Android phones) */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5 pt-1">
          <button
            type="button"
            disabled={!item.done || item.busy || !item.outputBlob}
            onClick={onSaveMp4}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Save MP4</span>
          </button>

          {onStripMetadataOnly && (
            <button
              type="button"
              disabled={item.busy || item.stripBusy}
              onClick={onStripMetadataOnly}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition disabled:opacity-40 leading-tight text-center sm:whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4 text-[var(--accent-amber)] shrink-0" />
              <span>{item.stripBusy ? 'Stripping…' : 'Strip Metadata Only'}</span>
            </button>
          )}

          {onInspectFootprints && (
            <button
              type="button"
              onClick={onInspectFootprints}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition leading-tight text-center sm:whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span>Inspect Footprints</span>
            </button>
          )}

          <button
            type="button"
            disabled={!item.done || item.busy}
            onClick={onReplayReveal}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-4 w-4 shrink-0" />
            <span>Play Reveal</span>
          </button>

          <button
            type="button"
            disabled={!item.done || item.busy}
            onClick={onReExportPreset}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
          >
            <Sliders className="h-4 w-4 shrink-0" />
            <span>Re-export Preset</span>
          </button>

          {item.hasSound && item.done && (
            <button
              type="button"
              onClick={onToggleMute}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition leading-tight text-center sm:whitespace-nowrap shrink-0"
            >
              {isMuted ? (
                <>
                  <VolumeX className="h-4 w-4 shrink-0" />
                  <span>Sound On</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 shrink-0" />
                  <span>Sound Off</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
