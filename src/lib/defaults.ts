import {
  ExportPresetConfig,
  ExportPresetId,
  IntegrationConfig,
  ReportSchedule,
  StudioPreferences,
  TeamMember,
  TriggerEventId,
  VideoJobRecord,
} from '../types/studio';

export const EXPORT_PRESETS: Record<ExportPresetId, ExportPresetConfig> = {
  source: {
    id: 'source',
    label: 'Source Exact MP4',
    description: 'Matches original dimensions, frame rate, and source bitrate with audio passthrough.',
    bitrateMbps: 14,
    bitrateFactor: 1.0,
    codec: 'auto',
    keepAudio: true,
    fastStart: 'in-memory',
    targetMaxHeight: null,
  },
  high: {
    id: 'high',
    label: 'Master Quality MP4',
    description: 'Higher bitrate ceiling suited for color grading and further NLE editing.',
    bitrateMbps: 28,
    bitrateFactor: 1.45,
    codec: 'avc',
    keepAudio: true,
    fastStart: 'in-memory',
    targetMaxHeight: null,
  },
  compact: {
    id: 'compact',
    label: 'Social Compact MP4',
    description: 'Efficient file size balanced for fast web publishing and mobile playback.',
    bitrateMbps: 8,
    bitrateFactor: 0.6,
    codec: 'avc',
    keepAudio: true,
    fastStart: 'in-memory',
    targetMaxHeight: null,
  },
  custom: {
    id: 'custom',
    label: 'Custom MP4',
    description: 'Manual target bitrate, codec preference, audio handling, and container mode.',
    bitrateMbps: 16,
    bitrateFactor: 1.0,
    codec: 'avc',
    keepAudio: true,
    fastStart: 'in-memory',
    targetMaxHeight: null,
  },
};

export const TRIGGER_LABELS: Record<TriggerEventId, string> = {
  'job.completed': 'Video export completed',
  'batch.completed': 'Batch queue finished',
  'star.manual_tap': 'Manual star tap applied',
  'report.generated': 'Report generated',
};

export const IMAGE_FORMAT_OPTIONS: Array<{
  id: 'original' | 'png' | 'jpeg' | 'webp';
  label: string;
  description: string;
}> = [
  { id: 'original', label: 'Match Original', description: 'Exports using the source file format.' },
  { id: 'png', label: 'PNG Lossless', description: 'Bit-exact output with transparency kept.' },
  { id: 'jpeg', label: 'JPEG', description: 'Compact photo format for sharing.' },
  { id: 'webp', label: 'WebP', description: 'Modern web format with small size.' },
];

export const DEFAULT_PREFERENCES: StudioPreferences = {
  theme: 'dark',
  defaultPreset: 'source',
  customPreset: { ...EXPORT_PRESETS.custom },
  maxHeight: null,
  imageExportFormat: 'original',
  imageQuality: 92,
  pixelScrubLevel: 'off',
  autoReveal: true,
  workerThreads: Math.max(1, Math.min(6, (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4) - 1)),
  reduceMotion: false,
  activeOperator: 'Studio Owner',
};

const daysAgo = (d: number, hour = 11): string => {
  const dt = new Date();
  dt.setDate(dt.getDate() - d);
  dt.setHours(hour, 20, 0, 0);
  return dt.toISOString();
};

export const SAMPLE_JOBS: VideoJobRecord[] = [
  {
    id: 'sample-01',
    fileName: 'harbor_golden_hour_04.mp4',
    outputName: 'harbor_golden_hour_04-no-star.mp4',
    width: 1920,
    height: 1080,
    fps: 24,
    durationSec: 8.2,
    frameCount: 197,
    inputBytes: 18_420_000,
    outputBytes: 17_850_000,
    codec: 'avc',
    bitrateBps: 17_400_000,
    audioStatus: 'kept',
    presetId: 'source',
    stampsRemoved: 1,
    drawnStarsRemoved: 2,
    totalStarsRemoved: 3,
    processingMs: 14800,
    status: 'done',
    operator: 'Elena Vance',
    createdAt: daysAgo(0, 10),
    isSample: true,
  },
  {
    id: 'sample-02',
    fileName: 'studio_product_orbit.mov',
    outputName: 'studio_product_orbit-no-star.mp4',
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 6.5,
    frameCount: 195,
    inputBytes: 11_250_000,
    outputBytes: 9_640_000,
    codec: 'avc',
    bitrateBps: 11_860_000,
    audioStatus: 'kept',
    presetId: 'compact',
    stampsRemoved: 1,
    drawnStarsRemoved: 0,
    totalStarsRemoved: 1,
    processingMs: 8900,
    status: 'done',
    operator: 'Marcus Chen',
    createdAt: daysAgo(1, 16),
    isSample: true,
  },
  {
    id: 'sample-03',
    fileName: 'desert_rover_teaser.mp4',
    outputName: 'desert_rover_teaser-no-star.mp4',
    width: 1920,
    height: 1080,
    fps: 30,
    durationSec: 12.0,
    frameCount: 360,
    inputBytes: 34_800_000,
    outputBytes: 38_100_000,
    codec: 'hevc',
    bitrateBps: 25_400_000,
    audioStatus: 'kept',
    presetId: 'high',
    stampsRemoved: 2,
    drawnStarsRemoved: 1,
    totalStarsRemoved: 3,
    processingMs: 26400,
    status: 'done',
    operator: 'Elena Vance',
    createdAt: daysAgo(2, 14),
    isSample: true,
  },
  {
    id: 'sample-04',
    fileName: 'tokyo_rain_alley_v2.mp4',
    outputName: 'tokyo_rain_alley_v2-no-star.mp4',
    width: 1280,
    height: 720,
    fps: 24,
    durationSec: 5.4,
    frameCount: 130,
    inputBytes: 7_420_000,
    outputBytes: 7_190_000,
    codec: 'avc',
    bitrateBps: 10_650_000,
    audioStatus: 'none',
    presetId: 'source',
    stampsRemoved: 1,
    drawnStarsRemoved: 1,
    totalStarsRemoved: 2,
    processingMs: 7400,
    status: 'done',
    operator: 'Priya Nair',
    createdAt: daysAgo(3, 9),
    isSample: true,
  },
  {
    id: 'sample-05',
    fileName: 'arch_atrium_walkthrough.webm',
    outputName: 'arch_atrium_walkthrough-no-star.mp4',
    width: 1920,
    height: 1080,
    fps: 24,
    durationSec: 10.6,
    frameCount: 254,
    inputBytes: 21_900_000,
    outputBytes: 20_340_000,
    codec: 'avc',
    bitrateBps: 15_350_000,
    audioStatus: 'kept',
    presetId: 'source',
    stampsRemoved: 1,
    drawnStarsRemoved: 0,
    totalStarsRemoved: 1,
    processingMs: 18200,
    status: 'done',
    operator: 'Marcus Chen',
    createdAt: daysAgo(5, 13),
    isSample: true,
  },
  {
    id: 'sample-06',
    fileName: 'coffee_pour_slowmo.mp4',
    outputName: 'coffee_pour_slowmo-no-star.mp4',
    width: 1080,
    height: 1920,
    fps: 30,
    durationSec: 7.0,
    frameCount: 210,
    inputBytes: 16_150_000,
    outputBytes: 11_480_000,
    codec: 'avc',
    bitrateBps: 13_120_000,
    audioStatus: 'muted',
    presetId: 'compact',
    stampsRemoved: 1,
    drawnStarsRemoved: 2,
    totalStarsRemoved: 3,
    processingMs: 13500,
    status: 'done',
    operator: 'Elena Vance',
    createdAt: daysAgo(6, 17),
    isSample: true,
  },
  {
    id: 'sample-07',
    fileName: 'mountain_ridge_aerial.mp4',
    outputName: 'mountain_ridge_aerial-no-star.mp4',
    width: 1920,
    height: 1080,
    fps: 24,
    durationSec: 15.0,
    frameCount: 360,
    inputBytes: 42_500_000,
    outputBytes: 41_200_000,
    codec: 'avc',
    bitrateBps: 21_970_000,
    audioStatus: 'kept',
    presetId: 'source',
    stampsRemoved: 1,
    drawnStarsRemoved: 3,
    totalStarsRemoved: 4,
    processingMs: 31200,
    status: 'done',
    operator: 'Daniel Brooks',
    createdAt: daysAgo(11, 15),
    isSample: true,
  },
  {
    id: 'sample-08',
    fileName: 'nordic_cabin_dusk.mp4',
    outputName: 'nordic_cabin_dusk-no-star.mp4',
    width: 1280,
    height: 720,
    fps: 24,
    durationSec: 9.0,
    frameCount: 216,
    inputBytes: 13_800_000,
    outputBytes: 13_150_000,
    codec: 'avc',
    bitrateBps: 11_680_000,
    audioStatus: 'kept',
    presetId: 'source',
    stampsRemoved: 1,
    drawnStarsRemoved: 0,
    totalStarsRemoved: 1,
    processingMs: 11100,
    status: 'done',
    operator: 'Priya Nair',
    createdAt: daysAgo(16, 10),
    isSample: true,
  },
];

export const CLEAN_TEAM: TeamMember[] = [
  {
    id: 'mem-owner',
    name: 'Studio Owner',
    email: 'owner@lumaclear.local',
    role: 'Owner',
    status: 'Active',
    defaultPreset: 'source',
    jobsProcessed: 0,
    lastActive: new Date().toISOString(),
  },
];

export const DEFAULT_TEAM: TeamMember[] = [
  {
    id: 'mem-1',
    name: 'Elena Vance',
    email: 'elena.vance@lumaclear.local',
    role: 'Owner',
    status: 'Active',
    defaultPreset: 'source',
    jobsProcessed: 42,
    lastActive: daysAgo(0, 10),
  },
  {
    id: 'mem-2',
    name: 'Marcus Chen',
    email: 'marcus.chen@lumaclear.local',
    role: 'Editor',
    status: 'Active',
    defaultPreset: 'high',
    jobsProcessed: 29,
    lastActive: daysAgo(1, 16),
  },
  {
    id: 'mem-3',
    name: 'Priya Nair',
    email: 'priya.nair@lumaclear.local',
    role: 'Editor',
    status: 'Active',
    defaultPreset: 'compact',
    jobsProcessed: 18,
    lastActive: daysAgo(3, 9),
  },
  {
    id: 'mem-4',
    name: 'Daniel Brooks',
    email: 'daniel.brooks@lumaclear.local',
    role: 'Reviewer',
    status: 'Invited',
    defaultPreset: 'source',
    jobsProcessed: 7,
    lastActive: daysAgo(11, 15),
  },
];

export const DEFAULT_INTEGRATIONS: IntegrationConfig[] = [
  {
    id: 'slack',
    name: 'Slack',
    category: 'Messaging',
    description: 'Format export summaries and missed-star alerts as Slack Block Kit webhook payloads.',
    connected: true,
    destination: '#post-production-qc',
    events: ['job.completed', 'batch.completed'],
    lastTestedAt: daysAgo(0, 9),
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'Messaging',
    description: 'Generate rich embed notifications for editing channels after batch exports finish.',
    connected: false,
    destination: '#video-exports',
    events: ['batch.completed'],
    lastTestedAt: null,
  },
  {
    id: 'frameio',
    name: 'Frame.io',
    category: 'Review',
    description: 'Prepare version metadata and frame-accurate watermark removal logs for review stacks.',
    connected: true,
    destination: 'Campaign Q4 / Masters',
    events: ['job.completed', 'star.manual_tap'],
    lastTestedAt: daysAgo(2, 11),
  },
  {
    id: 'gdrive',
    name: 'Google Drive',
    category: 'Cloud Storage',
    description: 'Structured export manifest preview ready for folder automation workflows.',
    connected: false,
    destination: '/Studio Exports/Clean MP4',
    events: ['job.completed', 'report.generated'],
    lastTestedAt: null,
  },
  {
    id: 'dropbox',
    name: 'Dropbox',
    category: 'Cloud Storage',
    description: 'Generate Dropbox delivery index files alongside clean MP4 batches.',
    connected: false,
    destination: '/LumaClear/Approved',
    events: ['batch.completed'],
    lastTestedAt: null,
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'Automation',
    description: 'Map job metrics into database row payloads for editorial production trackers.',
    connected: false,
    destination: 'Asset Delivery Log',
    events: ['job.completed', 'report.generated'],
    lastTestedAt: null,
  },
  {
    id: 'zapier',
    name: 'Zapier',
    category: 'Automation',
    description: 'Standardized webhook event schema compatible with multi-step Zap triggers.',
    connected: false,
    destination: 'hooks.zapier.com/local-preview',
    events: ['job.completed', 'batch.completed', 'report.generated'],
    lastTestedAt: null,
  },
  {
    id: 'webhook',
    name: 'Custom Webhook',
    category: 'Automation',
    description: 'Build and preview raw JSON webhook payloads with all video metrics and star counts.',
    connected: true,
    destination: 'https://internal.studio.local/events/lumaclear',
    events: ['job.completed', 'batch.completed', 'star.manual_tap', 'report.generated'],
    lastTestedAt: daysAgo(1, 12),
  },
];

export const DEFAULT_REPORTS: ReportSchedule[] = [
  {
    id: 'rep-1',
    title: 'Weekly Production Summary',
    cadence: 'Weekly',
    format: 'HTML',
    enabled: true,
    sections: {
      summary: true,
      starBreakdown: true,
      presetUsage: true,
      jobLog: true,
      teamActivity: true,
    },
    lastGeneratedAt: daysAgo(1, 8),
  },
  {
    id: 'rep-2',
    title: 'Batch Export Audit CSV',
    cadence: 'On Batch Complete',
    format: 'CSV',
    enabled: true,
    sections: {
      summary: true,
      starBreakdown: true,
      presetUsage: true,
      jobLog: true,
      teamActivity: false,
    },
    lastGeneratedAt: daysAgo(0, 10),
  },
  {
    id: 'rep-3',
    title: 'Monthly Telemetry Archive',
    cadence: 'Monthly',
    format: 'JSON',
    enabled: false,
    sections: {
      summary: true,
      starBreakdown: true,
      presetUsage: true,
      jobLog: true,
      teamActivity: true,
    },
    lastGeneratedAt: null,
  },
];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export function formatBitrate(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '0 Mbps';
  return `${(bps / 1_000_000).toFixed(1)} Mbps`;
}

export function formatRelativeDate(iso: string | null): string {
  if (!iso) return 'Never';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  const diffMs = Date.now() - dt.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'U';
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
