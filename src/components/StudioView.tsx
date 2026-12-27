import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  Image as ImageIcon,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ExportPresetConfig,
  ExportPresetId,
  ImageExportFormat,
  PixelScrubLevel,
  VideoJobRecord,
} from '../types/studio';
import { formatBytes, formatDuration } from '../lib/defaults';
import { isInAppBrowser, isWebCodecsSupported, TapHint } from '../lib/videoProcessor';
import { ActiveStageItem, VideoStage } from './VideoStage';
import { ImageStage } from './ImageStage';
import { ExportPresetPanel } from './ExportPresetPanel';
import { ImageExportPanel } from './ImageExportPanel';

interface StudioViewProps {
  queue: ActiveStageItem[];
  selectedId: string | null;
  activePresetId: ExportPresetId;
  customPreset: ExportPresetConfig;
  maxHeight: number | null;
  imageFormat: ImageExportFormat;
  imageQuality: number;
  pixelScrubLevel: PixelScrubLevel;
  reduceMotion: boolean;
  recentJobs: VideoJobRecord[];
  zipping: boolean;
  onSelectPreset: (id: ExportPresetId) => void;
  onUpdateCustom: (patch: Partial<ExportPresetConfig>) => void;
  onChangeMaxHeight: (maxHeight: number | null) => void;
  onChangeImageFormat: (format: ImageExportFormat) => void;
  onChangeImageQuality: (quality: number) => void;
  onChangePixelScrubLevel: (level: PixelScrubLevel) => void;
  onFilesAdded: (files: File[]) => void;
  onSelectItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onRetryItem: (id: string) => void;
  onClearCompleted: () => void;
  onDownloadAllZip: () => void;
  onSaveItem: (id: string) => void;
  onReplayReveal: (id: string) => void;
  onManualTap: (id: string, hint: TapHint) => void;
  onImageTap: (id: string, pt: { cx: number; cy: number }) => void;
  onUndoImageTap: (id: string) => void;
  onClearImageTaps: (id: string) => void;
  onAddImageRegion: (
    id: string,
    rect: { x: number; y: number; width: number; height: number }
  ) => void;
  onUndoImageRegion: (id: string) => void;
  onClearImageRegions: (id: string) => void;
  onInspectFootprints: (file: File) => void;
  onStripMetadataOnly: (id: string) => void;
  onReExportPreset: (id: string) => void;
  onLoadSamples: () => void;
}

export const StudioView: React.FC<StudioViewProps> = ({
  queue,
  selectedId,
  activePresetId,
  customPreset,
  maxHeight,
  imageFormat,
  imageQuality,
  pixelScrubLevel,
  reduceMotion,
  recentJobs,
  zipping,
  onSelectPreset,
  onUpdateCustom,
  onChangeMaxHeight,
  onChangeImageFormat,
  onChangeImageQuality,
  onChangePixelScrubLevel,
  onFilesAdded,
  onSelectItem,
  onRemoveItem,
  onRetryItem,
  onClearCompleted,
  onDownloadAllZip,
  onSaveItem,
  onReplayReveal,
  onManualTap,
  onImageTap,
  onUndoImageTap,
  onClearImageTaps,
  onAddImageRegion,
  onUndoImageRegion,
  onClearImageRegions,
  onInspectFootprints,
  onStripMetadataOnly,
  onReExportPreset,
  onLoadSamples,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [presetTab, setPresetTab] = useState<'video' | 'image'>('video');
  const [stickyExpanded, setStickyExpanded] = useState(false);

  const canWorkVideo = isWebCodecsSupported();
  const inApp = isInAppBrowser();
  const selectedItem =
    queue.find((q) => q.job.id === selectedId) || queue[0] || null;
  const isSelectedImage = selectedItem?.mediaType === 'image';
  const showImagePanel = selectedItem ? isSelectedImage : presetTab === 'image';

  const doneCount = recentJobs.filter((j) => j.status === 'done').length;
  const videoDoneCount = recentJobs.filter(
    (j) => j.status === 'done' && (j.mediaType || 'video') === 'video'
  ).length;
  const imageDoneCount = recentJobs.filter(
    (j) => j.status === 'done' && j.mediaType === 'image'
  ).length;
  const totalStars = recentJobs.reduce((acc, j) => acc + j.totalStarsRemoved, 0);
  const totalSavedBytes = recentJobs.reduce((acc, j) => acc + j.outputBytes, 0);
  const avgProcSec =
    doneCount > 0
      ? (
          recentJobs.reduce((acc, j) => acc + j.processingMs, 0) /
          doneCount /
          1000
        ).toFixed(1)
      : '0.0';

  const completedQueueCount = queue.filter((q) => q.done && !!q.outputBlob && !q.busy).length;
  const clearableCount = queue.filter((q) => (q.done || q.job.status === 'error') && !q.busy).length;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFilesAdded(files);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length) onFilesAdded(files);
  };

  return (
    <div className="space-y-6">
      {/* Studio Heading */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]"
            style={{ textWrap: 'balance' }}
          >
            Remove Gemini stars from videos &amp; images
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl">
            Detects and erases static corner watermarks and moving drawn stars
            directly on your device. Export clean MP4 videos or lossless PNG,
            JPEG, and WebP images.
          </p>
        </div>
        <div className="text-xs font-mono text-[var(--text-muted)] shrink-0">
          On-device · Header SynthID stripped · Optional pixel scrub
        </div>
      </div>

      {/* Capability notices */}
      {inApp && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[#F59E0B] shrink-0 mt-0.5" />
          <div className="text-sm text-[var(--text-primary)]">
            <strong className="font-semibold">Open this page in Chrome first.</strong>{' '}
            <span className="text-[var(--text-secondary)]">
              In-app browsers from Instagram or Facebook often cannot save exported
              files.
            </span>
          </div>
        </div>
      )}

      {!canWorkVideo && (
        <div className="rounded-xl border border-[var(--status-warn)]/40 bg-[var(--status-warn)]/10 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-[var(--status-warn)] shrink-0 mt-0.5" />
          <div className="text-sm text-[var(--text-primary)]">
            <strong className="font-semibold">
              Video MP4 encoding is unavailable in this browser.
            </strong>{' '}
            <span className="text-[var(--text-secondary)]">
              Still-image star removal, previews, and exports work normally here.
              Open desktop Chrome or Edge for video MP4 exports.
            </span>
          </div>
        </div>
      )}

      {/* Session KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Media Processed</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {doneCount}
          </div>
          {doneCount > 0 && (
            <div className="mt-0.5 text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
              {videoDoneCount} video{videoDoneCount === 1 ? '' : 's'} · {imageDoneCount} image{imageDoneCount === 1 ? '' : 's'}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Stars Removed</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[var(--accent-amber)] tabular-nums">
            {totalStars}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Avg Render Time</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {avgProcSec}s
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Total Output</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {formatBytes(totalSavedBytes)}
          </div>
        </div>
      </div>

      {/* Context-aware Export Controls */}
      <div className="space-y-3">
        {!selectedItem && (
          <div
            className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 sm:p-0.5 gap-1 sm:gap-0"
            role="tablist"
            aria-label="Export settings type"
          >
            <button
              type="button"
              role="tab"
              aria-selected={presetTab === 'video'}
              onClick={() => setPresetTab('video')}
              className={`inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md px-3 py-2 sm:py-1.5 text-xs font-medium transition leading-tight text-center ${
                presetTab === 'video'
                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Film className="h-3.5 w-3.5 shrink-0" />
              <span>Video MP4 Presets</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={presetTab === 'image'}
              onClick={() => setPresetTab('image')}
              className={`inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-md px-3 py-2 sm:py-1.5 text-xs font-medium transition leading-tight text-center ${
                presetTab === 'image'
                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Image Formats</span>
            </button>
          </div>
        )}

        {showImagePanel ? (
          <ImageExportPanel
            format={imageFormat}
            quality={imageQuality}
            pixelScrubLevel={pixelScrubLevel}
            onChangeFormat={onChangeImageFormat}
            onChangeQuality={onChangeImageQuality}
            onChangePixelScrubLevel={onChangePixelScrubLevel}
            compact={queue.length > 0}
          />
        ) : (
          <ExportPresetPanel
            activePresetId={activePresetId}
            customPreset={customPreset}
            maxHeight={maxHeight}
            pixelScrubLevel={pixelScrubLevel}
            onSelectPreset={onSelectPreset}
            onUpdateCustom={onUpdateCustom}
            onChangeMaxHeight={onChangeMaxHeight}
            onChangePixelScrubLevel={onChangePixelScrubLevel}
            compact={queue.length > 0}
          />
        )}
      </div>

      {/* Active Workspace: Drop Zone + Stage + Queue */}
      <div
        className={`grid gap-6 ${
          queue.length > 0 ? 'lg:grid-cols-[minmax(0,1fr)_330px]' : 'grid-cols-1'
        } items-start`}
      >
        <div className="space-y-4 min-w-0">
          {selectedItem &&
            (isSelectedImage ? (
              <ImageStage
                item={selectedItem}
                reduceMotion={reduceMotion}
                onSaveImage={() => onSaveItem(selectedItem.job.id)}
                onReplayReveal={() => onReplayReveal(selectedItem.job.id)}
                onImageTap={(pt) => onImageTap(selectedItem.job.id, pt)}
                onUndoTap={() => onUndoImageTap(selectedItem.job.id)}
                onClearTaps={() => onClearImageTaps(selectedItem.job.id)}
                onAddRegion={(rect) => onAddImageRegion(selectedItem.job.id, rect)}
                onUndoRegion={() => onUndoImageRegion(selectedItem.job.id)}
                onClearRegions={() => onClearImageRegions(selectedItem.job.id)}
                onReExportFormat={() => onReExportPreset(selectedItem.job.id)}
                onInspectFootprints={() => onInspectFootprints(selectedItem.file)}
                onStripMetadataOnly={() => onStripMetadataOnly(selectedItem.job.id)}
              />
            ) : (
              <VideoStage
                item={selectedItem}
                reduceMotion={reduceMotion}
                isMuted={isMuted}
                onToggleMute={() => setIsMuted((m) => !m)}
                onSaveMp4={() => onSaveItem(selectedItem.job.id)}
                onReplayReveal={() => onReplayReveal(selectedItem.job.id)}
                onManualTap={(hint) => onManualTap(selectedItem.job.id, hint)}
                onReExportPreset={() => onReExportPreset(selectedItem.job.id)}
                onInspectFootprints={() => onInspectFootprints(selectedItem.file)}
                onStripMetadataOnly={() => onStripMetadataOnly(selectedItem.job.id)}
              />
            ))}

          {/* Drop Zone */}
          <label
            onDragEnter={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              setDragging(false);
            }}
            onDrop={handleDrop}
            className={`group flex flex-col items-center justify-center text-center rounded-xl border-2 border-dashed cursor-pointer transition-colors duration-150 ${
              queue.length > 0 ? 'py-7 px-6' : 'py-16 px-6'
            } ${
              dragging
                ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-amber)]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp,.mp4,.mov,.m4v,.webm,.png,.jpg,.jpeg,.webp"
              multiple
              onChange={handleFileChange}
              className="sr-only"
            />
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-amber)] group-hover:scale-105 transition-transform duration-150">
              <Upload className="h-6 w-6" />
            </div>
            <span className="text-base sm:text-lg font-semibold text-[var(--text-primary)]">
              {queue.length > 0
                ? 'Drop more videos or images to queue'
                : 'Add videos or images here'}
            </span>
            <span className="mt-1 text-sm text-[var(--text-secondary)]">
              Tap to choose or drag and drop · MP4, MOV, M4V, WebM, PNG, JPEG, WebP · Single or mixed batch
            </span>
          </label>
        </div>

        {/* Queue Sidebar */}
        {queue.length > 0 && (
          <aside className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Session Queue
                </h3>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                  {completedQueueCount}/{queue.length} done
                </span>
              </div>

              {(completedQueueCount > 0 || clearableCount > 0) && (
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                  {completedQueueCount > 0 && (
                    <button
                      type="button"
                      disabled={zipping}
                      onClick={onDownloadAllZip}
                      className="w-full sm:flex-1 inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-3 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition disabled:opacity-50 disabled:cursor-wait"
                    >
                      <Archive className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                      <span>
                        {zipping
                          ? 'Packing ZIP…'
                          : completedQueueCount === 1
                          ? 'Download ZIP'
                          : `Download ZIP (${completedQueueCount})`}
                      </span>
                    </button>
                  )}
                  {clearableCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearCompleted}
                      className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition"
                    >
                      Clear Done
                    </button>
                  )}
                </div>
              )}
            </div>

            <ul className="divide-y divide-[var(--border-hairline)] max-h-[600px] overflow-y-auto">
              {queue.map((q) => {
                const isSelected = q.job.id === selectedItem?.job.id;
                const isImg = q.mediaType === 'image';
                const pct = Math.round(q.progress * 100);
                const isError = q.job.status === 'error' && !q.busy;
                return (
                  <li
                    key={q.job.id}
                    className={`p-3.5 transition-colors duration-150 ${
                      isSelected
                        ? 'bg-[var(--accent-amber-soft)]'
                        : 'hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectItem(q.job.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start gap-2.5">
                        {isImg ? (
                          <ImageIcon className="h-4 w-4 text-[var(--accent-amber)] shrink-0 mt-0.5" />
                        ) : (
                          <Film className="h-4 w-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {q.job.fileName}
                          </div>
                          <div className="mt-0.5 text-xs font-mono text-[var(--text-muted)] tabular-nums">
                            {q.job.width > 0
                              ? `${q.job.width}×${q.job.height}`
                              : q.width > 0
                              ? `${q.width}×${q.height}`
                              : 'Reading'}
                            {' · '}
                            {isImg
                              ? (q.job.codec || 'IMG').toUpperCase()
                              : formatDuration(q.job.durationSec)}
                            {' · '}
                            {q.done
                              ? `${q.job.totalStarsRemoved} removed`
                              : q.busy
                              ? `${pct}%`
                              : q.pickMode
                              ? 'Tap star'
                              : isError
                              ? 'Failed'
                              : 'Queued'}
                            {q.footprintCount !== undefined && q.footprintCount > 0
                              ? ` · ${q.footprintCount} meta`
                              : ''}
                          </div>
                          {q.busy && (
                            <div className="mt-2 h-1 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                              <div
                                className="h-full bg-[var(--accent-amber-fill)] transition-[width] duration-150"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                        {q.done ? (
                          <CheckCircle2 className="h-4 w-4 text-[var(--status-ok)] shrink-0 mt-0.5" />
                        ) : isError ? (
                          <AlertTriangle className="h-4 w-4 text-[var(--status-err)] shrink-0 mt-0.5" />
                        ) : null}
                      </div>
                    </button>
                    <div className="mt-3 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-1.5">
                      {isError && (
                        <button
                          type="button"
                          onClick={() => onRetryItem(q.job.id)}
                          className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg sm:rounded-md border sm:border-0 border-[var(--accent-amber)]/40 px-3 py-2 sm:py-1 text-xs font-medium text-[var(--accent-amber)] hover:bg-[var(--bg-canvas)] transition"
                        >
                          <RotateCcw className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                          <span>Retry</span>
                        </button>
                      )}
                      {q.done && q.outputBlob && (
                        <button
                          type="button"
                          onClick={() => onSaveItem(q.job.id)}
                          className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg sm:rounded-md border sm:border-0 border-[var(--border-hairline)] bg-[var(--bg-canvas)] sm:bg-transparent px-3 py-2 sm:py-1 text-xs font-medium text-[var(--accent-amber)] hover:bg-[var(--bg-canvas)] transition"
                        >
                          <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                          <span>{isImg ? `Save ${(q.job.codec || 'IMG').toUpperCase()}` : 'Save MP4'}</span>
                        </button>
                      )}
                      {!q.busy && (
                        <button
                          type="button"
                          onClick={() => onRemoveItem(q.job.id)}
                          aria-label={`Remove ${q.job.fileName}`}
                          className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg sm:rounded-md border sm:border-0 border-[var(--border-hairline)] px-3 py-2 sm:px-2 sm:py-1 text-xs text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-canvas)] transition"
                        >
                          <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
                          <span className="sm:hidden">Remove</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      {/* Attribution Footer Note */}
      <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            Use on media you created. If AI generated a clip or image, disclose it when
            publishing. SynthID header tags are stripped; optional pixel scrub is best-effort and unverified.
          </span>
          {recentJobs.length === 0 && (
            <button
              type="button"
              onClick={onLoadSamples}
              className="text-[var(--accent-amber)] hover:underline underline-offset-2 font-medium whitespace-nowrap"
            >
              Load sample dashboard data
            </button>
          )}
        </p>
        <p className="sm:shrink-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span>
            Built by{' '}
            <span className="text-[var(--text-secondary)] font-medium">
              Aman Verma
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Engine credit{' '}
            <a
              href="https://www.instagram.com/rohitkunte.ai/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--text-secondary)] hover:text-[var(--accent-amber)] underline underline-offset-2"
            >
              @rohitkunte.ai
            </a>
          </span>
          <span aria-hidden="true">·</span>
          <a
            href="https://github.com/Vanilagy/mediabunny"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--text-secondary)] hover:text-[var(--accent-amber)] underline underline-offset-2"
          >
            Mediabunny (MPL 2.0)
          </a>
        </p>
      </div>

      {/* Sticky Bottom Export Bar (compact on Android phones with expandable full-width actions) */}
      {selectedItem && (
        <div
          className="no-print sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-3 z-20 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-xl px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
          role="region"
          aria-label="Quick export bar"
        >
          <div className="min-w-0 flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2.5 sm:gap-3">
              {isSelectedImage ? (
                <ImageIcon className="h-4.5 w-4.5 text-[var(--accent-amber)] shrink-0" />
              ) : (
                <Film className="h-4.5 w-4.5 text-[var(--text-muted)] shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {selectedItem.job.fileName}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums truncate">
                  {selectedItem.busy
                    ? `Processing ${Math.round(selectedItem.progress * 100)}%…`
                    : selectedItem.done
                    ? `Ready · ${selectedItem.job.outputBytes ? formatBytes(selectedItem.job.outputBytes) : formatBytes(selectedItem.job.inputBytes)} · ${selectedItem.job.totalStarsRemoved} star${selectedItem.job.totalStarsRemoved === 1 ? '' : 's'} removed`
                    : selectedItem.job.status === 'error'
                    ? 'Export failed — retry in queue'
                    : 'Queued locally'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStickyExpanded((v) => !v)}
              aria-expanded={stickyExpanded}
              aria-label={stickyExpanded ? 'Hide extra export options' : 'Show extra export options'}
              className="sm:hidden inline-flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] shrink-0"
            >
              {stickyExpanded ? <ChevronDown className="h-5 w-5" /> : <ChevronUp className="h-5 w-5" />}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              disabled={selectedItem.busy || selectedItem.stripBusy}
              onClick={() => onStripMetadataOnly(selectedItem.job.id)}
              className={`${
                stickyExpanded ? 'inline-flex' : 'hidden sm:inline-flex'
              } w-full sm:w-auto min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition disabled:opacity-40 whitespace-nowrap`}
            >
              <ShieldCheck className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[var(--accent-amber)] shrink-0" />
              <span>{selectedItem.stripBusy ? 'Stripping…' : 'Strip Metadata Only'}</span>
            </button>

            {completedQueueCount > 1 && (
              <button
                type="button"
                disabled={zipping}
                onClick={onDownloadAllZip}
                className={`${
                  stickyExpanded ? 'inline-flex' : 'hidden sm:inline-flex'
                } w-full sm:w-auto min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition disabled:opacity-40 whitespace-nowrap`}
              >
                <Archive className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[var(--accent-amber)] shrink-0" />
                <span>{zipping ? 'Packing ZIP…' : `Download ZIP (${completedQueueCount})`}</span>
              </button>
            )}

            <button
              type="button"
              disabled={!selectedItem.done || selectedItem.busy || !selectedItem.outputBlob}
              onClick={() => onSaveItem(selectedItem.job.id)}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2 text-sm sm:text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Download className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>
                {isSelectedImage
                  ? `Save ${(selectedItem.job.codec || 'IMG').toUpperCase()}`
                  : 'Save MP4'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
