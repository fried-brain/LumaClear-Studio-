import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  FileBarChart2,
  Film,
  Info,
  Menu,
  Moon,
  Plus,
  Settings,
  Sun,
  Users,
  Webhook,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  ExportPresetConfig,
  ExportPresetId,
  ImageExportFormat,
  ImageTapEntry,
  IntegrationConfig,
  NavView,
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
import { ActiveStageItem } from './components/VideoStage';
import { StudioView } from './components/StudioView';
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
  cleanCanvas: HTMLCanvasElement | null;
}

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'studio', label: 'Studio', icon: Film },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'team', label: 'Team & Access', icon: Users },
  { id: 'integrations', label: 'Integrations', icon: Webhook },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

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
  const [view, setView] = useState<NavView>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
              statusText: `Encoding clean MP4 (${preset.label})…`,
            }));
          }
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
          reusePlanPreset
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
    async (id: string, nextTaps: ImageTapEntry[] | null, reEncodeOnly: boolean) => {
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
        let cleanCanvas: HTMLCanvasElement;
        let autoCount = session.autoMarks.length;
        let manualCount = taps.length;
        let views = item.views;
        let viewSpot = item.view;

        if (reEncodeOnly && cached?.cleanCanvas) {
          cleanCanvas = cached.cleanCanvas;
        } else {
          const rendered = renderCleanImage(session, taps);
          cleanCanvas = rendered.canvas;
          autoCount = rendered.autoCount;
          manualCount = rendered.manualCount;
          views = rendered.views;
          viewSpot = rendered.view;
        }

        imageSessionsRef.current.set(id, {
          session,
          taps,
          cleanCanvas,
        });

        patchQueueItem(id, (q) => ({
          ...q,
          progress: 0.82,
          statusText: `Encoding ${format === 'original' ? 'cleaned image' : format.toUpperCase()}…`,
        }));

        const encoded = await encodeImageBlob(
          cleanCanvas,
          session.sourceMime,
          format,
          quality
        );
        const outputName = imageOutputNameFor(
          item.file.name,
          format,
          session.sourceMime
        );
        const totalStars = autoCount + manualCount;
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
          outputBytes: encoded.blob.size,
          codec: encoded.codecLabel,
          bitrateBps: 0,
          audioStatus: 'none',
          presetId: presetIdRef.current,
          imageFormat: format,
          manualTaps: manualCount,
          stampsRemoved: autoCount,
          drawnStarsRemoved: manualCount,
          totalStarsRemoved: totalStars,
          processingMs: elapsedMs,
          status: 'done',
          operator: currentPrefs.activeOperator,
          createdAt: item.job.createdAt || new Date().toISOString(),
        };

        const newAfterUrl = URL.createObjectURL(encoded.blob);
        const fmtUpper = encoded.codecLabel.toUpperCase();
        const statusText =
          totalStars === 0
            ? 'No Gemini star found automatically. Turn on Tap Star and click directly on a star to remove it.'
            : reEncodeOnly
            ? `Re-exported ${outputName} (${fmtUpper}) · Ready to save.`
            : `Removed ${totalStars} ${totalStars === 1 ? 'star' : 'stars'} (${autoCount} auto · ${manualCount} tap) · Ready to save.`;

        patchQueueItem(id, (q) => {
          if (q.afterUrl) URL.revokeObjectURL(q.afterUrl);
          return {
            ...q,
            mediaType: 'image',
            busy: false,
            done: true,
            pickMode: totalStars === 0,
            progress: 1,
            width: session.width,
            height: session.height,
            beforeCanvas: session.originalCanvas,
            afterCanvas: cleanCanvas,
            views,
            view: viewSpot,
            manualTapCount: manualCount,
            afterUrl: newAfterUrl,
            outputBlob: encoded.blob,
            revealNonce:
              isInitial && totalStars > 0 && currentPrefs.autoReveal
                ? q.revealNonce + 1
                : q.revealNonce,
            statusTone: totalStars === 0 ? 'warn' : 'ok',
            statusText,
            job: nextRecord,
          };
        });

        upsertJobRecord(nextRecord, !wasAlreadyDone);

        if (reEncodeOnly) {
          notify(`Re-exported ${outputName} (${fmtUpper}).`, 'ok');
        } else if (isInitial) {
          notify(
            totalStars > 0
              ? `Finished cleaning ${item.job.fileName}.`
              : `No star detected automatically in ${item.job.fileName}. Tap any star to remove it.`,
            totalStars > 0 ? 'ok' : 'warn'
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
    (id: string, nextTaps: ImageTapEntry[] | null = null, reEncodeOnly = false) => {
      lineRef.current = lineRef.current
        .catch(() => {})
        .then(() => processImageJob(id, nextTaps, reEncodeOnly));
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
        if (it.mediaType === 'image') {
          enqueueImageJob(it.job.id, [], false);
        } else {
          enqueueJob(it.job.id);
        }
      });
    },
    [enqueueImageJob, enqueueJob, notify]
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
      enqueueImageJob(id, nextTaps, false);
    },
    [enqueueImageJob]
  );

  const handleUndoImageTap = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.taps || [];
      if (!existing.length) return;
      enqueueImageJob(id, existing.slice(0, -1), false);
    },
    [enqueueImageJob]
  );

  const handleClearImageTaps = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy || item.mediaType !== 'image') return;
      const existing = imageSessionsRef.current.get(id)?.taps || [];
      if (!existing.length) return;
      enqueueImageJob(id, [], false);
    },
    [enqueueImageJob]
  );

  const handleReExportPreset = useCallback(
    (id: string) => {
      const item = queueRef.current.find((q) => q.job.id === id);
      if (!item || item.busy) return;
      if (item.mediaType === 'image') {
        if (!imageSessionsRef.current.has(id)) {
          enqueueImageJob(id, [], false);
          return;
        }
        enqueueImageJob(id, null, true);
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
        enqueueImageJob(id, [], false);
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

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === view)?.label || 'Studio';
  const latestJob = jobs[0] || null;
  const activeCount = queue.filter((q) => q.busy).length;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--border-hairline)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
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
          <span className="font-bold tracking-tight text-base text-[var(--text-primary)] truncate">
            LumaClear Studio
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                active
                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'studio' && activeCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[var(--accent-amber)]">
                  {activeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[var(--border-hairline)] shrink-0">
        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
          {prefs.activeOperator}
        </div>
        <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
          Local Workspace · {EXPORT_PRESETS[activePresetId].label.replace(' MP4', '')}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] z-30">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[82vw] h-full bg-[var(--bg-surface)] border-r border-[var(--border-hairline)] z-10 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-20 h-16 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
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

          <div className="flex items-center gap-2.5 shrink-0">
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
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition shrink-0"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#0B0E14] hover:brightness-105 transition whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Media</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {view === 'studio' && (
            <StudioView
              queue={queue}
              selectedId={selectedId}
              activePresetId={activePresetId}
              customPreset={prefs.customPreset}
              maxHeight={prefs.maxHeight}
              imageFormat={prefs.imageExportFormat}
              imageQuality={prefs.imageQuality}
              reduceMotion={prefs.reduceMotion}
              recentJobs={jobs}
              zipping={zipping}
              onSelectPreset={handleSelectPreset}
              onUpdateCustom={handleUpdateCustom}
              onChangeMaxHeight={handleChangeMaxHeight}
              onChangeImageFormat={handleChangeImageFormat}
              onChangeImageQuality={handleChangeImageQuality}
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
              onReExportPreset={handleReExportPreset}
              onLoadSamples={handleLoadSamples}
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

      {/* Toast Stack */}
      <div
        className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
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
            <span className="leading-snug">{t.title}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
