import {
  ChapterTitleEntry,
  DialogueSubtitleEntry,
  GeneratedScenePlanItem,
  TimingPlanEntry,
  TranscriptSegment,
  UploadedImage,
} from '../types/editor';

const NATURAL_COLLATOR = new Intl.Collator('tr', { numeric: true, sensitivity: 'base' });

/**
 * Extracts leading order number and clean descriptive title from filenames such as:
 *   "1. giris.png" -> orderNumber: 1, cleanTitle: "giris"
 *   "52. sana yazmalari.png" -> orderNumber: 52, cleanTitle: "sana yazmalari"
 *   "003_birmingham-yazmalari.jpg" -> orderNumber: 3, cleanTitle: "birmingham yazmalari"
 */
export function parseImageFilename(filename: string): {
  orderNumber: number;
  hasExplicitNumber: boolean;
  cleanTitle: string;
} {
  const withoutExt = filename.replace(/\.[^.]+$/, '').trim();
  const leadingMatch = withoutExt.match(/^[#(\[\s]*(\d+)\s*[.\-_)\]:\s]*(.*)$/);

  let orderNumber = Number.MAX_SAFE_INTEGER;
  let hasExplicitNumber = false;
  let titleRaw = withoutExt;

  if (leadingMatch) {
    orderNumber = parseInt(leadingMatch[1], 10);
    hasExplicitNumber = true;
    titleRaw = leadingMatch[2] || withoutExt;
  } else {
    const labeledNum = withoutExt.match(
      /(?:sahne|resim|g[öo]rsel|foto|kare|scene|image|img|slide|no|#)\s*[:._\-\s]*(\d+)/i
    );
    if (labeledNum) {
      orderNumber = parseInt(labeledNum[1], 10);
      hasExplicitNumber = true;
    } else {
      const allNums = Array.from(withoutExt.matchAll(/\d+/g)).map((m) => parseInt(m[0], 10));
      const nonYear = allNums.find((n) => n < 1800 || n > 2100);
      const chosen = nonYear ?? allNums[0];
      if (chosen !== undefined) {
        orderNumber = chosen;
        hasExplicitNumber = true;
      }
    }
  }

  const cleanTitle =
    titleRaw
      .replace(/[_-]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim() || withoutExt;

  return { orderNumber, hasExplicitNumber, cleanTitle };
}

/**
 * Strictly sorts uploaded image files numerically (1, 2, ... 10, ... 52, 53), NEVER alphabetically.
 */
export function sortAndParseImages(files: File[]): UploadedImage[] {
  const imageFiles = files.filter(
    (f) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|bmp|tiff?)$/i.test(f.name)
  );

  const parsed = imageFiles.map((file) => {
    const meta = parseImageFilename(file.name);
    return { file, meta };
  });

  parsed.sort((a, b) => {
    if (a.meta.hasExplicitNumber && b.meta.hasExplicitNumber) {
      if (a.meta.orderNumber !== b.meta.orderNumber) {
        return a.meta.orderNumber - b.meta.orderNumber;
      }
    } else if (a.meta.hasExplicitNumber) {
      return -1;
    } else if (b.meta.hasExplicitNumber) {
      return 1;
    }
    return NATURAL_COLLATOR.compare(a.file.name, b.file.name);
  });

  return parsed.map((item, idx) => ({
    id: `img_${idx + 1}_${item.file.name}_${item.file.size}`,
    orderNumber: item.meta.hasExplicitNumber ? item.meta.orderNumber : idx + 1,
    filename: item.file.name,
    cleanTitle: item.meta.cleanTitle,
    objectUrl: URL.createObjectURL(item.file),
    file: item.file,
  }));
}

/**
 * Reads exact audio duration in browser without modifying, normalizing, or re-encoding the file.
 */
export function readAudioDuration(file: File): Promise<{ durationSec: number; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    const fallbackDecodeDuration = async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        try {
          const buf = await file.arrayBuffer();
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
            resolve({
              durationSec: Number(decoded.duration.toFixed(2)),
              objectUrl,
            });
            return;
          }
        } finally {
          await ctx.close().catch(() => undefined);
        }
      } catch {
        // fall through to reject
      }
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Ses dosyasının süresi okunamadı. Geçerli bir MP3, WAV veya M4A dosyası seçin.'));
    };

    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
    };

    audio.onloadedmetadata = () => {
      cleanup();
      if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
        void fallbackDecodeDuration();
        return;
      }
      resolve({
        durationSec: Number(audio.duration.toFixed(2)),
        objectUrl,
      });
    };

    audio.onerror = () => {
      cleanup();
      void fallbackDecodeDuration();
    };

    audio.src = objectUrl;
  });
}

export interface SlicedAudioChunk {
  chunkIndex: number; // 1-based
  totalChunks: number;
  offsetSec: number;
  durationSec: number;
  wavBytes: Uint8Array;
}

function encodeMonoWavBytes(samplesFloat: Float32Array, sampleRate = 16000): Uint8Array {
  const numSamples = samplesFloat.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samplesFloat[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Decodes the documentary audio via Web Audio API and slices it into
 * 5-minute (300s) 16kHz mono 16-bit binary WAV chunks (~9.6 MB each) for fast,
 * drift-free speech transcription. Never alters the user's original audio file.
 */
export async function sliceAudioIntoWavChunks(
  file: File,
  chunkSeconds = 300,
  onDecodeProgress?: (message: string) => void
): Promise<SlicedAudioChunk[]> {
  const yieldTick = () => new Promise<void>((r) => window.setTimeout(r, 0));

  onDecodeProgress?.('Ses dosyası belleğe çözülüyor...');
  await yieldTick();
  const arrayBuffer = await file.arrayBuffer();

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();

  let decoded: AudioBuffer;
  try {
    decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await audioCtx.close().catch(() => undefined);
  }

  const srcRate = decoded.sampleRate;
  const totalDuration = decoded.duration;
  const numChannels = decoded.numberOfChannels;
  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(decoded.getChannelData(ch));
  }

  // 16kHz mono 16-bit PCM = ~9.6 MB per 5-minute chunk (ideal speech clarity for Deepgram)
  const targetRate = 16000;
  const totalChunks = Math.max(1, Math.ceil(totalDuration / chunkSeconds));
  const chunks: SlicedAudioChunk[] = [];

  for (let idx = 0; idx < totalChunks; idx++) {
    const offsetSec = idx * chunkSeconds;
    const endSec = Math.min(totalDuration, offsetSec + chunkSeconds);
    const durationSec = Math.max(0.1, endSec - offsetSec);

    const chunkMinutesLabel =
      chunkSeconds >= 60 && chunkSeconds % 60 === 0
        ? `${chunkSeconds / 60} dakikalık`
        : `${Math.round(chunkSeconds)} saniyelik`;
    onDecodeProgress?.(
      `${chunkMinutesLabel} 16kHz WAV parçaları hazırlanıyor (${idx + 1}/${totalChunks})...`
    );
    await yieldTick();

    const startSample = Math.floor(offsetSec * srcRate);
    const endSample = Math.min(decoded.length, Math.floor(endSec * srcRate));
    const srcLen = Math.max(1, endSample - startSample);
    const outLen = Math.max(1, Math.floor((srcLen / srcRate) * targetRate));
    const outSamples = new Float32Array(outLen);
    const ratio = srcRate / targetRate;

    for (let i = 0; i < outLen; i++) {
      const srcPos = startSample + i * ratio;
      const i0 = Math.min(decoded.length - 1, Math.floor(srcPos));
      const i1 = Math.min(decoded.length - 1, i0 + 1);
      const frac = srcPos - i0;

      let mixed = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const buf = channelData[ch];
        mixed += buf[i0] * (1 - frac) + buf[i1] * frac;
      }
      outSamples[i] = mixed / numChannels;
    }

    chunks.push({
      chunkIndex: idx + 1,
      totalChunks,
      offsetSec: Number(offsetSec.toFixed(2)),
      durationSec: Number(durationSec.toFixed(2)),
      wavBytes: encodeMonoWavBytes(outSamples, targetRate),
    });
  }

  return chunks;
}

function srtTimestampToSec(ts: string): number {
  const m = ts.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return 0;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const ms = parseInt(m[4].padEnd(3, '0'), 10);
  return Number((h * 3600 + min * 60 + sec + ms / 1000).toFixed(2));
}

export function parseSrtToSegments(srtContent: string): TranscriptSegment[] {
  const normalized = srtContent.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx < 0) continue;

    const [startRaw, endRaw] = lines[timeLineIdx].split('-->').map((s) => s.trim());
    const startSec = srtTimestampToSec(startRaw);
    const endSec = Math.max(startSec + 0.1, srtTimestampToSec(endRaw));
    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (text) {
      segments.push({ startSec, endSec, text });
    }
  }

  return segments.sort((a, b) => a.startSec - b.startSec);
}

function secToSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(
    Math.min(999, ms)
  ).padStart(3, '0')}`;
}

export function segmentsToSrt(segments: TranscriptSegment[]): string {
  return segments
    .map(
      (seg, idx) =>
        `${idx + 1}\n${secToSrtTimestamp(seg.startSec)} --> ${secToSrtTimestamp(seg.endSec)}\n${seg.text}`
    )
    .join('\n\n');
}

function parseClockTimestampToSec(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 3) {
    return Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(2));
  }
  if (parts.length === 2) {
    return Number((parts[0] * 60 + parts[1]).toFixed(2));
  }
  return null;
}

function parseExplicitDurationSec(line: string): number | null {
  // Supports e.g. "(17 saniye)", "25 sn", "1 dk 20 sn", "1 dakika 15 saniye"
  const minSecMatch = line.match(
    /(\d+(?:[.,]\d+)?)\s*(?:dakika|dk\.?)\s*(\d+(?:[.,]\d+)?)?\s*(?:saniye|sn\.?)?/i
  );
  if (minSecMatch) {
    const mins = Number(minSecMatch[1].replace(',', '.'));
    const secs = minSecMatch[2] ? Number(minSecMatch[2].replace(',', '.')) : 0;
    if (Number.isFinite(mins) && Number.isFinite(secs)) {
      const total = mins * 60 + secs;
      if (total > 0) return Number(total.toFixed(2));
    }
  }

  const secMatch = line.match(/(?:^|[\s(:=\-])(\d+(?:[.,]\d+)?)\s*(?:saniye|sn\.?|sec(?:onds?)?)\b/i);
  if (secMatch) {
    const secs = Number(secMatch[1].replace(',', '.'));
    if (Number.isFinite(secs) && secs > 0) return Number(secs.toFixed(2));
  }
  return null;
}

const TIME_RANGE_RE =
  /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*(?:-->|->|[-–—])\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;
const CLOCK_START_RE = /^\d{1,2}:\d{2}/;
const TIMING_LABEL_RE = /^(?:zaman|süre|sure|aralık|aralik|time|duration)\s*:/i;
const IGNORED_META_LINE_RE =
  /^(?:prompt|g[öo]rsel\s*promptu?|image\s*prompt|d[öo]nem|era|stil|style|not|note|a[çc][ıi]klama)\s*:/i;
const NUMBERED_HEADING_RE =
  /^(?:(?:sahne|görsel|gorsel|resim|klip|kare)\s*#?\s*)?(\d+)\s*[.):\-]\s*(.+)$/i;

/**
 * Parses a Turkish scene timing plan .txt file such as:
 *   1. Ypsilanti Akıl Hastanesi Koğuşu (1959)
 *   Zaman: 00:00:00 - 00:00:17 (17 saniye)
 *   Dönem: 1959, Michigan ABD
 *   Prompt: ...
 *
 * Also handles single-line entries, MM:SS or HH:MM:SS ranges, markdown bold (**1. ...**),
 * and duration-only lines ("Süre: 17 saniye").
 */
export function parseTimingPlanTxt(txtContent: string): TimingPlanEntry[] {
  const normalized = txtContent.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rawLines = normalized
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^#+\s*/, '')
        .replace(/^\*{1,2}(.+?)\*{1,2}$/, '$1')
        .replace(/^[-•*]\s+/, '')
        .trim()
    )
    .filter(Boolean);

  const entries: TimingPlanEntry[] = [];
  let pending: { orderNumber: number; title: string } | null = null;
  let runningCursor = 0;

  const pushTiming = (
    orderNumber: number,
    title: string,
    startSec: number,
    endSec: number,
    explicitDur: number | null
  ) => {
    const safeStart = Math.max(0, Number(startSec.toFixed(2)));
    let safeEnd = Number(endSec.toFixed(2));
    if (safeEnd <= safeStart && explicitDur && explicitDur > 0) {
      safeEnd = Number((safeStart + explicitDur).toFixed(2));
    }
    const durationSec = Number(Math.max(0.5, safeEnd - safeStart).toFixed(2));
    safeEnd = Number((safeStart + durationSec).toFixed(2));

    entries.push({
      orderNumber,
      title: title.trim() || `Sahne ${orderNumber}`,
      startSec: safeStart,
      endSec: safeEnd,
      durationSec,
    });
    runningCursor = Math.max(runningCursor, safeEnd);
  };

  for (const line of rawLines) {
    if (IGNORED_META_LINE_RE.test(line)) {
      continue;
    }

    const rangeMatch = line.match(TIME_RANGE_RE);
    const explicitDur = parseExplicitDurationSec(line);
    const isTimingLabelLine = TIMING_LABEL_RE.test(line);
    const startsWithClock = CLOCK_START_RE.test(line);

    // Check if this line is a numbered scene header (not a clock timestamp or "Zaman: ...")
    const headingMatch =
      !isTimingLabelLine && !startsWithClock ? line.match(NUMBERED_HEADING_RE) : null;

    if (headingMatch) {
      const orderNumber = parseInt(headingMatch[1], 10);
      const rawTitle = headingMatch[2].trim();

      if (rangeMatch) {
        // Single-line entry: "1. Başlık - 00:00:00 - 00:00:17 (17 saniye)"
        const start = parseClockTimestampToSec(rangeMatch[1]);
        const end = parseClockTimestampToSec(rangeMatch[2]);
        const cleanTitle = rawTitle
          .replace(TIME_RANGE_RE, '')
          .replace(/\(?\s*\d+(?:[.,]\d+)?\s*(?:saniye|sn\.?|dakika|dk\.?)\s*\)?/gi, '')
          .replace(/[\s\-–—|:]+$/, '')
          .trim();

        if (start !== null && end !== null) {
          pushTiming(orderNumber, cleanTitle || rawTitle, start, end, explicitDur);
          pending = null;
          continue;
        }
      }

      if (explicitDur !== null && /saniye|sn\.?|dakika|dk\.?/i.test(rawTitle)) {
        // Single-line duration-only entry: "1. Başlık (17 saniye)"
        const cleanTitle = rawTitle
          .replace(/\(?\s*\d+(?:[.,]\d+)?\s*(?:dakika|dk\.?)\s*\d*\s*(?:saniye|sn\.?)?\s*\)?/gi, '')
          .replace(/\(?\s*\d+(?:[.,]\d+)?\s*(?:saniye|sn\.?)\s*\)?/gi, '')
          .replace(/[\s\-–—|:]+$/, '')
          .trim();
        pushTiming(
          orderNumber,
          cleanTitle || rawTitle,
          runningCursor,
          runningCursor + explicitDur,
          explicitDur
        );
        pending = null;
        continue;
      }

      pending = { orderNumber, title: rawTitle };
      continue;
    }

    if (rangeMatch) {
      const start = parseClockTimestampToSec(rangeMatch[1]);
      const end = parseClockTimestampToSec(rangeMatch[2]);
      if (start !== null && end !== null) {
        const orderNumber = pending ? pending.orderNumber : entries.length + 1;
        const title = pending
          ? pending.title
          : line
              .replace(TIMING_LABEL_RE, '')
              .replace(TIME_RANGE_RE, '')
              .replace(/\(?\s*\d+(?:[.,]\d+)?\s*(?:saniye|sn\.?)\s*\)?/gi, '')
              .trim();
        pushTiming(orderNumber, title, start, end, explicitDur);
        pending = null;
        continue;
      }
    }

    if ((isTimingLabelLine || pending) && explicitDur !== null) {
      const orderNumber = pending ? pending.orderNumber : entries.length + 1;
      const title = pending ? pending.title : `Sahne ${orderNumber}`;
      pushTiming(orderNumber, title, runningCursor, runningCursor + explicitDur, explicitDur);
      pending = null;
    }
  }

  return entries.sort((a, b) => a.orderNumber - b.orderNumber || a.startSec - b.startSec);
}

export function formatHHMMSS(sec: number): string {
  const clamped = Math.max(0, Math.round(sec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Formats generated Hydrogen scenes into a single unified .txt file containing
 * exact scene timestamps (100% compatible with Step 1 .TXT upload) + Nano Banana / Gemini documentary prompts.
 */
export function scenePlanToUnifiedTxt(items: GeneratedScenePlanItem[]): string {
  return items
    .map((item) => {
      const durRounded = Math.max(1, Math.round(item.durationSec));
      const cleanPrompt = item.imagePrompt.replace(/\s+/g, ' ').trim();
      const eraLabel = item.era?.trim() || 'Belgesel Dönemi';
      return [
        `${item.orderNumber}. ${item.title}`,
        `Zaman: ${formatHHMMSS(item.startSec)} - ${formatHHMMSS(item.endSec)} (${durRounded} saniye)`,
        `Dönem: ${eraLabel}`,
        `Prompt: ${cleanPrompt}`,
      ].join('\n');
    })
    .join('\n\n');
}

/**
 * Formats only numbered image prompts for batch image generation tools.
 */
export function scenePlanToPromptsOnlyTxt(items: GeneratedScenePlanItem[]): string {
  return items
    .map((item) => `${item.orderNumber}. ${item.imagePrompt.replace(/\s+/g, ' ').trim()}`)
    .join('\n\n');
}

/**
 * Formats a selective dialogue/scripture subtitle entry for display and SRT export.
 * - Avoids double colons when source already contains a citation colon (e.g. "Bakara: 15 — \"...\"" or "Matta 5:9 — \"...\"").
 * - Uses "Kaynak: ..." for speaker labels (e.g. "Kral: \"...\"").
 * - Returns only the quoted text when source is empty.
 */
export function formatDialogueSubtitleLine(
  entry: Pick<DialogueSubtitleEntry, 'source' | 'text'>,
  includeSourcePrefix = true
): string {
  const cleanText = entry.text.replace(/\s+/g, ' ').trim();
  const cleanSource = entry.source.replace(/[:\s]+$/, '').trim();
  if (!cleanText) return '';
  if (includeSourcePrefix && cleanSource) {
    const sep = cleanSource.includes(':') ? ' — ' : ': ';
    return `${cleanSource}${sep}${cleanText}`;
  }
  return cleanText;
}

/**
 * Converts selective DialogueSubtitleEntry items into standard TranscriptSegment[]
 * ready for live video preview and segmentsToSrt() export.
 */
export function dialogueEntriesToSegments(
  entries: DialogueSubtitleEntry[],
  includeSourcePrefix = true
): TranscriptSegment[] {
  return [...entries]
    .sort((a, b) => a.startSec - b.startSec)
    .map((entry) => ({
      startSec: Number(Math.max(0, entry.startSec).toFixed(2)),
      endSec: Number(Math.max(entry.startSec + 0.5, entry.endSec).toFixed(2)),
      text: formatDialogueSubtitleLine(entry, includeSourcePrefix),
    }))
    .filter((seg) => seg.text.length > 0);
}

/**
 * Converts selective dialogue/scripture entries directly into valid UTF-8 .SRT text.
 */
export function dialogueEntriesToSrt(
  entries: DialogueSubtitleEntry[],
  includeSourcePrefix = true
): string {
  return segmentsToSrt(dialogueEntriesToSegments(entries, includeSourcePrefix));
}

/**
 * Parses flexible user time inputs like "01:24", "00:01:24", "01:24.5", or "84.5" into seconds.
 * Returns null if invalid.
 */
export function parseFlexibleTimeSec(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const val = Number(s);
    return Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : null;
  }
  const parts = s.split(':');
  if (parts.length === 2 || parts.length === 3) {
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      return Number((nums[0] * 60 + nums[1]).toFixed(2));
    }
    return Number((nums[0] * 3600 + nums[1] * 60 + nums[2]).toFixed(2));
  }
  return null;
}

/**
 * Formats documentary chapter titles into a clean, human-readable, Notepad-editable .TXT backup
 * that round-trips 100% losslessly via parseChapterTitlesFile().
 * Format:
 *   1. 00:00:00 (7 sn) | BÖLÜM 1 | İslam Öncesi Hicaz
 */
export function chaptersToTxt(entries: ChapterTitleEntry[]): string {
  const sorted = [...entries]
    .filter((ch) => ch.title.trim().length > 0)
    .sort((a, b) => a.startSec - b.startSec);

  const lines = [
    '# BÖLÜM BAŞLIKLARI (Belgesel Kurgu Asistanı)',
    '# Biçim: Sıra. Başlangıç (Süre sn) | Üst Etiket | Başlık Adı',
    '',
    ...sorted.map((ch, idx) => {
      const dur = Number(Math.max(2, Math.min(15, ch.durationSec || 7)).toFixed(1));
      const durLabel = Number.isInteger(dur) ? String(dur) : dur.toFixed(1);
      const eyebrow = (ch.eyebrow || '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
      const title = ch.title.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
      return eyebrow
        ? `${idx + 1}. ${formatHHMMSS(ch.startSec)} (${durLabel} sn) | ${eyebrow} | ${title}`
        : `${idx + 1}. ${formatHHMMSS(ch.startSec)} (${durLabel} sn) | ${title}`;
    }),
  ];

  return `${lines.join('\n')}\n`;
}

function parseAssClockToSec(ts: string): number | null {
  const m = ts.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const frac = m[4].length === 2 ? parseInt(m[4], 10) / 100 : parseInt(m[4].padEnd(3, '0'), 10) / 1000;
  return Number((h * 3600 + min * 60 + sec + frac).toFixed(2));
}

/**
 * Parses chapter titles from ANY exported backup format:
 * - Our .TXT backup ("1. 00:00:00 (7 sn) | BÖLÜM 1 | Başlık" or "00:08:14 - Başlık")
 * - Our exported .ASS file (chapters.ass / *_bolum_basliklari.ass)
 * - Standard .SRT file
 * - JSON array or timeline.json containing chapterTitles
 */
export function parseChapterTitlesFile(
  rawContent: string,
  defaultDurationSec = 7
): ChapterTitleEntry[] {
  const normalized = rawContent.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const safeDefaultDur = Math.max(2, Math.min(15, defaultDurationSec || 7));
  const now = Date.now();

  // 1. JSON array or timeline.json object
  if (normalized.startsWith('{') || normalized.startsWith('[')) {
    try {
      const parsed = JSON.parse(normalized) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { chapterTitles?: unknown[] }).chapterTitles)
          ? (parsed as { chapterTitles: unknown[] }).chapterTitles
          : null;
      if (list) {
        const out: ChapterTitleEntry[] = [];
        list.forEach((raw, idx) => {
          if (!raw || typeof raw !== 'object') return;
          const item = raw as Record<string, unknown>;
          const title = String(item.title || '').trim();
          const startSec = Number(item.startSec);
          if (!title || !Number.isFinite(startSec) || startSec < 0) return;
          const dur = Number(item.durationSec);
          out.push({
            id: `ch_imp_${now}_${idx}`,
            startSec: Number(startSec.toFixed(2)),
            durationSec: Number.isFinite(dur) ? Math.max(2, Math.min(15, dur)) : safeDefaultDur,
            eyebrow: String(item.eyebrow || '').trim() || undefined,
            title,
          });
        });
        if (out.length > 0) return out.sort((a, b) => a.startSec - b.startSec);
      }
    } catch {
      // Fall through to text parsers
    }
  }

  // 2. ASS file (chapters.ass / *_bolum_basliklari.ass)
  if (/\[Events\]/i.test(normalized) && /^Dialogue:/im.test(normalized)) {
    const grouped = new Map<
      string,
      { startSec: number; durationSec: number; eyebrow?: string; title?: string }
    >();

    for (const line of normalized.split('\n')) {
      if (!/^Dialogue:/i.test(line.trim())) continue;
      // Format: Dialogue: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
      const body = line.replace(/^Dialogue:\s*/i, '');
      const parts: string[] = [];
      let rest = body;
      for (let i = 0; i < 9; i++) {
        const commaIdx = rest.indexOf(',');
        if (commaIdx < 0) break;
        parts.push(rest.slice(0, commaIdx).trim());
        rest = rest.slice(commaIdx + 1);
      }
      if (parts.length < 9) continue;

      const startSec = parseAssClockToSec(parts[1]);
      const endSec = parseAssClockToSec(parts[2]);
      const styleName = parts[3] || '';
      const rawText = rest.trim();

      // Skip vector drawing accent bars
      if (/ChapterAccentBar/i.test(styleName) || /\\p1/i.test(rawText)) continue;
      if (startSec === null) continue;

      const durationSec =
        endSec !== null && endSec > startSec
          ? Number(Math.max(2, Math.min(15, endSec - startSec)).toFixed(1))
          : safeDefaultDur;

      // Split on \N before stripping tags so multi-line eyebrow + title stays distinct
      const rawSegments = rawText
        .split(/\\N/i)
        .map((seg) =>
          seg
            .replace(/\{[^}]*\}/g, '')
            .replace(/^[■•▪]\s*/, '')
            .replace(/\s+/g, ' ')
            .trim()
        )
        .filter(Boolean);

      if (rawSegments.length === 0) continue;

      const bucketKey = `${startSec.toFixed(1)}`;
      const existing = grouped.get(bucketKey) || { startSec, durationSec };

      if (rawSegments.length >= 2) {
        existing.eyebrow = rawSegments[0];
        existing.title = rawSegments.slice(1).join(' ');
      } else if (/ChapterBadge/i.test(styleName) || /\\fsp2/i.test(rawText)) {
        existing.eyebrow = rawSegments[0];
      } else {
        existing.title = rawSegments[0];
      }

      grouped.set(bucketKey, existing);
    }

    const fromAss: ChapterTitleEntry[] = [];
    let idx = 0;
    for (const item of grouped.values()) {
      const finalTitle = (item.title || item.eyebrow || '').trim();
      if (!finalTitle) continue;
      fromAss.push({
        id: `ch_ass_${now}_${idx++}`,
        startSec: item.startSec,
        durationSec: item.durationSec,
        eyebrow: item.title && item.eyebrow ? item.eyebrow : undefined,
        title: finalTitle,
      });
    }
    if (fromAss.length > 0) {
      return fromAss.sort((a, b) => a.startSec - b.startSec);
    }
  }

  // 3. SRT file
  if (/-->/.test(normalized)) {
    const segs = parseSrtToSegments(normalized);
    if (segs.length > 0) {
      return segs.map((seg, idx) => {
        const pipeParts = seg.text
          .split('|')
          .map((p) => p.trim())
          .filter(Boolean);
        const dur = Number(Math.max(2, Math.min(15, seg.endSec - seg.startSec || safeDefaultDur)).toFixed(1));
        return {
          id: `ch_srt_${now}_${idx}`,
          startSec: seg.startSec,
          durationSec: dur,
          eyebrow: pipeParts.length >= 2 ? pipeParts[0] : undefined,
          title: pipeParts.length >= 2 ? pipeParts.slice(1).join(' | ') : seg.text,
        };
      });
    }
  }

  // 4. Clean TXT format:
  //    "1. 00:00:00 (7 sn) | BÖLÜM 1 | İslam Öncesi Hicaz"
  //    "00:08:14 | İlk Vahiy"
  //    "08:14 - İlk Vahiy"
  //    "08:14 İlk Vahiy"
  const out: ChapterTitleEntry[] = [];
  const lines = normalized.split('\n');
  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx].trim();
    if (!rawLine || rawLine.startsWith('#') || rawLine.startsWith('//')) continue;

    // Strip optional leading index ("1. ", "02) ", "#3 ")
    const stripped = rawLine.replace(/^(?:#\s*)?\d+\s*[.):\-]\s*(?=\d{1,2}:\d{2})/, '').trim();

    // Match leading timestamp HH:MM:SS or MM:SS (with optional decimal)
    const tsMatch = stripped.match(/^(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,2})?)\s*(.*)$/);
    if (!tsMatch) continue;

    const startSec = parseFlexibleTimeSec(tsMatch[1]);
    if (startSec === null) continue;

    let remainder = tsMatch[2].trim();
    let durationSec = safeDefaultDur;

    // Optional duration right after timestamp: "(7 sn)" or "(7.5 saniye)" or "7 sn"
    const durMatch = remainder.match(
      /^\(?\s*(\d+(?:[.,]\d+)?)\s*(?:saniye|sn\.?|sec(?:onds?)?)\s*\)?\s*(.*)$/i
    );
    if (durMatch) {
      const parsedDur = Number(durMatch[1].replace(',', '.'));
      if (Number.isFinite(parsedDur) && parsedDur > 0) {
        durationSec = Number(Math.max(2, Math.min(15, parsedDur)).toFixed(1));
      }
      remainder = durMatch[2].trim();
    }

    // Remove leading separator ("|", "-", "–", "—", ":")
    remainder = remainder.replace(/^[|\-–—:]+\s*/, '').trim();
    if (!remainder) continue;

    const pipeParts = remainder
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);

    let eyebrow: string | undefined;
    let title: string;
    if (pipeParts.length >= 2) {
      eyebrow = pipeParts[0];
      title = pipeParts.slice(1).join(' | ');
    } else {
      title = remainder;
    }

    if (!title) continue;
    out.push({
      id: `ch_txt_${now}_${idx}`,
      startSec,
      durationSec,
      eyebrow,
      title,
    });
  }

  return out.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Parses a selective dialogue/scripture .SRT (or JSON backup) back into structured
 * DialogueSubtitleEntry[] without breaking scripture citations like "Bakara: 15 — \"...\"" or "Matta 5:9 — \"...\"".
 */
export function parseSelectiveSrtToEntries(rawContent: string): DialogueSubtitleEntry[] {
  const normalized = rawContent.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];
  const now = Date.now();

  if (normalized.startsWith('[') || normalized.startsWith('{')) {
    try {
      const parsed = JSON.parse(normalized) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { entries?: unknown[] }).entries)
          ? (parsed as { entries: unknown[] }).entries
          : null;
      if (list) {
        const out: DialogueSubtitleEntry[] = [];
        list.forEach((raw, idx) => {
          if (!raw || typeof raw !== 'object') return;
          const item = raw as Record<string, unknown>;
          const text = String(item.text || '').trim();
          const startSec = Number(item.startSec);
          const endSec = Number(item.endSec);
          if (!text || !Number.isFinite(startSec)) return;
          const rawKind = String(item.kind || '');
          const kind = rawKind === 'ayet' || rawKind === 'alinti' ? rawKind : 'diyalog';
          out.push({
            id: `sel_json_${now}_${idx}`,
            startSec: Number(Math.max(0, startSec).toFixed(2)),
            endSec: Number(Math.max(startSec + 0.5, Number.isFinite(endSec) ? endSec : startSec + 3).toFixed(2)),
            source: String(item.source || '').trim(),
            text,
            kind,
          });
        });
        if (out.length > 0) return out.sort((a, b) => a.startSec - b.startSec);
      }
    } catch {
      // fall through to SRT parsing
    }
  }

  const parsed = parseSrtToSegments(normalized);
  if (parsed.length === 0) return [];

  return parsed.map((seg, idx) => {
    const raw = seg.text.trim();
    let source = '';
    let text = raw;
    let kind: DialogueSubtitleEntry['kind'] = 'diyalog';

    // 1. Check em-dash citation format first: "Bakara: 15 — \"...\"" or "Matta 5:9 — \"...\""
    const emDashMatch = raw.match(/^([^"“”]{1,48}?)\s+[—–]\s+(.+)$/);
    if (emDashMatch) {
      source = emDashMatch[1].trim();
      text = emDashMatch[2].trim();
      kind = /\d/.test(source) ? 'ayet' : 'alinti';
    } else {
      // 2. Check standard speaker colon format before any opening quote: "Kral: \"...\""
      const firstQuoteIdx = raw.search(/["“]/);
      const colonIdx = raw.indexOf(':');
      if (colonIdx > 0 && colonIdx <= 36 && (firstQuoteIdx < 0 || colonIdx < firstQuoteIdx)) {
        source = raw.slice(0, colonIdx).trim();
        text = raw.slice(colonIdx + 1).trim();
        kind = /\d/.test(source) ? 'ayet' : 'diyalog';
      } else {
        // 3. No source prefix (e.g., quoted scripture verse without certain citation)
        source = '';
        text = raw;
        kind = 'ayet';
      }
    }

    return {
      id: `sel_srt_${now}_${idx}`,
      startSec: seg.startSec,
      endSec: seg.endSec,
      source,
      text,
      kind,
    };
  });
}
