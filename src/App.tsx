import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  FileBarChart2,
  Film,
  Home,
  Info,
  Keyboard,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Webhook,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  ExportPresetConfig,
  ExportPresetId,
  FootprintReport,
  FootprintStripResult,
  ImageExportFormat,
  ImageRegionRect,
  ImageTapEntry,
  IntegrationConfig,
  NavView,
  PixelScrubLevel,
  ReportSchedule,
  StarViewSpot,
  StudioPreferences,
  TeamMember,
  ToastMessage,
  VideoJobRecord,
} from './types/studio';
import {
  CLEAN_TEAM,
  DEFAULT_INTEGRATIONS,
  DEFAULT_PREFERENCES,
  DEFAULT_REPORTS,
  DEFAULT_TEAM,
  downloadBlob,
  EXPORT_PRESETS,
  SAMPLE_JOBS,
} from './lib/defaults';
import { storage } from './lib/storage';
import { createZipBlob } from './lib/zip';
import {
  copyCanvasFromFrame,
  countPlanStars,
  openVideoSession,
  pickShowcaseMoment,
  runStarPlan,
  TapHint,
  VideoSession,
  writeCleanMp4,
} from './lib/videoProcessor';
import {
  encodeImageBlob,
  imageOutputNameFor,
  ImageSession,
  isImageFile,
  openImageSession,
  renderCleanImage,
} from './lib/imageProcessor';
import {
  inspectMediaFootprints,
  sanitizeExportedImageBlob,
  stripMediaFootprints,
} from './lib/footprintEngine';
import { applyPixelScrubToCanvas, PIXEL_SCRUB_PRESETS } from './lib/pixelScrub';
import { ActiveStageItem } from './components/VideoStage';
import { HomeView } from './components/HomeView';
import { StudioView } from './components/StudioView';
import {
  FootprintInspectorView,
  InspectorItem,
} from './components/FootprintInspectorView';
import { DashboardView } from './components/DashboardView';
import { TeamView } from './components/TeamView';
import { IntegrationsView } from './components/IntegrationsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';

interface CachedSession {
  V: VideoSession;
  plan: unknown;
  showAt: number;
  views: StarViewSpot[];
  view: StarViewSpot;
  stamps: number;
  drawn: number;
}

interface CachedImageSession {
  session: ImageSession;
  taps: ImageTapEntry[];
  regions: ImageRegionRect[];
  cleanCanvas: HTMLCanvasElement | null;
}

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  group: 'core' | 'workspace';
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', group: 'core', icon: Home },
  { id: 'studio', label: 'Studio', group: 'core', icon: Film },
  { id: 'footprints', label: 'Footprint Inspector', group: 'core', icon: ShieldCheck },
  { id: 'dashboard', label: 'Dashboard', group: 'workspace', icon: BarChart3 },
  { id: 'team', label: 'Team & Access', group: 'workspace', icon: Users },
  { id: 'integrations', label: 'Integrations', group: 'workspace', icon: Webhook },
  { id: 'reports', label: 'Reports', group: 'workspace', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', group: 'workspace', icon: Settings },
];

const SHORTCUT_ITEMS: Array<{ keys: string[]; label: string; scope: string }> = [
  { keys: ['Space'], label: 'Play or pause video preview', scope: 'Studio Video' },
  { keys: ['←', '→'], label: 'Step previous or next video frame', scope: 'Studio Video' },
  { keys: ['Ctrl / ⌘', 'Z'], label: 'Undo last Tap Star or Erase Region box', scope: 'Studio Image' },
  { keys: ['Ctrl / ⌘', 'S'], label: 'Save active cleaned file', scope: 'Studio' },
  { keys: ['Esc'], label: 'Close dialog, drawer, or cancel active tool', scope: 'Global' },
  { keys: ['?'], label: 'Toggle this keyboard shortcuts sheet', scope: 'Global' },
];

function summarizeFootprintReport(report: FootprintReport): string {
  if (report.items.length === 0) {
    return 'Header scan: no metadata footprints found';
  }
  const parts: string[] = [];
  if (report.synthidHeaderPresent) {
    parts.push(
      `SynthID header ${report.synthidHeaderCount === 1 ? 'tag' : 'tags'}`
    );
  }
  if (report.c2paPresent) parts.push('C2PA / JUMBF');
  if (report.promptMetadataPresent) parts.push('AI prompt text');
  if (report.aiIndicatorCount > 0 && parts.length === 0) {
    parts.push(
      `${report.aiIndicatorCount} AI ${report.aiIndicatorCount === 1 ? 'marker' : 'markers'}`
    );
  }
  if (parts.length === 0) {
    parts.push(
      `${report.items.length} metadata ${report.items.length === 1 ? 'block' : 'blocks'}`
    );
  }
  return `Detected: ${parts.join(' · ')} (${report.removableCount} removable)`;
}

const FRIENDLY_ERROR: Record<string, string> = {
  engine_missing: 'Processing engine scripts did not load. Refresh the page and try again.',
  novideo: 'That file does not appear to contain a playable video track.',
  codec: 'This browser cannot decode that video codec. Try an H.264 MP4 clip.',
  enc: 'This browser cannot encode MP4 at this resolution and bitrate. Try a smaller clip or Compact preset.',
  img_decode: 'This browser could not decode that image file. Try a standard PNG, JPEG, or WebP.',
  img_encode: 'This browser could not export the cleaned image in the selected format. Try PNG instead.',
};

function isVideoFile(file: File): boolean {
  if (file.type && file.type.startsWith('video/')) return true;
  return /\.(mp4|mov|m4v|webm)$/i.test(file.name);
}

function outputNameFor(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '') || 'video';
  return `${base}-no-star.mp4`;
}

export default function App() {
  const [view, setView] = useState<NavView>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('lumaclear.v1.sidebarCollapsed') === '1';
    } catch {
      return false;
    }
  });

  const [prefs, setPrefs] = useState<StudioPreferences>(() => storage.loadPrefs());
  const [jobs, setJobs] = useState<VideoJobRecord[]>(() => storage.loadJobs());
  const [team, setTeam] = useState<TeamMember[]>(() => storage.loadTeam());
  const [integrations, setIntegrations] = useState<IntegrationConfig[]>(() =>
    storage.loadIntegrations()
  );
  const [reports, setReports] = useState<ReportSchedule[]>(() => storage.loadReports());

  const [activePresetId, setActivePresetId] = useState<ExportPresetId>(
    () => storage.loadPrefs().defaultPreset
  );
  const [queue, setQueue] = useState<ActiveStageItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorItems, setInspectorItems] = useState<InspectorItem[]>([]);
  const [inspectorSelectedId, setInspectorSelectedId] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const sessionsRef = useRef<Map<string, CachedSession>>(new Map());
  const imageSessionsRef = useRef<Map<string, CachedImageSession>>(new Map());
  const lineRef = useRef<Promise<void>>(Promise.resolve());
  const headerFileInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<ActiveStageItem[]>([]);
  const prefsRef = useRef<StudioPreferences>(prefs);
  const presetIdRef = useRef<ExportPresetId>(activePresetId);

  queueRef.current = queue;
  prefsRef.current = prefs;
  presetIdRef.current = activePresetId;

  // Persist to localStorage
  useEffect(() => storage.savePrefs(prefs), [prefs]);
  useEffect(() => storage.saveJobs(jobs), [jobs]);
  useEffect(() => storage.saveTeam(team), [team]);
  useEffect(() => storage.saveIntegrations(integrations), [integrations]);
  useEffect(() => storage.saveReports(reports), [reports]);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.theme === 'dark');
  }, [prefs.theme]);

  // Persist desktop sidebar rail state
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'lumaclear.v1.sidebarCollapsed',
        sidebarCollapsed ? '1' : '0'
      );
    } catch {
      // ignore restricted storage
    }
  }, [sidebarCollapsed]);

  // Warn before closing tab while encoding
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (queueRef.current.some((q) => q.busy)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // Revoke object URLs on unmount
  useEffect(() => {
    return () => {
      queueRef.current.forEach((item) => {
        if (item.beforeUrl) URL.revokeObjectURL(item.beforeUrl);
        if (item.afterUrl) URL.revokeObjectURL(item.afterUrl);
      });
    };
  }, []);

  const notify = useCallback(
    (title: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const patchQueueItem = useCallback(
    (id: string, fn: (item: ActiveStageItem) => ActiveStageItem) => {
      setQueue((prev) => prev.map((it) => (it.job.id === id ? fn(it) : it)));
    },
    []
  );

  const resolvePresetConfig = useCallback(
    (
      presetId: ExportPresetId,
      custom: ExportPresetConfig,
      maxHeight: number | null
    ): ExportPresetConfig => {
      const base =
        presetId === 'custom'
          ? custom
          : EXPORT_PRESETS[presetId] || EXPORT_PRESETS.source;
      return { ...base, targetMaxHeight: maxHeight };
    },
    []
  );

  const upsertJobRecord = useCallback(
    (record: VideoJobRecord, incrementOperator: boolean) => {
      setJobs((prev) => {
        const exists = prev.some((j) => j.id === record.id);
        if (exists) {
          return prev.map((j) => (j.id === record.id ? record : j));
        }
        return [record, ...prev];
      });
      if (incrementOperator) {
        setTeam((prev) =>
          prev.map((m) =>
            m.name === record.operator
              ? {
                  ...m,
                  jobsProcessed: m.jobsProcessed + 1,
                  lastActive: new Date().toISOString(),
                }
              : m
          )
        );
      }
    },
    []
  );

  const processJob = useCallback(
    async (id: string, tap: TapHint | null, reusePlanPreset: boolean) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item) return;

      const started = performance.now();
      const currentPrefs = prefsRef.current;
      const preset = resolvePresetConfig(
        presetIdRef.current,
        currentPrefs.customPreset,
        currentPrefs.maxHeight
      );

      patchQueueItem(id, (q) => ({
        ...q,
        busy: true,
        pickMode: false,
        progress: reusePlanPreset ? 0.8 : 0.04,
        statusTone: 'neutral',
        statusText: reusePlanPreset
          ? `Re-exporting with ${preset.label}…`
          : tap
          ? 'Re-scanning around the tapped star…'
          : 'Reading video frames…',
      }));

      try {
        let cached = sessionsRef.current.get(id);
        let V: VideoSession;
        let plan: unknown;
        let showAt = 0;
        let views: StarViewSpot[] = [];
        let viewSpot: StarViewSpot;
        let stamps = 0;
        let drawn = 0;

        if (!cached) {
          V = await openVideoSession(item.file, currentPrefs.workerThreads);
          patchQueueItem(id, (q) => ({
            ...q,
            width: V.w,
            height: V.h,
            times: V.times,
            job: {
              ...q.job,
              width: V.w,
              height: V.h,
              fps: Math.round(V.fps),
              frameCount: V.n,
              durationSec: V.n / Math.max(1, V.fps),
            },
          }));
        } else {
          V = cached.V;
        }

        if (reusePlanPreset && cached) {
          plan = cached.plan;
          showAt = cached.showAt;
          views = cached.views;
          viewSpot = cached.view;
          stamps = cached.stamps;
          drawn = cached.drawn;
        } else {
          plan = await runStarPlan(
            V,
            (p, stage) => {
              const stageMsg =
                stage === 'analyzing'
                  ? 'Scanning for Gemini stars…'
                  : stage === 'tracking'
                  ? 'Tracking moving drawn stars…'
                  : 'Preparing clean frame patches…';
              patchQueueItem(id, (q) => ({
                ...q,
                progress: 0.06 + p * 0.62,
                statusText: stageMsg,
              }));
            },
            tap
          );

          const counts = countPlanStars(plan);
          stamps = counts.stamps;
          drawn = counts.drawn;

          if (counts.total === 0) {
            patchQueueItem(id, (q) => ({
              ...q,
              busy: false,
              pickMode: true,
              progress: 1,
              statusTone: 'warn',
              statusText: tap
                ? 'Still no star found at that spot. Try tapping directly on the center of the star.'
                : 'No star found automatically. Pause on a clear frame and tap the star to remove it.',
              times: V.times,
              job: { ...q.job, status: 'needs_tap' },
            }));
            sessionsRef.current.set(id, {
              V,
              plan,
              showAt: 0,
              views: [],
              view: { x: V.w / 2, y: V.h / 2, size: 96 },
              stamps: 0,
              drawn: 0,
            });
            return;
          }

          if (
            tap &&
            cached &&
            counts.total <= cached.stamps + cached.drawn
          ) {
            patchQueueItem(id, (q) => ({
              ...q,
              busy: false,
              statusTone: 'warn',
              statusText:
                'No additional star matched that tap. Keeping the previous clean export.',
            }));
            notify('No extra star detected at tapped location.', 'warn');
            return;
          }

          const moment = pickShowcaseMoment(V, plan);
          showAt = moment.showAt;
          views = moment.views;
          viewSpot = moment.view;

          cached = { V, plan, showAt, views, view: viewSpot, stamps, drawn };
          sessionsRef.current.set(id, cached);
        }

        let beforeCanvas: HTMLCanvasElement | null = null;
        let afterCanvas: HTMLCanvasElement | null = null;

        const scrubLevel = currentPrefs.pixelScrubLevel;
        const res = await writeCleanMp4(
          V,
          plan,
          preset,
          showAt,
          (frame, isBefore) => {
            if (isBefore) beforeCanvas = copyCanvasFromFrame(frame, V.w, V.h);
            else afterCanvas = copyCanvasFromFrame(frame, V.w, V.h);
          },
          (p) => {
            patchQueueItem(id, (q) => ({
              ...q,
              progress: 0.7 + p * 0.3,
              statusText:
                scrubLevel === 'off'
                  ? `Encoding clean MP4 (${preset.label})…`
                  : `Scrubbing (${PIXEL_SCRUB_PRESETS[scrubLevel].shortLabel}) & encoding MP4…`,
            }));
          },
          scrubLevel
        );

        const elapsedMs = Math.round(performance.now() - started);
        const totalStars = stamps + drawn;
        const audioStatus: VideoJobRecord['audioStatus'] = !V.a
          ? 'none'
          : !preset.keepAudio
          ? 'muted'
          : res.sound
          ? 'kept'
          : 'lost';

        const durationSec =
          V.durs.reduce((s, d) => s + (d || 0), 0) || V.n / Math.max(1, V.fps);

        const wasAlreadyDone = item.done;
        const nextRecord: VideoJobRecord = {
          ...item.job,
          width: res.width,
          height: res.height,
          fps: Math.round(V.fps),
          durationSec,
          frameCount: V.n,
          outputBytes: res.blob.size,
          codec: res.codec,
          bitrateBps: res.bitrate,
          audioStatus,
          presetId: preset.id,
          cleanupMode: 'full_clean',
          footprintsRemoved: item.footprintCount || 0,
          pixelScrub: res.pixelScrubMetrics || undefined,
          stampsRemoved: stamps,
          drawnStarsRemoved: drawn,
          totalStarsRemoved: totalStars,
          processingMs: elapsedMs,
          status: 'done',
          operator: currentPrefs.activeOperator,
          createdAt: item.job.createdAt || new Date().toISOString(),
        };

        const newAfterUrl = URL.createObjectURL(res.blob);

        patchQueueItem(id, (q) => {
          if (q.afterUrl) URL.revokeObjectURL(q.afterUrl);
          return {
            ...q,
            busy: false,
            done: true,
            pickMode: false,
            progress: 1,
            hasSound: res.sound,
            width: V.w,
            height: V.h,
            times: V.times,
            beforeCanvas: beforeCanvas || q.beforeCanvas,
            afterCanvas: afterCanvas || q.afterCanvas,
            views,
            view: viewSpot,
            afterUrl: newAfterUrl,
            outputBlob: res.blob,
            pixelScrub: res.pixelScrubMetrics || null,
            revealNonce: currentPrefs.autoReveal ? q.revealNonce + 1 : q.revealNonce,
            statusTone: res.soundLost ? 'warn' : 'ok',
            statusText: res.soundLost
              ? `Cleaned ${totalStars} ${totalStars === 1 ? 'star' : 'stars'} — original audio codec could not be copied.`
              : `Removed ${totalStars} ${totalStars === 1 ? 'star' : 'stars'} (${stamps} stamp · ${drawn} drawn) · Ready to save.`,
            job: nextRecord,
          };
        });

        upsertJobRecord(nextRecord, !wasAlreadyDone);
        notify(
          res.pixelScrubMetrics
            ? `${reusePlanPreset ? 'Re-exported' : 'Exported'} ${nextRecord.outputName} · Scrub ${PIXEL_SCRUB_PRESETS[res.pixelScrubMetrics.level].shortLabel} (PSNR ${res.pixelScrubMetrics.psnrDb.toFixed(1)} dB, unverified).`
            : reusePlanPreset
            ? `Re-exported ${nextRecord.outputName} (${preset.label}).`
            : `Finished cleaning ${item.job.fileName}.`,
          'ok'
        );
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        const friendly =
          FRIENDLY_ERROR[code] ||
          (err instanceof Error && err.message
            ? `Could not process this video: ${err.message}`
            : 'Something went wrong while processing this video.');
        patchQueueItem(id, (q) => ({
          ...q,
          busy: false,
          progress: 0,
          statusTone: 'warn',
          statusText: friendly,
          job: { ...q.job, status: 'error', errorMessage: friendly },
        }));
        notify(friendly, 'err');
      }
    },
    [notify, patchQueueItem, resolvePresetConfig, upsertJobRecord]
  );

  const processImageJob = useCallback(
    async (
      id: string,
      nextTaps: ImageTapEntry[] | null,
      nextRegions: ImageRegionRect[] | null,
      reEncodeOnly: boolean
    ) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item) return;

      const started = performance.now();
      const currentPrefs = prefsRef.current;
      const format = currentPrefs.imageExportFormat;
      const quality = currentPrefs.imageQuality;

      patchQueueItem(id, (q) => ({
        ...q,
        busy: true,
        progress: reEncodeOnly ? 0.72 : 0.12,
        statusTone: 'neutral',
        statusText: reEncodeOnly
          ? `Re-exporting image (${format === 'original' ? 'original format' : format.toUpperCase()})…`
          : nextRegions && nextRegions.length > 0
          ? 'Applying corner-logo region removal…'
          : nextTaps && nextTaps.length > 0
          ? 'Applying manual star removal…'
          : 'Scanning image for Gemini stars…',
      }));

      try {
        const cached = imageSessionsRef.current.get(id);
        const isInitial = !cached;
        let session: ImageSession;

        if (!cached) {
          session = await openImageSession(item.file);
          patchQueueItem(id, (q) => ({
            ...q,
            width: session.width,
            height: session.height,
            progress: 0.48,
            job: {
              ...q.job,
              width: session.width,
              height: session.height,
            },
          }));
        } else {
          session = cached.session;
        }

        const taps = nextTaps !== null ? nextTaps : cached?.taps || [];
        const regions = nextRegions !== null ? nextRegions : cached?.regions || [];
        let cleanCanvas: HTMLCanvasElement;
        let autoCount = session.autoMarks.length;
        let manualCount = taps.length;
        let regionCount = regions.length;
        let views = item.views;
        let viewSpot = item.view;

        if (reEncodeOnly && cached?.cleanCanvas) {
          cleanCanvas = cached.cleanCanvas;
        } else {
          const rendered = renderCleanImage(session, taps, regions);
          cleanCanvas = rendered.canvas;
          autoCount = rendered.autoCount;
          manualCount = rendered.manualCount;
          regionCount = rendered.regionCount;
          views = rendered.views;
          viewSpot = rendered.view;
        }

        imageSessionsRef.current.set(id, {
          session,
          taps,
          regions,
          cleanCanvas,
        });

        const scrubLevel = currentPrefs.pixelScrubLevel;
        patchQueueItem(id, (q) => ({
          ...q,
          progress: 0.78,
          statusText:
            scrubLevel === 'off'
              ? `Encoding clean ${format === 'original' ? 'image' : format.toUpperCase()}…`
              : `Applying ${PIXEL_SCRUB_PRESETS[scrubLevel].shortLabel} pixel scrub & encoding…`,
        }));

        const scrubResult = applyPixelScrubToCanvas(cleanCanvas, scrubLevel);
        const exportCanvas = scrubResult.canvas;

        const encoded = await encodeImageBlob(
          exportCanvas,
          session.sourceMime,
          format,
          quality
        );
        const outputName = imageOutputNameFor(
          item.file.name,
          format,
          session.sourceMime
        );
        const sanitizedBlob = await sanitizeExportedImageBlob(
          encoded.blob,
          encoded.mime,
          outputName
        );
        const totalStars = autoCount + manualCount;
        const totalEdits = totalStars + regionCount;
        const elapsedMs = Math.round(performance.now() - started);
        const wasAlreadyDone = item.done;

        const nextRecord: VideoJobRecord = {
          ...item.job,
          mediaType: 'image',
          outputName,
          width: session.width,
          height: session.height,
          fps: 0,
          durationSec: 0,
          frameCount: 1,
          outputBytes: sanitizedBlob.size,
          codec: encoded.codecLabel,
          bitrateBps: 0,
          audioStatus: 'none',
          presetId: presetIdRef.current,
          imageFormat: format,
          cleanupMode: 'full_clean',
          footprintsRemoved: item.footprintCount || 0,
          pixelScrub: scrubResult.metrics || undefined,
          manualTaps: manualCount,
          manualRegions: regionCount,
          stampsRemoved: autoCount,
          drawnStarsRemoved: manualCount,
          totalStarsRemoved: totalStars,
          processingMs: elapsedMs,
          status: 'done',
          operator: currentPrefs.activeOperator,
          createdAt: item.job.createdAt || new Date().toISOString(),
        };

        const newAfterUrl = URL.createObjectURL(sanitizedBlob);
        const fmtUpper = encoded.codecLabel.toUpperCase();
        const statusText =
          totalEdits === 0 && !scrubResult.metrics
            ? 'No Gemini star found automatically. Use Tap Star or Erase Region to remove visible marks.'
            : reEncodeOnly
            ? `Re-exported ${outputName} (${fmtUpper}) · Metadata stripped${scrubResult.metrics ? ` · Scrub ${PIXEL_SCRUB_PRESETS[scrubResult.metrics.level].shortLabel}` : ''} · Ready to save.`
            : `Removed ${totalStars} ${totalStars === 1 ? 'star' : 'stars'} (${autoCount} auto · ${manualCount} tap)${regionCount > 0 ? ` · ${regionCount} logo ${regionCount === 1 ? 'box' : 'boxes'}` : ''} · Metadata stripped${scrubResult.metrics ? ` · Scrub ${PIXEL_SCRUB_PRESETS[scrubResult.metrics.level].shortLabel}` : ''}.`;

        patchQueueItem(id, (q) => {
          if (q.afterUrl) URL.revokeObjectURL(q.afterUrl);
          return {
            ...q,
            mediaType: 'image',
            busy: false,
            done: true,
            pickMode: totalEdits === 0,
            progress: 1,
            width: session.width,
            height: session.height,
            beforeCanvas: session.originalCanvas,
            afterCanvas: exportCanvas,
            views,
            view: viewSpot,
            manualTapCount: manualCount,
            manualRegionCount: regionCount,
            afterUrl: newAfterUrl,
            outputBlob: sanitizedBlob,
            pixelScrub: scrubResult.metrics || null,
            revealNonce:
              isInitial && totalStars > 0 && currentPrefs.autoReveal
                ? q.revealNonce + 1
                : q.revealNonce,
            statusTone: totalEdits === 0 && !scrubResult.metrics ? 'warn' : 'ok',
            statusText,
            job: nextRecord,
          };
        });

        upsertJobRecord(nextRecord, !wasAlreadyDone);

        if (reEncodeOnly) {
          notify(
            scrubResult.metrics
              ? `Re-exported ${outputName} (${fmtUpper}) · Scrub ${PIXEL_SCRUB_PRESETS[scrubResult.metrics.level].shortLabel} (PSNR ${scrubResult.metrics.psnrDb.toFixed(1)} dB, unverified).`
              : `Re-exported ${outputName} (${fmtUpper}).`,
            'ok'
          );
        } else if (isInitial) {
          notify(
            totalStars > 0
              ? `Finished cleaning ${item.job.fileName}.`
              : scrubResult.metrics
              ? `Applied ${PIXEL_SCRUB_PRESETS[scrubResult.metrics.level].shortLabel} pixel scrub (unverified) to ${item.job.fileName}.`
              : `No star detected automatically in ${item.job.fileName}. Use Tap Star or Erase Region.`,
            totalStars > 0 || scrubResult.metrics ? 'ok' : 'warn'
          );
        }
      } catch (err) {
        const code = err instanceof Error ? err.message : '';
        const friendly =
          FRIENDLY_ERROR[code] ||
          (err instanceof Error && err.message
            ? `Could not process this image: ${err.message}`
            : 'Something went wrong while processing this image.');
        patchQueueItem(id, (q) => ({
          ...q,
          busy: false,
          progress: 0,
          statusTone: 'warn',
          statusText: friendly,
          job: { ...q.job, status: 'error', errorMessage: friendly },
        }));
        notify(friendly, 'err');
      }
    },
    [notify, patchQueueItem, upsertJobRecord]
  );

  const enqueueJob = useCallback(
    (id: string, tap: TapHint | null = null, reusePlanPreset = false) => {
      lineRef.current = lineRef.current
        .catch(() => {})
        .then(() => processJob(id, tap, reusePlanPreset));
    },
    [processJob]
  );

  const enqueueImageJob = useCallback(
    (
      id: string,
      nextTaps: ImageTapEntry[] | null = null,
      nextRegions: ImageRegionRect[] | null = null,
      reEncodeOnly = false
    ) => {
      lineRef.current = lineRef.current
        .catch(() => {})
        .then(() => processImageJob(id, nextTaps, nextRegions, reEncodeOnly));
    },
    [processImageJob]
  );

  const handleFilesAdded = useCallback(
    (files: File[]) => {
      const valid = files.filter((f) => isVideoFile(f) || isImageFile(f));
      if (!valid.length) {
        notify('Please choose MP4, MOV, M4V, WebM, PNG, JPEG, or WebP files.', 'warn');
        return;
      }

      const newItems: ActiveStageItem[] = valid.map((file) => {
        const isImg = isImageFile(file);
        const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const job: VideoJobRecord = {
          id,
          mediaType: isImg ? 'image' : 'video',
          fileName: file.name,
          outputName: isImg
            ? imageOutputNameFor(file.name, prefsRef.current.imageExportFormat, file.type)
            : outputNameFor(file.name),
          width: 0,
          height: 0,
          fps: 0,
          durationSec: 0,
          frameCount: isImg ? 1 : 0,
          inputBytes: file.size,
          outputBytes: 0,
          codec: isImg ? 'png' : 'avc',
          bitrateBps: 0,
          audioStatus: 'none',
          presetId: presetIdRef.current,
          imageFormat: isImg ? prefsRef.current.imageExportFormat : undefined,
          manualTaps: isImg ? 0 : undefined,
          stampsRemoved: 0,
          drawnStarsRemoved: 0,
          totalStarsRemoved: 0,
          processingMs: 0,
          status: 'queued',
          operator: prefsRef.current.activeOperator,
          createdAt: new Date().toISOString(),
        };
        return {
          mediaType: isImg ? 'image' : 'video',
          job,
          file,
          width: 0,
          height: 0,
          progress: 0,
          statusText: 'Waiting in queue…',
          statusTone: 'neutral',
          busy: false,
          pickMode: false,
          done: false,
          hasSound: false,
          manualTapCount: 0,
          manualRegionCount: 0,
          footprintCount: 0,
          footprintAiCount: 0,
          footprintSummary: 'Scanning container metadata…',
          beforeUrl: URL.createObjectURL(file),
          afterUrl: null,
          beforeCanvas: null,
          afterCanvas: null,
          views: [],
          view: null,
          times: [],
          revealNonce: 0,
          outputBlob: null,
        };
      });

      setQueue((prev) => [...newItems, ...prev]);
      setSelectedId(newItems[0].job.id);
      setView('studio');
      newItems.forEach((it) => {
        // Lightweight background binary footprint scan for every file dropped in Studio
        inspectMediaFootprints(it.file)
          .then((report) => {
            patchQueueItem(it.job.id, (q) => ({
              ...q,
              footprintCount: report.items.length,
              footprintAiCount: report.aiIndicatorCount,
              footprintSummary: summarizeFootprintReport(report),
            }));
          })
          .catch(() => {
            patchQueueItem(it.job.id, (q) => ({
              ...q,
              footprintSummary: 'Header scan unavailable for this file',
            }));
          });

        if (it.mediaType === 'image') {
          enqueueImageJob(it.job.id, [], [], false);
        } else {
          enqueueJob(it.job.id);
        }
      });
    },
    [enqueueImageJob, enqueueJob, notify, patchQueueItem]
  );

  const handleRemoveItem = useCallback((id: string) => {
    setQueue((prev) => {
      const target = prev.find((q) => q.job.id === id);
      if (target) {
        if (target.beforeUrl) URL.revokeObjectURL(target.beforeUrl);
        if (target.afterUrl) URL.revokeObjectURL(target.afterUrl);
      }
      const next = prev.filter((q) => q.job.id !== id);
      setSelectedId((cur) => (cur === id ? next[0]?.job.id || null : cur));
      return next;
    });
    sessionsRef.current.delete(id);
    imageSessionsRef.current.delete(id);
  }, []);

  const handleSaveItem = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item?.outputBlob) return;
      downloadBlob(item.outputBlob, item.job.outputName);
      notify(`Saved ${item.job.outputName}`, 'ok');
    },
    [notify]
  );

  const handleReplayReveal = useCallback(
    (id: string) => {
      patchQueueItem(id, (q) => ({ ...q, revealNonce: q.revealNonce + 1 }));
    },
    [patchQueueItem]
  );

  const handleManualTap = useCallback(
    (id: string, hint: TapHint) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy) return;
      enqueueJob(id, hint, false);
    },
    [enqueueJob]
  );

  const handleImageTap = useCallback(
    (id: string, pt: { cx: number; cy: number }) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.taps || [];
      const nextTaps: ImageTapEntry[] = [
        ...existing,
        {
          id: `tap-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          cx: pt.cx,
          cy: pt.cy,
        },
      ];
      enqueueImageJob(id, nextTaps, null, false);
    },
    [enqueueImageJob]
  );

  const handleUndoImageTap = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.taps || [];
      if (!existing.length) return;
      enqueueImageJob(id, existing.slice(0, -1), null, false);
    },
    [enqueueImageJob]
  );

  const handleClearImageTaps = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.taps || [];
      if (!existing.length) return;
      enqueueImageJob(id, [], null, false);
    },
    [enqueueImageJob]
  );

  const handleAddImageRegion = useCallback(
    (id: string, rect: { x: number; y: number; width: number; height: number }) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.regions || [];
      const nextRegions: ImageRegionRect[] = [
        ...existing,
        {
          id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          ...rect,
        },
      ];
      enqueueImageJob(id, null, nextRegions, false);
    },
    [enqueueImageJob]
  );

  const handleUndoImageRegion = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.regions || [];
      if (!existing.length) return;
      enqueueImageJob(id, null, existing.slice(0, -1), false);
    },
    [enqueueImageJob]
  );

  const handleClearImageRegions = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.regions || [];
      if (!existing.length) return;
      enqueueImageJob(id, null, [], false);
    },
    [enqueueImageJob]
  );

  const handleInspectFiles = useCallback(
    async (files: File[]) => {
      const valid = files.filter((f) => isVideoFile(f) || isImageFile(f));
      if (!valid.length) {
        notify('Please choose PNG, JPEG, WebP, MP4, MOV, M4V, or WebM files.', 'warn');
        return;
      }
      const scanned: InspectorItem[] = [];
      for (const file of valid) {
        try {
          const report = await inspectMediaFootprints(file);
          scanned.push({
            id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            file,
            report,
            stripResult: null,
            verifiedReport: null,
          });
        } catch {
          notify(`Could not inspect ${file.name}.`, 'err');
        }
      }
      if (!scanned.length) return;
      setInspectorItems((prev) => [...scanned, ...prev]);
      setInspectorSelectedId(scanned[0].id);
      setView('footprints');
    },
    [notify]
  );

  const handleInspectFromStudio = useCallback(
    (file: File) => {
      void handleInspectFiles([file]);
    },
    [handleInspectFiles]
  );

  const handleStripMetadataOnly = useCallback(
    async (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.stripBusy) return;
      patchQueueItem(id, (q) => ({ ...q, stripBusy: true }));
      try {
        const result = await stripMediaFootprints(item.file, {
          preserveIcc: true,
          fileName: item.file.name,
        });
        downloadBlob(result.blob, result.outputName);
        const nowIso = new Date().toISOString();
        const record: VideoJobRecord = {
          ...item.job,
          id: `${item.job.id}-strip-${Date.now()}`,
          outputName: result.outputName,
          outputBytes: result.outputBytes,
          cleanupMode: 'lossless_strip',
          footprintsRemoved: result.removedCount,
          stampsRemoved: 0,
          drawnStarsRemoved: 0,
          totalStarsRemoved: 0,
          processingMs: 0,
          status: 'done',
          operator: prefsRef.current.activeOperator,
          createdAt: nowIso,
        };
        upsertJobRecord(record, true);
        patchQueueItem(id, (q) => ({
          ...q,
          stripBusy: false,
          footprintSummary: `Lossless strip saved (${result.removedCount} removed · ${result.verificationReport.removableCount} left)`,
        }));
        notify(
          result.removedCount > 0
            ? `Saved ${result.outputName} with ${result.removedCount} metadata ${result.removedCount === 1 ? 'block' : 'blocks'} removed (lossless).`
            : `Saved ${result.outputName} — no removable metadata blocks found.`,
          'ok'
        );
      } catch {
        patchQueueItem(id, (q) => ({ ...q, stripBusy: false }));
        notify(
          'Lossless metadata strip is unavailable for this container. Save the re-exported file from Studio instead.',
          'warn'
        );
      }
    },
    [notify, patchQueueItem, upsertJobRecord]
  );

  const handleRecordLosslessStrip = useCallback(
    (item: InspectorItem, result: FootprintStripResult) => {
      const record: VideoJobRecord = {
        id: `strip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mediaType: item.report.mediaType,
        fileName: item.file.name,
        outputName: result.outputName,
        width: 0,
        height: 0,
        fps: 0,
        durationSec: 0,
        frameCount: item.report.mediaType === 'image' ? 1 : 0,
        inputBytes: result.originalBytes,
        outputBytes: result.outputBytes,
        codec: result.container.toLowerCase(),
        bitrateBps: 0,
        audioStatus: 'none',
        presetId: presetIdRef.current,
        cleanupMode: 'lossless_strip',
        footprintsRemoved: result.removedCount,
        stampsRemoved: 0,
        drawnStarsRemoved: 0,
        totalStarsRemoved: 0,
        processingMs: 0,
        status: 'done',
        operator: prefsRef.current.activeOperator,
        createdAt: new Date().toISOString(),
      };
      upsertJobRecord(record, true);
    },
    [upsertJobRecord]
  );

  const handleReExportPreset = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy) return;
      if (item.mediaType === 'image') {
        if (!imageSessionsRef.current.has(id)) {
          enqueueImageJob(id, [], [], false);
          return;
        }
        enqueueImageJob(id, null, null, true);
        return;
      }
      if (!sessionsRef.current.has(id)) {
        enqueueJob(id, null, false);
        return;
      }
      enqueueJob(id, null, true);
    },
    [enqueueImageJob, enqueueJob]
  );

  const handleRetryItem = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy) return;
      patchQueueItem(id, (q) => ({
        ...q,
        progress: 0,
        statusTone: 'neutral',
        statusText: 'Waiting in queue…',
        job: { ...q.job, status: 'queued', errorMessage: undefined },
      }));
      if (item.mediaType === 'image') {
        enqueueImageJob(id, [], [], false);
      } else {
        enqueueJob(id, null, false);
      }
    },
    [enqueueImageJob, enqueueJob, patchQueueItem]
  );

  const handleClearCompleted = useCallback(() => {
    setQueue((prev) => {
      const keep: ActiveStageItem[] = [];
      prev.forEach((q) => {
        if (!q.busy && (q.done || q.job.status === 'error')) {
          if (q.beforeUrl) URL.revokeObjectURL(q.beforeUrl);
          if (q.afterUrl) URL.revokeObjectURL(q.afterUrl);
          sessionsRef.current.delete(q.job.id);
          imageSessionsRef.current.delete(q.job.id);
        } else {
          keep.push(q);
        }
      });
      setSelectedId((cur) =>
        keep.some((k) => k.job.id === cur) ? cur : keep[0]?.job.id || null
      );
      return keep;
    });
    notify('Cleared finished items from the session queue.', 'info');
  }, [notify]);

  const handleDownloadAllZip = useCallback(async () => {
    const ready = queueRef.current.filter((q) => q.done && q.outputBlob);
    if (!ready.length || zipping) return;
    setZipping(true);
    try {
      const zipBlob = await createZipBlob(
        ready.map((q) => ({ name: q.job.outputName, blob: q.outputBlob! }))
      );
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(zipBlob, `lumaclear-clean-media-${stamp}.zip`);
      notify(
        `Downloaded ZIP with ${ready.length} cleaned ${ready.length === 1 ? 'file' : 'files'}.`,
        'ok'
      );
    } catch {
      notify('Could not create ZIP archive. Save files individually instead.', 'err');
    } finally {
      setZipping(false);
    }
  }, [notify, zipping]);

  const handleSelectPreset = useCallback((id: ExportPresetId) => {
    setActivePresetId(id);
    setPrefs((p) => ({ ...p, defaultPreset: id }));
  }, []);

  const handleUpdateCustom = useCallback((patch: Partial<ExportPresetConfig>) => {
    setPrefs((p) => ({ ...p, customPreset: { ...p.customPreset, ...patch } }));
  }, []);

  const handleChangeMaxHeight = useCallback((maxHeight: number | null) => {
    setPrefs((p) => ({ ...p, maxHeight }));
  }, []);

  const handleChangeImageFormat = useCallback((imageExportFormat: ImageExportFormat) => {
    setPrefs((p) => ({ ...p, imageExportFormat }));
  }, []);

  const handleChangeImageQuality = useCallback((imageQuality: number) => {
    setPrefs((p) => ({ ...p, imageQuality }));
  }, []);

  const handleChangePixelScrubLevel = useCallback((pixelScrubLevel: PixelScrubLevel) => {
    setPrefs((p) => ({ ...p, pixelScrubLevel }));
  }, []);

  const handleLoadSamples = useCallback(() => {
    setJobs(SAMPLE_JOBS);
    setTeam((prev) => {
      if (prev.length === 1 && prev[0].id === 'mem-owner' && prev[0].jobsProcessed === 0) {
        return DEFAULT_TEAM;
      }
      return prev;
    });
    notify('Loaded sample processing history.', 'ok');
  }, [notify]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Global keyboard shortcuts (Ctrl/Cmd+S save, Ctrl/Cmd+Z undo image edit, ? sheet, Esc close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (mobileMenuOpen) {
          e.preventDefault();
          setMobileMenuOpen(false);
          return;
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        if (view === 'studio') {
          const active =
            queueRef.current.find((q) => q.job.id === selectedId) ||
            queueRef.current[0];
          if (active?.done && active.outputBlob && !active.busy) {
            e.preventDefault();
            handleSaveItem(active.job.id);
          }
        }
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        !e.shiftKey &&
        !isEditable &&
        view === 'studio'
      ) {
        const active =
          queueRef.current.find((q) => q.job.id === selectedId) ||
          queueRef.current[0];
        if (active && active.mediaType === 'image' && !active.busy) {
          const sess = imageSessionsRef.current.get(active.job.id);
          if (sess && sess.regions.length > 0) {
            e.preventDefault();
            handleUndoImageRegion(active.job.id);
          } else if (sess && sess.taps.length > 0) {
            e.preventDefault();
            handleUndoImageTap(active.job.id);
          }
        }
        return;
      }

      if (!isEditable && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleSaveItem,
    handleUndoImageRegion,
    handleUndoImageTap,
    mobileMenuOpen,
    selectedId,
    shortcutsOpen,
    view,
  ]);

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === view)?.label || 'Studio';
  const latestJob = jobs[0] || null;
  const activeCount = queue.filter((q) => q.busy).length;
  const studioHasStickyBar = view === 'studio' && queue.length > 0;
  const operatorInitials = prefs.activeOperator
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'LC';

  const coreNavItems = NAV_ITEMS.filter((n) => n.group === 'core');
  const workspaceNavItems = NAV_ITEMS.filter((n) => n.group === 'workspace');

  const renderNavGroup = (
    items: typeof NAV_ITEMS,
    label: string,
    compact: boolean
  ) => (
    <div className="space-y-1">
      {!compact && (
        <div className="px-3 pb-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          {label}
        </div>
      )}
      {items.map((item) => {
        const Icon = item.icon;
        const active = view === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={compact ? item.label : undefined}
            aria-label={compact ? item.label : undefined}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              setView(item.id);
              setMobileMenuOpen(false);
            }}
            className={`relative w-full flex items-center ${
              compact ? 'justify-center px-2' : 'justify-between px-3'
            } gap-3 rounded-lg min-h-[48px] lg:min-h-0 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
              active
                ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className={`flex items-center ${compact ? '' : 'gap-3 min-w-0'}`}>
              <Icon className="h-4.5 w-4.5 shrink-0" />
              {!compact && <span className="truncate">{item.label}</span>}
            </span>
            {item.id === 'studio' && activeCount > 0 && (
              compact ? (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-amber-fill)] px-1 font-mono text-[10px] font-bold text-[var(--accent-amber-ink)] tabular-nums">
                  {activeCount}
                </span>
              ) : (
                <span className="font-mono text-xs tabular-nums text-[var(--accent-amber)]">
                  {activeCount}
                </span>
              )
            )}
          </button>
        );
      })}
    </div>
  );

  const renderSidebarContent = (compact: boolean) => (
    <div className="flex flex-col h-full">
      <div
        className={`h-16 ${
          compact ? 'px-3 justify-center' : 'px-4 justify-between'
        } flex items-center border-b border-[var(--border-hairline)] shrink-0`}
      >
        <button
          type="button"
          onClick={() => {
            setView('home');
            setMobileMenuOpen(false);
          }}
          title={compact ? 'LumaClear Studio' : undefined}
          aria-label="Go to LumaClear Studio Home"
          className="flex items-center gap-2.5 min-w-0 text-left rounded-lg"
        >
          <div className="h-8 w-8 rounded-lg bg-[var(--accent-amber-soft)] flex items-center justify-center shrink-0">
            <svg
              viewBox="0 0 24 24"
              className="h-4.5 w-4.5 text-[var(--accent-amber)]"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2c.7 5.5 4.5 9.3 10 10-5.5.7-9.3 4.5-10 10-.7-5.5-4.5-9.3-10-10 5.5-.7 9.3-4.5 10-10z" />
            </svg>
          </div>
          {!compact && (
            <span className="font-bold tracking-tight text-base text-[var(--text-primary)] truncate">
              LumaClear Studio
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden inline-flex h-12 w-12 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] shrink-0 -mr-2"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav
        className="flex-1 px-2.5 py-4 space-y-4 overflow-y-auto"
        aria-label="Primary navigation"
      >
        {renderNavGroup(coreNavItems, 'Core', compact)}
        <div className="border-t border-[var(--border-hairline)] mx-1" />
        {renderNavGroup(workspaceNavItems, 'Workspace', compact)}
      </nav>

      <div className="p-3 border-t border-[var(--border-hairline)] shrink-0 space-y-2">
        {compact ? (
          <div
            title={`${prefs.activeOperator} · Local Workspace`}
            className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--bg-elevated)] font-mono text-xs font-semibold text-[var(--text-primary)]"
          >
            {operatorInitials}
          </div>
        ) : (
          <div className="px-1">
            <div className="text-xs font-medium text-[var(--text-primary)] truncate">
              {prefs.activeOperator}
            </div>
            <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
              Local Workspace · {EXPORT_PRESETS[activePresetId].label.replace(' MP4', '')}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`hidden lg:flex w-full items-center ${
            compact ? 'justify-center px-2' : 'justify-between px-2.5'
          } gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition-colors`}
        >
          {!compact && <span>Collapse rail</span>}
          {compact ? (
            <PanelLeftOpen className="h-4 w-4 shrink-0" />
          ) : (
            <PanelLeftClose className="h-4 w-4 shrink-0" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] flex">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar (collapsible icon rail) */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] z-30 transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border-hairline)] z-10 shadow-2xl">
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {/* Top Header (64px on mobile for crisp 48px Android touch targets) */}
        <header className="no-print sticky top-0 z-20 h-16 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm px-2.5 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden inline-flex h-12 w-12 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="hidden sm:inline text-[var(--text-muted)]">
                LumaClear Studio
              </span>
              <span className="hidden sm:inline text-[var(--text-muted)]">/</span>
              <span className="font-semibold text-[var(--text-primary)] truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden sm:inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] h-9 w-9 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition shrink-0"
            >
              <Keyboard className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                setPrefs((p) => ({
                  ...p,
                  theme: p.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              aria-label={
                prefs.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              title={
                prefs.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="inline-flex h-12 w-12 lg:h-9 lg:w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition shrink-0"
            >
              {prefs.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <input
              ref={headerFileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              multiple
              className="sr-only"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                if (files.length) handleFilesAdded(files);
              }}
            />
            <button
              type="button"
              onClick={() => headerFileInputRef.current?.click()}
              className="inline-flex min-h-[48px] lg:min-h-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Add Media</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 w-full min-w-0 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 focus:outline-none ${
            studioHasStickyBar
              ? 'pb-[calc(11.5rem+env(safe-area-inset-bottom))] lg:pb-24'
              : 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8'
          }`}
        >
          {view === 'home' && (
            <HomeView
              onNavigate={setView}
              onTriggerAddMedia={() => headerFileInputRef.current?.click()}
            />
          )}

          {view === 'studio' && (
            <StudioView
              queue={queue}
              selectedId={selectedId}
              activePresetId={activePresetId}
              customPreset={prefs.customPreset}
              maxHeight={prefs.maxHeight}
              imageFormat={prefs.imageExportFormat}
              imageQuality={prefs.imageQuality}
              pixelScrubLevel={prefs.pixelScrubLevel}
              reduceMotion={prefs.reduceMotion}
              recentJobs={jobs}
              zipping={zipping}
              onSelectPreset={handleSelectPreset}
              onUpdateCustom={handleUpdateCustom}
              onChangeMaxHeight={handleChangeMaxHeight}
              onChangeImageFormat={handleChangeImageFormat}
              onChangeImageQuality={handleChangeImageQuality}
              onChangePixelScrubLevel={handleChangePixelScrubLevel}
              onFilesAdded={handleFilesAdded}
              onSelectItem={setSelectedId}
              onRemoveItem={handleRemoveItem}
              onRetryItem={handleRetryItem}
              onClearCompleted={handleClearCompleted}
              onDownloadAllZip={handleDownloadAllZip}
              onSaveItem={handleSaveItem}
              onReplayReveal={handleReplayReveal}
              onManualTap={handleManualTap}
              onImageTap={handleImageTap}
              onUndoImageTap={handleUndoImageTap}
              onClearImageTaps={handleClearImageTaps}
              onAddImageRegion={handleAddImageRegion}
              onUndoImageRegion={handleUndoImageRegion}
              onClearImageRegions={handleClearImageRegions}
              onInspectFootprints={handleInspectFromStudio}
              onStripMetadataOnly={handleStripMetadataOnly}
              onReExportPreset={handleReExportPreset}
              onLoadSamples={handleLoadSamples}
            />
          )}

          {view === 'footprints' && (
            <FootprintInspectorView
              items={inspectorItems}
              selectedId={inspectorSelectedId}
              onSelectItem={setInspectorSelectedId}
              onInspectFiles={handleInspectFiles}
              onUpdateItem={(id, patch) => {
                setInspectorItems((prev) =>
                  prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
                );
              }}
              onRemoveItem={(id) => {
                setInspectorItems((prev) => {
                  const next = prev.filter((it) => it.id !== id);
                  setInspectorSelectedId((cur) =>
                    cur === id ? next[0]?.id || null : cur
                  );
                  return next;
                });
              }}
              onOpenInStudio={(file) => handleFilesAdded([file])}
              onRecordLosslessStrip={handleRecordLosslessStrip}
              onNotify={notify}
            />
          )}

          {view === 'dashboard' && (
            <DashboardView
              jobs={jobs}
              theme={prefs.theme}
              onDeleteJob={(id) => {
                setJobs((prev) => prev.filter((j) => j.id !== id));
                notify('Removed job from local history.', 'info');
              }}
              onClearHistory={() => {
                setJobs([]);
                notify('Cleared job history.', 'info');
              }}
              onLoadSamples={handleLoadSamples}
              onOpenStudio={() => setView('studio')}
            />
          )}

          {view === 'team' && (
            <TeamView
              team={team}
              activeOperator={prefs.activeOperator}
              onAddMember={(member) => {
                const next: TeamMember = {
                  ...member,
                  id: `mem-${Date.now()}`,
                  jobsProcessed: 0,
                  lastActive: new Date().toISOString(),
                };
                setTeam((prev) => [...prev, next]);
                notify(`Added ${next.name} to the workspace.`, 'ok');
              }}
              onUpdateMember={(id, patch) => {
                setTeam((prev) => {
                  const updated = prev.map((m) =>
                    m.id === id ? { ...m, ...patch } : m
                  );
                  const old = prev.find((m) => m.id === id);
                  if (old && patch.name && prefs.activeOperator === old.name) {
                    setPrefs((p) => ({ ...p, activeOperator: patch.name! }));
                  }
                  return updated;
                });
                notify('Updated team member.', 'ok');
              }}
              onDeleteMember={(id) => {
                setTeam((prev) => {
                  const target = prev.find((m) => m.id === id);
                  const next = prev.filter((m) => m.id !== id);
                  if (
                    target &&
                    prefs.activeOperator === target.name &&
                    next[0]
                  ) {
                    setPrefs((p) => ({ ...p, activeOperator: next[0].name }));
                  }
                  return next;
                });
                notify('Removed team member.', 'info');
              }}
              onSetActiveOperator={(name) => {
                setPrefs((p) => ({ ...p, activeOperator: name }));
                notify(`Active operator set to ${name}.`, 'info');
              }}
            />
          )}

          {view === 'integrations' && (
            <IntegrationsView
              integrations={integrations}
              latestJob={latestJob}
              onUpdateIntegration={(id, patch) => {
                setIntegrations((prev) =>
                  prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
                );
              }}
              onNotify={notify}
            />
          )}

          {view === 'reports' && (
            <ReportsView
              reports={reports}
              jobs={jobs}
              team={team}
              onAddReport={(rep) => {
                const next: ReportSchedule = {
                  ...rep,
                  id: `rep-${Date.now()}`,
                  lastGeneratedAt: null,
                };
                setReports((prev) => [...prev, next]);
              }}
              onUpdateReport={(id, patch) => {
                setReports((prev) =>
                  prev.map((r) => (r.id === id ? { ...r, ...patch } : r))
                );
              }}
              onDeleteReport={(id) => {
                setReports((prev) => prev.filter((r) => r.id !== id));
                notify('Removed report schedule.', 'info');
              }}
              onNotify={notify}
            />
          )}

          {view === 'settings' && (
            <SettingsView
              prefs={prefs}
              team={team}
              jobs={jobs}
              integrations={integrations}
              reports={reports}
              onUpdatePrefs={(patch) => setPrefs((p) => ({ ...p, ...patch }))}
              onUpdateCustomPreset={handleUpdateCustom}
              onClearHistory={() => {
                setJobs([]);
                notify('Cleared job history.', 'info');
              }}
              onLoadSamples={handleLoadSamples}
              onResetWorkspace={() => {
                storage.resetAll();
                setPrefs(DEFAULT_PREFERENCES);
                setActivePresetId(DEFAULT_PREFERENCES.defaultPreset);
                setJobs([]);
                setTeam(CLEAN_TEAM);
                setIntegrations(DEFAULT_INTEGRATIONS);
                setReports(DEFAULT_REPORTS);
                notify('Workspace reset to a clean state.', 'info');
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-modal-title"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setShortcutsOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[var(--accent-amber)]" />
                <h2
                  id="shortcuts-modal-title"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  Keyboard shortcuts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts dialog"
                className="inline-flex h-12 w-12 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition -mr-2 sm:mr-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="divide-y divide-[var(--border-hairline)]">
              {SHORTCUT_ITEMS.map((item) => (
                <li
                  key={item.label}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)]">
                      {item.label}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)]">
                      {item.scope}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)]"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar (phones & small tablets) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'studio', label: 'Studio', icon: Film },
              { id: 'footprints', label: 'Inspect', icon: ShieldCheck },
              { id: 'dashboard', label: 'Stats', icon: BarChart3 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setView(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-[var(--accent-amber)]'
                    : 'text-[var(--text-muted)] active:text-[var(--text-primary)]'
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" />
                  {tab.id === 'studio' && activeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-amber-fill)] px-1 font-mono text-[10px] font-bold text-[var(--accent-amber-ink)] tabular-nums">
                      {activeCount}
                    </span>
                  )}
                </span>
                <span className="leading-none truncate max-w-full px-0.5">{tab.label}</span>
                {active && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-b bg-[var(--accent-amber)]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-medium transition-colors ${
              ['team', 'integrations', 'reports', 'settings'].includes(view)
                ? 'text-[var(--accent-amber)]'
                : 'text-[var(--text-muted)] active:text-[var(--text-primary)]'
            }`}
          >
            <Menu className="h-5 w-5" />
            <span className="leading-none truncate max-w-full px-0.5">More</span>
            {['team', 'integrations', 'reports', 'settings'].includes(view) && (
              <span className="absolute top-0 inset-x-3 h-0.5 rounded-b bg-[var(--accent-amber)]" />
            )}
          </button>
        </div>
      </nav>

      {/* Toast Stack (lifts above mobile tab bar and sticky Studio export bar) */}
      <div
        className={`no-print fixed right-3 sm:right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-1.5rem)] sm:w-[calc(100vw-2rem)] pointer-events-none transition-[bottom] duration-200 ${
          studioHasStickyBar
            ? 'bottom-[calc(12.25rem+env(safe-area-inset-bottom))] lg:bottom-20'
            : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-4'
        }`}
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 shadow-xl flex items-start gap-2.5 text-xs text-[var(--text-primary)]"
          >
            {t.tone === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 text-[var(--status-ok)] shrink-0 mt-0.5" />
            ) : t.tone === 'warn' || t.tone === 'err' ? (
              <AlertTriangle
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  t.tone === 'err' ? 'text-[var(--status-err)]' : 'text-[var(--status-warn)]'
                }`}
              />
            ) : (
              <Info className="h-4 w-4 text-[var(--accent-amber)] shrink-0 mt-0.5" />
            )}
            <span className="leading-snug flex-1 min-w-0">{t.title}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-10 w-10 sm:h-6 sm:w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] transition shrink-0 -my-2 -mr-2 sm:my-0 sm:mr-0"
            >
              <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
