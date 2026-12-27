import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  Film,
  HardDrive,
  Image as ImageIcon,
  Lock,
  Minus,
  ShieldCheck,
} from 'lucide-react';
import { NavView } from '../types/studio';

interface HomeViewProps {
  onNavigate: (view: NavView) => void;
  onTriggerAddMedia: () => void;
}

type RemovalDemoMode = 'auto' | 'tap' | 'box';
type WorkspaceTab = 'dashboard' | 'reports' | 'deploy';

const FAQ_ITEMS: Array<{ id: string; q: string; a: string }> = [
  {
    id: 'faq-uploads',
    q: 'Are any videos or images uploaded to a server?',
    a: 'No. Every watermark removal pass, binary metadata inspection, lossless container rewrite, and ZIP archive runs completely inside your browser. Your files stay on your device from start to finish.',
  },
  {
    id: 'faq-quality',
    q: 'Does lossless metadata stripping reduce image or video quality?',
    a: 'No. For PNG, JPEG, and WebP, metadata chunks are removed directly in binary without re-encoding pixels (with an option to keep ICC color profiles). For MP4 and MOV, target metadata boxes are neutralized into equal-length free padding boxes so video, audio, and chunk offsets remain bit-identical.',
  },
  {
    id: 'faq-synthid',
    q: 'What happens to SynthID headers and invisible watermarks?',
    a: 'SynthID references inside container headers and metadata (such as C2PA/JUMBF assertions, XMP tags, and text chunks) are detected and stripped losslessly. Invisible pixel-level SynthID cannot be reliably detected or verified gone locally; Studio offers an optional best-effort pixel scrub (micro-crop, resample, subtle grain) that is always reported as unverified alongside real pixel delta/PSNR metrics.',
  },
  {
    id: 'faq-logos',
    q: 'Can I remove visible corner logos that are not Gemini stars?',
    a: 'Yes. Inside the Studio image editor, switch on Erase Region and drag a box around any opaque corner badge or text mark. It applies smooth harmonic diffusion fill non-destructively with Undo and Clear controls before saving.',
  },
  {
    id: 'faq-browser',
    q: 'Which browsers support MP4 video exports?',
    a: 'Video MP4 encoding uses WebCodecs and works best in desktop Chrome or Edge. Still-image star removal, manual region erasing, and lossless metadata inspection/stripping work across modern desktop and mobile browsers.',
  },
  {
    id: 'faq-hosting',
    q: 'Can I deploy or self-host LumaClear Studio?',
    a: 'Yes. The app is a static client-side bundle with ready-made configurations for Vercel, Netlify, Cloudflare Pages, GitHub Pages (including subpath hosting), and Docker with Nginx—zero backend or API keys required.',
  },
];

const FORMAT_MATRIX = [
  {
    format: 'PNG',
    stars: 'Yes (sharp alpha invert)',
    eraser: 'Yes',
    lossless: 'Yes (chunk strip)',
    c2pa: 'caBX, tEXt, iTXt, zTXt, eXIf',
    synthid: 'Headers stripped · Optional pixel scrub',
  },
  {
    format: 'JPEG',
    stars: 'Yes (sharp alpha invert)',
    eraser: 'Yes',
    lossless: 'Yes (APP/COM strip)',
    c2pa: 'APP1 EXIF/XMP, APP11, APP13',
    synthid: 'Headers stripped · Optional pixel scrub',
  },
  {
    format: 'WebP',
    stars: 'Yes (sharp alpha invert)',
    eraser: 'Yes',
    lossless: 'Yes (RIFF + VP8X sync)',
    c2pa: 'EXIF, XMP, C2PA, JUMB',
    synthid: 'Headers stripped · Optional pixel scrub',
  },
  {
    format: 'MP4 / MOV',
    stars: 'Yes (static + moving)',
    eraser: 'Manual tap tracking',
    lossless: 'Yes (free-box pad)',
    c2pa: 'udta, meta, XMP/C2PA uuid',
    synthid: 'Headers stripped · Optional pixel scrub',
  },
  {
    format: 'WebM',
    stars: 'Yes (exports MP4)',
    eraser: 'Manual tap tracking',
    lossless: 'Re-export in Studio',
    c2pa: 'EBML header scan',
    synthid: 'Scan only · Optional pixel scrub',
  },
];

const DEMO_METADATA_ROWS = [
  { location: 'PNG caBX', key: 'C2PA / JUMBF', size: '18.0 KB' },
  { location: 'PNG tEXt', key: 'parameters (prompt)', size: '642 B' },
  { location: 'JPEG APP1', key: 'DigitalSourceType', size: '1.1 KB' },
  { location: 'MP4 moov/udta', key: 'encoder / tool tag', size: '312 B' },
];

// Crisp inline SVG architectural studio artwork — zero stock photos or external URLs
const DemoArtworkScene: React.FC<{ withWatermark: boolean }> = ({ withWatermark }) => (
  <svg
    viewBox="0 0 640 420"
    className="w-full h-full block"
    role="img"
    aria-hidden="true"
    preserveAspectRatio="xMidYMid slice"
  >
    <defs>
      <linearGradient id="lumaSky" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#0e1422" />
        <stop offset="55%" stopColor="#172136" />
        <stop offset="100%" stopColor="#1f293d" />
      </linearGradient>
      <radialGradient id="lumaGlow" cx="68%" cy="34%" r="58%">
        <stop offset="0%" stopColor="#f2c94c" stopOpacity="0.30" />
        <stop offset="45%" stopColor="#c9930b" stopOpacity="0.10" />
        <stop offset="100%" stopColor="#0e1422" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="lumaTower" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#2c3a57" />
        <stop offset="100%" stopColor="#121826" />
      </linearGradient>
      <linearGradient id="lumaFloor" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#192338" />
        <stop offset="100%" stopColor="#0b0e14" />
      </linearGradient>
      <linearGradient id="lumaSun" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fae08c" />
        <stop offset="100%" stopColor="#d99f18" />
      </linearGradient>
    </defs>

    {/* Backdrop */}
    <rect width="640" height="420" fill="url(#lumaSky)" />
    <rect width="640" height="420" fill="url(#lumaGlow)" />

    {/* Subtle architectural grid */}
    <g stroke="#ffffff" strokeOpacity="0.04" strokeWidth="1">
      {Array.from({ length: 12 }, (_, i) => (
        <line key={`v-${i}`} x1={i * 58} y1="0" x2={i * 58} y2="300" />
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <line key={`h-${i}`} x1="0" y1={i * 52} x2="640" y2={i * 52} />
      ))}
    </g>

    {/* Warm amber studio light disc */}
    <circle cx="436" cy="146" r="76" fill="url(#lumaSun)" opacity="0.88" />
    <circle cx="436" cy="146" r="108" fill="none" stroke="#f2c94c" strokeOpacity="0.16" strokeWidth="1" />

    {/* Architectural skyline silhouettes */}
    <rect x="64" y="138" width="96" height="172" rx="4" fill="url(#lumaTower)" opacity="0.9" />
    <rect x="180" y="96" width="118" height="214" rx="4" fill="url(#lumaTower)" />
    <rect x="180" y="96" width="118" height="3" fill="#f2c94c" opacity="0.45" />
    <path d="M322 310 L398 190 L478 310 Z" fill="#182235" opacity="0.92" />
    <path d="M412 310 L512 162 L610 310 Z" fill="#11192a" opacity="0.96" />

    {/* Subtle window accents */}
    <g fill="#f2c94c" opacity="0.16">
      <rect x="198" y="122" width="14" height="5" rx="1" />
      <rect x="220" y="122" width="38" height="5" rx="1" />
      <rect x="198" y="142" width="52" height="5" rx="1" />
      <rect x="82" y="164" width="28" height="4" rx="1" />
      <rect x="118" y="164" width="18" height="4" rx="1" />
      <rect x="82" y="182" width="44" height="4" rx="1" />
    </g>

    {/* Reflective studio floor */}
    <rect x="0" y="308" width="640" height="112" fill="url(#lumaFloor)" />
    <line x1="0" y1="308" x2="640" y2="308" stroke="#f2c94c" strokeOpacity="0.22" strokeWidth="1" />
    <ellipse cx="436" cy="340" rx="135" ry="18" fill="#f2c94c" opacity="0.09" />

    {/* Left-side scene caption mimicking real frame content */}
    <text
      x="32"
      y="378"
      fill="#8e9bb4"
      fontFamily="JetBrains Mono, monospace"
      fontSize="11"
      opacity="0.8"
    >
      {withWatermark ? 'C2PA · EXIF · prompt embedded' : 'Clean export · metadata stripped'}
    </text>

    {/* Visible Gemini corner sparkle watermark (Before side only) */}
    {withWatermark && (
      <g transform="translate(558, 338)">
        <circle cx="24" cy="24" r="30" fill="#ffffff" opacity="0.08" />
        <path
          d="M24 0 C26.2 14.2 33.8 21.8 48 24 C33.8 26.2 26.2 33.8 24 48 C21.8 33.8 14.2 26.2 0 24 C14.2 21.8 21.8 14.2 24 0 Z"
          fill="#ffffff"
          opacity="0.62"
        />
      </g>
    )}
  </svg>
);

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  onTriggerAddMedia,
}) => {
  const demoRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const [heroSplitPct, setHeroSplitPct] = useState(52);
  const [removalMode, setRemovalMode] = useState<RemovalDemoMode>('auto');
  const [metaCleaned, setMetaCleaned] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('dashboard');
  const [openFaqId, setOpenFaqId] = useState<string>('faq-uploads');

  const updateSplit = (clientX: number) => {
    const el = demoRef.current;
    if (!el) return;
    const rc = el.getBoundingClientRect();
    const pct = ((clientX - rc.left) / Math.max(1, rc.width)) * 100;
    setHeroSplitPct(Math.max(4, Math.min(96, pct)));
  };

  return (
    <div className="w-full min-w-0 space-y-9 sm:space-y-14 lg:space-y-16">
      {/* 1. Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] gap-8 lg:gap-10 items-stretch min-w-0">
        <div className="flex flex-col justify-center space-y-6 min-w-0">
          <div className="space-y-4">
            <p className="text-xs font-mono text-[var(--accent-amber)] tracking-wide">
              On-device media cleanup studio
            </p>
            <h1
              className="font-bold tracking-tight text-[var(--text-primary)] leading-[1.08]"
              style={{
                fontSize: 'clamp(2.2rem, 3.8vw, 3.5rem)',
                textWrap: 'balance',
              }}
            >
              Clean AI watermarks and metadata right in your browser
            </h1>
            <p className="text-base text-[var(--text-secondary)] leading-relaxed max-w-xl">
              Remove Gemini sparkle stars from videos and photos, erase custom
              corner logos non-destructively, inspect embedded prompts and C2PA
              headers, and strip file metadata losslessly with zero uploads.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="w-full max-w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-5 py-3 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition sm:whitespace-nowrap shrink-0"
            >
              <span>Open Studio</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('footprints')}
              className="w-full max-w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition sm:whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4 text-[var(--accent-amber)] shrink-0" />
              <span>Inspect Footprints</span>
            </button>
          </div>

          <p className="text-xs font-mono text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Zero server uploads</span>
            <span aria-hidden="true">·</span>
            <span>SynthID headers stripped</span>
            <span aria-hidden="true">·</span>
            <span>Optional pixel scrub (unverified)</span>
          </p>
        </div>

        {/* Live Interactive Before/After Demo Card (Zero Stock Photos) */}
        <div className="w-full min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 flex flex-col justify-between overflow-hidden">
          <div
            ref={demoRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
              updateSplit(e.clientX);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current) updateSplit(e.clientX);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerLeave={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
            className="relative w-full aspect-[16/10] sm:flex-1 sm:min-h-[260px] sm:aspect-[16/10.5] rounded-lg overflow-hidden bg-[#0b0e14] cursor-ew-resize select-none touch-none"
          >
            {/* Cleaned layer (right) */}
            <div className="absolute inset-0">
              <DemoArtworkScene withWatermark={false} />
            </div>

            {/* Before layer (left, clipped) */}
            <div
              className="absolute inset-0"
              style={{ clipPath: `inset(0 ${100 - heroSplitPct}% 0 0)` }}
            >
              <DemoArtworkScene withWatermark={true} />
            </div>

            {/* Corner Labels */}
            <span className="pointer-events-none absolute top-3 left-3 rounded bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white">
              Before
            </span>
            <span className="pointer-events-none absolute top-3 right-3 rounded bg-[var(--accent-amber-fill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-amber-ink)]">
              Cleaned
            </span>

            {/* Wipe Handle */}
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#F2C94C] shadow-[0_0_8px_rgba(242,201,76,0.65)]"
              style={{ left: `${heroSplitPct}%`, transform: 'translateX(-50%)' }}
            >
              <div
                role="slider"
                tabIndex={0}
                aria-label="Interactive before and after demo slider"
                aria-valuemin={4}
                aria-valuemax={96}
                aria-valuenow={Math.round(heroSplitPct)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setHeroSplitPct((p) => Math.max(4, p - 4));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    setHeroSplitPct((p) => Math.min(96, p + 4));
                  }
                }}
                className="pointer-events-auto absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-12 w-12 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-[var(--accent-amber-fill)] text-[var(--accent-amber-ink)] shadow-lg ring-2 ring-[#0B0E14]/60 focus:outline-none focus:ring-4 focus:ring-white/80"
              >
                <ChevronLeft className="h-3.5 w-3.5 -mr-0.5" />
                <ChevronRight className="h-3.5 w-3.5 -ml-0.5" />
              </div>
            </div>
          </div>

          <div className="pt-3 px-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span>Drag the slider to compare the corner star &amp; header state</span>
            <button
              type="button"
              onClick={onTriggerAddMedia}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center rounded-lg sm:rounded-none border border-[var(--border-hairline)] sm:border-0 bg-[var(--bg-canvas)] sm:bg-transparent px-4 sm:px-0 font-semibold sm:font-medium text-[var(--accent-amber)] sm:hover:underline underline-offset-2 whitespace-nowrap shrink-0"
            >
              Try your own file
            </button>
          </div>
        </div>
      </section>

      {/* 2. 4-Column Capability Spec Strip */}
      <section
        aria-label="Core specifications"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-5 py-4 min-w-0">
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tabular-nums">
            0 B
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Uploaded to external servers
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-5 py-4 min-w-0">
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[var(--accent-amber)] tabular-nums">
            6
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Video &amp; image formats supported
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-5 py-4 min-w-0">
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tabular-nums">
            2
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Modes: lossless strip &amp; full clean
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-5 py-4 min-w-0">
          <div className="font-mono text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tabular-nums">
            100%
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Client-side browser processing
          </div>
        </div>
      </section>

      {/* 3. Asymmetric Bento Feature Grid with Interactive Previews */}
      <section className="space-y-5 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Everything included in one studio
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Built for fast, repeatable cleanup across clips, stills, and container metadata.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
          {/* Card 01: Marquee Video & Image Star Removal (col-span-2) */}
          <article className="lg:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 flex flex-col justify-between gap-5 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 min-w-0">
              <div className="space-y-1.5 max-w-lg min-w-0">
                <div className="text-xs font-mono text-[var(--text-muted)]">
                  01. Visible watermark cleanup
                </div>
                <h3 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                  Video &amp; image star removal
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  Exact alpha-blend inversion removes static Gemini stars from
                  MP4, MOV, WebM, PNG, JPEG, and WebP—plus frame-tracking for
                  moving stars, manual tap-to-remove, and a box eraser for opaque
                  corner badges.
                </p>
              </div>
              <div
                className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 sm:p-0.5 gap-1 sm:gap-0 shrink-0 sm:self-start"
                role="tablist"
                aria-label="Preview removal modes"
              >
                {(
                  [
                    ['auto', 'Auto Star'],
                    ['tap', 'Tap Star'],
                    ['box', 'Erase Box'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={removalMode === id}
                    onClick={() => setRemovalMode(id)}
                    className={`min-h-[48px] sm:min-h-0 flex items-center justify-center rounded-md px-2 sm:px-2.5 py-2 sm:py-1 text-xs font-medium transition leading-tight text-center sm:whitespace-nowrap ${
                      removalMode === id
                        ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Preview Stage */}
            <div className="rounded-lg bg-[var(--bg-canvas)] p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border border-[var(--border-hairline)]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-amber-soft)] text-[var(--accent-amber)] shrink-0">
                  {removalMode === 'auto' ? (
                    <ImageIcon className="h-5 w-5" />
                  ) : removalMode === 'tap' ? (
                    <Crosshair className="h-5 w-5" />
                  ) : (
                    <Eraser className="h-5 w-5" />
                  )}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--text-primary)]">
                    {removalMode === 'auto'
                      ? 'Automatic corner star detection'
                      : removalMode === 'tap'
                      ? 'Click any missed star with Undo stack'
                      : 'Drag a box over opaque corner logos'}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] max-w-md">
                    {removalMode === 'auto'
                      ? 'Probes official Gemini corner placements across 720p, 1080p, and still-image scales, then inverts the translucent star directly against original pixels.'
                      : removalMode === 'tap'
                      ? 'Re-runs detection centered on your tap—supporting Undo and Clear Taps non-destructively before exporting.'
                      : 'Applies smooth harmonic diffusion fill with a 2px feathered edge on top of untouched original pixels so Undo always restores full crispness.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg sm:rounded-none border border-[var(--border-hairline)] sm:border-0 bg-[var(--bg-surface)] sm:bg-transparent px-4 sm:px-0 text-xs font-semibold text-[var(--accent-amber)] sm:hover:underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                <span>Open Studio</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </article>

          {/* Card 02: Lossless Metadata & C2PA Strip (col-span-1) */}
          <article className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono text-[var(--text-muted)]">
                  02. Binary privacy
                </span>
                <button
                  type="button"
                  onClick={() => setMetaCleaned((v) => !v)}
                  className="inline-flex min-h-[40px] sm:min-h-0 items-center rounded-md sm:rounded-none px-2.5 sm:px-0 bg-[var(--accent-amber-soft)] sm:bg-transparent text-xs font-medium text-[var(--accent-amber)] sm:hover:underline underline-offset-2 whitespace-nowrap"
                >
                  {metaCleaned ? 'Reset preview' : 'Simulate strip'}
                </button>
              </div>
              <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                Lossless metadata &amp; C2PA strip
              </h3>
              <p className="text-sm text-[var(--text-secondary)]">
                Inspect and remove prompts, EXIF/XMP/IPTC tags, and Content
                Credentials without re-encoding.
              </p>
            </div>

            <ul className="divide-y divide-[var(--border-hairline)] text-xs border-t border-b border-[var(--border-hairline)]">
              {DEMO_METADATA_ROWS.map((row) => (
                <li key={row.location} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[var(--text-primary)] truncate">
                      {row.location}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {row.key}
                    </div>
                  </div>
                  <span
                    className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${
                      metaCleaned
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {metaCleaned ? 'Removed' : row.size}
                  </span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => onNavigate('footprints')}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center sm:justify-start gap-1.5 rounded-lg sm:rounded-none border border-[var(--border-hairline)] sm:border-0 bg-[var(--bg-canvas)] sm:bg-transparent px-4 sm:px-0 text-xs font-semibold text-[var(--accent-amber)] sm:hover:underline underline-offset-2 whitespace-nowrap sm:self-start"
            >
              <span>Inspect Footprints</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </article>

          {/* Card 03: Batch Queue & ZIP Exports (col-span-1) */}
          <article className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 flex flex-col justify-between gap-4 min-w-0">
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-[var(--text-muted)]">
                03. Batch workflow
              </div>
              <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                Mixed queues &amp; ZIP export
              </h3>
              <p className="text-sm text-[var(--text-secondary)]">
                Drop videos and images together, scale MP4s to Source, 1080p, or
                720p, retry failed items, and download everything as one ZIP.
              </p>
            </div>

            <div className="space-y-2 text-xs font-mono border-t border-b border-[var(--border-hairline)] py-3">
              <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-2 truncate min-w-0">
                  <Film className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="truncate">launch-clip.mp4</span>
                </span>
                <span className="text-[var(--status-ok)] tabular-nums shrink-0">1080p</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-2 truncate min-w-0">
                  <ImageIcon className="h-3.5 w-3.5 text-[var(--accent-amber)] shrink-0" />
                  <span className="truncate">hero-still.png</span>
                </span>
                <span className="text-[var(--status-ok)] tabular-nums shrink-0">PNG</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-2 truncate min-w-0">
                  <Archive className="h-3.5 w-3.5 text-[var(--accent-amber)] shrink-0" />
                  <span className="truncate">clean-media.zip</span>
                </span>
                <span className="text-[var(--text-muted)] tabular-nums shrink-0">2 files</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onTriggerAddMedia}
              className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center sm:justify-start gap-1.5 rounded-lg sm:rounded-none border border-[var(--border-hairline)] sm:border-0 bg-[var(--bg-canvas)] sm:bg-transparent px-4 sm:px-0 text-xs font-semibold text-[var(--accent-amber)] sm:hover:underline underline-offset-2 whitespace-nowrap sm:self-start"
            >
              <span>Add Media Batch</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </article>

          {/* Card 04: Local History, Reports & Portability (col-span-2) */}
          <article className="lg:col-span-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 flex flex-col justify-between gap-5 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 min-w-0">
              <div className="space-y-1.5 max-w-lg min-w-0">
                <div className="text-xs font-mono text-[var(--text-muted)]">
                  04. Workspace &amp; portability
                </div>
                <h3 className="text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                  Local analytics, audit reports &amp; static deploy
                </h3>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  Track cleaned videos and images in your browser, export CSV,
                  HTML, PDF, or JSON footprint audits, and host anywhere with zero
                  backend setup.
                </p>
              </div>
              <div
                className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 sm:p-0.5 gap-1 sm:gap-0 shrink-0 sm:self-start"
                role="tablist"
                aria-label="Preview workspace tools"
              >
                {(
                  [
                    ['dashboard', 'Dashboard'],
                    ['reports', 'CSV & HTML'],
                    ['deploy', 'Deploy'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={workspaceTab === id}
                    onClick={() => setWorkspaceTab(id)}
                    className={`min-h-[48px] sm:min-h-0 flex items-center justify-center rounded-md px-2 sm:px-2.5 py-2 sm:py-1 text-xs font-medium transition leading-tight text-center sm:whitespace-nowrap ${
                      workspaceTab === id
                        ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-[var(--bg-canvas)] p-4 sm:p-5 border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-sm font-medium text-[var(--text-primary)]">
                  {workspaceTab === 'dashboard'
                    ? 'Unified media analytics stored in localStorage'
                    : workspaceTab === 'reports'
                    ? 'Downloadable summaries & JSON footprint audits'
                    : 'Ready-made hosting configs with subpath support'}
                </div>
                <p className="text-xs text-[var(--text-secondary)] max-w-xl">
                  {workspaceTab === 'dashboard'
                    ? 'Filter history by All, Videos, or Images, inspect preset usage, and review per-file cleanup stats without sending data to a cloud database.'
                    : workspaceTab === 'reports'
                    ? 'Generate local CSV spreadsheets, formatted HTML/PDF reports, and verifiable before/after JSON audits right from each completed scan.'
                    : 'Includes configurations for Vercel, Netlify, Cloudflare Pages, GitHub Pages (with Actions workflow), and Docker with Nginx.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    workspaceTab === 'reports' ? 'reports' : 'dashboard'
                  )
                }
                className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-1.5 rounded-lg sm:rounded-none border border-[var(--border-hairline)] sm:border-0 bg-[var(--bg-surface)] sm:bg-transparent px-4 sm:px-0 text-xs font-semibold text-[var(--accent-amber)] sm:hover:underline underline-offset-2 whitespace-nowrap shrink-0"
              >
                <span>
                  {workspaceTab === 'reports' ? 'Open Reports' : 'View Dashboard'}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* 4. Three-Step How It Works Flow */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)]">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            How it works
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--border-hairline)]">
          <div className="p-5 sm:p-6 space-y-2">
            <div className="font-mono text-xs text-[var(--accent-amber)]">01</div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Drop media locally
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Add MP4, MOV, M4V, WebM, PNG, JPEG, or WebP files via drag-and-drop
              or the top-right Add Media button. Everything opens directly in
              browser memory.
            </p>
          </div>
          <div className="p-5 sm:p-6 space-y-2">
            <div className="font-mono text-xs text-[var(--accent-amber)]">02</div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Inspect headers &amp; remove marks
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Auto-detect Gemini stars and embedded AI metadata/C2PA blocks. Use
              Tap Star or Erase Region for extra logos, or choose lossless
              metadata-only stripping.
            </p>
          </div>
          <div className="p-5 sm:p-6 space-y-2">
            <div className="font-mono text-xs text-[var(--accent-amber)]">03</div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Verify &amp; export clean
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Compare results with the split-screen slider, re-verify that
              removable metadata headers are gone, and download single files, a
              mixed ZIP, or a JSON audit.
            </p>
          </div>
        </div>
      </section>

      {/* 5. Supported Formats & SynthID Transparency Matrix */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Supported formats &amp; transparency matrix
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Exact capabilities per container format—including honest limits on invisible watermarks.
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--status-warn)] sm:whitespace-nowrap">
            Headers stripped · optional pixel scrub (unverified)
          </span>
        </div>

        {/* Mobile Card List (phones) */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          {FORMAT_MATRIX.map((row) => (
            <div key={row.format} className="p-4 space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                  {row.format}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--status-warn)] font-medium">
                  <Minus className="h-3.5 w-3.5 shrink-0" />
                  <span>{row.synthid}</span>
                </span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                <div>
                  <dt className="text-[var(--text-muted)]">Gemini Stars</dt>
                  <dd className="mt-0.5 text-[var(--text-secondary)] flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-ok)] shrink-0" />
                    <span>{row.stars}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Manual Eraser</dt>
                  <dd className="mt-0.5 text-[var(--text-secondary)]">{row.eraser}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Lossless Strip</dt>
                  <dd className="mt-0.5 text-[var(--text-secondary)]">{row.lossless}</dd>
                </div>
                <div>
                  <dt className="text-[var(--text-muted)]">Headers</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] break-words">
                    {row.c2pa}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>

        {/* Tablet & Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-medium">
                <th className="sticky left-0 z-10 bg-[var(--bg-surface)] py-3 px-5 whitespace-nowrap">Format</th>
                <th className="py-3 px-4 whitespace-nowrap">Gemini Star Removal</th>
                <th className="py-3 px-4 whitespace-nowrap">Manual Eraser</th>
                <th className="py-3 px-4 whitespace-nowrap">Lossless Metadata Strip</th>
                <th className="py-3 px-4 whitespace-nowrap">Inspected Headers</th>
                <th className="py-3 px-5 text-right whitespace-nowrap">SynthID Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {FORMAT_MATRIX.map((row) => (
                <tr key={row.format} className="group hover:bg-[var(--bg-elevated)]/60 transition-colors">
                  <td className="sticky left-0 z-10 bg-[var(--bg-surface)] group-hover:bg-[var(--bg-elevated)] py-3 px-5 font-mono font-semibold text-[var(--text-primary)] whitespace-nowrap transition-colors">
                    {row.format}
                  </td>
                  <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-ok)] shrink-0" />
                      {row.stars}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                    {row.eraser}
                  </td>
                  <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap">
                    {row.lossless}
                  </td>
                  <td className="py-3 px-4 font-mono text-[var(--text-muted)] whitespace-nowrap">
                    {row.c2pa}
                  </td>
                  <td className="py-3 px-5 text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 text-[var(--status-warn)] font-medium">
                      <Minus className="h-3.5 w-3.5" />
                      {row.synthid}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 6. Privacy Guarantees & Interactive FAQ Accordion */}
      <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-6 items-start min-w-0">
        <div className="min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
          <div className="px-5 py-4">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Privacy guarantees
            </h2>
          </div>
          <div className="p-5 flex items-start gap-3">
            <Lock className="h-4.5 w-4.5 text-[var(--accent-amber)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Zero server uploads
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Video encoding, image decoding, region inpainting, and metadata
                rewrites all execute strictly on your machine.
              </p>
            </div>
          </div>
          <div className="p-5 flex items-start gap-3">
            <HardDrive className="h-4.5 w-4.5 text-[var(--accent-amber)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Browser-only history
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Preferences and job stats live in localStorage—no sign-ups, no
                tracking pixels, and a one-click workspace reset in Settings.
              </p>
            </div>
          </div>
          <div className="p-5 flex items-start gap-3">
            <AlertTriangle className="h-4.5 w-4.5 text-[var(--status-warn)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Honest technical limits
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                No fabricated AI scores. SynthID header tags are stripped losslessly;
                Studio also includes an optional best-effort pixel scrub (always
                unverified, with real delta/PSNR metrics). Disclose AI use when
                publishing.
              </p>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-hairline)]">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Frequently asked questions
            </h2>
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {FAQ_ITEMS.map((faq) => {
              const open = openFaqId === faq.id;
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenFaqId(open ? '' : faq.id)}
                    className="w-full min-h-[48px] px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--bg-elevated)]/50 transition-colors"
                  >
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      {faq.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 text-[var(--text-muted)] shrink-0 transition-transform duration-150 ${
                        open ? 'rotate-180 text-[var(--accent-amber)]' : ''
                      }`}
                    />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 text-sm text-[var(--text-secondary)] leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Closing CTA Band */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-6 py-6 sm:py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Ready to inspect or clean your next file?
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Start with visible watermark removal in Studio or run a lossless metadata audit first.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition whitespace-nowrap"
          >
            <span>Open Studio</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('footprints')}
            className="w-full sm:w-auto inline-flex min-h-[48px] sm:min-h-0 items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] transition whitespace-nowrap"
          >
            <span>Inspect Footprints</span>
          </button>
        </div>
      </section>

      {/* Attribution Footer */}
      <footer className="pt-3 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <p>
          Use on media you created. If AI generated a clip or image, disclose it
          when publishing. SynthID header tags are stripped; optional pixel scrub is best-effort and unverified.
        </p>
        <p className="sm:shrink-0 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span>
            Built by{' '}
            <span className="text-[var(--text-secondary)] font-medium">
              Aman Verma
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Engine credit{' '}
            <a
              href="https://www.instagram.com/rohitkunte.ai/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--text-secondary)] hover:text-[var(--accent-amber)] underline underline-offset-2"
            >
              @rohitkunte.ai
            </a>
          </span>
          <span aria-hidden="true">·</span>
          <a
            href="https://github.com/Vanilagy/mediabunny"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--text-secondary)] hover:text-[var(--accent-amber)] underline underline-offset-2"
          >
            Mediabunny (MPL 2.0)
          </a>
        </p>
      </footer>
    </div>
  );
};
