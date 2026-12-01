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
Belgesel Kurgu Asistani — Yuksek Hizli Tek-Gecisli 16:9 1080p Render Betigi
---------------------------------------------------------------------------
Ozellikler:
- TEK GECISLI SIFIR YENIDEN KODLAMA (Zero Re-encode):
  Her kare sadece 1 kez kodlanir (eski 4 gecisli yonteme gore hem 5-10 kat daha hizli
  hem de 1. nesil goruntu kalitesiyle sifir kalite kaybi).
- Cok cekirdekli paralel render (ThreadPoolExecutor) + otomatik donanim (GPU) hizlandirma
  (NVIDIA NVENC / Apple VideoToolbox / Intel QSV / AMD AMF; yoksa yuksek kaliteli CPU libx264).
- Sabit hizli alt-piksel (sub-pixel) Ken Burns zoom: 1.0 sn dissolve gecisi boyunca
  zoom hizi birebir sabit ve titresimsiz kalir.
- Altyazi (1920x1080 piksel-hassas ASS) ve sol alt bolum basliklari yalnizca metin iceren
  dilimlere dogrudan tek geciste islenir.
- Canli TOPLAM KALAN SURE ve tahmini bitis saati takibi (her sahnede + varsayilan 5 dakikada bir
  otomatik ozet hatirlatma; --eta-interval 10 ile degistirilebilir).
- Orijinal ses dosyasi ASLA yeniden kodlanmaz (-c:a copy):
  * .mp3 / .m4a / .aac -> belgesel_1080p.mp4 (+faststart)
  * .wav / .flac / .aiff -> belgesel_1080p.mov (kayipsiz PCM, Filmora ile tam uyumlu)
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path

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
        print("HATA: Sisteminizde FFmpeg bulunamadi.", flush=True)
        print("Kurulum: Windows icin 'winget install Gyan.FFmpeg', macOS icin 'brew install ffmpeg'.", flush=True)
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
        tail = "\\n".join(proc.stderr.strip().splitlines()[-20:])
        raise RuntimeError(f"HATA ({label}): FFmpeg cikis kodu {proc.returncode}\\n{tail}")


def detect_video_encoder(ffmpeg_bin: str, force_cpu: bool = False) -> tuple[str, list[str], bool]:
    """
    Tests hardware H.264 encoders at real 1920x1080 resolution with a 0.1s probe.
    Returns (display_name, ffmpeg_encoder_args, is_gpu).
    All returned presets produce high-fidelity 1080p yuv420p H.264 compatible with Filmora.
    """
    cpu_args = [
        "-c:v", "libx264",
        "-crf", "18",
        "-preset", "veryfast",
        "-profile:v", "high",
        "-level", "4.1",
        "-pix_fmt", "yuv420p",
    ]
    if force_cpu:
        return ("CPU (libx264 CRF 18 veryfast)", cpu_args, False)

    gpu_candidates: list[tuple[str, list[str]]] = [
        (
            "NVIDIA GPU (h264_nvenc CQ 19)",
            ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-cq", "19", "-b:v", "0", "-profile:v", "high", "-pix_fmt", "yuv420p"],
        ),
        (
            "NVIDIA GPU (h264_nvenc CQ 19 uyumlu)",
            ["-c:v", "h264_nvenc", "-preset", "fast", "-cq", "19", "-b:v", "0", "-pix_fmt", "yuv420p"],
        ),
        (
            "Apple GPU (h264_videotoolbox Q65)",
            ["-c:v", "h264_videotoolbox", "-q:v", "65", "-profile:v", "high", "-pix_fmt", "yuv420p"],
        ),
        (
            "Intel GPU (h264_qsv Q20)",
            ["-c:v", "h264_qsv", "-global_quality", "20", "-preset", "faster", "-profile:v", "high", "-pix_fmt", "yuv420p"],
        ),
        (
            "AMD GPU (h264_amf CQP 19)",
            ["-c:v", "h264_amf", "-rc", "cqp", "-qp_i", "19", "-qp_p", "19", "-quality", "balanced", "-profile:v", "high", "-pix_fmt", "yuv420p"],
        ),
    ]

    for label, enc_args in gpu_candidates:
        probe_cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel", "error",
            "-f", "lavfi",
            "-i", "color=c=black:s=1920x1080:d=0.1:r=30",
            "-frames:v", "3",
            *enc_args,
            "-f", "null",
            "-",
        ]
        try:
            res = subprocess.run(probe_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=12)
            if res.returncode == 0:
                return (label, enc_args, True)
        except Exception:
            continue

    return ("CPU (libx264 CRF 18 veryfast)", cpu_args, False)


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
    alpha = int(round((1.0 - op / 100.0) * 255))
    return f"&H{alpha:02X}{b:02X}{g:02X}{r:02X}"


def _srt_ts_to_ass(h: str, m: str, s: str, ms: str) -> str:
    total_cs = (int(h) * 3600 + int(m) * 60 + int(s)) * 100 + int(round(int(ms) / 10.0))
    ah = total_cs // 360000
    rem = total_cs % 360000
    am = rem // 6000
    rem = rem % 6000
    asec = rem // 100
    acs = rem % 100
    return f"{ah}:{am:02d}:{asec:02d}.{acs:02d}"


def _srt_ts_to_sec(h: str, m: str, s: str, ms: str) -> float:
    return int(h) * 3600.0 + int(m) * 60.0 + int(s) + int(ms) / 1000.0


def _escape_srt_line_to_ass(raw_line: str) -> str:
    s = raw_line.replace("{", "(").replace("}", ")")
    s = re.sub(r"<\\s*i\\s*>", lambda _: "{\\\\i1}", s, flags=re.IGNORECASE)
    s = re.sub(r"<\\s*/\\s*i\\s*>", lambda _: "{\\\\i0}", s, flags=re.IGNORECASE)
    s = re.sub(r"<\\s*b\\s*>", lambda _: "{\\\\b1}", s, flags=re.IGNORECASE)
    s = re.sub(r"<\\s*/\\s*b\\s*>", lambda _: "{\\\\b0}", s, flags=re.IGNORECASE)
    s = re.sub(r"<[^>]+>", "", s)
    return s.strip()


def convert_srt_to_1080p_ass(
    srt_path: Path,
    ass_out_path: Path,
    style_cfg: dict | None,
) -> list[tuple[float, float]]:
    """
    Converts a UTF-8 .SRT file into a true 1920x1080 ASS file (PlayResX=1920, PlayResY=1080)
    so libass renders exact documentary font sizes instead of inflating by 3.75x (288p default).
    Returns active (start_sec, end_sec) intervals for per-segment overlay skipping.
    """
    cfg = style_cfg if isinstance(style_cfg, dict) else {}
    font_name = str(cfg.get("fontName") or "Georgia").replace("'", "").replace(",", "")
    raw_pt = max(12.0, min(48.0, float(cfg.get("fontSize", 22))))
    font_px = max(24, min(80, int(round(raw_pt * 2.0))))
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
        margin_v = 180
    else:
        alignment = 2
        margin_v = 56

    if bg_mode == "box":
        box_color = hex_to_ass_color(bg_hex, bg_opacity)
        border_style = 3
        outline_col = box_color
        back_col = box_color
        outline_val = 8
        shadow_val = 0
    elif bg_mode == "outline":
        border_style = 1
        outline_col = "&H00000000"
        back_col = "&H80000000"
        outline_val = max(2, int(round(outline_w * 1.5)))
        shadow_val = 2
    else:
        border_style = 1
        outline_col = "&H00000000"
        back_col = "&H90000000"
        outline_val = 0
        shadow_val = 2

    header = (
        "[Script Info]\\n"
        "Title: Belgesel Kurgu Asistani - Altyazilar (1080p)\\n"
        "ScriptType: v4.00+\\n"
        "PlayResX: 1920\\n"
        "PlayResY: 1080\\n"
        "WrapStyle: 0\\n"
        "ScaledBorderAndShadow: yes\\n\\n"
        "[V4+ Styles]\\n"
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
        "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
        "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\\n"
        f"Style: Default,{font_name},{font_px},{primary},{primary},{outline_col},{back_col},"
        f"{bold},{italic},0,0,100,100,0,0,{border_style},{outline_val},{shadow_val},"
        f"{alignment},140,140,{margin_v},1\\n\\n"
        "[Events]\\n"
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\\n"
    )

    content = srt_path.read_text(encoding="utf-8-sig", errors="replace").replace("\\r\\n", "\\n").replace("\\r", "\\n")
    ts_re = re.compile(
        r"(\\d{1,2}):(\\d{2}):(\\d{2})[,.](\\d{3})\\s*-->\\s*(\\d{1,2}):(\\d{2}):(\\d{2})[,.](\\d{3})"
    )

    events: list[str] = []
    intervals: list[tuple[float, float]] = []
    for block in re.split(r"\\n\\s*\\n", content.strip()):
        lines = [ln for ln in block.split("\\n") if ln.strip()]
        if not lines:
            continue
        ts_idx = -1
        match = None
        for idx_ln, ln in enumerate(lines[:3]):
            m = ts_re.search(ln)
            if m:
                ts_idx = idx_ln
                match = m
                break
        if match is None:
            continue
        start_ass = _srt_ts_to_ass(match.group(1), match.group(2), match.group(3), match.group(4))
        end_ass = _srt_ts_to_ass(match.group(5), match.group(6), match.group(7), match.group(8))
        s_sec = _srt_ts_to_sec(match.group(1), match.group(2), match.group(3), match.group(4))
        e_sec = _srt_ts_to_sec(match.group(5), match.group(6), match.group(7), match.group(8))
        text_lines = [_escape_srt_line_to_ass(ln) for ln in lines[ts_idx + 1 :]]
        text_lines = [ln for ln in text_lines if ln]
        if not text_lines:
            continue
        ass_text = "\\\\N".join(text_lines)
        events.append(f"Dialogue: 0,{start_ass},{end_ass},Default,,0,0,0,,{ass_text}")
        intervals.append((s_sec, e_sec))

    ass_out_path.write_text(header + "\\n".join(events) + "\\n", encoding="utf-8")
    return intervals


def extract_ass_intervals(ass_path: Path) -> list[tuple[float, float]]:
    """Extracts active (start_sec, end_sec) intervals from an ASS file's Dialogue lines."""
    content = ass_path.read_text(encoding="utf-8-sig", errors="replace")
    dlg_re = re.compile(
        r"^Dialogue:\\s*[^,]+,\\s*(\\d+):(\\d{2}):(\\d{2})\\.(\\d{2}),\\s*(\\d+):(\\d{2}):(\\d{2})\\.(\\d{2}),",
        flags=re.MULTILINE,
    )
    intervals: list[tuple[float, float]] = []
    for m in dlg_re.finditer(content):
        s_sec = int(m.group(1)) * 3600.0 + int(m.group(2)) * 60.0 + int(m.group(3)) + int(m.group(4)) / 100.0
        e_sec = int(m.group(5)) * 3600.0 + int(m.group(6)) * 60.0 + int(m.group(7)) + int(m.group(8)) / 100.0
        intervals.append((s_sec, e_sec))
    if not intervals and "Dialogue:" in content:
        return [(0.0, 1e9)]
    return intervals


def has_overlap(intervals: list[tuple[float, float]], t0: float, t1: float, pad: float = 0.15) -> bool:
    for s, e in intervals:
        if e >= (t0 - pad) and s <= (t1 + pad):
            return True
    return False


def scale_at_frame(start_scale: float, end_scale: float, total_frames: int, frame_idx: int) -> float:
    if total_frames <= 1:
        return start_scale
    t = max(0.0, min(1.0, frame_idx / float(total_frames - 1)))
    return start_scale + (end_scale - start_scale) * t


def build_perspective_chain(
    seg_frames: int,
    seg_s0: float,
    seg_s1: float,
    fps: int,
) -> str:
    """
    Sub-pixel smooth 1920x1080 Ken Burns perspective zoom (zero integer-rounding jitter).
    Operating directly at 1920x1080 yuv420p is ~2.8x faster than 1440p yuv444p + per-frame lanczos
    while preserving full 1080p sharpness and perfectly smooth sub-pixel motion.
    """
    if seg_frames <= 1:
        z_expr = f"{seg_s0:.6f}"
    else:
        z_expr = f"({seg_s0:.6f}+({seg_s1 - seg_s0:.6f})*min(in/{seg_frames - 1},1))"
    x0 = f"(W-W/{z_expr})/2"
    x1 = f"(W+W/{z_expr})/2"
    y0 = f"(H-H/{z_expr})/2"
    y2 = f"(H+H/{z_expr})/2"
    return (
        "scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,"
        "crop=1920:1080,setsar=1,format=yuv420p,"
        f"loop=loop={max(0, seg_frames - 1)}:size=1:start=0,"
        f"setpts=N/({fps}*TB),"
        f"perspective=x0='{x0}':y0='{y0}':x1='{x1}':y1='{y0}':"
        f"x2='{x0}':y2='{y2}':x3='{x1}':y3='{y2}':"
        "interpolation=linear:sense=source:eval=frame"
    )


def build_overlay_suffix(
    t0_sec: float,
    rel_sub_ass: str | None,
    rel_chap_ass: str | None,
) -> str:
    if not rel_sub_ass and not rel_chap_ass:
        return ""
    parts = [f"setpts=PTS+{t0_sec:.6f}/TB"]
    if rel_sub_ass:
        parts.append(f"ass='{rel_sub_ass}'")
    if rel_chap_ass:
        parts.append(f"ass='{rel_chap_ass}'")
    parts.append("setpts=PTS-STARTPTS")
    return "," + ",".join(parts)


def render_segment_job(
    job: dict,
    ffmpeg_bin: str,
    base_dir: Path,
    fps: int,
    enc_args: list[str],
    threads_per_worker: int,
) -> dict:
    kind = job["kind"]
    seg_frames = job["frames"]
    out_path: Path = job["out_path"]
    t0_sec: float = job["t0_sec"]
    overlay_suffix = build_overlay_suffix(t0_sec, job["rel_sub_ass"], job["rel_chap_ass"])

    if kind == "body":
        vf = (
            build_perspective_chain(seg_frames, job["s0"], job["s1"], fps)
            + overlay_suffix
            + f",setsar=1,fps={fps},format=yuv420p"
        )
        cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel", "error",
            "-threads", str(threads_per_worker),
            "-i", str(job["img_a"]),
            "-vf", vf,
            "-frames:v", str(seg_frames),
            "-r", str(fps),
            *enc_args,
            "-video_track_timescale", "30000",
            "-an",
            str(out_path),
        ]
        run_cmd(cmd, f"Sahne {job['scene_num']}: {job['label']}", cwd=base_dir)
    else:
        chain_a = build_perspective_chain(seg_frames, job["a_s0"], job["a_s1"], fps)
        chain_b = build_perspective_chain(seg_frames, job["b_s0"], job["b_s1"], fps)
        trans_dur = seg_frames / float(fps)
        fc = (
            f"[0:v]{chain_a},settb=1/30000,fps={fps},format=yuv420p[va];"
            f"[1:v]{chain_b},settb=1/30000,fps={fps},format=yuv420p[vb];"
            f"[va][vb]xfade=transition=fade:duration={trans_dur:.6f}:offset=0"
            f"{overlay_suffix},setsar=1,fps={fps},format=yuv420p[vout]"
        )
        cmd = [
            ffmpeg_bin,
            "-y",
            "-hide_banner",
            "-loglevel", "error",
            "-threads", str(threads_per_worker),
            "-i", str(job["img_a"]),
            "-i", str(job["img_b"]),
            "-filter_complex", fc,
            "-map", "[vout]",
            "-frames:v", str(seg_frames),
            "-r", str(fps),
            *enc_args,
            "-video_track_timescale", "30000",
            "-an",
            str(out_path),
        ]
        run_cmd(cmd, f"Gecis {job['label']}", cwd=base_dir)

    return job


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(line_buffering=True)
        except Exception:
            pass

    parser = argparse.ArgumentParser(
        description="Belgesel Kurgu Asistani — Yuksek Hizli Tek-Gecisli 1080p Render Betigi"
    )
    parser.add_argument("--no-audio", action="store_true", help="Ses dosyasi olmadan yalnizca goruntu uret.")
    parser.add_argument("--cpu", action="store_true", help="GPU yerine her zaman CPU (libx264) kullan.")
    parser.add_argument("--workers", type=int, default=0, help="Ayni anda calisacak paralel FFmpeg isci sayisi.")
    parser.add_argument(
        "--eta-interval",
        type=float,
        default=5.0,
        help="Toplam kalan sure ozetinin kac dakikada bir tekrar hatirlatilacagi (varsayilan: 5 dk, 0=kapali).",
    )
    args = parser.parse_args()

    base_dir = Path(__file__).resolve().parent
    timeline_path = base_dir / "timeline.json"

    if not timeline_path.exists():
        print("HATA: timeline.json bulunamadi. render.py ile ayni klasorde olmali.", flush=True)
        sys.exit(1)

    ffmpeg_bin = check_ffmpeg()

    with timeline_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    audio_name = "" if args.no_audio else (data.get("audioFile") or "").strip()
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
        print("HATA: timeline.json icinde hic sahne yok.", flush=True)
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
        print("HATA: Asagidaki dosyalar render.py ile ayni klasorde bulunamadi:", flush=True)
        for item in missing[:15]:
            print(f"  - {item}", flush=True)
        if len(missing) > 15:
            print(f"  ... ve {len(missing) - 15} dosya daha.", flush=True)
        sys.exit(1)

    enc_label, enc_args, is_gpu = detect_video_encoder(ffmpeg_bin, force_cpu=args.cpu)
    cpu_cores = os.cpu_count() or 4
    if args.workers > 0:
        workers = max(1, min(12, args.workers))
    elif is_gpu:
        workers = min(3, max(2, cpu_cores // 2))
    else:
        workers = 1 if cpu_cores <= 2 else max(2, min(4, cpu_cores // 2))
    threads_per_worker = max(2, cpu_cores // workers)

    total_scenes = len(scenes)
    total_dur = float(data.get("totalAudioDuration", sum(float(s["durationSec"]) for s in scenes)))
    eta_interval_min = max(0.0, float(args.eta_interval))

    print("=" * 68, flush=True)
    print("Belgesel Kurgu Asistani — Hizli Tek-Gecisli 16:9 1080p Render", flush=True)
    if audio_missing_notice:
        print(
            f"Bilgi        : '{audio_missing_notice}' klasorde bulunamadi -> "
            f"Ses olmadan 16:9 1080p goruntu uretilecek.",
            flush=True,
        )
    if audio_name:
        print(f"Ses Dosyasi  : {audio_name} ({fmt_time(total_dur)}) [Dokunulmadan -c:a copy]", flush=True)
    else:
        print(f"Ses Dosyasi  : Yok (Sessiz 16:9 1080p goruntu · {fmt_time(total_dur)})", flush=True)
    print(f"Gorsel Sayisi: {total_scenes} adet | Cozunurluk: 1920x1080 @ {fps}fps", flush=True)
    print(f"Kodlayici    : {enc_label} | Paralel Isci: {workers} ({threads_per_worker} thread/isci)", flush=True)
    print(f"Zoom Hizi    : %{zoom_speed * 100:.2f}/sn (Sabit Hiz + {dissolve_sec:.1f}s Dissolve, Tek Gecis)", flush=True)
    print(f"Altyazi      : {'ACIK (' + subtitle_name + ')' if burn_subtitles else 'KAPALI'}", flush=True)
    print(f"Bolum Title  : {'ACIK (' + chapters_name + ')' if burn_chapters else 'KAPALI'}", flush=True)
    if eta_interval_min > 0:
        interval_txt = f"{eta_interval_min:g} dakikada bir"
        print(f"Sure Bildirim: Her sahne sonunda + {interval_txt} otomatik TOPLAM KALAN SURE ozeti", flush=True)
    else:
        print("Sure Bildirim: Her sahne sonunda TOPLAM KALAN SURE ozeti", flush=True)
    print("=" * 68, flush=True)

    tmp_dir = base_dir / "_belgesel_render_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    started_at = time.time()

    try:
        # 1) Altyazi ve bolum basliklarini 1080p ASS olarak bir kez hazirla
        sub_intervals: list[tuple[float, float]] = []
        rel_sub_ass: str | None = None
        if burn_subtitles:
            sub_ass_path = tmp_dir / "subtitles_1080p.ass"
            sub_intervals = convert_srt_to_1080p_ass(subtitle_path, sub_ass_path, data.get("subtitleStyle"))
            if sub_intervals:
                rel_sub_ass = sub_ass_path.relative_to(base_dir).as_posix()

        chap_intervals: list[tuple[float, float]] = []
        rel_chap_ass: str | None = None
        if burn_chapters:
            chap_copy_path = tmp_dir / "chapters_burn.ass"
            shutil.copy2(chapters_path, chap_copy_path)
            chap_intervals = extract_ass_intervals(chap_copy_path)
            if chap_intervals:
                rel_chap_ass = chap_copy_path.relative_to(base_dir).as_posix()

        # 2) Kare-hassas (frame-accurate) tek gecisli dilim plani:
        #    [Body 0, Dissolve 0->1, Body 1, Dissolve 1->2, ..., Body N-1]
        #    Toplam kare sayisi timeline ile birebir esittir, sifir kayma!
        boundary_frames = [0]
        cum_sec = 0.0
        for sc in scenes:
            cum_sec += float(sc["durationSec"])
            b = max(boundary_frames[-1] + 2, int(round(cum_sec * fps)))
            boundary_frames.append(b)

        timeline_frames = [boundary_frames[i + 1] - boundary_frames[i] for i in range(total_scenes)]
        base_dissolve_frames = max(0, int(round(dissolve_sec * fps)))
        trans_frames: list[int] = []
        for i in range(total_scenes - 1):
            tf = min(base_dissolve_frames, max(0, timeline_frames[i] - 1), max(0, timeline_frames[i + 1] - 1))
            if tf < 2:
                tf = 0
            trans_frames.append(tf)

        scene_meta: list[dict] = []
        for i, sc in enumerate(scenes):
            head_f = trans_frames[i - 1] if i > 0 else 0
            tail_f = trans_frames[i] if i < total_scenes - 1 else 0
            l_frames = timeline_frames[i] + tail_f
            l_sec = l_frames / float(fps)
            max_scale = min(1.0 + l_sec * zoom_speed, 2.0)
            direction = sc.get("zoomDirection", "uzaklas")
            if direction == "yakinlas":
                s_start, s_end = 1.0, max_scale
            else:
                s_start, s_end = max_scale, 1.0
            scene_meta.append({
                "img_path": base_dir / sc["filename"],
                "filename": sc["filename"],
                "direction": direction,
                "head_f": head_f,
                "tail_f": tail_f,
                "timeline_f": timeline_frames[i],
                "l_frames": l_frames,
                "s_start": s_start,
                "s_end": s_end,
            })

        jobs: list[dict] = []
        ordered_segment_files: list[Path] = []
        seg_counter = 0

        for i in range(total_scenes):
            sm = scene_meta[i]
            body_f = sm["timeline_f"] - sm["head_f"]
            if body_f > 0:
                t0_f = boundary_frames[i] + sm["head_f"]
                t0_sec = t0_f / float(fps)
                t1_sec = (t0_f + body_f) / float(fps)
                out_p = tmp_dir / f"seg_{seg_counter:05d}_body.mp4"
                seg_counter += 1
                ordered_segment_files.append(out_p)
                jobs.append({
                    "kind": "body",
                    "scene_num": i + 1,
                    "label": sm["filename"],
                    "direction": sm["direction"],
                    "img_a": sm["img_path"],
                    "frames": body_f,
                    "work_weight": float(body_f),
                    "s0": scale_at_frame(sm["s_start"], sm["s_end"], sm["l_frames"], sm["head_f"]),
                    "s1": scale_at_frame(sm["s_start"], sm["s_end"], sm["l_frames"], sm["timeline_f"] - 1),
                    "t0_sec": t0_sec,
                    "rel_sub_ass": rel_sub_ass if (rel_sub_ass and has_overlap(sub_intervals, t0_sec, t1_sec)) else None,
                    "rel_chap_ass": rel_chap_ass if (rel_chap_ass and has_overlap(chap_intervals, t0_sec, t1_sec)) else None,
                    "out_path": out_p,
                })

            if i < total_scenes - 1 and trans_frames[i] > 0:
                tf = trans_frames[i]
                sm_next = scene_meta[i + 1]
                t0_f = boundary_frames[i + 1]
                t0_sec = t0_f / float(fps)
                t1_sec = (t0_f + tf) / float(fps)
                out_p = tmp_dir / f"seg_{seg_counter:05d}_xfade.mp4"
                seg_counter += 1
                ordered_segment_files.append(out_p)
                jobs.append({
                    "kind": "dissolve",
                    "scene_num": i + 1,
                    "label": f"{i + 1}->{i + 2}",
                    "img_a": sm["img_path"],
                    "img_b": sm_next["img_path"],
                    "frames": tf,
                    "work_weight": float(tf) * 1.85,
                    "a_s0": scale_at_frame(sm["s_start"], sm["s_end"], sm["l_frames"], sm["timeline_f"]),
                    "a_s1": scale_at_frame(sm["s_start"], sm["s_end"], sm["l_frames"], sm["l_frames"] - 1),
                    "b_s0": scale_at_frame(sm_next["s_start"], sm_next["s_end"], sm_next["l_frames"], 0),
                    "b_s1": scale_at_frame(sm_next["s_start"], sm_next["s_end"], sm_next["l_frames"], tf - 1),
                    "t0_sec": t0_sec,
                    "rel_sub_ass": rel_sub_ass if (rel_sub_ass and has_overlap(sub_intervals, t0_sec, t1_sec)) else None,
                    "rel_chap_ass": rel_chap_ass if (rel_chap_ass and has_overlap(chap_intervals, t0_sec, t1_sec)) else None,
                    "out_path": out_p,
                })

        total_video_frames = boundary_frames[-1]
        total_work_weight = sum(j["work_weight"] for j in jobs)
        total_bodies = sum(1 for j in jobs if j["kind"] == "body")

        progress_lock = threading.Lock()
        done_weight = 0.0
        done_frames = 0
        done_bodies = 0
        last_done_elapsed = 0.0
        stop_heartbeat = threading.Event()

        def format_eta_snapshot() -> tuple[float, float, float | None, str]:
            elapsed = max(0.001, time.time() - started_at)
            pct = (done_weight / total_work_weight * 100.0) if total_work_weight > 0 else 0.0
            if done_weight <= 0.0 or last_done_elapsed <= 0.0:
                return (pct, elapsed, None, "--:--")
            remaining_weight = max(0.0, total_work_weight - done_weight)
            if remaining_weight <= 0.0:
                eta_sec = 4.0
            else:
                base_eta = (last_done_elapsed / done_weight) * remaining_weight
                since_last = max(0.0, elapsed - last_done_elapsed)
                eta_sec = base_eta - since_last
                if eta_sec < 5.0:
                    eta_sec = max(5.0, (elapsed / done_weight) * remaining_weight)
                eta_sec += 4.0
            finish_clock = (datetime.now() + timedelta(seconds=eta_sec)).strftime("%H:%M")
            return (pct, elapsed, eta_sec, finish_clock)

        def heartbeat_loop() -> None:
            interval_sec = eta_interval_min * 60.0
            # Ilk hatirlatmayi en gec 60 sn sonra, sonrakileri secilen aralikta (varsayilan 5 dk) goster
            first_wait = min(60.0, interval_sec)
            if stop_heartbeat.wait(first_wait):
                return
            while not stop_heartbeat.is_set():
                with progress_lock:
                    pct, elapsed, eta_sec, finish_clock = format_eta_snapshot()
                    cur_bodies = done_bodies
                    cur_vid_sec = done_frames / float(fps)
                    tot_vid_sec = total_video_frames / float(fps)
                    now_clock = datetime.now().strftime("%H:%M")
                    eta_line = (
                        f"~{fmt_time(eta_sec)} (Tahmini bitis: {finish_clock})"
                        if eta_sec is not None
                        else "Hesaplaniyor (ilk sahneler isleniyor)..."
                    )
                    print(
                        f"\\n{'=' * 68}\\n"
                        f"[DURUM OZETI - {now_clock}]\\n"
                        f"  Ilerleme          : %{pct:5.1f} ({cur_bodies}/{total_bodies} sahne | "
                        f"{fmt_time(cur_vid_sec)} / {fmt_time(tot_vid_sec)} video)\\n"
                        f"  Gecen Sure        : {fmt_time(elapsed)}\\n"
                        f"  TOPLAM KALAN SURE : {eta_line}\\n"
                        f"{'=' * 68}",
                        flush=True,
                    )
                if stop_heartbeat.wait(interval_sec):
                    break

        heartbeat_thread: threading.Thread | None = None
        if eta_interval_min > 0:
            heartbeat_thread = threading.Thread(target=heartbeat_loop, daemon=True)
            heartbeat_thread.start()

        print(f"\\nTek gecisli paralel render basliyor ({len(jobs)} dilim, {workers} isci)...", flush=True)

        try:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                future_to_job = {
                    pool.submit(
                        render_segment_job,
                        job,
                        ffmpeg_bin,
                        base_dir,
                        fps,
                        enc_args,
                        threads_per_worker,
                    ): job
                    for job in jobs
                }
                for fut in as_completed(future_to_job):
                    finished = fut.result()
                    with progress_lock:
                        done_weight += finished["work_weight"]
                        done_frames += finished["frames"]
                        last_done_elapsed = max(0.001, time.time() - started_at)
                        if finished["kind"] == "body":
                            done_bodies += 1
                            pct, elapsed, eta_sec, finish_clock = format_eta_snapshot()
                            eta_txt = (
                                f"TOPLAM KALAN: ~{fmt_time(eta_sec)} (Bitis ~{finish_clock})"
                                if eta_sec is not None
                                else "TOPLAM KALAN: Hesaplaniyor..."
                            )
                            dir_tr = "Yakinlas" if finished["direction"] == "yakinlas" else "Uzaklas"
                            ov_tags = []
                            if finished["rel_sub_ass"]:
                                ov_tags.append("Altyazi")
                            if finished["rel_chap_ass"]:
                                ov_tags.append("Baslik")
                            ov_str = f" [{'+'.join(ov_tags)}]" if ov_tags else ""
                            print(
                                f"[Sahne {done_bodies:03d}/{total_bodies:03d} | %{pct:5.1f}] "
                                f"{finished['label']} ({dir_tr}{ov_str}) | "
                                f"Gecen: {fmt_time(elapsed)} | {eta_txt}",
                                flush=True,
                            )
        finally:
            stop_heartbeat.set()
            if heartbeat_thread is not None:
                heartbeat_thread.join(timeout=2.0)

        # 3) Kayipsiz (sifir yeniden kodlamali) final birlestirme + orijinal ses (-c:v copy -c:a copy)
        concat_list_path = tmp_dir / "concat_list.txt"
        concat_lines = [f"file '{p.name}'" for p in ordered_segment_files]
        concat_list_path.write_text("\\n".join(concat_lines) + "\\n", encoding="utf-8")

        if audio_path is None:
            final_output = base_dir / "belgesel_1080p.mp4"
            print("\\nTum dilimler kayipsiz (-c:v copy) birlestiriliyor...", flush=True)
            mux_cmd = [
                ffmpeg_bin,
                "-y",
                "-hide_banner",
                "-loglevel", "error",
                "-f", "concat",
                "-safe", "0",
                "-i", str(concat_list_path),
                "-c:v", "copy",
                "-an",
                "-movflags", "+faststart",
                str(final_output),
            ]
        elif audio_path.suffix.lower() in LOSSLESS_AUDIO_EXTS:
            final_output = base_dir / "belgesel_1080p.mov"
            print(
                "\\nTum dilimler kayipsiz (-c:v copy) ve orijinal PCM ses dokunulmadan (-c:a copy) "
                "Filmora uyumlu 'belgesel_1080p.mov' olarak kaydediliyor...",
                flush=True,
            )
            mux_cmd = [
                ffmpeg_bin,
                "-y",
                "-hide_banner",
                "-loglevel", "error",
                "-f", "concat",
                "-safe", "0",
                "-i", str(concat_list_path),
                "-i", str(audio_path),
                "-map", "0:v:0",
                "-map", "1:a:0",
                "-c:v", "copy",
                "-c:a", "copy",
                str(final_output),
            ]
        else:
            final_output = base_dir / "belgesel_1080p.mp4"
            print(
                "\\nTum dilimler kayipsiz (-c:v copy) ve orijinal ses dokunulmadan (-c:a copy) "
                "MP4 videoya birlestiriliyor...",
                flush=True,
            )
            mux_cmd = [
                ffmpeg_bin,
                "-y",
                "-hide_banner",
                "-loglevel", "error",
                "-f", "concat",
                "-safe", "0",
                "-i", str(concat_list_path),
                "-i", str(audio_path),
                "-map", "0:v:0",
                "-map", "1:a:0",
                "-c:v", "copy",
                "-c:a", "copy",
                "-movflags", "+faststart",
                str(final_output),
            ]

        run_cmd(mux_cmd, "Kayipsiz video ve ses birlestirme")

        total_elapsed = time.time() - started_at
        speed_x = (total_video_frames / float(fps)) / max(0.1, total_elapsed)
        print("\\n" + "=" * 68, flush=True)
        print(f"TAMAMLANDI! Cikti dosyasi : {final_output.name}", flush=True)
        print(f"Toplam render suresi      : {fmt_time(total_elapsed)} ({speed_x:.2f}x gercek zamanli)", flush=True)
        print(f"Kullanilan kodlayici      : {enc_label}", flush=True)
        print("Simdi bu dosyayi dogrudan Wondershare Filmora zaman cizelgesine surukleyebilirsiniz.", flush=True)
        print("=" * 68, flush=True)

    except Exception as exc:
        print(f"\\n{exc}", flush=True)
        sys.exit(1)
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

  return `# Belgesel Kurgu Asistanı — Hızlı Tek-Geçişli Render Paketi

Bu paket, **Belgesel Kurgu Asistanı** ile hazırladığınız zaman çizelgesini bilgisayarınızda **tek geçişli, sıfır yeniden kodlamalı** (5–10 kat daha hızlı ve 1. nesil yüksek kaliteli **1920×1080 @ 30fps**, alt-piksel titreşimsiz sabit hızlı Ken Burns + **1.0 sn Dissolve**${cleanAudio ? ', orijinal ses dokunulmadan `-c:a copy`' : ''}) videoya dönüştürmek için gereken ${fileCount} hafif dosyayı içerir.

## Proje Özeti
- **Ses Dosyası:** ${cleanAudio ? `\`${cleanAudio}\` (${formatMMSS(totalAudioDuration)})` : `Belirtilmedi (Yalnızca 16:9 1080p görüntü · ${formatMMSS(totalAudioDuration)})`}
- **Görsel Sayısı:** ${sceneCount} adet
- **Genel Zoom Hızı:** ${formatZoomSpeedPct(zoomSpeedPerSec)} (tüm kliplerde ve 1 sn dissolve boyunca sabit hız)
- **Videoya Gömülü Altyazı:** ${burnSubtitles ? 'Açık (`subtitles.srt` dosyası 1920×1080 piksel-hassas ASS olarak işlenir)' : 'Kapalı'}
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
   - **Otomatik Hızlandırma:** Bilgisayarınızda NVIDIA, Apple Silicon, Intel veya AMD GPU donanım kodlayıcısı varsa otomatik devreye girer; yoksa tüm işlemci çekirdeklerini paralel kullanarak 1. nesil CRF 18 kalitesinde çok daha hızlı render alır.
   - **Toplam Kalan Süre Hatırlatması:** Her sahne sonunda ve varsayılan olarak **5 dakikada bir** toplam kalan süre ile tahmini bitiş saatini otomatik yazdırır. Süreyi değiştirmek için örneğin 10 dakikada bir:
     \`\`\`bash
     python render.py --eta-interval 10
     \`\`\`
   - **Diğer Seçenekler:** Yalnızca CPU kullanmak için \`--cpu\`, paralel işçi sayısını belirlemek için \`--workers 4\`, sessiz çıktı için \`--no-audio\`.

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
