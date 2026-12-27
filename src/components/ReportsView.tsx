import React, { useMemo, useState } from 'react';
import {
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  ReportCadence,
  ReportFormat,
  ReportSchedule,
  ReportSectionFlags,
  TeamMember,
  VideoJobRecord,
} from '../types/studio';
import {
  downloadBlob,
  EXPORT_PRESETS,
  formatBitrate,
  formatBytes,
  formatDuration,
  formatRelativeDate,
} from '../lib/defaults';

interface ReportsViewProps {
  reports: ReportSchedule[];
  jobs: VideoJobRecord[];
  team: TeamMember[];
  onAddReport: (report: Omit<ReportSchedule, 'id' | 'lastGeneratedAt'>) => void;
  onUpdateReport: (id: string, patch: Partial<ReportSchedule>) => void;
  onDeleteReport: (id: string) => void;
  onNotify: (title: string, tone?: 'ok' | 'info' | 'warn') => void;
}

const SECTION_LABELS: Array<{ key: keyof ReportSectionFlags; label: string }> = [
  { key: 'summary', label: 'Executive summary KPIs' },
  { key: 'starBreakdown', label: 'Stamp vs. drawn star breakdown' },
  { key: 'presetUsage', label: 'MP4 export preset distribution' },
  { key: 'jobLog', label: 'Detailed processing job log' },
  { key: 'teamActivity', label: 'Team operator activity' },
];

function escapeCsv(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  reports,
  jobs,
  team,
  onAddReport,
  onUpdateReport,
  onDeleteReport,
  onNotify,
}) => {
  const [selectedId, setSelectedId] = useState<string>(reports[0]?.id || '');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCadence, setNewCadence] = useState<ReportCadence>('Weekly');
  const [newFormat, setNewFormat] = useState<ReportFormat>('HTML');

  const activeReport =
    reports.find((r) => r.id === selectedId) || reports[0] || null;

  const summary = useMemo(() => {
    const done = jobs.filter((j) => j.status === 'done');
    const stamps = jobs.reduce((s, j) => s + j.stampsRemoved, 0);
    const drawn = jobs.reduce((s, j) => s + j.drawnStarsRemoved, 0);
    const frames = jobs.reduce((s, j) => s + j.frameCount, 0);
    const inputBytes = jobs.reduce((s, j) => s + j.inputBytes, 0);
    const outputBytes = jobs.reduce((s, j) => s + j.outputBytes, 0);
    const avgMs =
      done.length > 0
        ? done.reduce((s, j) => s + j.processingMs, 0) / done.length
        : 0;
    const presetMap = new Map<string, number>();
    jobs.forEach((j) => {
      const k = EXPORT_PRESETS[j.presetId]?.label || j.presetId;
      presetMap.set(k, (presetMap.get(k) || 0) + 1);
    });
    return {
      totalJobs: jobs.length,
      completed: done.length,
      stamps,
      drawn,
      totalStars: stamps + drawn,
      frames,
      inputBytes,
      outputBytes,
      avgSec: (avgMs / 1000).toFixed(1),
      presets: Array.from(presetMap.entries()).map(([label, count]) => ({
        label,
        count,
      })),
    };
  }, [jobs]);

  const markGenerated = () => {
    if (activeReport) {
      onUpdateReport(activeReport.id, {
        lastGeneratedAt: new Date().toISOString(),
      });
    }
  };

  const handleCreateSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    onAddReport({
      title,
      cadence: newCadence,
      format: newFormat,
      enabled: true,
      sections: {
        summary: true,
        starBreakdown: true,
        presetUsage: true,
        jobLog: true,
        teamActivity: true,
      },
    });
    setNewTitle('');
    setCreating(false);
    onNotify(`Added report schedule "${title}".`, 'ok');
  };

  const toggleSection = (key: keyof ReportSectionFlags) => {
    if (!activeReport) return;
    onUpdateReport(activeReport.id, {
      sections: {
        ...activeReport.sections,
        [key]: !activeReport.sections[key],
      },
    });
  };

  const handleExportCsv = () => {
    const header = [
      'Job ID',
      'Type',
      'File Name',
      'Output Name',
      'Resolution',
      'FPS',
      'Duration (s)',
      'Frames',
      'Preset',
      'Codec',
      'Bitrate (Mbps)',
      'Audio Status',
      'Static Stamps',
      'Drawn Stars',
      'Total Stars',
      'Input Bytes',
      'Output Bytes',
      'Processing Time (s)',
      'Operator',
      'Date',
    ];
    const rows = jobs.map((j) => [
      j.id,
      j.mediaType === 'image' ? 'Image' : 'Video',
      j.fileName,
      j.outputName,
      `${j.width}x${j.height}`,
      j.mediaType === 'image' ? '' : j.fps,
      j.mediaType === 'image' ? '' : j.durationSec.toFixed(2),
      j.frameCount,
      j.mediaType === 'image' ? j.imageFormat || 'original' : j.presetId,
      j.codec,
      j.mediaType === 'image' ? '' : (j.bitrateBps / 1_000_000).toFixed(2),
      j.audioStatus,
      j.stampsRemoved,
      j.drawnStarsRemoved,
      j.totalStarsRemoved,
      j.inputBytes,
      j.outputBytes,
      (j.processingMs / 1000).toFixed(2),
      j.operator,
      j.createdAt,
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map(escapeCsv).join(','))
      .join('\n');
    downloadBlob(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `lumaclear-report-${new Date().toISOString().slice(0, 10)}.csv`
    );
    markGenerated();
    onNotify('Exported CSV report.', 'ok');
  };

  const handleExportJson = () => {
    const sec = activeReport?.sections || {
      summary: true,
      starBreakdown: true,
      presetUsage: true,
      jobLog: true,
      teamActivity: true,
    };
    const payload: Record<string, unknown> = {
      title: activeReport?.title || 'LumaClear Studio Report',
      generatedAt: new Date().toISOString(),
      cadence: activeReport?.cadence || 'Manual',
    };
    if (sec.summary) {
      payload.summary = {
        totalJobs: summary.totalJobs,
        completedJobs: summary.completed,
        totalFramesCleaned: summary.frames,
        avgRenderSec: Number(summary.avgSec),
        inputBytes: summary.inputBytes,
        outputBytes: summary.outputBytes,
      };
    }
    if (sec.starBreakdown) {
      payload.starsRemoved = {
        total: summary.totalStars,
        staticStamps: summary.stamps,
        drawnStars: summary.drawn,
      };
    }
    if (sec.presetUsage) payload.presetUsage = summary.presets;
    if (sec.jobLog) payload.jobs = jobs;
    if (sec.teamActivity) payload.team = team;

    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `lumaclear-report-${new Date().toISOString().slice(0, 10)}.json`
    );
    markGenerated();
    onNotify('Exported JSON report.', 'ok');
  };

  const handleExportHtml = () => {
    const sec = activeReport?.sections || {
      summary: true,
      starBreakdown: true,
      presetUsage: true,
      jobLog: true,
      teamActivity: true,
    };
    const title = escapeHtml(activeReport?.title || 'LumaClear Studio Report');
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0B0E14; color: #F1F5F9; margin: 0; padding: 36px; line-height: 1.5; }
  .wrap { max-width: 960px; margin: 0 auto; }
  h1 { margin: 0 0 6px; font-size: 26px; }
  .meta { color: #94A3B8; font-size: 13px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .card { background: #131722; border: 1px solid #252D3F; border-radius: 10px; padding: 14px; }
  .lbl { font-size: 11px; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.04em; }
  .val { font-size: 22px; font-weight: 700; margin-top: 4px; color: #F2C94C; font-variant-numeric: tabular-nums; }
  h2 { font-size: 15px; margin: 24px 0 10px; color: #F1F5F9; }
  table { width: 100%; border-collapse: collapse; background: #131722; border: 1px solid #252D3F; border-radius: 10px; overflow: hidden; font-size: 12px; }
  th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #252D3F; }
  th { color: #94A3B8; font-weight: 600; background: #1A2030; }
  .mono { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; }
</style></head><body><div class="wrap">
<h1>${title}</h1>
<div class="meta">LumaClear Studio · Generated ${new Date().toLocaleString()} · Local Browser Workspace</div>
${
  sec.summary
    ? `<div class="grid">
  <div class="card"><div class="lbl">Videos</div><div class="val">${summary.totalJobs}</div></div>
  <div class="card"><div class="lbl">Stars Removed</div><div class="val">${summary.totalStars}</div></div>
  <div class="card"><div class="lbl">Frames Cleaned</div><div class="val">${summary.frames.toLocaleString()}</div></div>
  <div class="card"><div class="lbl">MP4 Output</div><div class="val">${formatBytes(summary.outputBytes)}</div></div>
</div>`
    : ''
}
${
  sec.starBreakdown
    ? `<h2>Watermark Breakdown</h2><p>Static corner stamps removed: <strong>${summary.stamps}</strong> · Moving drawn stars removed: <strong>${summary.drawn}</strong> · Avg render time: <strong>${summary.avgSec}s</strong></p>`
    : ''
}
${
  sec.presetUsage
    ? `<h2>Export Preset Distribution</h2><table><thead><tr><th>Preset</th><th>Videos</th></tr></thead><tbody>${summary.presets
        .map((p) => `<tr><td>${escapeHtml(p.label)}</td><td class="mono">${p.count}</td></tr>`)
        .join('')}</tbody></table>`
    : ''
}
${
  sec.jobLog
    ? `<h2>Processing Job Log</h2><table><thead><tr><th>File</th><th>Type</th><th>Spec</th><th>Stars</th><th>Output</th><th>Operator</th></tr></thead><tbody>${jobs
        .map(
          (j) =>
            `<tr><td>${escapeHtml(j.fileName)}</td><td>${j.mediaType === 'image' ? 'Image' : 'Video'}</td><td class="mono">${j.width}×${j.height}${j.mediaType === 'image' ? '' : ` · ${formatDuration(j.durationSec)}`}</td><td class="mono">${j.totalStarsRemoved} (${j.stampsRemoved}s/${j.drawnStarsRemoved}d)</td><td class="mono">${formatBytes(j.outputBytes)}${j.mediaType === 'image' ? ` · ${escapeHtml(j.codec.toUpperCase())}` : ` · ${formatBitrate(j.bitrateBps)}`}</td><td>${escapeHtml(j.operator)}</td></tr>`
        )
        .join('')}</tbody></table>`
    : ''
}
${
  sec.teamActivity
    ? `<h2>Team Activity</h2><table><thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Jobs</th></tr></thead><tbody>${team
        .map(
          (m) =>
            `<tr><td>${escapeHtml(m.name)}</td><td>${m.role}</td><td>${m.status}</td><td class="mono">${m.jobsProcessed}</td></tr>`
        )
        .join('')}</tbody></table>`
    : ''
}
</div></body></html>`;

    downloadBlob(
      new Blob([html], { type: 'text/html;charset=utf-8' }),
      `lumaclear-report-${new Date().toISOString().slice(0, 10)}.html`
    );
    markGenerated();
    onNotify('Exported standalone HTML report.', 'ok');
  };

  const handlePrintPdf = () => {
    markGenerated();
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Automated Reports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configure recurring report templates, preview live workspace metrics, and download CSV, JSON, HTML, or print-ready PDF exports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating((c) => !c)}
          className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Schedule
        </button>
      </div>

      {/* Create Schedule Form */}
      {creating && (
        <form
          onSubmit={handleCreateSchedule}
          className="no-print rounded-xl border border-[var(--accent-amber)]/50 bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col md:flex-row md:items-end gap-3"
        >
          <div className="flex-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Report Title
            </label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Client Delivery QA Report"
              required
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
            />
          </div>
          <div className="w-full md:w-44">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Cadence
            </label>
            <select
              value={newCadence}
              onChange={(e) => setNewCadence(e.target.value as ReportCadence)}
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="On Batch Complete">On Batch Complete</option>
            </select>
          </div>
          <div className="w-full md:w-32">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Format
            </label>
            <select
              value={newFormat}
              onChange={(e) => setNewFormat(e.target.value as ReportFormat)}
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
            >
              <option value="HTML">HTML</option>
              <option value="CSV">CSV</option>
              <option value="JSON">JSON</option>
              <option value="PDF">PDF</option>
            </select>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2 text-sm sm:text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition whitespace-nowrap"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm sm:text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Schedules + Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-6 items-start">
        {/* Schedules List */}
        <div className="no-print space-y-3">
          {reports.map((rep) => {
            const selected = rep.id === activeReport?.id;
            return (
              <div
                key={rep.id}
                onClick={() => setSelectedId(rep.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedId(rep.id);
                }}
                className={`rounded-xl border p-4 cursor-pointer transition ${
                  selected
                    ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {rep.title}
                    </h3>
                    <div className="mt-1 text-xs font-mono text-[var(--text-muted)]">
                      {rep.cadence} · {rep.format}
                    </div>
                  </div>
                  <label
                    className="relative inline-flex items-center cursor-pointer shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={rep.enabled}
                      onChange={(e) =>
                        onUpdateReport(rep.id, { enabled: e.target.checked })
                      }
                      aria-label={`Enable ${rep.title}`}
                      className="sr-only peer"
                    />
                    <div className="w-8 h-4.5 bg-[var(--bg-elevated)] rounded-full peer peer-checked:bg-[var(--accent-amber-fill)] transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-3.5 after:w-3.5 after:transition-transform peer-checked:after:translate-x-3.5" />
                  </label>
                </div>

                <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)]/60 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span>Last run: {formatRelativeDate(rep.lastGeneratedAt)}</span>
                  {reports.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteReport(rep.id);
                      }}
                      aria-label={`Delete ${rep.title}`}
                      className="inline-flex h-12 w-12 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-elevated)] transition shrink-0"
                    >
                      <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {activeReport && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-2 sm:space-y-3">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Included Sections
              </div>
              <div className="space-y-1 sm:space-y-2">
                {SECTION_LABELS.map((sec) => (
                  <label
                    key={sec.key}
                    className="min-h-[44px] sm:min-h-0 flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer hover:text-[var(--text-primary)]"
                  >
                    <input
                      type="checkbox"
                      checked={activeReport.sections[sec.key]}
                      onChange={() => toggleSection(sec.key)}
                      className="accent-[#F2C94C] h-4 w-4 shrink-0"
                    />
                    <span>{sec.label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Report Preview */}
        <div className="space-y-4 min-w-0">
          {/* Export Action Bar */}
          <div className="no-print flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] transition whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] transition whitespace-nowrap"
            >
              <FileJson className="h-3.5 w-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleExportHtml}
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] transition whitespace-nowrap"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Export HTML
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-3.5 py-2 text-sm sm:text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>

          {/* Printable Preview Sheet */}
          <div className="print-only-area rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-4 border-b border-[var(--border-hairline)]">
              <div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  {activeReport?.title || 'LumaClear Studio Report'}
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  LumaClear Studio · {activeReport?.cadence || 'Manual'} · Local workspace snapshot
                </p>
              </div>
              <div className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                {new Date().toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
            </div>

            {activeReport?.sections.summary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg bg-[var(--bg-canvas)] p-3.5 min-w-0">
                  <div className="text-[11px] text-[var(--text-muted)] truncate">Videos Processed</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                    {summary.totalJobs}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--bg-canvas)] p-3.5 min-w-0">
                  <div className="text-[11px] text-[var(--text-muted)] truncate">Stars Removed</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-[var(--accent-amber)] tabular-nums">
                    {summary.totalStars}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--bg-canvas)] p-3.5 min-w-0">
                  <div className="text-[11px] text-[var(--text-muted)] truncate">Frames Cleaned</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                    {summary.frames.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-lg bg-[var(--bg-canvas)] p-3.5 min-w-0">
                  <div className="text-[11px] text-[var(--text-muted)] truncate">MP4 Output</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatBytes(summary.outputBytes)}
                  </div>
                </div>
              </div>
            )}

            {activeReport?.sections.starBreakdown && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Star Removal Breakdown
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                  <div className="flex justify-between rounded-lg bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <span className="text-[var(--text-secondary)]">Static Stamps</span>
                    <span className="font-semibold text-[var(--text-primary)]">{summary.stamps}</span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <span className="text-[var(--text-secondary)]">Drawn Stars</span>
                    <span className="font-semibold text-[var(--text-primary)]">{summary.drawn}</span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <span className="text-[var(--text-secondary)]">Avg Render</span>
                    <span className="font-semibold text-[var(--text-primary)]">{summary.avgSec}s</span>
                  </div>
                </div>
              </div>
            )}

            {activeReport?.sections.presetUsage && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  MP4 Preset Distribution
                </h3>
                <div className="space-y-2">
                  {summary.presets.map((p) => {
                    const pct =
                      summary.totalJobs > 0
                        ? Math.round((p.count / summary.totalJobs) * 100)
                        : 0;
                    return (
                      <div key={p.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-[var(--text-secondary)]">{p.label}</span>
                          <span className="font-mono text-[var(--text-primary)] tabular-nums">
                            {p.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--accent-amber-fill)]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {summary.presets.length === 0 && (
                    <p className="text-xs text-[var(--text-muted)]">No exports yet.</p>
                  )}
                </div>
              </div>
            )}

            {activeReport?.sections.jobLog && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Processing Job Log
                </h3>
                {/* Mobile Card List (phones) */}
                <div className="md:hidden divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/40">
                  {jobs.slice(0, 12).map((j) => (
                    <div key={j.id} className="p-3 space-y-1 text-xs">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {j.fileName}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        {j.mediaType === 'image'
                          ? `Image · ${j.width}×${j.height} · ${(j.codec || 'png').toUpperCase()}`
                          : `Video · ${j.width}×${j.height} · ${formatDuration(j.durationSec)}`}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                        <span>{j.totalStarsRemoved} stars · {formatBytes(j.outputBytes)}</span>
                        <span className="font-sans text-[var(--text-muted)]">{j.operator}</span>
                      </div>
                    </div>
                  ))}
                  {jobs.length === 0 && (
                    <div className="py-4 px-3 text-center text-xs text-[var(--text-muted)]">
                      No processing jobs recorded yet.
                    </div>
                  )}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[600px] text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                        <th className="py-2 pr-3">File</th>
                        <th className="py-2 px-2">Spec</th>
                        <th className="py-2 px-2">Stars</th>
                        <th className="py-2 px-2">Output</th>
                        <th className="py-2 pl-2">Operator</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {jobs.slice(0, 12).map((j) => (
                        <tr key={j.id}>
                          <td className="py-2 pr-3 font-medium text-[var(--text-primary)] truncate max-w-[180px]">
                            {j.fileName}
                          </td>
                          <td className="py-2 px-2 font-mono text-[var(--text-muted)] tabular-nums">
                            {j.mediaType === 'image'
                              ? `Image · ${j.width}×${j.height}`
                              : `Video · ${j.width}×${j.height} · ${formatDuration(j.durationSec)}`}
                          </td>
                          <td className="py-2 px-2 font-mono text-[var(--text-primary)] tabular-nums">
                            {j.totalStarsRemoved} ({j.stampsRemoved}s/{j.drawnStarsRemoved}d)
                          </td>
                          <td className="py-2 px-2 font-mono text-[var(--text-secondary)] tabular-nums">
                            {j.mediaType === 'image'
                              ? `${formatBytes(j.outputBytes)} · ${(j.codec || 'png').toUpperCase()}`
                              : `${formatBytes(j.outputBytes)} · ${formatBitrate(j.bitrateBps)}`}
                          </td>
                          <td className="py-2 pl-2 text-[var(--text-secondary)]">{j.operator}</td>
                        </tr>
                      ))}
                      {jobs.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-4 text-center text-[var(--text-muted)]">
                            No processing jobs recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {jobs.length > 12 && (
                  <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                    <Download className="h-3 w-3" />
                    Preview shows the 12 newest jobs. Full history is included in exported CSV/JSON/HTML files.
                  </p>
                )}
              </div>
            )}

            {activeReport?.sections.teamActivity && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Team Activity
                </h3>
                {/* Mobile Card List (phones) */}
                <div className="md:hidden divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/40">
                  {team.map((m) => (
                    <div key={m.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">{m.name}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {m.role} · {m.status}
                        </div>
                      </div>
                      <div className="font-mono text-xs text-[var(--text-primary)] tabular-nums shrink-0">
                        {m.jobsProcessed} jobs
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                        <th className="py-2 pr-3">Member</th>
                        <th className="py-2 px-2">Role</th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 pl-2 text-right">Jobs Processed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {team.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{m.name}</td>
                          <td className="py-2 px-2 text-[var(--text-secondary)]">{m.role}</td>
                          <td className="py-2 px-2 text-[var(--text-secondary)]">{m.status}</td>
                          <td className="py-2 pl-2 text-right font-mono text-[var(--text-primary)] tabular-nums">
                            {m.jobsProcessed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
