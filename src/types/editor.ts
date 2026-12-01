export type WizardStep = 1 | 2 | 3;
export type ZoomDirection = 'uzaklas' | 'yakinlas';

export interface UploadedImage {
  id: string;
  orderNumber: number;
  filename: string;
  cleanTitle: string;
  objectUrl: string;
  file?: File;
}

export interface TranscriptSegment {
  startSec: number;
  endSec: number;
  text: string;
}

export interface TimingPlanEntry {
  orderNumber: number;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface GeneratedScenePlanItem extends TimingPlanEntry {
  era: string;
  imagePrompt: string;
}

export type DialogueSubtitleKind = 'diyalog' | 'ayet' | 'alinti';

export interface DialogueSubtitleEntry {
  id: string;
  startSec: number;
  endSec: number;
  source: string; // e.g. "Kral", "Rahip", "Kur'an Ayeti", "Tevrat", "İncil"
  text: string;
  kind: DialogueSubtitleKind;
}

export type SubtitleFontFamily =
  | 'Arial'
  | 'Georgia'
  | 'Times New Roman'
  | 'Trebuchet MS'
  | 'Verdana'
  | 'Calibri'
  | 'Segoe UI';

export type SubtitleBgMode = 'box' | 'outline' | 'none';
export type SubtitlePosition = 'bottom' | 'lower_mid' | 'center';
export type SubtitleSourceMode = 'selective' | 'full';

export interface SubtitleStyleConfig {
  fontName: SubtitleFontFamily;
  fontSize: number; // ASS logical font size at 1080p (16..34)
  bold: boolean;
  italic: boolean;
  textColor: string; // Hex color e.g. #FFFFFF
  backgroundMode: SubtitleBgMode;
  backgroundColor: string; // Hex color e.g. #000000
  backgroundOpacity: number; // 0..100
  outlineWidth: number; // 0..4
  position: SubtitlePosition;
  includeSourcePrefix: boolean; // Prepends "Kaynak: " before subtitle line
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleConfig = {
  fontName: 'Georgia',
  fontSize: 22,
  bold: false,
  italic: false,
  textColor: '#FEF3C7',
  backgroundMode: 'box',
  backgroundColor: '#000000',
  backgroundOpacity: 72,
  outlineWidth: 2,
  position: 'bottom',
  includeSourcePrefix: true,
};

export interface ChapterTitleEntry {
  id: string;
  startSec: number; // Exact chapter transition timestamp in seconds
  durationSec: number; // Total visible duration including fade-in & fade-out (e.g. 5.0s)
  title: string; // Main chapter title (e.g. "Babil'in Yükselişi")
  eyebrow?: string; // Optional short eyebrow label (e.g. "BÖLÜM 1" or "M.Ö. 605")
}

export type ChapterTitleVariant =
  | 'sol_serit'
  | 'alt_cizgi'
  | 'etiket_rozet'
  | 'sinematik_cerceve'
  | 'minimal_saf'
  | 'vurgulu_blok';

export interface ChapterTitleStyleConfig {
  variant: ChapterTitleVariant;
  fontName: SubtitleFontFamily;
  fontSize: number; // Logical px at 1080p (22..44)
  bold: boolean;
  italic: boolean;
  textColor: string; // Hex color
  accentColor: string; // Eyebrow / accent bar / badge color
  backgroundColor: string; // Box fill hex color
  backgroundOpacity: number; // 0..100
  fadeInMs: number; // Fade-in (ortaya çıkış) duration in ms (150..950ms, strictly < 1s)
  fadeOutMs: number; // Fade-out (kaybolma) duration in ms (150..950ms, strictly < 1s)
  fadeMs?: number; // Legacy fallback from earlier saved prefs
  defaultDurationSec: number; // Default on-screen duration (3..15s, default 7s)
}

export const DEFAULT_CHAPTER_TITLE_STYLE: ChapterTitleStyleConfig = {
  variant: 'sol_serit',
  fontName: 'Georgia',
  fontSize: 32,
  bold: true,
  italic: false,
  textColor: '#FEF3C7',
  accentColor: '#D99B26',
  backgroundColor: '#0B0F17',
  backgroundOpacity: 82,
  fadeInMs: 550,
  fadeOutMs: 650,
  fadeMs: 600,
  defaultDurationSec: 7,
};

export interface TimelineScene {
  id: string;
  orderNumber: number;
  filename: string;
  cleanTitle: string;
  startSec: number;
  endSec: number;
  durationSec: number; // D_i = endSec - startSec
  renderDurationSec: number; // L_i = D_i + 1.0 (for i < N - 1), D_{N-1} for last clip
  zoomDirection: ZoomDirection;
  startScale: number; // Exact scale at t = 0 of clip L_i
  endScale: number; // Exact scale at t = L_i of clip
  matchedExcerpt: string;
}

export type DeepgramModel = 'nova-3' | 'nova-2';

export interface EditorSettings {
  deepgramApiKey: string; // Optional Deepgram API key override (console.deepgram.com)
  deepgramModel: DeepgramModel; // Deepgram Pre-Recorded Audio model ('nova-3' | 'nova-2')
  alignmentModel: string; // Semantic image-to-transcript alignment model, default 'gemini-4-hydrogen'
  customApiKey: string; // Optional Gemini API key override for image alignment
}

export interface ZoomSpeedPreset {
  id: string;
  label: string;
  speedPerSec: number; // decimal per second, e.g. 0.0025 = 0.25%/sn
  pctLabel: string;
}

export const ZOOM_SPEED_PRESETS: ZoomSpeedPreset[] = [
  { id: 'very_slow', label: 'Çok Yavaş', speedPerSec: 0.0015, pctLabel: '%0.15/sn' },
  { id: 'slow', label: 'Yavaş', speedPerSec: 0.0025, pctLabel: '%0.25/sn' },
  { id: 'medium', label: 'Orta', speedPerSec: 0.0035, pctLabel: '%0.35/sn' },
  { id: 'fast', label: 'Hızlı', speedPerSec: 0.005, pctLabel: '%0.50/sn' },
  { id: 'very_fast', label: 'Çok Hızlı', speedPerSec: 0.0075, pctLabel: '%0.75/sn' },
];

export const DEFAULT_ZOOM_SPEED_PER_SEC = 0.0025; // Yavaş %0.25/sn
export const FIXED_DISSOLVE_SEC = 1.0;
export const MIN_SCENE_DURATION_SEC = 2.0;

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  deepgramApiKey: '',
  deepgramModel: 'nova-3',
  alignmentModel: 'gemini-4-hydrogen',
  customApiKey: '',
};

export interface PlanPreferences {
  maxSceneSec: number;
  targetScenesChoice: number;
  styleDirection: string;
}

export const DEFAULT_PLAN_PREFERENCES: PlanPreferences = {
  maxSceneSec: 60,
  targetScenesChoice: 0,
  styleDirection: '',
};

export interface PersistedUserPreferences {
  zoomSpeedPerSec: number;
  burnSubtitles: boolean;
  subtitleSourceMode: SubtitleSourceMode;
  subtitleStyle: SubtitleStyleConfig;
  burnChapterTitles: boolean;
  chapterTitleStyle: ChapterTitleStyleConfig;
  settings: EditorSettings;
  planPrefs: PlanPreferences;
}

export interface PersistedSession {
  audioFileName: string;
  totalAudioDuration: number;
  zoomSpeedPerSec: number;
  burnSubtitles: boolean;
  subtitleSourceMode?: SubtitleSourceMode;
  subtitleStyle?: SubtitleStyleConfig;
  selectiveSubtitles?: DialogueSubtitleEntry[];
  selectiveSrtFileName?: string;
  burnChapterTitles?: boolean;
  chapterTitleStyle?: ChapterTitleStyleConfig;
  chapterTitles?: ChapterTitleEntry[];
  chapterTitlesFileName?: string;
  alignmentModelUsed: string;
  transcriptSegments: TranscriptSegment[];
  scenes: TimelineScene[];
  settings: EditorSettings;
}
