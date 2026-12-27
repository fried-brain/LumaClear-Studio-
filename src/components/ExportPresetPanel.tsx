import React from 'react';
import {
  ExportPresetConfig,
  ExportPresetId,
  PixelScrubLevel,
  VideoCodecPref,
} from '../types/studio';
import { EXPORT_PRESETS } from '../lib/defaults';
import { SlidersHorizontal } from 'lucide-react';
import { PixelScrubControl } from './PixelScrubControl';

interface ExportPresetPanelProps {
  activePresetId: ExportPresetId;
  customPreset: ExportPresetConfig;
  maxHeight: number | null;
  pixelScrubLevel: PixelScrubLevel;
  onSelectPreset: (id: ExportPresetId) => void;
  onUpdateCustom: (patch: Partial<ExportPresetConfig>) => void;
  onChangeMaxHeight: (maxHeight: number | null) => void;
  onChangePixelScrubLevel: (level: PixelScrubLevel) => void;
  compact?: boolean;
}

const PRESET_ORDER: ExportPresetId[] = ['source', 'high', 'compact', 'custom'];
const RES_OPTIONS: Array<{ value: number | null; label: string }> = [
  { value: null, label: 'Source' },
  { value: 1080, label: '1080p' },
  { value: 720, label: '720p' },
];

export const ExportPresetPanel: React.FC<ExportPresetPanelProps> = ({
  activePresetId,
  customPreset,
  maxHeight,
  pixelScrubLevel,
  onSelectPreset,
  onUpdateCustom,
  onChangeMaxHeight,
  onChangePixelScrubLevel,
  compact = false,
}) => {
  const effective: ExportPresetConfig =
    activePresetId === 'custom' ? customPreset : EXPORT_PRESETS[activePresetId];

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[var(--accent-amber)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            MP4 Export Preset
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Resolution Cap Control */}
          <div className="flex flex-wrap sm:inline-flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">
              Max Res
            </span>
            <div
              className="grid grid-cols-3 sm:inline-flex flex-1 sm:flex-initial rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5"
              role="group"
              aria-label="Maximum output resolution"
            >
              {RES_OPTIONS.map((opt) => {
                const selected = maxHeight === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onChangeMaxHeight(opt.value)}
                    aria-pressed={selected}
                    className={`min-h-[48px] sm:min-h-0 px-2.5 py-1 text-xs sm:text-[11px] font-mono font-medium rounded transition whitespace-nowrap ${
                      selected
                        ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <span className="hidden sm:inline font-mono text-xs text-[var(--text-muted)] tabular-nums">
            {effective.codec === 'auto' ? 'Auto (AVC/HEVC)' : effective.codec.toUpperCase()}
            {' · '}
            {effective.keepAudio ? 'Audio kept' : 'Muted'}
            {' · '}
            {maxHeight ? `≤${maxHeight}p` : 'Native res'}
          </span>
        </div>
      </div>

      <div
        className={`grid gap-2 ${
          compact
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
        }`}
      >
        {PRESET_ORDER.map((id) => {
          const preset = id === 'custom' ? customPreset : EXPORT_PRESETS[id];
          const active = activePresetId === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectPreset(id)}
              className={`text-left min-h-[48px] rounded-lg border px-3.5 py-3 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent-amber)] ${
                active
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span
                  className={`text-sm font-semibold leading-tight min-w-0 ${
                    active ? 'text-[var(--accent-amber)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                  {id === 'custom'
                    ? `${preset.bitrateMbps}M`
                    : `${Math.round(preset.bitrateFactor * 100)}%`}
                </span>
              </div>
              {!compact && (
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {preset.description}
                </p>
              )}
            </button>
          );
        })}
      </div>

      {activePresetId === 'custom' && (
        <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-1.5">
              <span>Target Bitrate</span>
              <span className="font-mono text-[var(--text-primary)] tabular-nums">
                {customPreset.bitrateMbps} Mbps
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={60}
              step={1}
              value={customPreset.bitrateMbps}
              onChange={(e) =>
                onUpdateCustom({ bitrateMbps: Number(e.target.value) })
              }
              className="w-full accent-[#F2C94C] cursor-pointer"
            />
          </label>

          <label className="block">
            <span className="block text-xs text-[var(--text-secondary)] mb-1.5">
              Preferred Video Codec
            </span>
            <select
              value={customPreset.codec}
              onChange={(e) =>
                onUpdateCustom({ codec: e.target.value as VideoCodecPref })
              }
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent-amber)]"
            >
              <option value="auto">Auto (Best supported)</option>
              <option value="avc">H.264 / AVC</option>
              <option value="hevc">H.265 / HEVC</option>
              <option value="vp9">VP9</option>
              <option value="av1">AV1</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-xs text-[var(--text-secondary)] mb-1.5">
              MP4 Container Layout
            </span>
            <select
              value={customPreset.fastStart}
              onChange={(e) =>
                onUpdateCustom({
                  fastStart: e.target.value as 'in-memory' | 'reserve',
                })
              }
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent-amber)]"
            >
              <option value="in-memory">Fast Start (In-memory)</option>
              <option value="reserve">Standard (Reserve header)</option>
            </select>
          </label>

          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={() =>
                onUpdateCustom({ keepAudio: !customPreset.keepAudio })
              }
              className={`w-full min-h-[48px] sm:min-h-0 rounded-lg border px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                customPreset.keepAudio
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
            >
              {customPreset.keepAudio
                ? 'Audio Track: Preserved'
                : 'Audio Track: Muted'}
            </button>
          </div>
        </div>
      )}

      <PixelScrubControl
        level={pixelScrubLevel}
        onChange={onChangePixelScrubLevel}
        mediaKind="video"
      />
    </div>
  );
};
