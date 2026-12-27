import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VideoJobRecord } from '../types/studio';
import {
  EXPORT_PRESETS,
  formatBitrate,
  formatBytes,
  formatDuration,
  formatRelativeDate,
} from '../lib/defaults';

interface DashboardViewProps {
  jobs: VideoJobRecord[];
  theme: 'dark' | 'light';
  onDeleteJob: (id: string) => void;
  onClearHistory: () => void;
  onLoadSamples: () => void;
  onOpenStudio: () => void;
}

type DateRange = '7d' | '30d' | '90d' | 'all';
type StarFilter = 'all' | 'stamp' | 'drawn';
type SortKey =
  | 'createdAt'
  | 'fileName'
  | 'totalStarsRemoved'
  | 'frameCount'
  | 'processingMs'
  | 'outputBytes';

const RANGE_MS: Record<DateRange, number | null> = {
  '7d': 7 * 86400_000,
  '30d': 30 * 86400_000,
  '90d': 90 * 86400_000,
  all: null,
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  jobs,
  theme,
  onDeleteJob,
  onClearHistory,
  onLoadSamples,
  onOpenStudio,
}) => {
  const [range, setRange] = useState<DateRange>('30d');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'video' | 'image'>('all');
  const [starFilter, setStarFilter] = useState<StarFilter>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const isDark = theme === 'dark';
  const chartColors = useMemo(
    () => ({
      grid: isDark ? '#252D3F' : '#E2E8F0',
      axis: isDark ? '#64748B' : '#64748B',
      tooltipBg: isDark ? '#1A2030' : '#FFFFFF',
      tooltipBorder: isDark ? '#252D3F' : '#CBD5E1',
      tooltipText: isDark ? '#F1F5F9' : '#0F172A',
      amber: isDark ? '#F2C94C' : '#B45309',
      amberFill: isDark ? '#F2C94C' : '#D97706',
      blue: isDark ? '#60A5FA' : '#2563EB',
      emerald: isDark ? '#34D399' : '#059669',
      slate: isDark ? '#94A3B8' : '#475569',
    }),
    [isDark]
  );

  const filteredJobs = useMemo(() => {
    const now = Date.now();
    const maxAge = RANGE_MS[range];
    const q = query.trim().toLowerCase();

    return jobs.filter((job) => {
      const mType = job.mediaType || 'video';
      if (mediaFilter !== 'all' && mType !== mediaFilter) return false;
      if (maxAge !== null) {
        const ts = new Date(job.createdAt).getTime();
        if (!Number.isNaN(ts) && now - ts > maxAge) return false;
      }
      if (starFilter === 'stamp' && job.stampsRemoved <= 0) return false;
      if (starFilter === 'drawn' && job.drawnStarsRemoved <= 0) return false;
      if (q) {
        const hay = `${job.fileName} ${job.operator} ${job.presetId} ${job.codec} ${mType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [jobs, range, mediaFilter, starFilter, query]);

  const sortedJobs = useMemo(() => {
    const list = [...filteredJobs];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'createdAt') {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else if (sortKey === 'fileName') {
        cmp = a.fileName.localeCompare(b.fileName);
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filteredJobs, sortKey, sortDir]);

  const kpis = useMemo(() => {
    const done = filteredJobs.filter((j) => j.status === 'done');
    const stamps = filteredJobs.reduce((s, j) => s + j.stampsRemoved, 0);
    const drawn = filteredJobs.reduce((s, j) => s + j.drawnStarsRemoved, 0);
    const totalStars = stamps + drawn;
    const frames = filteredJobs.reduce((s, j) => s + j.frameCount, 0);
    const outputBytes = filteredJobs.reduce((s, j) => s + j.outputBytes, 0);
    const avgMs =
      done.length > 0
        ? done.reduce((s, j) => s + j.processingMs, 0) / done.length
        : 0;
    const audioKept = done.filter((j) => j.audioStatus === 'kept').length;
    const audioTotal = done.filter(
      (j) => j.audioStatus === 'kept' || j.audioStatus === 'lost'
    ).length;

    return {
      videos: filteredJobs.length,
      doneCount: done.length,
      stamps,
      drawn,
      totalStars,
      frames,
      outputBytes,
      avgSec: (avgMs / 1000).toFixed(1),
      audioPct: audioTotal > 0 ? Math.round((audioKept / audioTotal) * 100) : 100,
    };
  }, [filteredJobs]);

  const timelineData = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; stars: number; clips: number; frames: number }
    >();
    const sorted = [...filteredJobs].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    sorted.forEach((job) => {
      const d = new Date(job.createdAt);
      if (Number.isNaN(d.getTime())) return;
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const prev = map.get(key) || { key, label, stars: 0, clips: 0, frames: 0 };
      prev.stars += job.totalStarsRemoved;
      prev.clips += 1;
      prev.frames += job.frameCount;
      map.set(key, prev);
    });
    return Array.from(map.values());
  }, [filteredJobs]);

  const starBreakdownData = useMemo(
    () =>
      [
        { name: 'Static Stamps', value: kpis.stamps, color: chartColors.amberFill },
        { name: 'Drawn Stars', value: kpis.drawn, color: chartColors.blue },
      ].filter((d) => d.value > 0),
    [kpis.stamps, kpis.drawn, chartColors]
  );

  const presetData = useMemo(() => {
    const counts: Record<string, { label: string; count: number; mb: number }> = {
      source: { label: 'Source Exact', count: 0, mb: 0 },
      high: { label: 'Master Quality', count: 0, mb: 0 },
      compact: { label: 'Social Compact', count: 0, mb: 0 },
      custom: { label: 'Custom MP4', count: 0, mb: 0 },
    };
    filteredJobs.forEach((job) => {
      const bucket = counts[job.presetId] || counts.source;
      bucket.count += 1;
      bucket.mb += job.outputBytes / 1_000_000;
    });
    return Object.values(counts).map((d) => ({
      ...d,
      mb: Number(d.mb.toFixed(1)),
    }));
  }, [filteredJobs]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
    );
  };

  const hasSampleRows = jobs.some((j) => j.isSample);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Analytics Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Live local metrics across processed MP4 exports, watermark removals, and render times.
          </p>
        </div>

        {jobs.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div
            className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
            role="tablist"
            aria-label="Media type filter"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'video', label: 'Videos' },
                { id: 'image', label: 'Images' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={mediaFilter === opt.id}
                onClick={() => setMediaFilter(opt.id)}
                className={`min-h-[48px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 flex items-center justify-center ${
                  mediaFilter === opt.id
                    ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
            role="tablist"
            aria-label="Date range"
          >
            {(
              [
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={range === opt.id}
                onClick={() => setRange(opt.id)}
                className={`min-h-[48px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 flex items-center justify-center ${
                  range === opt.id
                    ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
            role="tablist"
            aria-label="Star type filter"
          >
            {(
              [
                { id: 'all', label: 'All Stars' },
                { id: 'stamp', label: 'Stamp' },
                { id: 'drawn', label: 'Drawn' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={starFilter === opt.id}
                onClick={() => setStarFilter(opt.id)}
                className={`min-h-[48px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 flex items-center justify-center ${
                  starFilter === opt.id
                    ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-6 py-12 sm:py-16 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              No processing analytics yet
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Clean your first video in the Studio to start tracking star removals, MP4 output sizes, codecs, and render times locally in your browser.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onOpenStudio}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition"
              >
                Open Studio
              </button>
              <button
                type="button"
                onClick={onLoadSamples}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition"
              >
                <RotateCcw className="h-4 w-4" />
                Load Sample Data
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
      {/* KPI Strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Videos Processed</div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tabular-nums">
            {kpis.videos}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)] font-mono tabular-nums break-words">
            {kpis.doneCount} completed · {kpis.audioPct}% audio kept
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Stars Removed</div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-[var(--accent-amber)] tabular-nums">
            {kpis.totalStars}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)] font-mono tabular-nums break-words">
            {kpis.stamps} stamps · {kpis.drawn} drawn
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Total Frames Cleaned</div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tabular-nums">
            {kpis.frames.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)] font-mono tabular-nums break-words">
            Full-resolution YUV420 repair
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 min-w-0">
          <div className="text-xs text-[var(--text-muted)] truncate">Avg Render Time</div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tabular-nums">
            {kpis.avgSec}s
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)] font-mono tabular-nums break-words">
            {formatBytes(kpis.outputBytes)} total MP4 output
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6">
        {/* Timeline Area Chart */}
        <div className="xl:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Removal Activity Over Time
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Stars removed and videos completed per day
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)] shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: chartColors.amberFill }}
                />
                Stars
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: chartColors.blue }}
                />
                Videos
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            {timelineData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="lumaAmberGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartColors.amberFill} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={chartColors.amberFill} stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="lumaBlueGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartColors.blue} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={chartColors.blue} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: chartColors.axis, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: chartColors.axis, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                      color: chartColors.tooltipText,
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="stars"
                    name="Stars Removed"
                    stroke={chartColors.amberFill}
                    strokeWidth={2}
                    fill="url(#lumaAmberGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="clips"
                    name="Videos"
                    stroke={chartColors.blue}
                    strokeWidth={2}
                    fill="url(#lumaBlueGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
                No activity in this range.
              </div>
            )}
          </div>
        </div>

        {/* Star Type Donut */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Watermark Breakdown
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 mb-3">
            Static corner stamps vs. moving drawn stars
          </p>
          <div className="h-[190px] w-full">
            {starBreakdownData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={starBreakdownData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={54}
                    outerRadius={80}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {starBreakdownData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: chartColors.tooltipBg,
                      borderColor: chartColors.tooltipBorder,
                      color: chartColors.tooltipText,
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
                No stars recorded.
              </div>
            )}
          </div>
          <div className="mt-auto pt-3 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: chartColors.amberFill }}
                />
                Static Corner Stamps
              </span>
              <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {kpis.stamps} (
                {kpis.totalStars > 0 ? Math.round((kpis.stamps / kpis.totalStars) * 100) : 0}%)
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                <span
                  className="h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: chartColors.blue }}
                />
                Drawn / Moving Stars
              </span>
              <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {kpis.drawn} (
                {kpis.totalStars > 0 ? Math.round((kpis.drawn / kpis.totalStars) * 100) : 0}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Preset Distribution Chart */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              MP4 Export Preset Usage
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Completed exports grouped by selected encoding preset
            </p>
          </div>
          {hasSampleRows && (
            <span className="text-xs text-[var(--text-muted)]">
              Includes resettable sample history
            </span>
          )}
        </div>
        <div className="h-[200px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={presetData} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: chartColors.axis, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: chartColors.axis, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: chartColors.tooltipBg,
                  borderColor: chartColors.tooltipBorder,
                  color: chartColors.tooltipText,
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Bar
                dataKey="count"
                name="Videos Exported"
                fill={chartColors.amberFill}
                radius={[6, 6, 0, 0]}
                maxBarSize={56}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent Jobs Data Grid */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Recent Processing History
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono tabular-nums">
              {sortedJobs.length} {sortedJobs.length === 1 ? 'record' : 'records'} shown
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 sm:flex-initial sm:w-60">
              <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search file, operator, codec"
                aria-label="Search processing history"
                className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-amber)]"
              />
            </div>
            {jobs.length === 0 ? (
              <button
                type="button"
                onClick={onLoadSamples}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Load Samples
              </button>
            ) : (
              <button
                type="button"
                onClick={onClearHistory}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-err)] hover:border-[var(--status-err)] transition whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear History
              </button>
            )}
          </div>
        </div>

        {sortedJobs.length > 0 ? (
          <>
            {/* Mobile Card List (phones) */}
            <div className="md:hidden divide-y divide-[var(--border-hairline)]">
              {sortedJobs.map((job) => (
                <div key={job.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {job.fileName}
                      </div>
                      <div className="text-xs font-mono text-[var(--text-muted)] tabular-nums mt-0.5">
                        {job.mediaType === 'image'
                          ? `Image · ${job.width}×${job.height} · ${(job.codec || 'png').toUpperCase()}`
                          : `Video · ${job.width}×${job.height} · ${formatDuration(job.durationSec)}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteJob(job.id)}
                      aria-label={`Delete ${job.fileName}`}
                      className="inline-flex h-12 w-12 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-elevated)] transition shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                    <div>
                      <div className="font-sans text-[11px] text-[var(--text-muted)]">Stars</div>
                      <div className="text-[var(--text-primary)] font-semibold">
                        {job.totalStarsRemoved}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-[var(--text-muted)]">Output</div>
                      <div className="text-[var(--text-secondary)]">
                        {formatBytes(job.outputBytes)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-[var(--text-muted)]">Time</div>
                      <div className="text-[var(--text-secondary)]">
                        {(job.processingMs / 1000).toFixed(1)}s
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
                    <span className="inline-flex items-center gap-1.5">
                      {job.status === 'done' ? (
                        <span className="inline-flex items-center gap-1 text-[var(--status-ok)] font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Done
                        </span>
                      ) : job.status === 'error' ? (
                        <span className="inline-flex items-center gap-1 text-[var(--status-err)] font-medium">
                          <AlertCircle className="h-3.5 w-3.5" />
                          Error
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--status-warn)] font-medium">
                          <Clock className="h-3.5 w-3.5" />
                          {job.status}
                        </span>
                      )}
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-secondary)]">{job.operator}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {formatRelativeDate(job.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Tablet & Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[820px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                    <th className="py-3 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('fileName')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Media &amp; Format {renderSortIcon('fileName')}
                      </button>
                    </th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('totalStarsRemoved')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Stars {renderSortIcon('totalStarsRemoved')}
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('frameCount')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Frames {renderSortIcon('frameCount')}
                      </button>
                    </th>
                    <th className="py-3 px-3">Audio</th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('outputBytes')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Output {renderSortIcon('outputBytes')}
                      </button>
                    </th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('processingMs')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Time {renderSortIcon('processingMs')}
                      </button>
                    </th>
                    <th className="py-3 px-3">Operator</th>
                    <th className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => toggleSort('createdAt')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        Date {renderSortIcon('createdAt')}
                      </button>
                    </th>
                    <th className="py-3 pl-2 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
                  {sortedJobs.map((job) => (
                    <tr
                      key={job.id}
                      className="hover:bg-[var(--bg-elevated)]/60 transition-colors"
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-medium text-[var(--text-primary)] truncate max-w-[230px]">
                          {job.fileName}
                        </div>
                        <div className="text-xs font-mono text-[var(--text-muted)] tabular-nums mt-0.5">
                          {job.mediaType === 'image' ? (
                            <>
                              Image · {job.width}×{job.height} ·{' '}
                              {(job.codec || 'png').toUpperCase()}
                            </>
                          ) : (
                            <>
                              Video · {job.width}×{job.height} · {Math.round(job.fps)}fps ·{' '}
                              {formatDuration(job.durationSec)} ·{' '}
                              {EXPORT_PRESETS[job.presetId]?.label.replace(' MP4', '') || job.presetId}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {job.status === 'done' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-ok)]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Done
                          </span>
                        ) : job.status === 'error' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-err)]">
                            <AlertCircle className="h-3.5 w-3.5" />
                            Error
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-warn)]">
                            <Clock className="h-3.5 w-3.5" />
                            {job.status}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                        <span className="text-[var(--text-primary)] font-semibold">
                          {job.totalStarsRemoved}
                        </span>
                        <span className="text-xs text-[var(--text-muted)] ml-1.5">
                          {job.stampsRemoved}s/{job.drawnStarsRemoved}d
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {job.frameCount.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {job.audioStatus === 'kept' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--status-ok)]">
                            <Volume2 className="h-3.5 w-3.5" />
                            Kept
                          </span>
                        ) : job.audioStatus === 'lost' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--status-warn)]">
                            <VolumeX className="h-3.5 w-3.5" />
                            Dropped
                          </span>
                        ) : job.audioStatus === 'muted' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                            <VolumeX className="h-3.5 w-3.5" />
                            Muted
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">None</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono text-xs text-[var(--text-primary)] tabular-nums">
                          {formatBytes(job.outputBytes)}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums uppercase">
                          {job.mediaType === 'image'
                            ? job.codec
                            : `${job.codec} · ${formatBitrate(job.bitrateBps)}`}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {(job.processingMs / 1000).toFixed(1)}s
                      </td>
                      <td className="py-3 px-3 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {job.operator}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {formatRelativeDate(job.createdAt)}
                      </td>
                      <td className="py-3 pl-2 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteJob(job.id)}
                          aria-label={`Delete ${job.fileName}`}
                          className="inline-flex items-center justify-center rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-canvas)] transition"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
            <div className="py-12 px-6 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No jobs match your current filters
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Adjust the date range, star filter, or search term — or process a new clip in the Studio.
              </p>
              <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition"
                >
                  Open Studio
                </button>
                {jobs.length === 0 && (
                  <button
                    type="button"
                    onClick={onLoadSamples}
                    className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition"
                  >
                    Load Sample History
                  </button>
                )}
              </div>
            </div>
          )}
      </div>
        </>
      )}
    </div>
  );
};
