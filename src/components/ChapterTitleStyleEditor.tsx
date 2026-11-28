import React, { useEffect, useState } from 'react';
import { Bold, Italic, Play, Sparkles } from 'lucide-react';
import {
  ChapterTitleEntry,
  ChapterTitleStyleConfig,
  ChapterTitleVariant,
  DEFAULT_CHAPTER_TITLE_STYLE,
  SubtitleFontFamily,
} from '../types/editor';
import { SUBTITLE_FONT_OPTIONS, getSubtitleCssFamily } from './SubtitleStyleEditor';

const MAIN_TEXT_COLORS = [
  { hex: '#FFFFFF', label: 'Beyaz' },
  { hex: '#FEF3C7', label: 'Sıcak Krem' },
  { hex: '#FACC15', label: 'Sarı' },
  { hex: '#000000', label: 'Siyah' },
  { hex: '#94A3B8', label: 'Gri' },
  { hex: '#DC2626', label: 'Kırmızı' },
  { hex: '#2563EB', label: 'Mavi' },
  { hex: '#16A34A', label: 'Yeşil' },
  { hex: '#8B4513', label: 'Kahverengi' },
];

const MAIN_BG_COLORS = [
  { hex: '#000000', label: 'Siyah' },
  { hex: '#0B0F17', label: 'Gece Laciverti' },
  { hex: '#FFFFFF', label: 'Beyaz' },
  { hex: '#64748B', label: 'Gri' },
  { hex: '#DC2626', label: 'Kırmızı' },
  { hex: '#2563EB', label: 'Mavi' },
  { hex: '#16A34A', label: 'Yeşil' },
  { hex: '#78350F', label: 'Kahverengi' },
  { hex: '#FACC15', label: 'Sarı' },
];

const ACCENT_COLORS = [
  { hex: '#D99B26', label: 'Altın Kehribar' },
  { hex: '#FFFFFF', label: 'Beyaz' },
  { hex: '#DC2626', label: 'Kırmızı' },
  { hex: '#2563EB', label: 'Mavi' },
  { hex: '#16A34A', label: 'Yeşil' },
  { hex: '#94A3B8', label: 'Gri' },
  { hex: '#78350F', label: 'Kahverengi' },
  { hex: '#FACC15', label: 'Sarı' },
];

export interface ChapterVariantOption {
  id: ChapterTitleVariant;
  label: string;
  tagline: string;
  recommendedPatch: Partial<ChapterTitleStyleConfig>;
}

export const CHAPTER_VARIANT_OPTIONS: ChapterVariantOption[] = [
  {
    id: 'sol_serit',
    label: 'Belgesel Kutu',
    tagline: 'Sol dikey şerit + koyu kutu (NatGeo / TRT)',
    recommendedPatch: {
      variant: 'sol_serit',
      fontName: 'Georgia',
      textColor: '#FEF3C7',
      accentColor: '#D99B26',
      backgroundColor: '#0B0F17',
      backgroundOpacity: 82,
    },
  },
  {
    id: 'alt_cizgi',
    label: 'BBC Sinematik',
    tagline: 'Kutusuz, ince yatay çizgi (BBC / Apple TV+)',
    recommendedPatch: {
      variant: 'alt_cizgi',
      fontName: 'Georgia',
      textColor: '#FFFFFF',
      accentColor: '#D99B26',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
    },
  },
  {
    id: 'etiket_rozet',
    label: 'Netflix / Vox',
    tagline: 'Üstte renkli etiket + altta net başlık kutusu',
    recommendedPatch: {
      variant: 'etiket_rozet',
      fontName: 'Arial',
      textColor: '#FFFFFF',
      accentColor: '#DC2626',
      backgroundColor: '#000000',
      backgroundOpacity: 84,
    },
  },
  {
    id: 'sinematik_cerceve',
    label: 'Tarih Arşivi',
    tagline: 'İnce çerçeveli klasik belgesel kartı',
    recommendedPatch: {
      variant: 'sinematik_cerceve',
      fontName: 'Times New Roman',
      textColor: '#FEF3C7',
      accentColor: '#D99B26',
      backgroundColor: '#0B0F17',
      backgroundOpacity: 84,
    },
  },
  {
    id: 'vurgulu_blok',
    label: 'Modern Yayın',
    tagline: 'İki katmanlı modern haber/belgesel bloğu (DW)',
    recommendedPatch: {
      variant: 'vurgulu_blok',
      fontName: 'Verdana',
      textColor: '#FFFFFF',
      accentColor: '#2563EB',
      backgroundColor: '#0B0F17',
      backgroundOpacity: 88,
    },
  },
  {
    id: 'minimal_saf',
    label: 'Saf Minimal',
    tagline: 'Sadece net yazı & yumuşak gölge (A24)',
    recommendedPatch: {
      variant: 'minimal_saf',
      fontName: 'Arial',
      textColor: '#FFFFFF',
      accentColor: '#FACC15',
      backgroundColor: '#000000',
      backgroundOpacity: 0,
    },
  },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0,
  };
}

function hexToRgba(hex: string, opacityPct: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, opacityPct / 100));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

/** Returns crisp high-contrast ink color (#0B0F17 or #FFFFFF) for text sitting on an accent badge. */
export function getContrastInk(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0B0F17' : '#FFFFFF';
}

/** Resolves independent fade-in & fade-out durations (ms) with backward compatibility for legacy `fadeMs`. */
export function getChapterFadeTiming(style: Partial<ChapterTitleStyleConfig>): {
  fadeInMs: number;
  fadeOutMs: number;
} {
  const legacy = typeof style.fadeMs === 'number' ? style.fadeMs : 600;
  const fadeInMs = Math.max(
    150,
    Math.min(950, Math.round(typeof style.fadeInMs === 'number' ? style.fadeInMs : legacy))
  );
  const fadeOutMs = Math.max(
    150,
    Math.min(950, Math.round(typeof style.fadeOutMs === 'number' ? style.fadeOutMs : legacy))
  );
  return { fadeInMs, fadeOutMs };
}

/**
 * Evaluates which chapter title is active at playhead time `t` and computes its exact
 * independent fade-in & fade-out opacity (0..1) matching libass `\fad(fadeInMs, fadeOutMs)`.
 */
export function evalChapterTitleAtTime(
  entries: ChapterTitleEntry[],
  t: number,
  fadeInMs: number,
  fadeOutMs?: number
): { entry: ChapterTitleEntry; opacity: number } | null {
  if (entries.length === 0) return null;
  const inSec = Math.max(0.15, Math.min(0.95, (fadeInMs || 550) / 1000));
  const outSec = Math.max(0.15, Math.min(0.95, ((fadeOutMs ?? fadeInMs) || 650) / 1000));

  for (let i = 0; i < entries.length; i++) {
    const ch = entries[i];
    const totalDur = Math.max(1.5, ch.durationSec);
    const endSec = ch.startSec + totalDur;
    if (t >= ch.startSec && t <= endSec) {
      const elapsed = t - ch.startSec;
      const remaining = endSec - t;
      const effIn = Math.min(inSec, totalDur * 0.45);
      const effOut = Math.min(outSec, totalDur * 0.45);
      let opacity = 1;
      if (elapsed < effIn) {
        opacity = elapsed / effIn;
      } else if (remaining < effOut) {
        opacity = remaining / effOut;
      }
      return { entry: ch, opacity: Math.max(0, Math.min(1, opacity)) };
    }
  }
  return null;
}

interface ChapterTitleVisualProps {
  style: ChapterTitleStyleConfig;
  eyebrow?: string;
  title: string;
  scaleFactor?: number;
}

/**
 * Renders the exact lower-left documentary chapter title visual for all 6 modern styles,
 * shared 1:1 between the Style Editor preview and the Step 2 live 16:9 playback stage.
 */
export const ChapterTitleVisual: React.FC<ChapterTitleVisualProps> = ({
  style,
  eyebrow,
  title,
  scaleFactor = 1,
}) => {
  const safe = { ...DEFAULT_CHAPTER_TITLE_STYLE, ...style };
  const variant: ChapterTitleVariant = safe.variant || 'sol_serit';
  const fontFamily = getSubtitleCssFamily(safe.fontName);
  const titlePx = Math.max(12, Math.round(safe.fontSize * 0.52 * scaleFactor));
  const eyebrowPx = Math.max(9, Math.round(titlePx * 0.54));
  const padY = Math.max(5, Math.round(9 * scaleFactor));
  const padX = Math.max(9, Math.round(14 * scaleFactor));
  const cleanEyebrow = (eyebrow || '').trim();
  const cleanTitle = (title || '').trim() || "Babil'in Yükselişi";

  const baseTitleStyle: React.CSSProperties = {
    fontFamily,
    fontSize: `${titlePx}px`,
    fontWeight: safe.bold ? 700 : 400,
    fontStyle: safe.italic ? 'italic' : 'normal',
    color: safe.textColor,
    lineHeight: 1.22,
  };

  const baseEyebrowStyle: React.CSSProperties = {
    fontFamily,
    fontSize: `${eyebrowPx}px`,
    fontWeight: 700,
    letterSpacing: '0.13em',
    textTransform: 'uppercase',
    lineHeight: 1.2,
  };

  if (variant === 'alt_cizgi') {
    // BBC Earth / Apple TV+ editorial lower-third: zero heavy box, crisp horizontal accent divider
    return (
      <div
        style={{
          padding: `${Math.round(4 * scaleFactor)}px ${Math.round(2 * scaleFactor)}px`,
          textShadow: '0 2px 10px rgba(0,0,0,0.85), 0 1px 3px rgba(0,0,0,0.9)',
        }}
      >
        {cleanEyebrow && (
          <div
            style={{
              ...baseEyebrowStyle,
              color: safe.accentColor,
              marginBottom: `${Math.max(4, Math.round(6 * scaleFactor))}px`,
            }}
          >
            {cleanEyebrow}
          </div>
        )}
        <div
          style={{
            height: `${Math.max(2, Math.round(2.5 * scaleFactor))}px`,
            width: `${Math.max(44, Math.round(76 * scaleFactor))}px`,
            backgroundColor: safe.accentColor,
            marginBottom: `${Math.max(5, Math.round(7 * scaleFactor))}px`,
            boxShadow: '0 1px 6px rgba(0,0,0,0.6)',
          }}
        />
        <div style={baseTitleStyle}>{cleanTitle}</div>
      </div>
    );
  }

  if (variant === 'etiket_rozet') {
    // Netflix / Vox stacked badge + crisp title bar
    const badgeInk = getContrastInk(safe.accentColor);
    return (
      <div className="inline-flex flex-col items-start">
        {cleanEyebrow && (
          <div
            style={{
              ...baseEyebrowStyle,
              backgroundColor: safe.accentColor,
              color: badgeInk,
              padding: `${Math.max(2, Math.round(3.5 * scaleFactor))}px ${Math.max(6, Math.round(9 * scaleFactor))}px`,
              borderRadius: '2px',
              marginBottom: `${Math.max(3, Math.round(4 * scaleFactor))}px`,
            }}
          >
            {cleanEyebrow}
          </div>
        )}
        <div
          style={{
            backgroundColor: hexToRgba(safe.backgroundColor, Math.max(45, safe.backgroundOpacity)),
            padding: `${Math.max(4, Math.round(7 * scaleFactor))}px ${padX}px`,
            borderRadius: '2px',
          }}
        >
          <div style={baseTitleStyle}>{cleanTitle}</div>
        </div>
      </div>
    );
  }

  if (variant === 'sinematik_cerceve') {
    // Historical Archive thin framed card with top accent rule
    return (
      <div
        style={{
          backgroundColor: hexToRgba(safe.backgroundColor, Math.max(35, safe.backgroundOpacity)),
          border: `1px solid ${hexToRgba(safe.accentColor, 48)}`,
          borderTop: `${Math.max(2, Math.round(3 * scaleFactor))}px solid ${safe.accentColor}`,
          padding: `${padY}px ${Math.round(padX * 1.1)}px`,
          borderRadius: '2px',
        }}
      >
        {cleanEyebrow && (
          <div
            style={{
              ...baseEyebrowStyle,
              color: safe.accentColor,
              marginBottom: `${Math.max(3, Math.round(4 * scaleFactor))}px`,
            }}
          >
            {cleanEyebrow}
          </div>
        )}
        <div style={baseTitleStyle}>{cleanTitle}</div>
      </div>
    );
  }

  if (variant === 'vurgulu_blok') {
    // Modern DW / Broadcast two-tone stacked graphic blocks
    const badgeInk = getContrastInk(safe.accentColor);
    const barW = Math.max(3, Math.round(4.5 * scaleFactor));
    return (
      <div className="inline-flex flex-col items-start">
        {cleanEyebrow && (
          <div
            style={{
              ...baseEyebrowStyle,
              backgroundColor: safe.accentColor,
              color: badgeInk,
              padding: `${Math.max(2, Math.round(3 * scaleFactor))}px ${Math.max(8, Math.round(11 * scaleFactor))}px`,
            }}
          >
            {cleanEyebrow}
          </div>
        )}
        <div
          style={{
            backgroundColor: hexToRgba(safe.backgroundColor, Math.max(55, safe.backgroundOpacity)),
            borderLeft: `${barW}px solid ${safe.accentColor}`,
            padding: `${Math.max(5, Math.round(8 * scaleFactor))}px ${padX}px`,
          }}
        >
          <div style={baseTitleStyle}>{cleanTitle}</div>
        </div>
      </div>
    );
  }

  if (variant === 'minimal_saf') {
    // A24 / Pure cinema minimal text with fine accent square & soft drop shadow
    return (
      <div
        style={{
          padding: `${Math.round(2 * scaleFactor)}px`,
          textShadow: '0 2px 12px rgba(0,0,0,0.9), 0 1px 3px rgba(0,0,0,0.95)',
        }}
      >
        {cleanEyebrow && (
          <div
            className="flex items-center gap-1.5"
            style={{
              ...baseEyebrowStyle,
              color: safe.accentColor,
              marginBottom: `${Math.max(3, Math.round(4 * scaleFactor))}px`,
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: `${Math.max(4, Math.round(5 * scaleFactor))}px`,
                height: `${Math.max(4, Math.round(5 * scaleFactor))}px`,
                backgroundColor: safe.accentColor,
              }}
            />
            <span>{cleanEyebrow}</span>
          </div>
        )}
        <div style={baseTitleStyle}>{cleanTitle}</div>
      </div>
    );
  }

  // Default: 'sol_serit' — Documentary Box with crisp left accent bar
  const borderLeftPx = Math.max(2, Math.round(3.5 * scaleFactor));
  return (
    <div
      style={{
        backgroundColor: hexToRgba(safe.backgroundColor, safe.backgroundOpacity),
        borderLeft: `${borderLeftPx}px solid ${safe.accentColor}`,
        padding: `${padY}px ${padX}px`,
        borderRadius: '3px',
      }}
    >
      {cleanEyebrow && (
        <div
          style={{
            ...baseEyebrowStyle,
            color: safe.accentColor,
            marginBottom: `${Math.max(2, Math.round(3 * scaleFactor))}px`,
          }}
        >
          {cleanEyebrow}
        </div>
      )}
      <div style={baseTitleStyle}>{cleanTitle}</div>
    </div>
  );
};

interface ChapterTitleStyleEditorProps {
  style: ChapterTitleStyleConfig;
  onChange: (next: ChapterTitleStyleConfig) => void;
  onApplyDurationToAll?: (durationSec: number) => void;
  sampleEyebrow?: string;
  sampleTitle?: string;
  compact?: boolean;
}

export const ChapterTitleStyleEditor: React.FC<ChapterTitleStyleEditorProps> = ({
  style,
  onChange,
  onApplyDurationToAll,
  sampleEyebrow = 'BÖLÜM 1',
  sampleTitle = "Babil'in Yükselişi",
  compact = false,
}) => {
  const [previewOpacity, setPreviewOpacity] = useState(1);
  const [animPhase, setAnimPhase] = useState<'idle' | 'in' | 'hold' | 'out'>('idle');
  const isAnimating = animPhase !== 'idle';

  const { fadeInMs, fadeOutMs } = getChapterFadeTiming(style);
  const activeVariant: ChapterTitleVariant = style.variant || 'sol_serit';
  const usesBoxBackground = activeVariant !== 'alt_cizgi' && activeVariant !== 'minimal_saf';

  const update = (patch: Partial<ChapterTitleStyleConfig>) => {
    onChange({
      ...DEFAULT_CHAPTER_TITLE_STYLE,
      ...style,
      ...patch,
    });
  };

  // Interactive fade test animation: exact fadeInMs -> hold 1.6s -> exact fadeOutMs -> restore
  useEffect(() => {
    if (!isAnimating) return;
    let rafId = 0;
    const inSec = fadeInMs / 1000;
    const outSec = fadeOutMs / 1000;
    const holdSec = 1.6;
    const totalSec = inSec + holdSec + outSec;
    const started = performance.now();

    const tick = (now: number) => {
      const elapsed = (now - started) / 1000;
      if (elapsed >= totalSec + 0.35) {
        setPreviewOpacity(1);
        setAnimPhase('idle');
        return;
      }
      if (elapsed < inSec) {
        setAnimPhase('in');
        setPreviewOpacity(elapsed / inSec);
      } else if (elapsed < inSec + holdSec) {
        setAnimPhase('hold');
        setPreviewOpacity(1);
      } else if (elapsed < totalSec) {
        setAnimPhase('out');
        setPreviewOpacity(Math.max(0, 1 - (elapsed - inSec - holdSec) / outSec));
      } else {
        setPreviewOpacity(0);
      }
      rafId = requestAnimationFrame(tick);
    };

    setPreviewOpacity(0);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isAnimating, fadeInMs, fadeOutMs]);

  return (
    <div className="space-y-4 rounded-md border border-white/[0.08] bg-[#0B0F17]/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-[#F1F5F9]">
          <Sparkles className="h-3.5 w-3.5 text-[#D99B26]" />
          <span>Popüler Modern Bölüm Başlığı Stilleri</span>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
          Giriş {(fadeInMs / 1000).toFixed(2)} sn · Çıkış {(fadeOutMs / 1000).toFixed(2)} sn · {style.defaultDurationSec} sn
        </span>
      </div>

      {/* 6 Popular Modern Documentary Styles Selector */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {CHAPTER_VARIANT_OPTIONS.map((opt) => {
          const selected = activeVariant === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => update(opt.recommendedPatch)}
              className={`rounded-md border px-3 py-2 text-left transition-colors ${
                selected
                  ? 'border-[#D99B26]/70 bg-[#D99B26]/12 text-[#F1F5F9]'
                  : 'border-white/[0.08] bg-[#131924] text-[#CBD5E1] hover:border-white/[0.2] hover:text-[#F1F5F9]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold">{opt.label}</span>
                {selected && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#D99B26]" />
                )}
              </div>
              <p className="mt-0.5 line-clamp-1 text-[10px] text-[#94A3B8]">{opt.tagline}</p>
            </button>
          );
        })}
      </div>

      {/* Live 16:9 Lower-Left Preview */}
      <div className="relative aspect-video w-full overflow-hidden rounded-md border border-white/[0.08] bg-gradient-to-b from-[#1A212E] via-[#12161F] to-[#080B10]">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(ellipse at 65% 35%, rgba(217, 155, 38, 0.14) 0%, rgba(15, 23, 42, 0.2) 55%, rgba(0, 0, 0, 0.8) 100%)',
          }}
        />
        <span className="pointer-events-none absolute left-3 top-2.5 font-mono text-[10px] tracking-wider text-white/40">
          {animPhase === 'in'
            ? `ORTAYA ÇIKIYOR (${(fadeInMs / 1000).toFixed(2)} SN)`
            : animPhase === 'hold'
              ? `EKRANDA (${style.defaultDurationSec} SN)`
              : animPhase === 'out'
                ? `KAYBOLUYOR (${(fadeOutMs / 1000).toFixed(2)} SN)`
                : `SOL ALT · GİRİŞ ${(fadeInMs / 1000).toFixed(2)} SN / ÇIKIŞ ${(fadeOutMs / 1000).toFixed(2)} SN`}
        </span>
        <button
          type="button"
          disabled={isAnimating}
          onClick={() => setAnimPhase('in')}
          className="absolute right-2.5 top-2 flex items-center gap-1 rounded border border-white/[0.14] bg-black/60 px-2 py-1 text-[10px] font-medium text-[#E2E8F0] backdrop-blur-sm transition-colors hover:border-[#D99B26]/60 hover:text-[#F1F5F9] disabled:opacity-50"
        >
          <Play className="h-2.5 w-2.5 fill-current text-[#D99B26]" />
          <span>{isAnimating ? 'Oynatılıyor...' : 'Geçişi İzle'}</span>
        </button>

        {/* Lower-Left Title Box */}
        <div
          className="pointer-events-none absolute bottom-5 left-5 max-w-[78%] sm:bottom-7 sm:left-7"
          style={{ opacity: previewOpacity }}
        >
          <ChapterTitleVisual
            style={style}
            eyebrow={sampleEyebrow}
            title={sampleTitle}
            scaleFactor={compact ? 0.92 : 1.0}
          />
        </div>
      </div>

      {/* Independent Fade-In (Ortaya Çıkış) & Fade-Out (Kaybolma) + Duration Controls */}
      <div className="grid grid-cols-1 gap-3.5 rounded-md border border-white/[0.06] bg-[#131924]/70 p-3 sm:grid-cols-3">
        {/* Fade-In */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#CBD5E1]">Ortaya Çıkış (Fade-In)</label>
            <span className="font-mono tabular-nums text-[#D99B26]">
              {(fadeInMs / 1000).toFixed(2)} sn
            </span>
          </div>
          <input
            type="range"
            aria-label="Ortaya çıkış süresi (ms)"
            min={150}
            max={950}
            step={50}
            value={fadeInMs}
            onChange={(e) => update({ fadeInMs: Number(e.target.value) })}
            className="w-full accent-[#D99B26]"
          />
        </div>

        {/* Fade-Out */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#CBD5E1]">Kaybolma (Fade-Out)</label>
            <span className="font-mono tabular-nums text-[#D99B26]">
              {(fadeOutMs / 1000).toFixed(2)} sn
            </span>
          </div>
          <input
            type="range"
            aria-label="Kaybolma süresi (ms)"
            min={150}
            max={950}
            step={50}
            value={fadeOutMs}
            onChange={(e) => update({ fadeOutMs: Number(e.target.value) })}
            className="w-full accent-[#D99B26]"
          />
        </div>

        {/* Default Visible Duration */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#CBD5E1]">Vars. Görünme Süresi</label>
            <span className="font-mono tabular-nums text-[#D99B26]">
              {style.defaultDurationSec} sn
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              aria-label="Varsayılan ekranda kalma süresi"
              min={3}
              max={15}
              step={0.5}
              value={style.defaultDurationSec}
              onChange={(e) => update({ defaultDurationSec: Number(e.target.value) })}
              className="w-full accent-[#D99B26]"
            />
            {onApplyDurationToAll && (
              <button
                type="button"
                onClick={() => onApplyDurationToAll(style.defaultDurationSec)}
                title="Bu süreyi mevcut tüm bölüm başlıklarına uygula"
                className="shrink-0 rounded border border-white/[0.12] bg-[#0B0F17] px-2 py-0.5 text-[10px] font-medium text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
              >
                Tümüne
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Typography & Color Controls Grid */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {/* Font */}
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-[#94A3B8]">Yazı Tipi (Font)</label>
          <select
            value={style.fontName}
            onChange={(e) => update({ fontName: e.target.value as SubtitleFontFamily })}
            className="w-full rounded-md border border-white/[0.1] bg-[#131924] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#D99B26]/60 focus:outline-none"
          >
            {SUBTITLE_FONT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Font Size + Bold/Italic */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#94A3B8]">Boyut &amp; Stil</label>
            <span className="font-mono tabular-nums text-[#D99B26]">{style.fontSize} px</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => update({ bold: !style.bold })}
              title="Kalın"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border text-xs transition-colors ${
                style.bold
                  ? 'border-[#D99B26]/60 bg-[#D99B26]/20 text-[#F1F5F9]'
                  : 'border-white/[0.1] bg-[#131924] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => update({ italic: !style.italic })}
              title="İtalik"
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded border text-xs transition-colors ${
                style.italic
                  ? 'border-[#D99B26]/60 bg-[#D99B26]/20 text-[#F1F5F9]'
                  : 'border-white/[0.1] bg-[#131924] text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              aria-label="Başlık yazı boyutu"
              min={22}
              max={44}
              step={1}
              value={style.fontSize}
              onChange={(e) => update({ fontSize: Number(e.target.value) })}
              className="w-full accent-[#D99B26]"
            />
          </div>
        </div>

        {/* Accent Color */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#94A3B8]">Vurgu / Etiket Rengi</label>
            <span className="font-mono text-[10px] uppercase text-[#64748B]">{style.accentColor}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {ACCENT_COLORS.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() => update({ accentColor: sw.hex })}
                className={`h-5 w-5 rounded border transition-transform ${
                  style.accentColor.toUpperCase() === sw.hex
                    ? 'scale-110 border-[#D99B26] ring-1 ring-[#D99B26]'
                    : 'border-white/25 hover:scale-105'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
            <input
              type="color"
              title="Özel vurgu rengi seç"
              aria-label="Özel vurgu rengi"
              value={style.accentColor}
              onChange={(e) => update({ accentColor: e.target.value.toUpperCase() })}
              className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
            />
          </div>
        </div>

        {/* Text Color */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#94A3B8]">Yazı Rengi</label>
            <span className="font-mono text-[10px] uppercase text-[#64748B]">{style.textColor}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {MAIN_TEXT_COLORS.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() => update({ textColor: sw.hex })}
                className={`h-5 w-5 rounded border transition-transform ${
                  style.textColor.toUpperCase() === sw.hex
                    ? 'scale-110 border-[#D99B26] ring-1 ring-[#D99B26]'
                    : 'border-white/25 hover:scale-105'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
            <input
              type="color"
              title="Özel yazı rengi seç"
              aria-label="Özel başlık yazı rengi"
              value={style.textColor}
              onChange={(e) => update({ textColor: e.target.value.toUpperCase() })}
              className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
            />
          </div>
        </div>

        {/* Box Color & Opacity */}
        <div className={`space-y-1.5 sm:col-span-2 ${usesBoxBackground ? '' : 'opacity-45'}`}>
          <div className="flex items-center justify-between text-[11px]">
            <label className="font-medium text-[#94A3B8]">
              Kutu Rengi &amp; Opaklık{!usesBoxBackground ? ' (Bu stilde kutusuz)' : ''}
            </label>
            <span className="font-mono tabular-nums text-[#D99B26]">
              {style.backgroundColor} · %{style.backgroundOpacity}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {MAIN_BG_COLORS.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.label}
                  onClick={() => update({ backgroundColor: sw.hex })}
                  className={`h-5 w-5 rounded border transition-transform ${
                    style.backgroundColor.toUpperCase() === sw.hex
                      ? 'scale-110 border-[#D99B26] ring-1 ring-[#D99B26]'
                      : 'border-white/25 hover:scale-105'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
              <input
                type="color"
                title="Özel kutu rengi seç"
                aria-label="Özel başlık kutu rengi"
                value={style.backgroundColor}
                onChange={(e) => update({ backgroundColor: e.target.value.toUpperCase() })}
                className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
              />
            </div>
            <div className="flex min-w-[140px] flex-1 items-center gap-2">
              <span className="text-[10px] text-[#64748B]">Opaklık</span>
              <input
                type="range"
                aria-label="Başlık kutusu opaklığı"
                min={20}
                max={100}
                step={5}
                value={style.backgroundOpacity}
                onChange={(e) => update({ backgroundOpacity: Number(e.target.value) })}
                className="w-full accent-[#D99B26]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
