import React from 'react';
import { PixelScrubLevel } from '../types/studio';
import { PIXEL_SCRUB_ORDER, PIXEL_SCRUB_PRESETS } from '../lib/pixelScrub';

interface PixelScrubControlProps {
  level: PixelScrubLevel;
  onChange: (level: PixelScrubLevel) => void;
  mediaKind: 'image' | 'video';
  isLosslessPng?: boolean;
}

export const PixelScrubControl: React.FC<PixelScrubControlProps> = ({
  level,
  onChange,
  mediaKind,
  isLosslessPng = false,
}) => {
  const activeCfg = PIXEL_SCRUB_PRESETS[level];

  return (
    <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] space-y-2.5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Pixel Scrub (Best-Effort)
            </span>
            <span className="text-[11px] font-mono text-[var(--status-warn)]">
              Unverified · opt-in
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)] break-words">
            {activeCfg.description} Cannot guarantee removal of invisible pixel-level SynthID.
          </p>
        </div>

        <div
          className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 shrink-0"
          role="group"
          aria-label={`Pixel scrub strength for ${mediaKind}`}
        >
          {PIXEL_SCRUB_ORDER.map((id) => {
            const selected = level === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(id)}
                className={`min-h-[48px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded transition whitespace-nowrap ${
                  selected
                    ? id === 'off'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {PIXEL_SCRUB_PRESETS[id].shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {level !== 'off' && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[var(--text-secondary)] tabular-nums break-words">
          <span>Recipe: {activeCfg.recipe}</span>
          {mediaKind === 'image' && isLosslessPng && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--status-warn)]">
                PNG stays lossless after scrub (JPEG/WebP adds lossy quantization)
              </span>
            </>
          )}
          {mediaKind === 'video' && (
            <>
              <span aria-hidden="true">·</span>
              <span>Applied per frame before MP4 encode</span>
            </>
          )}
        </div>
      )}
    </div>
  );
};
