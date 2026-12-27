import React, { useState } from 'react';
import {
  Download,
  Moon,
  RotateCcw,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  ExportPresetConfig,
  ExportPresetId,
  IntegrationConfig,
  ReportSchedule,
  StudioPreferences,
  TeamMember,
  VideoJobRecord,
} from '../types/studio';
import { downloadBlob, EXPORT_PRESETS, formatBytes } from '../lib/defaults';
import { storage } from '../lib/storage';

interface SettingsViewProps {
  prefs: StudioPreferences;
  team: TeamMember[];
  jobs: VideoJobRecord[];
  integrations: IntegrationConfig[];
  reports: ReportSchedule[];
  onUpdatePrefs: (patch: Partial<StudioPreferences>) => void;
  onUpdateCustomPreset: (patch: Partial<ExportPresetConfig>) => void;
  onClearHistory: () => void;
  onLoadSamples: () => void;
  onResetWorkspace: () => void;
  onNotify: (title: string, tone?: 'ok' | 'info' | 'warn') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  prefs,
  team,
  jobs,
  integrations,
  reports,
  onUpdatePrefs,
  onUpdateCustomPreset,
  onClearHistory,
  onLoadSamples,
  onResetWorkspace,
  onNotify,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const storageBytes = storage.getStorageUsageBytes();

  const handleBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      preferences: prefs,
      team,
      jobs,
      integrations,
      reports,
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `lumaclear-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`
    );
    onNotify('Downloaded full local workspace backup JSON.', 'ok');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Studio Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Customize appearance, default MP4 encoding behavior, worker threads, and local browser storage.
        </p>
      </div>

      {/* Appearance & Behavior */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Appearance & Playback
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
          <div>
            <div className="text-sm font-medium text-[var(--text-primary)]">Color Theme</div>
            <div className="text-xs text-[var(--text-muted)]">
              Broadcast dark obsidian studio or crisp light studio
            </div>
          </div>
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto self-stretch sm:self-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5">
            <button
              type="button"
              onClick={() => onUpdatePrefs({ theme: 'dark' })}
              className={`min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                prefs.theme === 'dark'
                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => onUpdatePrefs({ theme: 'light' })}
              className={`min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                prefs.theme === 'light'
                  ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
          </div>
        </div>

        <div className="min-h-[48px] flex items-center justify-between gap-4 pb-4 border-b border-[var(--border-hairline)]">
          <div>
            <div className="text-sm font-medium text-[var(--text-primary)]">
              Auto-play Zoom Reveal
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Automatically animate the removed-star burst after each export finishes
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={prefs.autoReveal}
              onChange={(e) => onUpdatePrefs({ autoReveal: e.target.checked })}
              aria-label="Auto-play zoom reveal"
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-[var(--bg-elevated)] rounded-full peer peer-checked:bg-[var(--accent-amber-fill)] transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:after:translate-x-4" />
          </label>
        </div>

        <div className="min-h-[48px] flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-medium text-[var(--text-primary)]">
              Reduce Motion
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Jump straight to the cleaned video preview without zoom animation
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={prefs.reduceMotion}
              onChange={(e) => onUpdatePrefs({ reduceMotion: e.target.checked })}
              aria-label="Reduce motion"
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-[var(--bg-elevated)] rounded-full peer peer-checked:bg-[var(--accent-amber-fill)] transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform peer-checked:after:translate-x-4" />
          </label>
        </div>
      </section>

      {/* Encoding Defaults */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-5">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">
          Processing & MP4 Defaults
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Default MP4 Export Preset
            </label>
            <select
              value={prefs.defaultPreset}
              onChange={(e) =>
                onUpdatePrefs({ defaultPreset: e.target.value as ExportPresetId })
              }
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
            >
              {Object.values(EXPORT_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Active Operator
            </label>
            <select
              value={prefs.activeOperator}
              onChange={(e) => onUpdatePrefs({ activeOperator: e.target.value })}
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
            >
              {team.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[var(--text-secondary)]">
                Worker Pool Threads
              </span>
              <span className="font-mono text-[var(--accent-amber)] tabular-nums">
                {prefs.workerThreads} {prefs.workerThreads === 1 ? 'worker' : 'workers'}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={prefs.workerThreads}
              onChange={(e) => onUpdatePrefs({ workerThreads: Number(e.target.value) })}
              className="w-full accent-[#F2C94C]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              More workers speed up star scanning on multi-core desktops.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[var(--text-secondary)]">
                Custom Preset Bitrate
              </span>
              <span className="font-mono text-[var(--accent-amber)] tabular-nums">
                {prefs.customPreset.bitrateMbps} Mbps
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={60}
              step={1}
              value={prefs.customPreset.bitrateMbps}
              onChange={(e) =>
                onUpdateCustomPreset({ bitrateMbps: Number(e.target.value) })
              }
              className="w-full accent-[#F2C94C]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Applied when the Custom MP4 preset is active.
            </p>
          </div>
        </div>
      </section>

      {/* Local Storage & Backup */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Local Browser Storage
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              All videos stay on your device. Only job metadata, team entries, schedules, and preferences are saved in browser storage.
            </p>
          </div>
          <div className="font-mono text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
            Using {formatBytes(storageBytes)}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleBackup}
            className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition"
          >
            <Download className="h-3.5 w-3.5" />
            Export Workspace JSON
          </button>

          <button
            type="button"
            onClick={onLoadSamples}
            className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Load Sample History
          </button>

          <button
            type="button"
            onClick={onClearHistory}
            className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-err)] hover:border-[var(--status-err)] transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Job History
          </button>

          {confirmReset ? (
            <div className="flex flex-col sm:flex-row sm:inline-flex items-stretch sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  onResetWorkspace();
                  setConfirmReset(false);
                }}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg bg-[var(--status-err)] px-3.5 py-2 text-sm sm:text-xs font-semibold text-white hover:brightness-110 transition"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] sm:border-transparent text-sm sm:text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg border border-[var(--status-err)]/40 px-3.5 py-2 text-sm sm:text-xs font-medium text-[var(--status-err)] hover:bg-[var(--status-err)]/10 transition"
            >
              Reset All Data
            </button>
          )}
        </div>
      </section>

      {/* Privacy & Attribution */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2 text-xs text-[var(--text-secondary)]">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Privacy & Attribution
        </h2>
        <p>
          LumaClear Studio processes videos entirely inside your browser via WebCodecs and Web Workers. Video files are never uploaded to any server.
        </p>
        <p>
          Use only on media you created or have permission to edit. SynthID references in file headers and metadata are detected and stripped losslessly. Studio also provides an optional, best-effort pixel scrub for images and videos, though invisible pixel-level SynthID removal cannot be verified locally.
        </p>
        <p className="pt-1 text-[var(--text-muted)]">
          Built by{' '}
          <span className="text-[var(--text-secondary)] font-medium">
            Aman Verma
          </span>
          {' · '}Engine credit:{' '}
          <a
            href="https://www.instagram.com/rohitkunte.ai/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--text-secondary)] hover:text-[var(--accent-amber)] underline underline-offset-2"
          >
            @rohitkunte.ai
          </a>
          {' · '}MP4 container muxing:{' '}
          <a
            href="https://github.com/Vanilagy/mediabunny"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--text-secondary)] hover:text-[var(--accent-amber)] underline underline-offset-2"
          >
            Mediabunny (MPL 2.0)
          </a>
        </p>
      </section>
    </div>
  );
};
