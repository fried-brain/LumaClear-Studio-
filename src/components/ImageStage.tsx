import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Crosshair,
  Download,
  Eraser,
  Hand,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../lib/defaults';
import { formatPixelScrubSummary } from '../lib/pixelScrub';
import { ActiveStageItem } from './VideoStage';

interface ImageStageProps {
  item: ActiveStageItem;
  reduceMotion: boolean;
  onSaveImage: () => void;
  onReplayReveal: () => void;
  onImageTap: (pt: { cx: number; cy: number }) => void;
  onUndoTap: () => void;
  onClearTaps: () => void;
  onAddRegion: (rect: { x: number; y: number; width: number; height: number }) => void;
  onUndoRegion: () => void;
  onClearRegions: () => void;
  onReExportFormat: () => void;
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

export const ImageStage: React.FC<ImageStageProps> = ({
  item,
  reduceMotion,
  onSaveImage,
  onReplayReveal,
  onImageTap,
  onUndoTap,
  onClearTaps,
  onAddRegion,
  onUndoRegion,
  onClearRegions,
  onReExportFormat,
  onInspectFootprints,
  onStripMetadataOnly,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const holdTimerRef = useRef<number>(0);
  const downSpotRef = useRef<{ cx: number; cy: number } | null>(null);
  const heldRef = useRef(false);
  const draggingSplitRef = useRef(false);
  const dragBoxStartRef = useRef<{ cx: number; cy: number } | null>(null);

  const [compareMode, setCompareMode] = useState<CompareMode>('split');
  const [splitPct, setSplitPct] = useState(50);
  const [showingBefore, setShowingBefore] = useState(false);
  const [manualTapArmed, setManualTapArmed] = useState(false);
  const [eraseArmed, setEraseArmed] = useState(false);
  const [draftBox, setDraftBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [animating, setAnimating] = useState(false);
  const [tagLabel, setTagLabel] = useState<{ text: string; good: boolean } | null>(
    null
  );

  const w = item.width || 1024;
  const h = item.height || 1024;
  const manualCount = item.manualTapCount || 0;
  const regionCount = item.manualRegionCount || 0;
  const pickActive = !eraseArmed && (item.pickMode || manualTapArmed);
  const splitActive =
    item.done && !animating && compareMode === 'split' && !pickActive && !eraseArmed;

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
  };

  const runRevealAnimation = () => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (!item.done || !item.view || !item.beforeCanvas || !item.afterCanvas || item.job.totalStarsRemoved === 0) {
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
      setAnimating(false);
      setTagLabel({ text: labelText, good: true });
      return;
    }

    setAnimating(true);
    setShowingBefore(false);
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

    const zoomed = 900;
    const burst = 1400;
    const burstEnd = 1950;
    const back = 2500;
    const end = 3100;
    const t0 = performance.now();
    const sparks = Array.from({ length: 16 }, (_, idx) => ({
      a: (idx / 16) * Math.PI * 2 + (idx % 3) * 0.1,
      d: 0.72 + ((idx * 7) % 5) * 0.12,
      r: 0.14 + ((idx * 5) % 4) * 0.05,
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
        t < 300
          ? 0
          : t < zoomed
          ? easeIO((t - 300) / (zoomed - 300))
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
        if (compareMode === 'split') setTagLabel(null);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    setManualTapArmed(false);
    setEraseArmed(false);
    setDraftBox(null);
    setShowingBefore(false);
  }, [item.job.id]);

  // Escape exits active Tap Star or Erase Region tool mode cleanly
  useEffect(() => {
    if (!manualTapArmed && !eraseArmed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setManualTapArmed(false);
        setEraseArmed(false);
        setDraftBox(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manualTapArmed, eraseArmed]);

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
      drawRect({ x: 0, y: 0, w, h }, !item.done || showingBefore);
    }
    if (eraseArmed) {
      setTagLabel({ text: 'Drag a box over any logo', good: false });
    } else if (pickActive) {
      setTagLabel({ text: 'Tap the star', good: false });
    } else if (!item.done && item.beforeCanvas) {
      setTagLabel({ text: 'Source preview', good: false });
    } else if (compareMode === 'split' && item.done) {
      setTagLabel(null);
    } else if (item.done && showingBefore) {
      setTagLabel({ text: 'Before', good: false });
    } else if (item.done) {
      const editTotal = item.job.totalStarsRemoved + regionCount;
      setTagLabel({
        text:
          editTotal === 1
            ? '1 mark removed'
            : editTotal > 1
            ? `${editTotal} marks removed`
            : 'Cleaned preview',
        good: editTotal > 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.beforeCanvas, item.afterCanvas, item.done, pickActive, eraseArmed, compareMode, showingBefore, regionCount, w, h]);

  useEffect(() => {
    const st = stageRef.current;
    if (!st) return;
    const ro = new ResizeObserver(() => {
      if (!rafRef.current && (item.beforeCanvas || item.afterCanvas)) {
        fitCanvas();
        drawRect({ x: 0, y: 0, w, h }, !item.done || showingBefore);
      }
    });
    ro.observe(st);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.beforeCanvas, item.afterCanvas, item.done, showingBefore, w, h]);

  const spotFromEvent = (e: React.PointerEvent) => {
    const st = stageRef.current!;
    const rc = st.getBoundingClientRect();
    return {
      cx: Math.max(0, Math.min(w, ((e.clientX - rc.left) / Math.max(1, rc.width)) * w)),
      cy: Math.max(0, Math.min(h, ((e.clientY - rc.top) / Math.max(1, rc.height)) * h)),
    };
  };

  const updateSplitFromClientX = (clientX: number) => {
    const st = stageRef.current;
    if (!st) return;
    const rc = st.getBoundingClientRect();
    const pct = ((clientX - rc.left) / Math.max(1, rc.width)) * 100;
    setSplitPct(Math.max(2, Math.min(98, pct)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (item.busy || animating) return;

    if (eraseArmed) {
      const pt = spotFromEvent(e);
      dragBoxStartRef.current = pt;
      setDraftBox({ x: pt.cx, y: pt.cy, width: 0, height: 0 });
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      return;
    }

    if (pickActive) {
      const pt = spotFromEvent(e);
      onImageTap(pt);
      return;
    }

    if (splitActive) {
      draggingSplitRef.current = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      updateSplitFromClientX(e.clientX);
      return;
    }

    if (item.done) {
      downSpotRef.current = spotFromEvent(e);
      heldRef.current = false;
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = window.setTimeout(() => {
        heldRef.current = true;
        setShowingBefore(true);
      }, 190);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (dragBoxStartRef.current && eraseArmed) {
      const pt = spotFromEvent(e);
      const s = dragBoxStartRef.current;
      setDraftBox({
        x: Math.min(s.cx, pt.cx),
        y: Math.min(s.cy, pt.cy),
        width: Math.abs(pt.cx - s.cx),
        height: Math.abs(pt.cy - s.cy),
      });
      return;
    }
    if (draggingSplitRef.current && splitActive) {
      updateSplitFromClientX(e.clientX);
    }
  };

  const handlePointerRelease = (e: React.PointerEvent) => {
    if (dragBoxStartRef.current) {
      const s = dragBoxStartRef.current;
      dragBoxStartRef.current = null;
      const pt = spotFromEvent(e);
      const rect = {
        x: Math.min(s.cx, pt.cx),
        y: Math.min(s.cy, pt.cy),
        width: Math.abs(pt.cx - s.cx),
        height: Math.abs(pt.cy - s.cy),
      };
      setDraftBox(null);
      if (rect.width >= 6 && rect.height >= 6) {
        onAddRegion(rect);
      }
      return;
    }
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
    } else if (e.type === 'pointerup') {
      onImageTap(pt);
    }
  };

  const showOverlayImages = item.done && !animating && !!item.afterUrl && !!item.beforeUrl;

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
      {/* Stage Viewport */}
      <div className="bg-[var(--bg-canvas)] p-3 sm:p-5 flex items-center justify-center border-b border-[var(--border-hairline)]">
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerRelease}
          onPointerLeave={handlePointerRelease}
          onPointerCancel={handlePointerRelease}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            aspectRatio: `${w} / ${h}`,
            width: `min(100%, calc(56vh * ${(w / h).toFixed(4)}))`,
          }}
          className={`relative rounded-lg overflow-hidden bg-black select-none touch-none ${
            pickActive || eraseArmed
              ? 'cursor-crosshair ring-2 ring-[#F59E0B]'
              : splitActive
              ? 'cursor-ew-resize'
              : item.done
              ? 'cursor-pointer'
              : ''
          }`}
        >
          <canvas ref={canvasRef} className="block w-full h-full" />

          {showOverlayImages && (
            <img
              src={item.afterUrl!}
              alt="Cleaned image"
              draggable={false}
              className={`absolute inset-0 w-full h-full object-fill pointer-events-none ${
                splitActive || !showingBefore ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          {showOverlayImages && (
            <img
              src={item.beforeUrl!}
              alt="Original image"
              draggable={false}
              style={
                splitActive
                  ? { clipPath: `inset(0 ${100 - splitPct}% 0 0)` }
                  : undefined
              }
              className={`absolute inset-0 w-full h-full object-fill pointer-events-none ${
                splitActive || showingBefore ? 'opacity-100' : 'opacity-0'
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

          {draftBox && eraseArmed && (
            <div
              className="pointer-events-none absolute border-2 border-[#F2C94C] bg-[#F2C94C]/20"
              style={{
                left: `${(draftBox.x / w) * 100}%`,
                top: `${(draftBox.y / h) * 100}%`,
                width: `${(draftBox.width / w) * 100}%`,
                height: `${(draftBox.height / h) * 100}%`,
              }}
            />
          )}

          {eraseArmed && !item.busy && !draftBox && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] flex items-center justify-center gap-1.5 rounded-md bg-black/80 px-3 py-1.5 text-xs text-white text-center leading-tight">
              <Eraser className="h-3.5 w-3.5 text-[#F2C94C] shrink-0" />
              <span>Drag a box around any corner logo or text mark</span>
            </div>
          )}

          {pickActive && !eraseArmed && !item.busy && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[calc(100%-1.5rem)] flex items-center justify-center gap-1.5 rounded-md bg-black/80 px-3 py-1.5 text-xs text-white text-center leading-tight">
              <Crosshair className="h-3.5 w-3.5 text-[#F2C94C] shrink-0" />
              <span>Tap the center of any visible star</span>
            </div>
          )}
        </div>
      </div>

      {/* Compare & Tap Toolbar */}
      {(item.done || item.pickMode) && !animating && (
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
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
                setEraseArmed(false);
              }}
              aria-pressed={compareMode === 'split' && !manualTapArmed && !eraseArmed}
              className={`inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 sm:py-1 text-xs font-medium transition leading-tight text-center ${
                compareMode === 'split' && !manualTapArmed && !eraseArmed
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
                setEraseArmed(false);
              }}
              aria-pressed={compareMode === 'hold' && !manualTapArmed && !eraseArmed}
              className={`inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-2 sm:py-1 text-xs font-medium transition leading-tight text-center ${
                compareMode === 'hold' && !manualTapArmed && !eraseArmed
                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Hand className="h-3.5 w-3.5 shrink-0" />
              <span>Hold Compare</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEraseArmed(false);
                setManualTapArmed((v) => !v);
              }}
              className={`w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 sm:py-1 text-xs font-medium transition ${
                manualTapArmed
                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)]'
              }`}
            >
              <Crosshair className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>{manualTapArmed ? 'Done Tapping' : 'Tap Star'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setManualTapArmed(false);
                setEraseArmed((v) => !v);
              }}
              className={`w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 sm:py-1 text-xs font-medium transition ${
                eraseArmed
                  ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)]'
              }`}
            >
              <Eraser className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>{eraseArmed ? 'Done Erasing' : 'Erase Region'}</span>
            </button>

            {manualCount > 0 && (
              <>
                <button
                  type="button"
                  disabled={item.busy}
                  onClick={onUndoTap}
                  className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition disabled:opacity-35"
                >
                  <RotateCcw className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                  <span>Undo Tap ({manualCount})</span>
                </button>
                <button
                  type="button"
                  disabled={item.busy}
                  onClick={onClearTaps}
                  className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:py-1 text-xs text-[var(--text-muted)] hover:text-[var(--status-err)] hover:border-[var(--status-err)] transition disabled:opacity-35"
                >
                  <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                  <span>Clear Taps</span>
                </button>
              </>
            )}

            {regionCount > 0 && (
              <>
                <button
                  type="button"
                  disabled={item.busy}
                  onClick={onUndoRegion}
                  className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition disabled:opacity-35"
                >
                  <RotateCcw className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                  <span>Undo Box ({regionCount})</span>
                </button>
                <button
                  type="button"
                  disabled={item.busy}
                  onClick={onClearRegions}
                  className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:py-1 text-xs text-[var(--text-muted)] hover:text-[var(--status-err)] hover:border-[var(--status-err)] transition disabled:opacity-35"
                >
                  <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                  <span>Clear Boxes</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Metadata & Export Controls */}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--text-primary)] truncate">
              {item.job.fileName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)] font-mono tabular-nums">
              <span>Image</span>
              <span aria-hidden="true">·</span>
              <span>
                {w}×{h}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(item.job.outputBytes || item.job.inputBytes)}</span>
              {item.job.codec && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.job.codec.toUpperCase()}</span>
                </>
              )}
            </div>
          </div>
          <div className="text-xs font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
            {item.job.stampsRemoved} auto · {manualCount} tap{manualCount === 1 ? '' : 's'}
            {regionCount > 0 ? ` · ${regionCount} box${regionCount === 1 ? '' : 'es'}` : ''}
          </div>
        </div>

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

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5 pt-1">
          <button
            type="button"
            disabled={!item.done || item.busy || !item.outputBlob}
            onClick={onSaveImage}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Save {item.job.codec ? item.job.codec.toUpperCase() : 'Image'}</span>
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
            disabled={!item.done || item.busy || item.job.totalStarsRemoved === 0}
            onClick={onReplayReveal}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-4 w-4 shrink-0" />
            <span>Play Reveal</span>
          </button>

          <button
            type="button"
            disabled={!item.done || item.busy}
            onClick={onReExportFormat}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
          >
            <Sliders className="h-4 w-4 shrink-0" />
            <span>Re-export Format</span>
          </button>
        </div>
      </div>
    </div>
  );
};
