import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  FileText,
  Film,
  Hash,
  MessageSquare,
  Play,
  Sliders,
  Webhook,
  Workflow,
  X,
} from 'lucide-react';
import {
  IntegrationCategory,
  IntegrationConfig,
  TriggerEventId,
  VideoJobRecord,
} from '../types/studio';
import {
  downloadBlob,
  EXPORT_PRESETS,
  formatBitrate,
  formatBytes,
  formatRelativeDate,
  TRIGGER_LABELS,
} from '../lib/defaults';

interface IntegrationsViewProps {
  integrations: IntegrationConfig[];
  latestJob: VideoJobRecord | null;
  onUpdateIntegration: (id: string, patch: Partial<IntegrationConfig>) => void;
  onNotify: (title: string, tone?: 'ok' | 'info' | 'warn') => void;
}

const ALL_EVENTS: TriggerEventId[] = [
  'job.completed',
  'batch.completed',
  'star.manual_tap',
  'report.generated',
];

function getToolIcon(id: string) {
  switch (id) {
    case 'slack':
      return Hash;
    case 'discord':
      return MessageSquare;
    case 'frameio':
      return Film;
    case 'gdrive':
    case 'dropbox':
      return Cloud;
    case 'notion':
      return FileText;
    case 'zapier':
      return Workflow;
    default:
      return Webhook;
  }
}

function buildPayload(item: IntegrationConfig, job: VideoJobRecord | null): string {
  const sample = job || {
    id: 'preview-job',
    fileName: 'studio_clip_master.mp4',
    outputName: 'studio_clip_master-no-star.mp4',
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
    presetId: 'source' as const,
    stampsRemoved: 1,
    drawnStarsRemoved: 2,
    totalStarsRemoved: 3,
    processingMs: 14800,
    status: 'done' as const,
    operator: 'Elena Vance',
    createdAt: new Date().toISOString(),
  };

  const primaryEvent = item.events[0] || 'job.completed';
  const presetLabel = EXPORT_PRESETS[sample.presetId]?.label || sample.presetId;

  if (item.id === 'slack') {
    return JSON.stringify(
      {
        channel: item.destination,
        username: 'LumaClear Studio',
        blocks: [
          {
            type: 'header',
            text: { type: 'plain_text', text: `Export Complete: ${sample.outputName}` },
          },
          {
            type: 'section',
            fields: [
              { type: 'mrkdwn', text: `*Stars Removed:*\n${sample.totalStarsRemoved} (${sample.stampsRemoved} stamp, ${sample.drawnStarsRemoved} drawn)` },
              { type: 'mrkdwn', text: `*Preset:*\n${presetLabel}` },
              { type: 'mrkdwn', text: `*Spec:*\n${sample.width}x${sample.height} · ${sample.fps}fps · ${sample.codec.toUpperCase()}` },
              { type: 'mrkdwn', text: `*Output Size:*\n${formatBytes(sample.outputBytes)} (${formatBitrate(sample.bitrateBps)})` },
            ],
          },
          {
            type: 'context',
            elements: [
              { type: 'mrkdwn', text: `Operator: ${sample.operator} · Event: \`${primaryEvent}\` · Local preview only` },
            ],
          },
        ],
      },
      null,
      2
    );
  }

  if (item.id === 'discord') {
    return JSON.stringify(
      {
        username: 'LumaClear Studio',
        embeds: [
          {
            title: sample.outputName,
            description: `Event \`${primaryEvent}\` for channel **${item.destination}**`,
            color: 15911244,
            fields: [
              { name: 'Stars Removed', value: `${sample.totalStarsRemoved} total`, inline: true },
              { name: 'Resolution', value: `${sample.width}×${sample.height}`, inline: true },
              { name: 'Output File', value: `${formatBytes(sample.outputBytes)}`, inline: true },
              { name: 'Audio', value: sample.audioStatus, inline: true },
              { name: 'Preset', value: presetLabel, inline: true },
              { name: 'Operator', value: sample.operator, inline: true },
            ],
            timestamp: sample.createdAt,
          },
        ],
      },
      null,
      2
    );
  }

  return JSON.stringify(
    {
      source: 'lumaclear-studio',
      mode: 'local-preview',
      integration: item.id,
      destination: item.destination,
      event: primaryEvent,
      subscribedEvents: item.events,
      timestamp: new Date().toISOString(),
      payload: {
        jobId: sample.id,
        mediaType: sample.mediaType || 'video',
        inputFile: sample.fileName,
        outputFile: sample.outputName,
        dimensions: { width: sample.width, height: sample.height, fps: sample.fps },
        framesCleaned: sample.frameCount,
        starsRemoved: {
          total: sample.totalStarsRemoved,
          staticStamps: sample.stampsRemoved,
          drawnStars: sample.drawnStarsRemoved,
        },
        export: {
          container: sample.mediaType === 'image' ? sample.codec : 'mp4',
          preset: sample.mediaType === 'image' ? sample.imageFormat || 'original' : sample.presetId,
          codec: sample.codec,
          bitrateBps: sample.bitrateBps,
          outputBytes: sample.outputBytes,
          audioStatus: sample.audioStatus,
        },
        processingMs: sample.processingMs,
        operator: sample.operator,
      },
    },
    null,
    2
  );
}

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  integrations,
  latestJob,
  onUpdateIntegration,
  onNotify,
}) => {
  const [category, setCategory] = useState<'All' | IntegrationCategory>('All');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!activeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeId]);

  const filtered = useMemo(
    () =>
      category === 'All'
        ? integrations
        : integrations.filter((i) => i.category === category),
    [integrations, category]
  );

  const activeItem = integrations.find((i) => i.id === activeId) || null;
  const connectedCount = integrations.filter((i) => i.connected).length;

  const payloadPreview = useMemo(
    () => (activeItem ? buildPayload(activeItem, latestJob) : ''),
    [activeItem, latestJob]
  );

  const toggleEvent = (item: IntegrationConfig, ev: TriggerEventId) => {
    const exists = item.events.includes(ev);
    const next = exists
      ? item.events.filter((e) => e !== ev)
      : [...item.events, ev];
    onUpdateIntegration(item.id, { events: next });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(payloadPreview);
      setCopied(true);
      onNotify('Payload JSON copied to clipboard.', 'ok');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Could not copy automatically. Select and copy the JSON text.', 'warn');
    }
  };

  const handleDownloadJson = () => {
    if (!activeItem) return;
    downloadBlob(
      new Blob([payloadPreview], { type: 'application/json' }),
      `lumaclear-${activeItem.id}-payload.json`
    );
    onNotify(`Downloaded ${activeItem.name} payload preview.`, 'ok');
  };

  const handleTestPreview = () => {
    if (!activeItem) return;
    onUpdateIntegration(activeItem.id, {
      lastTestedAt: new Date().toISOString(),
      connected: true,
    });
    onNotify(`Generated local payload preview for ${activeItem.name}.`, 'info');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Integrations & Payloads
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configure destinations and event triggers, then inspect or export ready-to-use JSON payloads locally. No external requests are sent.
          </p>
        </div>
        <div className="text-xs font-mono text-[var(--text-muted)] shrink-0 tabular-nums">
          {connectedCount} of {integrations.length} enabled · Local preview mode
        </div>
      </div>

      {/* Category Filter */}
      <div
        className="flex overflow-x-auto no-scrollbar max-w-full sm:inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
        role="tablist"
        aria-label="Integration category"
      >
        {(
          ['All', 'Messaging', 'Cloud Storage', 'Review', 'Automation'] as const
        ).map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            onClick={() => setCategory(cat)}
            className={`min-h-[48px] sm:min-h-0 px-3.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 flex items-center justify-center ${
              category === cat
                ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grid of Tools */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((item) => {
          const Icon = getToolIcon(item.id);
          return (
            <div
              key={item.id}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${
                        item.connected
                          ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.name}
                      </h3>
                      <div className="text-xs text-[var(--text-muted)]">
                        {item.category}
                      </div>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={item.connected}
                      onChange={(e) =>
                        onUpdateIntegration(item.id, { connected: e.target.checked })
                      }
                      aria-label={`Enable ${item.name}`}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-[var(--bg-elevated)] rounded-full peer peer-checked:bg-[var(--accent-amber-fill)] transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:after:translate-x-4" />
                  </label>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.description}
                </p>

                <div className="mt-3.5 text-xs font-mono text-[var(--text-muted)] truncate">
                  {item.destination}
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-col items-stretch sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2">
                <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                  {item.events.length} triggers ·{' '}
                  {item.connected ? 'Preview active' : 'Paused'}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveId(item.id)}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:py-1.5 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)] transition whitespace-nowrap shrink-0"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  Configure
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Configuration Slide-Over Drawer */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Configure ${activeItem.name}`}
        >
          <div className="w-full max-w-xl h-full bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--border-hairline)]">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[var(--text-primary)] truncate">
                  {activeItem.name} Configuration
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Local webhook preview · Last tested: {formatRelativeDate(activeItem.lastTestedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                aria-label="Close drawer"
                className="inline-flex h-12 w-12 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Destination Label / Channel / Path
                </label>
                <input
                  type="text"
                  value={activeItem.destination}
                  onChange={(e) =>
                    onUpdateIntegration(activeItem.id, { destination: e.target.value })
                  }
                  className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                />
              </div>

              <div>
                <div className="text-xs font-medium text-[var(--text-secondary)] mb-2">
                  Trigger Events
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ALL_EVENTS.map((ev) => {
                    const checked = activeItem.events.includes(ev);
                    return (
                      <label
                        key={ev}
                        className={`min-h-[48px] sm:min-h-0 flex items-center gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer text-xs transition ${
                          checked
                            ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEvent(activeItem, ev)}
                          className="accent-[#F2C94C] h-4 w-4 shrink-0"
                        />
                        <span>{TRIGGER_LABELS[ev]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                    Live Payload Preview ({latestJob ? latestJob.fileName : 'Sample job'})
                  </span>
                  <div className="flex items-center gap-2 sm:gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadJson}
                      className="flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                    >
                      <Download className="h-3.5 w-3.5" />
                      .json
                    </button>
                  </div>
                </div>
                <pre className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5 text-[11px] leading-relaxed font-mono text-[var(--text-secondary)] overflow-x-auto max-h-[340px]">
                  {payloadPreview}
                </pre>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={handleTestPreview}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2 text-sm sm:text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition"
              >
                <Play className="h-3.5 w-3.5" />
                Test Payload Preview
              </button>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
