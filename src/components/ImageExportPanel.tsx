import React from 'react';
import { ImageExportFormat, PixelScrubLevel } from '../types/studio';
import { IMAGE_FORMAT_OPTIONS } from '../lib/defaults';
import { Image as ImageIcon } from 'lucide-react';
import { PixelScrubControl } from './PixelScrubControl';

interface ImageExportPanelProps {
  format: ImageExportFormat;
  quality: number;
  pixelScrubLevel: PixelScrubLevel;
  onChangeFormat: (format: ImageExportFormat) => void;
  onChangeQuality: (quality: number) => void;
  onChangePixelScrubLevel: (level: PixelScrubLevel) => void;
  compact?: boolean;
}

export const ImageExportPanel: React.FC<ImageExportPanelProps> = ({
  format,
  quality,
  pixelScrubLevel,
  onChangeFormat,
  onChangeQuality,
  onChangePixelScrubLevel,
  compact = false,
}) => {
  const showQuality = format === 'jpeg' || format === 'webp' || format === 'original';

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-[var(--accent-amber)]" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Image Export Format
          </h3>
        </div>
        <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
          {format === 'png'
            ? 'Lossless · Alpha kept'
            : format === 'jpeg'
            ? `Quality ${quality}% · No alpha`
            : format === 'webp'
            ? `Quality ${quality}% · Alpha kept`
            : `Auto match · Lossy quality ${quality}%`}
        </span>
      </div>

      <div
        className={`grid gap-2 ${
          compact
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
        }`}
      >
        {IMAGE_FORMAT_OPTIONS.map((opt) => {
          const active = format === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeFormat(opt.id)}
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
                  {opt.label}
                </span>
                <span className="font-mono text-[11px] uppercase text-[var(--text-muted)] shrink-0">
                  {opt.id === 'original' ? 'auto' : opt.id}
                </span>
              </div>
              {!compact && (
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {opt.description}
                </p>
              )}
            </button>
          );
        })}
      </div>

      {showQuality && (
        <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center justify-between sm:w-44 text-xs text-[var(--text-secondary)] shrink-0">
            <span>JPEG / WebP Quality</span>
            <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
              {quality}%
            </span>
          </div>
          <input
            type="range"
            min={60}
            max={100}
            step={1}
            value={quality}
            onChange={(e) => onChangeQuality(Number(e.target.value))}
            aria-label="Image export quality percentage"
            className="flex-1 accent-[#F2C94C] cursor-pointer"
          />
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">
            Ignored for lossless PNG
          </span>
        </div>
      )}

      <PixelScrubControl
        level={pixelScrubLevel}
        onChange={onChangePixelScrubLevel}
        mediaKind="image"
        isLosslessPng={format === 'png'}
      />
    </div>
  );
};
