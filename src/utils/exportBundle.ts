import JSZip from 'jszip';
import {
  ChapterTitleEntry,
  ChapterTitleStyleConfig,
  DEFAULT_CHAPTER_TITLE_STYLE,
  DEFAULT_SUBTITLE_STYLE,
  FIXED_DISSOLVE_SEC,
  SubtitleStyleConfig,
  TimelineScene,
  TranscriptSegment,
} from '../types/editor';
import { formatMMSS, formatZoomSpeedPct } from './timelineMath';
import { segmentsToSrt } from './mediaUtils';

export interface ExportTimelinePayload {
  audioFile: string;
  totalAudioDuration: number;
  zoomSpeedPerSec: number;
  dissolveDurationSec: number;
  resolution: '1920x1080';
  fps: 30;
  burnSubtitles: boolean;
  subtitleFile: string | null;
  subtitleStyle?: SubtitleStyleConfig;
  burnChapterTitles: boolean;
  chapterTitlesFile: string | null;
  chapterTitleStyle?: ChapterTitleStyleConfig;
  chapterTitles?: Array<{
    startSec: number;
    durationSec: number;
    eyebrow?: string;
    title: string;
  }>;
  scenes: Array<{
    orderNumber: number;
    filename: string;
    cleanTitle: string;
    startSec: number;
    endSec: number;
    durationSec: number;
    renderDurationSec: number;
    zoomDirection: 'uzaklas' | 'yakinlas';
    startScale: number;
    endScale: number;
    matchedExcerpt: string;
  }>;
}

function hexToAssColorTs(hex: string, opacityPct = 100): string {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const op = Math.max(0, Math.min(100, opacityPct));
  const alpha = Math.round((1 - op / 100) * 255);
  const toHex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
  return `&H${toHex(alpha)}${toHex(b)}${toHex(g)}${toHex(r)}`;
}

function hexToAssBgrOnly(hex: string): string {
  const clean = (hex || '#D99B26').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const toHex = (n: number) => n.toString(16).toUpperCase().padStart(2, '0');
  return `&H${toHex(b)}${toHex(g)}${toHex(r)}&`;
}

function formatAssTime(sec: number): string {
  const clamped = Math.max(0, sec);
  const totalCs = Math.round(clamped * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function getAssContrastInk(hex: string): string {
  const clean = (hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '&H00170F0B' : '&H00FFFFFF';
}

/**
 * Generates a 1920x1080 UTF-8 ASS overlay file (`chapters.ass`) that renders all 6 modern
 * lower-left documentary chapter title styles with independent smooth sub-1-second
 * fade-in & fade-out (`\fad(fadeInMs,fadeOutMs)`) using libass.
 */
export function generateChaptersAss(
  chapters: ChapterTitleEntry[],
  style: ChapterTitleStyleConfig = DEFAULT_CHAPTER_TITLE_STYLE
): string {
  const safe = { ...DEFAULT_CHAPTER_TITLE_STYLE, ...style };
  const variant = safe.variant || 'sol_serit';
  const fontName = safe.fontName.replace(/,/g, '');
  const titleSize = Math.max(20, Math.min(48, Math.round(safe.fontSize * 1.15)));
  const eyebrowSize = Math.max(14, Math.round(titleSize * 0.54));
  const boldFlag = safe.bold ? -1 : 0;
  const italicFlag = safe.italic ? -1 : 0;
  const primaryCol = hexToAssColorTs(safe.textColor, 100);
  const primaryInline = hexToAssBgrOnly(safe.textColor);
  const accentCol = hexToAssColorTs(safe.accentColor, 100);
  const accentInline = hexToAssBgrOnly(safe.accentColor);
  const badgeInkCol = getAssContrastInk(safe.accentColor);
  const boxCol = hexToAssColorTs(safe.backgroundColor, Math.max(35, safe.backgroundOpacity));
  const shadowCol = '&H99000000';
  const legacyFade = typeof safe.fadeMs === 'number' ? safe.fadeMs : 600;
  const fadeInMs = Math.max(
    150,
    Math.min(950, Math.round(typeof safe.fadeInMs === 'number' ? safe.fadeInMs : legacyFade))
  );
  const fadeOutMs = Math.max(
    150,
    Math.min(950, Math.round(typeof safe.fadeOutMs === 'number' ? safe.fadeOutMs : legacyFade))
  );
  const fadTag = `{\\fad(${fadeInMs},${fadeOutMs})}`;

  const header = `[Script Info]
Title: Belgesel Kurgu Asistani - Bolum Basliklari
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: ChapterBox,${fontName},${titleSize},${primaryCol},${primaryCol},${boxCol},${boxCol},${boldFlag},${italicFlag},0,0,100,100,0,0,3,20,0,1,92,80,96,1
Style: ChapterClean,${fontName},${titleSize},${primaryCol},${primaryCol},&H66000000,${shadowCol},${boldFlag},${italicFlag},0,0,100,100,0,0,1,1.5,2.5,1,84,80,96,1
Style: ChapterBadge,${fontName},${eyebrowSize},${badgeInkCol},${badgeInkCol},${accentCol},${accentCol},-1,0,0,0,100,100,2,0,3,9,0,1,92,80,166,1
Style: ChapterAccentBar,Arial,20,${accentCol},${accentCol},${accentCol},&HFF000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const events: string[] = [];
  const sorted = [...chapters]
    .filter((ch) => ch.title.trim().length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  for (const ch of sorted) {
    const startStr = formatAssTime(ch.startSec);
    const endStr = formatAssTime(ch.startSec + Math.max(1.5, ch.durationSec));
    const cleanTitle = escapeAssText(ch.title);
    const cleanEyebrow = ch.eyebrow ? escapeAssText(ch.eyebrow.toLocaleUpperCase('tr-TR')) : '';
    const barHeight = cleanEyebrow ? Math.round(titleSize + eyebrowSize + 44) : Math.round(titleSize + 38);

    if (variant === 'alt_cizgi') {
      // BBC / Apple TV+: clean shadow text + horizontal accent rule
      if (cleanEyebrow) {
        events.push(
          `Dialogue: 2,${startStr},${endStr},ChapterClean,,84,80,${96 + titleSize + 24},,${fadTag}{\\fs${eyebrowSize}\\c${accentInline}\\b1\\i0\\fsp2}${cleanEyebrow}`
        );
      }
      const lineY = 1080 - (96 + titleSize + 14);
      events.push(
        `Dialogue: 1,${startStr},${endStr},ChapterAccentBar,,0,0,0,,${fadTag}{\\an7\\pos(84,${lineY})\\p1}m 0 0 l 140 0 l 140 4 l 0 4{\\p0}`
      );
      events.push(
        `Dialogue: 2,${startStr},${endStr},ChapterClean,,84,80,96,,${fadTag}${cleanTitle}`
      );
    } else if (variant === 'etiket_rozet' || variant === 'vurgulu_blok') {
      // Stacked solid accent eyebrow badge + contrasting title box (+ left bar for vurgulu_blok)
      if (cleanEyebrow) {
        const badgeMarginV = 96 + titleSize + 32;
        events.push(
          `Dialogue: 2,${startStr},${endStr},ChapterBadge,,92,80,${badgeMarginV},,${fadTag}${cleanEyebrow}`
        );
      }
      if (variant === 'vurgulu_blok') {
        const boxH = Math.round(titleSize + 38);
        const topY = 1080 - 96 - boxH + 18;
        events.push(
          `Dialogue: 3,${startStr},${endStr},ChapterAccentBar,,0,0,0,,${fadTag}{\\an7\\pos(70,${topY})\\p1}m 0 0 l 7 0 l 7 ${boxH} l 0 ${boxH}{\\p0}`
        );
      }
      events.push(
        `Dialogue: 1,${startStr},${endStr},ChapterBox,,92,80,96,,${fadTag}${cleanTitle}`
      );
    } else if (variant === 'minimal_saf') {
      // A24 / Minimal clean typography with accent square marker
      const body = cleanEyebrow
        ? `${fadTag}{\\fs${eyebrowSize}\\c${accentInline}\\b1\\i0\\fsp2}■ ${cleanEyebrow}\\N{\\fs${titleSize}\\c${primaryInline}\\b${safe.bold ? 1 : 0}\\i${safe.italic ? 1 : 0}\\fsp0}${cleanTitle}`
        : `${fadTag}${cleanTitle}`;
      events.push(`Dialogue: 2,${startStr},${endStr},ChapterClean,,84,80,96,,${body}`);
    } else if (variant === 'sinematik_cerceve') {
      // Framed historical card with crisp top accent rule
      const topY = 1080 - 96 - barHeight + 16;
      events.push(
        `Dialogue: 2,${startStr},${endStr},ChapterAccentBar,,0,0,0,,${fadTag}{\\an7\\pos(72,${topY})\\p1}m 0 0 l 220 0 l 220 4 l 0 4{\\p0}`
      );
      const body = cleanEyebrow
        ? `${fadTag}{\\fs${eyebrowSize}\\c${accentInline}\\b1\\i0\\fsp2}${cleanEyebrow}\\N{\\fs${titleSize}\\c${primaryInline}\\b${safe.bold ? 1 : 0}\\i${safe.italic ? 1 : 0}\\fsp0}${cleanTitle}`
        : `${fadTag}${cleanTitle}`;
      events.push(`Dialogue: 1,${startStr},${endStr},ChapterBox,,92,80,96,,${body}`);
    } else {
      // Default 'sol_serit': Documentary translucent box + crisp left vertical accent bar
      const topY = 1080 - 96 - barHeight + 18;
      events.push(
        `Dialogue: 2,${startStr},${endStr},ChapterAccentBar,,0,0,0,,${fadTag}{\\an7\\pos(68,${topY})\\p1}m 0 0 l 7 0 l 7 ${barHeight} l 0 ${barHeight}{\\p0}`
      );
      const body = cleanEyebrow
        ? `${fadTag}{\\fs${eyebrowSize}\\c${accentInline}\\b1\\i0\\fsp2}${cleanEyebrow}\\N{\\fs${titleSize}\\c${primaryInline}\\b${safe.bold ? 1 : 0}\\i${safe.italic ? 1 : 0}\\fsp0}${cleanTitle}`
        : `${fadTag}${cleanTitle}`;
      events.push(`Dialogue: 1,${startStr},${endStr},ChapterBox,,92,80,96,,${body}`);
    }
  }

  return `${header}\n${events.join('\n')}\n`;
}

export function buildTimelineJson(
  audioFileName: string,
  totalAudioDuration: number,
  zoomSpeedPerSec: number,
  scenes: TimelineScene[],
  burnSubtitles = false,
  subtitleStyle: SubtitleStyleConfig = DEFAULT_SUBTITLE_STYLE,
  burnChapterTitles = false,
  chapterTitles: ChapterTitleEntry[] = [],
  chapterTitleStyle: ChapterTitleStyleConfig = DEFAULT_CHAPTER_TITLE_STYLE
): ExportTimelinePayload {
  const includeChapters = burnChapterTitles && chapterTitles.length > 0;
  return {
    audioFile: audioFileName,
    totalAudioDuration,
    zoomSpeedPerSec,
    dissolveDurationSec: FIXED_DISSOLVE_SEC,
    resolution: '1920x1080',
    fps: 30,
    burnSubtitles,
    subtitleFile: burnSubtitles ? 'subtitles.srt' : null,
    ...(burnSubtitles ? { subtitleStyle } : {}),
    burnChapterTitles: includeChapters,
    chapterTitlesFile: includeChapters ? 'chapters.ass' : null,
    ...(includeChapters
      ? {
          chapterTitleStyle,
          chapterTitles: chapterTitles.map((ch) => ({
            startSec: ch.startSec,
            durationSec: ch.durationSec,
            ...(ch.eyebrow?.trim() ? { eyebrow: ch.eyebrow.trim() } : {}),
            title: ch.title.trim(),
          })),
        }
      : {}),
    scenes: scenes.map((sc) => ({
      orderNumber: sc.orderNumber,
      filename: sc.filename,
      cleanTitle: sc.cleanTitle,
      startSec: sc.startSec,
      endSec: sc.endSec,
      durationSec: sc.durationSec,
      renderDurationSec: sc.renderDurationSec,
      zoomDirection: sc.zoomDirection,
      startScale: sc.startScale,
      endScale: sc.endScale,
      matchedExcerpt: sc.matchedExcerpt,
    })),
  };
}

export function generateRenderPy(): string {
  return `#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Belgesel Kurgu Asistani — 16:9 1080p Render Betigi
---------------------------------------------------
Ozellikler:
- Sabit hizli Ken Burns zoom (her klibin gercek render suresi L_i uzerinden hesaplanir;
  boylece 1 saniyelik dissolve gecisinde dahi zoom hizi birebir sabit kalir).
- 1440p (2560x1440) 4:4:4 on-olcekleme + gercek alt-piksel (sub-pixel) perspective zoom
  + Lanczos 1080p indirme ile sifir titresimli, Filmora akiciliginda 1920x1080 @ 30fps cikti.
- 10'ar kliplik bellek-dostu toplu (batched) xfade birlestirme (sifir senkron kaymasi).
- Istege bagli Turkce UTF-8 altyazi gomme (timeline.json icinde burnSubtitles=true ise
  subtitles.srt dosyasi sinematik okunakli stille videoya eklenir).
- Orijinal ses dosyasi ASLA yeniden kodlanmaz (-c:a copy).
  * .mp3 / .m4a / .aac -> belgesel_1080p.mp4 (+faststart)
  * .wav / .flac / .aiff -> belgesel_1080p.mov (kayipsiz PCM, Filmora ile tam uyumlu)
"""

import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

BATCH_SIZE = 10
LOSSLESS_AUDIO_EXTS = {".wav", ".aif", ".aiff", ".flac"}


def fmt_time(seconds: float) -> str:
    s = max(0, int(round(seconds)))
    m, sec = divmod(s, 60)
    h, m = divmod(m, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{sec:02d}"
    return f"{m:02d}:{sec:02d}"


def check_ffmpeg() -> str:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        print("HATA: Sisteminizde FFmpeg bulunamadi.")
        print("Kurulum: Windows icin 'winget install Gyan.FFmpeg', macOS icin 'brew install ffmpeg'.")
        sys.exit(1)
    return ffmpeg_bin


def run_cmd(cmd: list[str], label: str, cwd: Path | None = None) -> None:
    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        cwd=str(cwd) if cwd else None,
    )
    if proc.returncode != 0:
        print(f"\\nHATA ({label}): FFmpeg cikis kodu {proc.returncode}")
        tail = "\\n".join(proc.stderr.strip().splitlines()[-20:])
        print(tail)
        sys.exit(1)


def render_single_clip(
    ffmpeg_bin: str,
    image_path: Path,
    out_path: Path,
    render_duration_sec: float,
    start_scale: float,
    end_scale: float,
    fps: int,
) -> None:
    frames = max(2, int(round(render_duration_sec * fps)))
    # FFmpeg'in zoompan filtresi x/y/w/h koordinatlarini her karede tam sayiya yuvarladigi
    # icin yavas belgesel zoomlarinda titreme (jitter) yapar. Bunun yerine goruntuyu tek sefer
    # 2560x1440 4:4:4 (yuv444p) olarak hazirlayip her karede alt-piksel (sub-pixel) perspective
    # zoom uyguluyor ve Lanczos ile 1920x1080'e indiriyoruz (sifir titreme, maksimum netlik).
    z_expr = f"({start_scale:.6f}+({end_scale - start_scale:.6f})*min(in/{frames - 1},1))"
    x0 = f"(W-W/{z_expr})/2"
    x1 = f"(W+W/{z_expr})/2"
    y0 = f"(H-H/{z_expr})/2"
    y2 = f"(H+H/{z_expr})/2"
    vf = (
        "scale=2560:1440:force_original_aspect_ratio=increase:flags=lanczos,"
        "crop=2560:1440,"
        "format=yuv444p,"
        f"loop=loop={frames - 1}:size=1:start=0,"
        f"setpts=N/({fps}*TB),"
        f"perspective=x0='{x0}':y0='{y0}':x1='{x1}':y1='{y0}':"
        f"x2='{x0}':y2='{y2}':x3='{x1}':y3='{y2}':"
        "interpolation=linear:sense=source:eval=frame,"
        "scale=1920:1080:flags=lanczos,"
        "setsar=1,format=yuv420p"
    )

    cmd = [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(image_path),
        "-vf",
        vf,
        "-frames:v",
        str(frames),
        "-r",
        str(fps),
        "-c:v",
        "libx264",
        "-crf",
        "16",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-video_track_timescale",
        "30000",
        "-an",
        str(out_path),
    ]
    run_cmd(cmd, f"Klip render: {image_path.name}")


def xfade_group(
    ffmpeg_bin: str,
    input_paths: list[Path],
    timeline_durations: list[float],
    dissolve_sec: float,
    out_path: Path,
    fps: int,
    label: str,
) -> None:
    if len(input_paths) == 1:
        shutil.copy2(input_paths[0], out_path)
        return

    cmd = [ffmpeg_bin, "-y", "-hide_banner", "-loglevel", "error"]
    for p in input_paths:
        cmd.extend(["-i", str(p)])

    filter_parts = []
    for idx in range(len(input_paths)):
        filter_parts.append(f"[{idx}:v]settb=1/30000,setpts=PTS-STARTPTS,fps={fps},format=yuv420p[v{idx}]")

    prev_label = "v0"
    cumulative_offset = 0.0
    for idx in range(1, len(input_paths)):
        cumulative_offset += timeline_durations[idx - 1]
        out_label = f"x{idx}" if idx < len(input_paths) - 1 else "vout"
        filter_parts.append(
            f"[{prev_label}][v{idx}]xfade=transition=fade:duration={dissolve_sec:.4f}:offset={cumulative_offset:.4f}[{out_label}]"
        )
        prev_label = out_label

    filter_complex = ";".join(filter_parts)

    cmd.extend([
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
        "-r",
        str(fps),
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-video_track_timescale",
        "30000",
        "-an",
        str(out_path),
    ])
    run_cmd(cmd, label)


def hierarchical_xfade(
    ffmpeg_bin: str,
    clip_paths: list[Path],
    clip_timeline_durations: list[float],
    dissolve_sec: float,
    tmp_dir: Path,
    fps: int,
) -> Path:
    current_paths = clip_paths
    current_durs = clip_timeline_durations
    level = 1

    while len(current_paths) > 1:
        next_paths: list[Path] = []
        next_durs: list[float] = []
        total_batches = (len(current_paths) + BATCH_SIZE - 1) // BATCH_SIZE

        for b_idx in range(total_batches):
            start = b_idx * BATCH_SIZE
            end = min(len(current_paths), start + BATCH_SIZE)
            group_paths = current_paths[start:end]
            group_durs = current_durs[start:end]
            batch_out = tmp_dir / f"xfade_L{level}_B{b_idx + 1:03d}.mp4"

            print(
                f"  [Gecis Katmani {level}] Grup {b_idx + 1}/{total_batches} "
                f"({len(group_paths)} klip) 1.0 sn dissolve ile birlestiriliyor..."
            )
            xfade_group(
                ffmpeg_bin=ffmpeg_bin,
                input_paths=group_paths,
                timeline_durations=group_durs,
                dissolve_sec=dissolve_sec,
                out_path=batch_out,
                fps=fps,
                label=f"Xfade Katman {level} Grup {b_idx + 1}",
            )
            next_paths.append(batch_out)
            next_durs.append(sum(group_durs))

        current_paths = next_paths
        current_durs = next_durs
        level += 1

    return current_paths[0]


def hex_to_ass_color(hex_color: str, opacity_pct: float = 100.0) -> str:
    """Converts #RRGGBB + opacity (0..100%) into ASS &HAABBGGRR format."""
    cleaned = str(hex_color or "#FFFFFF").strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) != 6:
        cleaned = "FFFFFF"
    try:
        r = int(cleaned[0:2], 16)
        g = int(cleaned[2:4], 16)
        b = int(cleaned[4:6], 16)
    except ValueError:
        r, g, b = 255, 255, 255
    op = max(0.0, min(100.0, float(opacity_pct)))
    # In ASS, alpha 00 = fully opaque, FF = fully transparent
    alpha = int(round((1.0 - op / 100.0) * 255))
    return f"&H{alpha:02X}{b:02X}{g:02X}{r:02X}"


def build_ass_force_style(style_cfg: dict | None) -> str:
    cfg = style_cfg if isinstance(style_cfg, dict) else {}
    font_name = str(cfg.get("fontName") or "Georgia").replace("'", "").replace(",", "")
    font_size = max(12, min(48, int(round(float(cfg.get("fontSize", 22))))))
    bold = -1 if cfg.get("bold", False) else 0
    italic = -1 if cfg.get("italic", False) else 0
    primary = hex_to_ass_color(str(cfg.get("textColor") or "#FEF3C7"), 100.0)
    bg_mode = str(cfg.get("backgroundMode") or "box")
    bg_hex = str(cfg.get("backgroundColor") or "#000000")
    bg_opacity = float(cfg.get("backgroundOpacity", 72))
    outline_w = max(0, min(6, int(round(float(cfg.get("outlineWidth", 2))))))
    position = str(cfg.get("position") or "bottom")

    if position == "center":
        alignment = 5
        margin_v = 20
    elif position == "lower_mid":
        alignment = 2
        margin_v = 96
    else:
        alignment = 2
        margin_v = 38

    if bg_mode == "box":
        # In libass BorderStyle=3 (opaque box), OutlineColour controls the box fill & alpha,
        # and Outline sets the box padding around the text.
        box_color = hex_to_ass_color(bg_hex, bg_opacity)
        border_style = 3
        outline_col = box_color
        back_col = box_color
        outline_val = 6
        shadow_val = 0
    elif bg_mode == "outline":
        border_style = 1
        outline_col = "&H00000000"
        back_col = "&H80000000"
        outline_val = max(1, outline_w)
        shadow_val = 1
    else:
        border_style = 1
        outline_col = "&H00000000"
        back_col = "&H90000000"
        outline_val = 0
        shadow_val = 1

    return (
        f"FontName={font_name},FontSize={font_size},Bold={bold},Italic={italic},"
        f"PrimaryColour={primary},OutlineColour={outline_col},BackColour={back_col},"
        f"BorderStyle={border_style},Outline={outline_val},Shadow={shadow_val},"
        f"Alignment={alignment},MarginL=72,MarginR=72,MarginV={margin_v}"
    )


def burn_overlays_onto_video(
    ffmpeg_bin: str,
    input_video: Path,
    out_video: Path,
    base_dir: Path,
    fps: int,
    subtitle_filename: str | None = None,
    subtitle_style: dict | None = None,
    chapters_filename: str | None = None,
) -> None:
    """
    Burns UTF-8 Turkish SRT subtitles and/or fading lower-left ASS chapter titles
    in a single high-quality video pass so there is zero double-encoding.
    Runs with cwd=base_dir and relative filenames so Windows drive letters never break FFmpeg escaping.
    """
    filters: list[str] = []
    if subtitle_filename:
        style = build_ass_force_style(subtitle_style)
        filters.append(f"subtitles='{subtitle_filename}':charenc=UTF-8:force_style='{style}'")
    if chapters_filename:
        filters.append(f"ass='{chapters_filename}'")

    if not filters:
        return

    vf = ",".join(filters)
    cmd = [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(input_video),
        "-vf",
        vf,
        "-r",
        str(fps),
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-an",
        str(out_video),
    ]
    run_cmd(cmd, "Altyazi ve bolum basliklari isleme", cwd=base_dir)


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    timeline_path = base_dir / "timeline.json"

    if not timeline_path.exists():
        print("HATA: timeline.json bulunamadi. render.py ile ayni klasorde olmali.")
        sys.exit(1)

    ffmpeg_bin = check_ffmpeg()

    with timeline_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    no_audio_flag = "--no-audio" in sys.argv[1:]
    audio_name = "" if no_audio_flag else (data.get("audioFile") or "").strip()
    audio_path = (base_dir / audio_name) if audio_name else None
    scenes = data["scenes"]
    fps = int(data.get("fps", 30))
    dissolve_sec = float(data.get("dissolveDurationSec", 1.0))
    zoom_speed = float(data.get("zoomSpeedPerSec", 0.0025))
    burn_subtitles = bool(data.get("burnSubtitles", False))
    subtitle_name = data.get("subtitleFile") or "subtitles.srt"
    subtitle_path = base_dir / subtitle_name
    burn_chapters = bool(data.get("burnChapterTitles", False))
    chapters_name = data.get("chapterTitlesFile") or "chapters.ass"
    chapters_path = base_dir / chapters_name

    if not scenes:
        print("HATA: timeline.json icinde hic sahne yok.")
        sys.exit(1)

    audio_missing_notice = None
    if audio_path is not None and not audio_path.exists():
        audio_missing_notice = audio_name
        audio_path = None
        audio_name = ""

    missing = []
    if burn_subtitles and not subtitle_path.exists():
        missing.append(f"Altyazi dosyasi: {subtitle_name}")
    if burn_chapters and not chapters_path.exists():
        missing.append(f"Bolum basliklari dosyasi: {chapters_name}")
    for sc in scenes:
        img_p = base_dir / sc["filename"]
        if not img_p.exists():
            missing.append(f"Gorsel: {sc['filename']}")

    if missing:
        print("HATA: Asagidaki dosyalar render.py ile ayni klasorde bulunamadi:")
        for item in missing[:15]:
            print(f"  - {item}")
        if len(missing) > 15:
            print(f"  ... ve {len(missing) - 15} dosya daha.")
        sys.exit(1)

    total_scenes = len(scenes)
    total_dur = float(data.get("totalAudioDuration", sum(s["durationSec"] for s in scenes)))
    print("=" * 64)
    print("Belgesel Kurgu Asistani — 16:9 1080p Render Baslatiliyor")
    if audio_missing_notice:
        print(
            f"Bilgi       : '{audio_missing_notice}' klasorde bulunamadi -> "
            f"Ses olmadan 16:9 1080p goruntu uretilecek."
        )
    if audio_name:
        print(f"Ses Dosyasi : {audio_name} ({fmt_time(total_dur)}) [Dokunulmadan -c:a copy]")
    else:
        print(f"Ses Dosyasi : Yok (Sessiz 16:9 1080p goruntu · {fmt_time(total_dur)})")
    print(f"Gorsel Sayisi: {total_scenes} adet")
    print(f"Zoom Hizi   : %{zoom_speed * 100:.2f}/sn (Sabit Hiz, L_i = D_i + {dissolve_sec:.1f}s)")
    print(f"Cozunurluk  : 1920x1080 @ {fps}fps | Dissolve: {dissolve_sec:.1f} sn")
    print(f"Altyazi     : {'ACIK (' + subtitle_name + ')' if burn_subtitles else 'KAPALI'}")
    print(f"Bolum Title : {'ACIK (' + chapters_name + ')' if burn_chapters else 'KAPALI'}")
    print("=" * 64)

    tmp_dir = base_dir / "_belgesel_render_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    started_at = time.time()

    try:
        clip_paths: list[Path] = []
        clip_timeline_durs: list[float] = []

        for idx, sc in enumerate(scenes):
            is_last = idx == total_scenes - 1
            d_i = float(sc["durationSec"])
            l_i = d_i if is_last else d_i + dissolve_sec
            zoom_delta = l_i * zoom_speed
            max_scale = min(1.0 + zoom_delta, 2.0)

            direction = sc.get("zoomDirection", "uzaklas")
            if direction == "yakinlas":
                start_scale, end_scale = 1.0, max_scale
            else:
                start_scale, end_scale = max_scale, 1.0

            clip_out = tmp_dir / f"clip_{idx + 1:04d}.mp4"
            img_path = base_dir / sc["filename"]

            elapsed = time.time() - started_at
            eta_str = ""
            if idx > 0:
                avg_per_clip = elapsed / idx
                eta_str = f" | Tahmini kalan: ~{fmt_time(avg_per_clip * (total_scenes - idx))}"

            dir_tr = "Yakinlas" if direction == "yakinlas" else "Uzaklas"
            print(
                f"[{idx + 1}/{total_scenes}] {sc['filename']} | "
                f"{dir_tr} %{start_scale * 100:.1f} -> %{end_scale * 100:.1f} "
                f"(D={d_i:.1f}s, L={l_i:.1f}s){eta_str}"
            )

            render_single_clip(
                ffmpeg_bin=ffmpeg_bin,
                image_path=img_path,
                out_path=clip_out,
                render_duration_sec=l_i,
                start_scale=start_scale,
                end_scale=end_scale,
                fps=fps,
            )
            clip_paths.append(clip_out)
            clip_timeline_durs.append(d_i)

        print("\\nGorsel klipleri 1.0 saniyelik dissolve ile birlestiriliyor...")
        merged_video = hierarchical_xfade(
            ffmpeg_bin=ffmpeg_bin,
            clip_paths=clip_paths,
            clip_timeline_durations=clip_timeline_durs,
            dissolve_sec=dissolve_sec,
            tmp_dir=tmp_dir,
            fps=fps,
        )

        video_for_mux = merged_video
        if burn_subtitles or burn_chapters:
            subtitle_style = data.get("subtitleStyle")
            overlay_labels = []
            if burn_subtitles:
                overlay_labels.append(f"altyazi ({subtitle_name})")
            if burn_chapters:
                overlay_labels.append(f"sol alt bolum basliklari ({chapters_name})")
            print(f"\\nVideoya isleniyor: {' + '.join(overlay_labels)}...")
            overlaid_video = tmp_dir / "merged_overlaid.mp4"
            burn_overlays_onto_video(
                ffmpeg_bin=ffmpeg_bin,
                input_video=merged_video,
                out_video=overlaid_video,
                base_dir=base_dir,
                fps=fps,
                subtitle_filename=subtitle_name if burn_subtitles else None,
                subtitle_style=subtitle_style,
                chapters_filename=chapters_name if burn_chapters else None,
            )
            video_for_mux = overlaid_video

        if audio_path is None:
            final_output = base_dir / "belgesel_1080p.mp4"
            print("\\nSes dosyasi olmadan yalnizca 16:9 1080p goruntu kaydediliyor...")
            mux_cmd = [
                ffmpeg_bin,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(video_for_mux),
                "-c:v",
                "copy",
                "-an",
                "-movflags",
                "+faststart",
                str(final_output),
            ]
        elif audio_path.suffix.lower() in LOSSLESS_AUDIO_EXTS:
            final_output = base_dir / "belgesel_1080p.mov"
            print(
                "\\nBilgi: Ses dosyaniz kayipsiz PCM (.wav/.flac/.aiff) formatinda oldugu icin "
                "sesi hic sikistirmadan (-c:a copy) korumak adina Filmora uyumlu 'belgesel_1080p.mov' olusturuluyor..."
            )
            mux_cmd = [
                ffmpeg_bin,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(video_for_mux),
                "-i",
                str(audio_path),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "copy",
                str(final_output),
            ]
        else:
            final_output = base_dir / "belgesel_1080p.mp4"
            print("\\nOrijinal ses dokunulmadan (-c:a copy) MP4 videoya ekleniyor...")
            mux_cmd = [
                ffmpeg_bin,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                str(video_for_mux),
                "-i",
                str(audio_path),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "copy",
                "-movflags",
                "+faststart",
                str(final_output),
            ]

        run_cmd(mux_cmd, "Ses ve video birlestirme")

        total_elapsed = time.time() - started_at
        print("\\n" + "=" * 64)
        print(f"TAMAMLANDI! Cikti dosyasi: {final_output.name}")
        print(f"Toplam render suresi     : {fmt_time(total_elapsed)}")
        print("Simdi bu dosyayi dogrudan Wondershare Filmora zaman cizelgesine surukleyebilirsiniz.")
        print("=" * 64)

    finally:
        if tmp_dir.exists():
            shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
`;
}

export function generateExportReadme(
  audioFileName: string,
  totalAudioDuration: number,
  sceneCount: number,
  zoomSpeedPerSec: number,
  burnSubtitles = false,
  burnChapterTitles = false
): string {
  const cleanAudio = audioFileName.trim();
  const isWav = Boolean(cleanAudio) && /\.(wav|aif|aiff|flac)$/i.test(cleanAudio);
  const outName = isWav ? 'belgesel_1080p.mov' : 'belgesel_1080p.mp4';
  const extraFiles: string[] = [];
  if (burnSubtitles) extraFiles.push('`subtitles.srt`');
  if (burnChapterTitles) extraFiles.push('`chapters.ass`');
  const fileCount = 3 + extraFiles.length;
  const extraFilesList = extraFiles.length > 0 ? `, ${extraFiles.join(', ')}` : '';

  return `# Belgesel Kurgu Asistanı — Render Paketi

Bu paket, **Belgesel Kurgu Asistanı** ile hazırladığınız zaman çizelgesini bilgisayarınızda yüksek kalitede (**1920×1080 @ 30fps**, alt-piksel titreşimsiz sabit hızlı Ken Burns + **1.0 sn Dissolve**${cleanAudio ? ', orijinal ses dokunulmadan `-c:a copy`' : ''}) videoya dönüştürmek için gereken ${fileCount} hafif dosyayı içerir.

## Proje Özeti
- **Ses Dosyası:** ${cleanAudio ? `\`${cleanAudio}\` (${formatMMSS(totalAudioDuration)})` : `Belirtilmedi (Yalnızca 16:9 1080p görüntü · ${formatMMSS(totalAudioDuration)})`}
- **Görsel Sayısı:** ${sceneCount} adet
- **Genel Zoom Hızı:** ${formatZoomSpeedPct(zoomSpeedPerSec)} (tüm kliplerde ve 1 sn dissolve boyunca sabit hız)
- **Videoya Gömülü Altyazı:** ${burnSubtitles ? 'Açık (`subtitles.srt` dosyası UTF-8 Türkçe olarak videoya işlenir)' : 'Kapalı'}
- **Bölüm Başlıkları (Sol Alt Title):** ${burnChapterTitles ? 'Açık (`chapters.ass` ile sol altta yumuşak belirme/kaybolma efektiyle işlenir)' : 'Kapalı'}
- **Çıktı Dosyası:** \`${outName}\`${isWav ? ' *(Kayıpsız WAV sesi yeniden kodlamadan korumak için Filmora uyumlu MOV)*' : ''}

## 3 Adımda Video Oluşturma

1. **Dosyaları Medya Klasörüne Koyun:**
   Bu ZIP içindeki \`timeline.json\`, \`render.py\`${extraFilesList} dosyalarını, ${cleanAudio ? `orijinal ses dosyanızın (\`${cleanAudio}\`) ve ` : ''}tüm sıralı görsellerinizin bulunduğu **aynı klasörün içine** kopyalayın.

2. **FFmpeg ve Python 3'ün Kurulu Olduğundan Emin Olun:**
   - **Windows:** PowerShell'de \`winget install Gyan.FFmpeg\` (Python yoksa \`winget install Python.Python.3.12\`)
   - **macOS:** Terminal'de \`brew install ffmpeg\`

3. **Render Betiğini Çalıştırın:**
   Klasörde terminal / komut istemi açıp şu komutu yazın:
   \`\`\`bash
   python render.py
   \`\`\`
   *(macOS veya Linux'ta gerekirse \`python3 render.py\`. Klasörde ses dosyası yoksa veya \`python render.py --no-audio\` yazarsanız hata vermeden otomatik olarak sessiz 16:9 1080p \`belgesel_1080p.mp4\` üretir.)*

## Wondershare Filmora'ya Aktarma
İşlem bittiğinde klasörde oluşan **\`${outName}\`** dosyasını doğrudan Wondershare Filmora'ya sürükleyip bırakın. Görüntü 16:9 1080p, geçişler pürüzsüz ve orijinal belgesel sesiniz tek bir bit bile değişmeden hazır olacaktır.

## Otomatik Transkript Notu (Deepgram)
Uygulama içinde ses dosyalarını otomatik olarak Türkçe metne çevirmek için **Deepgram** (\`nova-3\` / \`nova-2\`) kullanılır. [console.deepgram.com](https://console.deepgram.com) adresinden kredi kartı gerekmeden ücretsiz $200 başlangıç kredili API anahtarı alıp uygulamadaki **Ayarlar** penceresine ekleyebilir veya dilerseniz Adım 1'de hazır \`.srt\` dosyanızı doğrudan yükleyebilirsiniz.
`;
}

export async function downloadKurguPaketiZip(
  audioFileName: string,
  totalAudioDuration: number,
  zoomSpeedPerSec: number,
  scenes: TimelineScene[],
  burnSubtitles = false,
  transcriptSegments: TranscriptSegment[] = [],
  subtitleStyle: SubtitleStyleConfig = DEFAULT_SUBTITLE_STYLE,
  burnChapterTitles = false,
  chapterTitles: ChapterTitleEntry[] = [],
  chapterTitleStyle: ChapterTitleStyleConfig = DEFAULT_CHAPTER_TITLE_STYLE
): Promise<void> {
  const zip = new JSZip();
  const includeSubs = burnSubtitles && transcriptSegments.length > 0;
  const includeChapters = burnChapterTitles && chapterTitles.length > 0;

  const timelinePayload = buildTimelineJson(
    audioFileName,
    totalAudioDuration,
    zoomSpeedPerSec,
    scenes,
    includeSubs,
    subtitleStyle,
    includeChapters,
    chapterTitles,
    chapterTitleStyle
  );

  zip.file('timeline.json', JSON.stringify(timelinePayload, null, 2));
  zip.file('render.py', generateRenderPy());
  if (includeSubs) {
    zip.file('subtitles.srt', segmentsToSrt(transcriptSegments));
  }
  if (includeChapters) {
    zip.file('chapters.ass', generateChaptersAss(chapterTitles, chapterTitleStyle));
  }
  zip.file(
    'README.md',
    generateExportReadme(
      audioFileName,
      totalAudioDuration,
      scenes.length,
      zoomSpeedPerSec,
      includeSubs,
      includeChapters
    )
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kurgu_paketi.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
