import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  Film,
  Image as ImageIcon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  FootprintCategory,
  FootprintEntry,
  FootprintReport,
  FootprintStripResult,
} from '../types/studio';
import { downloadBlob, formatBytes } from '../lib/defaults';
import {
  createSampleFootprintReport,
  inspectMediaFootprints,
  stripMediaFootprints,
} from '../lib/footprintEngine';

export interface InspectorItem {
  id: string;
  file: File;
  report: FootprintReport;
  stripResult: FootprintStripResult | null;
  verifiedReport: FootprintReport | null;
  isSample?: boolean;
}

interface FootprintInspectorViewProps {
  items: InspectorItem[];
  selectedId: string | null;
  onSelectItem: (id: string | null) => void;
  onInspectFiles: (files: File[]) => void;
  onUpdateItem: (id: string, patch: Partial<InspectorItem>) => void;
  onRemoveItem: (id: string) => void;
  onOpenInStudio: (file: File) => void;
  onRecordLosslessStrip: (item: InspectorItem, result: FootprintStripResult) => void;
  onNotify: (title: string, tone?: 'ok' | 'warn' | 'err' | 'info') => void;
}

const CATEGORY_LABEL: Record<FootprintCategory, string> = {
  c2pa: 'C2PA / JUMBF',
  prompt: 'AI Prompt',
  metadata: 'Metadata',
  container: 'Container',
  watermark: 'Visible Mark',
};

const ACCEPT_ATTR =
  'image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm,.png,.jpg,.jpeg,.webp,.mp4,.mov,.m4v,.webm';

export const FootprintInspectorView: React.FC<FootprintInspectorViewProps> = ({
  items,
  selectedId,
  onSelectItem,
  onInspectFiles,
  onUpdateItem,
  onRemoveItem,
  onOpenInStudio,
  onRecordLosslessStrip,
  onNotify,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [preserveIcc, setPreserveIcc] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<'all' | FootprintCategory>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [sampleMode, setSampleMode] = useState(false);

  const sampleReport = useMemo(() => createSampleFootprintReport(), []);

  const activeItem = items.find((it) => it.id === selectedId) || items[0] || null;
  const displayReport = activeItem ? activeItem.report : sampleMode ? sampleReport : null;
  const isSampleActive = !activeItem && sampleMode;

  const filteredEntries: FootprintEntry[] = useMemo(() => {
    if (!displayReport) return [];
    const base = displayReport.items;
    if (categoryFilter === 'all') return base;
    return base.filter((e) => e.category === categoryFilter);
  }, [displayReport, categoryFilter]);

  const activeVerified = activeItem?.verifiedReport || activeItem?.stripResult?.verificationReport || null;
  const isCleaned = !!activeItem?.stripResult;

  const handleFiles = (files: File[]) => {
    if (!files.length) return;
    setSampleMode(false);
    setCategoryFilter('all');
    onInspectFiles(files);
  };

  const handleStripLossless = async () => {
    if (!activeItem || busyId) return;
    if (!activeItem.report.supportedForLosslessStrip) {
      onNotify(
        'Lossless strip is not available for WebM headers. Open it in Studio to re-export as a clean MP4.',
        'warn'
      );
      return;
    }

    setBusyId(activeItem.id);
    try {
      const result = await stripMediaFootprints(activeItem.file, {
        preserveIcc,
        fileName: activeItem.file.name,
      });
      onUpdateItem(activeItem.id, {
        stripResult: result,
        verifiedReport: result.verificationReport,
      });
      onRecordLosslessStrip(activeItem, result);
      onNotify(
        result.removedCount > 0
          ? `Stripped ${result.removedCount} metadata ${result.removedCount === 1 ? 'block' : 'blocks'} from ${activeItem.file.name} (${formatBytes(result.bytesRemoved)} saved).`
          : `Verified ${activeItem.file.name} — no removable metadata blocks found.`,
        'ok'
      );
    } catch {
      onNotify('Could not strip metadata from this file.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const handleReVerify = async () => {
    if (!activeItem?.stripResult || verifyingId) return;
    setVerifyingId(activeItem.id);
    try {
      const recheck = await inspectMediaFootprints(
        activeItem.stripResult.blob,
        activeItem.stripResult.outputName
      );
      onUpdateItem(activeItem.id, { verifiedReport: recheck });
      onNotify(
        recheck.removableCount === 0
          ? 'Verification passed: 0 removable metadata footprints remain.'
          : `Re-scan found ${recheck.removableCount} remaining removable items.`,
        recheck.removableCount === 0 ? 'ok' : 'warn'
      );
    } catch {
      onNotify('Could not re-verify the cleaned file.', 'err');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleExportAuditJson = () => {
    if (!displayReport) return;
    const payload = {
      tool: 'LumaClear Studio — AI Footprint Inspector',
      generatedAt: new Date().toISOString(),
      isSample: isSampleActive,
      before: displayReport,
      after: activeVerified || null,
      cleanup: activeItem?.stripResult
        ? {
            mode: 'lossless_strip',
            outputName: activeItem.stripResult.outputName,
            bytesRemoved: activeItem.stripResult.bytesRemoved,
            removedLocations: activeItem.stripResult.removedLocations,
            preservedItems: activeItem.stripResult.preservedItems,
          }
        : null,
      synthidSummary: {
        headerTagsDetected: displayReport.synthidHeaderCount,
        headerTagsRemaining: activeVerified ? activeVerified.synthidHeaderCount : null,
        pixelLevelWatermark:
          'Untouched during lossless strip (optional best-effort pixel scrub available in Studio; always unverified)',
      },
      untouched: displayReport.untouchedNotices,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const base = displayReport.fileName.replace(/\.[^.]+$/, '') || 'media';
    downloadBlob(blob, `${base}-footprint-report.json`);
    onNotify(`Exported ${base}-footprint-report.json`, 'ok');
  };

  const handleDownloadCleaned = () => {
    if (!activeItem?.stripResult) return;
    downloadBlob(activeItem.stripResult.blob, activeItem.stripResult.outputName);
    onNotify(`Saved ${activeItem.stripResult.outputName}`, 'ok');
  };

  const catCounts = useMemo(() => {
    const counts: Record<'all' | FootprintCategory, number> = {
      all: displayReport?.items.length || 0,
      c2pa: 0,
      prompt: 0,
      metadata: 0,
      container: 0,
      watermark: 0,
    };
    displayReport?.items.forEach((it) => {
      counts[it.category] = (counts[it.category] || 0) + 1;
    });
    return counts;
  }, [displayReport]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]"
            style={{ textWrap: 'balance' }}
          >
            Inspect &amp; strip AI footprints
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl">
            Scans real container headers on your device for EXIF/XMP/IPTC AI labels,
            ComfyUI and A1111 prompts, and C2PA/JUMBF Content Credentials—with
            lossless stripping or full Studio watermark removal.
          </p>
        </div>
        <div className="text-xs font-mono text-[var(--text-muted)] shrink-0">
          On-device scan · Header SynthID stripped · Lossless mode
        </div>
      </div>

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
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(Array.from(e.dataTransfer.files));
        }}
        className={`group flex flex-col items-center justify-center text-center rounded-xl border-2 border-dashed cursor-pointer transition-colors duration-150 ${
          displayReport ? 'py-6 px-6' : 'py-16 px-6'
        } ${
          dragging
            ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]'
            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-amber)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_ATTR}
          multiple
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            e.target.value = '';
            handleFiles(list);
          }}
          className="sr-only"
        />
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-amber)] group-hover:scale-105 transition-transform duration-150">
          <Upload className="h-5 w-5" />
        </div>
        <span className="text-base font-semibold text-[var(--text-primary)]">
          {displayReport
            ? 'Drop more images or videos to inspect'
            : 'Drop an image or video to scan for AI footprints'}
        </span>
        <span className="mt-1 text-sm text-[var(--text-secondary)]">
          PNG, JPEG, WebP, MP4, MOV, M4V, WebM · Zero uploads, analyzed locally
        </span>
        {!displayReport && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSampleMode(true);
            }}
            className="mt-4 inline-flex min-h-[48px] sm:min-h-0 items-center justify-center rounded-lg border border-[var(--accent-amber)]/40 bg-[var(--accent-amber-soft)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber)] hover:brightness-105 transition"
          >
            Preview sample footprint report
          </button>
        )}
      </label>

      {displayReport && (
        <div
          className={`grid grid-cols-1 gap-6 ${
            items.length > 0 ? 'lg:grid-cols-[minmax(0,1fr)_300px]' : ''
          } items-start min-w-0`}
        >
          <div className="space-y-5 min-w-0">
            {isSampleActive && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span>
                  Showing a <strong className="text-[var(--text-primary)]">sample report</strong> for preview. Drop your own file above to inspect real container bytes.
                </span>
                <button
                  type="button"
                  onClick={() => setSampleMode(false)}
                  className="inline-flex min-h-[48px] sm:min-h-0 items-center justify-center px-2 text-[var(--accent-amber)] hover:underline underline-offset-2 font-medium whitespace-nowrap"
                >
                  Close sample
                </button>
              </div>
            )}

            {/* KPI Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
                <div className="text-xs text-[var(--text-muted)] truncate">Detected Blocks</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                  {displayReport.items.length}
                </div>
                {activeVerified && (
                  <div className="mt-0.5 text-[11px] font-mono text-[var(--status-ok)] tabular-nums">
                    {activeVerified.removableCount} left after strip
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
                <div className="text-xs text-[var(--text-muted)] truncate">AI Indicators</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[var(--accent-amber)] tabular-nums">
                  {displayReport.aiIndicatorCount}
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-[var(--text-muted)] break-words">
                  {displayReport.synthidHeaderPresent
                    ? activeVerified && activeVerified.synthidHeaderCount === 0
                      ? 'SynthID header stripped'
                      : `${displayReport.synthidHeaderCount} SynthID header ${displayReport.synthidHeaderCount === 1 ? 'tag' : 'tags'}`
                    : displayReport.c2paPresent
                    ? 'C2PA present'
                    : displayReport.promptMetadataPresent
                    ? 'Prompt present'
                    : 'Header scan'}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
                <div className="text-xs text-[var(--text-muted)] truncate">Removable Data</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatBytes(displayReport.removableBytes)}
                </div>
                {activeItem?.stripResult && (
                  <div className="mt-0.5 text-[11px] font-mono text-[var(--status-ok)] tabular-nums">
                    {formatBytes(activeItem.stripResult.bytesRemoved)} saved
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 sm:px-4 py-3.5 min-w-0">
                <div className="text-xs text-[var(--text-muted)] truncate">Container</div>
                <div className="mt-1 font-mono text-2xl font-semibold text-[var(--text-primary)]">
                  {displayReport.container}
                </div>
                <div className="mt-0.5 text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                  {formatBytes(displayReport.originalBytes)}
                </div>
              </div>
            </div>

            {/* Action Card */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)] truncate">
                    {displayReport.mediaType === 'image' ? (
                      <ImageIcon className="h-4.5 w-4.5 text-[var(--accent-amber)] shrink-0" />
                    ) : (
                      <Film className="h-4.5 w-4.5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="truncate">{displayReport.fileName}</span>
                  </div>
                  <div className="mt-1 text-xs font-mono text-[var(--text-muted)] tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{displayReport.container}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {displayReport.supportedForLosslessStrip
                        ? displayReport.container === 'MP4/MOV'
                          ? 'Lossless free-box metadata neutralize'
                          : 'Lossless binary chunk strip'
                        : 'Header inspection only (use Studio to re-export)'}
                    </span>
                    {displayReport.iccProfilePresent && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>ICC profile detected</span>
                      </>
                    )}
                  </div>
                </div>

                {displayReport.mediaType === 'image' && displayReport.iccProfilePresent && (
                  <label className="inline-flex min-h-[48px] sm:min-h-0 items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none shrink-0">
                    <input
                      type="checkbox"
                      checked={preserveIcc}
                      onChange={(e) => setPreserveIcc(e.target.checked)}
                      className="h-4.5 w-4.5 rounded border-[var(--border-hairline)] accent-[#F2C94C]"
                    />
                    <span>Preserve ICC color profile</span>
                  </label>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                {!isSampleActive && (
                  <button
                    type="button"
                    disabled={
                      !activeItem?.report.supportedForLosslessStrip ||
                      busyId === activeItem?.id
                    }
                    onClick={handleStripLossless}
                    className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition disabled:opacity-40 disabled:cursor-not-allowed leading-tight text-center sm:whitespace-nowrap shrink-0"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>
                      {busyId === activeItem?.id
                        ? 'Stripping…'
                        : 'Strip Metadata Only (Lossless)'}
                    </span>
                  </button>
                )}

                {activeItem?.stripResult && (
                  <button
                    type="button"
                    onClick={handleDownloadCleaned}
                    className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--status-ok)]/50 bg-[var(--status-ok)]/10 px-4 py-2.5 text-sm font-semibold text-[var(--status-ok)] hover:bg-[var(--status-ok)]/15 transition leading-tight text-center sm:whitespace-nowrap shrink-0"
                  >
                    <Download className="h-4 w-4 shrink-0" />
                    <span>Download Clean File</span>
                  </button>
                )}

                {!isSampleActive && activeItem && (
                  <button
                    type="button"
                    onClick={() => onOpenInStudio(activeItem.file)}
                    className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition leading-tight text-center sm:whitespace-nowrap shrink-0"
                  >
                    <span>Open in Studio (Full Clean)</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  {activeItem?.stripResult && (
                    <button
                      type="button"
                      disabled={verifyingId === activeItem.id}
                      onClick={handleReVerify}
                      className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                      <span>{verifyingId === activeItem.id ? 'Checking…' : 'Re-Verify'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleExportAuditJson}
                    className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition whitespace-nowrap shrink-0"
                  >
                    <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Export JSON Audit</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Detected Footprints Table */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Detected Container Footprints
                </h2>
                <div
                  className="flex overflow-x-auto no-scrollbar max-w-full items-center gap-1 rounded-lg bg-[var(--bg-canvas)] p-0.5 border border-[var(--border-hairline)]"
                  role="tablist"
                  aria-label="Filter footprints by category"
                >
                  {(
                    [
                      ['all', 'All'],
                      ['c2pa', 'C2PA'],
                      ['prompt', 'Prompts'],
                      ['metadata', 'Metadata'],
                      ['container', 'Container'],
                    ] as const
                  ).map(([id, label]) => {
                    const count = catCounts[id];
                    if (id !== 'all' && count === 0) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={categoryFilter === id}
                        onClick={() => setCategoryFilter(id)}
                        className={`inline-flex min-h-[48px] sm:min-h-0 items-center rounded-md px-3 sm:px-2.5 py-2 sm:py-1 text-xs font-medium transition whitespace-nowrap shrink-0 tabular-nums ${
                          categoryFilter === id
                            ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {label} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredEntries.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    No file-level metadata footprints detected
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                    This container does not carry EXIF, XMP, IPTC, prompt text, SynthID
                    header tags, or C2PA/JUMBF blocks. Open it in Studio for visible marks;
                    invisible pixel-level SynthID remains untouched.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Card List (phones) */}
                  <div className="md:hidden divide-y divide-[var(--border-hairline)]">
                    {filteredEntries.map((entry) => {
                      const rowRemoved = isCleaned && entry.removable;
                      return (
                        <div key={entry.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--text-primary)]">
                                {CATEGORY_LABEL[entry.category]}
                              </div>
                              <div className="font-mono text-[11px] text-[var(--text-muted)] mt-0.5 break-all">
                                {entry.location} · {entry.key}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              {rowRemoved ? (
                                <span className="inline-flex items-center gap-1 text-[var(--status-ok)] font-medium">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Removed
                                </span>
                              ) : !entry.removable ? (
                                <span className="inline-flex items-center gap-1 text-[var(--status-warn)] font-medium">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Re-export
                                </span>
                              ) : entry.isAiIndicator ? (
                                <span className="inline-flex items-center gap-1 text-[var(--accent-amber)] font-medium">
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                  AI marker
                                </span>
                              ) : (
                                <span className="text-[var(--text-muted)]">Metadata</span>
                              )}
                              <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                                {formatBytes(entry.byteSize)}
                              </div>
                            </div>
                          </div>
                          <p className="text-[var(--text-secondary)] break-words leading-relaxed">
                            {entry.preview}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tablet & Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-medium">
                          <th className="sticky left-0 z-10 bg-[var(--bg-surface)] py-2.5 px-4 sm:px-5 whitespace-nowrap">Type</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Location</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Key</th>
                          <th className="py-2.5 px-3 min-w-[200px]">Extracted Value</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Size</th>
                          <th className="py-2.5 px-4 sm:px-5 text-right whitespace-nowrap">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {filteredEntries.map((entry) => {
                          const rowRemoved = isCleaned && entry.removable;
                          return (
                            <tr
                              key={entry.id}
                              className="group hover:bg-[var(--bg-elevated)]/60 transition-colors"
                            >
                              <td className="sticky left-0 z-10 bg-[var(--bg-surface)] group-hover:bg-[var(--bg-elevated)] py-3 px-4 sm:px-5 whitespace-nowrap font-medium text-[var(--text-primary)] transition-colors">
                                {CATEGORY_LABEL[entry.category]}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap font-mono text-[var(--text-secondary)]">
                                {entry.location}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap font-mono text-[var(--text-primary)]">
                                {entry.key}
                              </td>
                              <td className="py-3 px-3 text-[var(--text-secondary)] max-w-xs truncate">
                                {entry.preview}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                                {formatBytes(entry.byteSize)}
                              </td>
                              <td className="py-3 px-4 sm:px-5 text-right whitespace-nowrap">
                                {rowRemoved ? (
                                  <span className="inline-flex items-center gap-1 text-[var(--status-ok)] font-medium">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Removed
                                  </span>
                                ) : !entry.removable ? (
                                  <span className="inline-flex items-center gap-1 text-[var(--status-warn)] font-medium">
                                    <AlertTriangle className="h-3.5 w-3.5" />
                                    Re-export
                                  </span>
                                ) : entry.isAiIndicator ? (
                                  <span className="inline-flex items-center gap-1 text-[var(--accent-amber)] font-medium">
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                    AI marker
                                  </span>
                                ) : (
                                  <span className="text-[var(--text-muted)]">Metadata</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            {/* Honest Three-Column Verification Report */}
            <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
              <div className="p-4 sm:p-5 space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-ok)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Removed / Stripped</span>
                </div>
                {activeItem?.stripResult ? (
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {activeItem.stripResult.removedCount === 0
                      ? 'No removable container metadata or SynthID header tags were present. Verified clean on re-scan.'
                      : `Stripped ${activeItem.stripResult.removedCount} ${activeItem.stripResult.removedCount === 1 ? 'block' : 'blocks'} (${activeItem.stripResult.removedLocations.slice(0, 4).join(', ')}${activeItem.stripResult.removedLocations.length > 4 ? '…' : ''}). Re-scan found ${activeVerified?.removableCount ?? 0} removable items and ${activeVerified?.synthidHeaderCount ?? 0} SynthID header tags remaining.`}
                  </p>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {displayReport.removableCount > 0
                      ? `${displayReport.removableCount} metadata ${displayReport.removableCount === 1 ? 'block' : 'blocks'}${displayReport.synthidHeaderPresent ? ` (including ${displayReport.synthidHeaderCount} SynthID header ${displayReport.synthidHeaderCount === 1 ? 'tag' : 'tags'})` : ''} (${formatBytes(displayReport.removableBytes)}) ready to strip losslessly.`
                      : 'No removable metadata or SynthID header tags found in this file.'}
                  </p>
                )}
              </div>

              <div className="p-4 sm:p-5 space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--accent-amber)] shrink-0" />
                  <span>Preserved Intact</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {displayReport.container === 'MP4/MOV'
                    ? 'Bit-identical video and audio streams, resolution, frame rate, and container chunk offsets (metadata boxes converted to neutral free padding).'
                    : `Exact pixel data and dimensions with zero re-encoding${preserveIcc && displayReport.iccProfilePresent ? ', plus embedded ICC color profile' : ''}.`}
                </p>
              </div>

              <div className="p-4 sm:p-5 space-y-1.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-warn)]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Untouched (Pixel Watermarks)</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Lossless container stripping removes SynthID header tags without
                  re-encoding pixels. Invisible pixel-level SynthID cannot be
                  verified locally; use Studio&apos;s optional best-effort pixel scrub
                  if you want a signal-perturbation export pass.
                </p>
              </div>
            </section>
          </div>

          {/* Right File List (when inspecting user files) */}
          {items.length > 0 && (
            <aside className="min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Scanned Files
                </h3>
                <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
                  {items.length}
                </span>
              </div>
              <ul className="divide-y divide-[var(--border-hairline)] max-h-[540px] overflow-y-auto">
                {items.map((it) => {
                  const selected = it.id === activeItem?.id;
                  const done = !!it.stripResult;
                  return (
                    <li
                      key={it.id}
                      className={`p-3.5 transition-colors ${
                        selected
                          ? 'bg-[var(--accent-amber-soft)]'
                          : 'hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectItem(it.id);
                            setCategoryFilter('all');
                          }}
                          className="flex-1 min-w-0 min-h-[48px] sm:min-h-0 flex flex-col justify-center text-left"
                        >
                          <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {it.file.name}
                          </div>
                          <div className="mt-0.5 text-xs font-mono text-[var(--text-muted)] tabular-nums">
                            {it.report.container} · {it.report.items.length} found
                            {done ? ' · Stripped' : ''}
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${it.file.name}`}
                          onClick={() => onRemoveItem(it.id)}
                          className="inline-flex h-12 w-12 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-canvas)] transition shrink-0"
                        >
                          <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </aside>
          )}
        </div>
      )}
    </div>
  );
};
