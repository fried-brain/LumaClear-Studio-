export type NavView =
  | 'studio'
  | 'dashboard'
  | 'team'
  | 'integrations'
  | 'reports'
  | 'settings';

export type ExportPresetId = 'source' | 'high' | 'compact' | 'custom';
export type VideoCodecPref = 'auto' | 'avc' | 'hevc' | 'vp9' | 'av1';
export type FastStartMode = 'in-memory' | 'reserve';

export interface ExportPresetConfig {
  id: ExportPresetId;
  label: string;
  description: string;
  bitrateMbps: number; // used when id === 'custom'
  bitrateFactor: number; // multiplier applied against source formula
  codec: VideoCodecPref;
  keepAudio: boolean;
  fastStart: FastStartMode;
  targetMaxHeight: number | null; // null keeps source height
}

export type JobStatus =
  | 'queued'
  | 'analyzing'
  | 'tracking'
  | 'repairing'
  | 'encoding'
  | 'done'
  | 'needs_tap'
  | 'error';

export type AudioStatus = 'kept' | 'lost' | 'muted' | 'none';

export type MediaType = 'video' | 'image';
export type ImageExportFormat = 'original' | 'png' | 'jpeg' | 'webp';

export interface ImageTapEntry {
  id: string;
  cx: number;
  cy: number;
}

export interface VideoJobRecord {
  id: string;
  mediaType?: MediaType; // defaults to 'video' for older stored records
  fileName: string;
  outputName: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  frameCount: number;
  inputBytes: number;
  outputBytes: number;
  codec: string;
  bitrateBps: number;
  audioStatus: AudioStatus;
  presetId: ExportPresetId;
  imageFormat?: ImageExportFormat;
  manualTaps?: number;
  stampsRemoved: number;
  drawnStarsRemoved: number;
  totalStarsRemoved: number;
  processingMs: number;
  status: JobStatus;
  errorMessage?: string;
  operator: string;
  createdAt: string; // ISO
  isSample?: boolean;
}

export type MemberRole = 'Owner' | 'Editor' | 'Reviewer';
export type MemberStatus = 'Active' | 'Invited';

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  status: MemberStatus;
  defaultPreset: ExportPresetId;
  jobsProcessed: number;
  lastActive: string; // ISO
}

export type IntegrationCategory =
  | 'Messaging'
  | 'Cloud Storage'
  | 'Review'
  | 'Automation';

export type TriggerEventId =
  | 'job.completed'
  | 'batch.completed'
  | 'star.manual_tap'
  | 'report.generated';

export interface IntegrationConfig {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  connected: boolean;
  destination: string;
  events: TriggerEventId[];
  lastTestedAt: string | null;
}

export type ReportCadence =
  | 'Daily'
  | 'Weekly'
  | 'Monthly'
  | 'On Batch Complete';
export type ReportFormat = 'CSV' | 'JSON' | 'HTML' | 'PDF';

export interface ReportSectionFlags {
  summary: boolean;
  starBreakdown: boolean;
  presetUsage: boolean;
  jobLog: boolean;
  teamActivity: boolean;
}

export interface ReportSchedule {
  id: string;
  title: string;
  cadence: ReportCadence;
  format: ReportFormat;
  enabled: boolean;
  sections: ReportSectionFlags;
  lastGeneratedAt: string | null;
}

export interface StudioPreferences {
  theme: 'dark' | 'light';
  defaultPreset: ExportPresetId;
  customPreset: ExportPresetConfig;
  maxHeight: number | null;
  imageExportFormat: ImageExportFormat;
  imageQuality: number; // 60-100 for JPEG/WebP
  autoReveal: boolean;
  workerThreads: number;
  reduceMotion: boolean;
  activeOperator: string;
}

export interface StarViewSpot {
  x: number;
  y: number;
  size: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  tone: 'ok' | 'warn' | 'err' | 'info';
}
