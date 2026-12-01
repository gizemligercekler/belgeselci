import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  ArrowLeft,
  FileCode2,
  FileJson,
  BookOpen,
  ShieldCheck,
  Check,
  Copy,
  Subtitles,
  Palette,
  Upload,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Plus,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  ChapterTitleEntry,
  ChapterTitleStyleConfig,
  DialogueSubtitleEntry,
  SubtitleSourceMode,
  SubtitleStyleConfig,
  TimelineScene,
  TranscriptSegment,
} from '../types/editor';
import {
  buildTimelineJson,
  downloadKurguPaketiZip,
  downloadTextFile,
  generateChaptersAss,
  generateExportReadme,
  generateRenderPy,
} from '../utils/exportBundle';
import { chaptersToTxt, segmentsToSrt } from '../utils/mediaUtils';
import { formatMMSS, formatZoomSpeedPct } from '../utils/timelineMath';
import { SubtitleStyleEditor } from './SubtitleStyleEditor';
import {
  ChapterTitleStyleEditor,
  getChapterFadeTiming,
} from './ChapterTitleStyleEditor';

interface Step3ExportProps {
  audioFileName: string;
  totalAudioDuration: number;
  zoomSpeedPerSec: number;
  burnSubtitles: boolean;
  transcriptSegments: TranscriptSegment[];
  selectiveSubtitles: DialogueSubtitleEntry[];
  subtitleSourceMode: SubtitleSourceMode;
  subtitleStyle: SubtitleStyleConfig;
  activeSubtitleSegments: TranscriptSegment[];
  burnChapterTitles: boolean;
  chapterTitles: ChapterTitleEntry[];
  chapterTitleStyle: ChapterTitleStyleConfig;
  scenes: TimelineScene[];
  onChangeAudioFileName: (name: string) => void;
  onToggleSubtitles: (enabled: boolean) => void;
  onChangeSubtitleSourceMode: (mode: SubtitleSourceMode) => void;
  onChangeSubtitleStyle: (style: SubtitleStyleConfig) => void;
  onToggleChapterTitles: (enabled: boolean) => void;
  onChangeChapterTitleStyle: (style: ChapterTitleStyleConfig) => void;
  onChangeChapterTitles: (next: ChapterTitleEntry[]) => void;
  onUploadCustomSelectiveSrt: (file: File) => void;
  onBackToTimeline: () => void;
}

type PreviewTab = 'readme' | 'render' | 'timeline' | 'subtitles' | 'chapters';

export const Step3Export: React.FC<Step3ExportProps> = ({
  audioFileName,
  totalAudioDuration,
  zoomSpeedPerSec,
  burnSubtitles,
  transcriptSegments,
  selectiveSubtitles,
  subtitleSourceMode,
  subtitleStyle,
  activeSubtitleSegments,
  burnChapterTitles,
  chapterTitles,
  chapterTitleStyle,
  scenes,
  onChangeAudioFileName,
  onToggleSubtitles,
  onChangeSubtitleSourceMode,
  onChangeSubtitleStyle,
  onToggleChapterTitles,
  onChangeChapterTitleStyle,
  onChangeChapterTitles,
  onUploadCustomSelectiveSrt,
  onBackToTimeline,
}) => {
  const customSrtInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<PreviewTab>('readme');
  const [showStyleEditor, setShowStyleEditor] = useState(true);
  const [showChapterListEditor, setShowChapterListEditor] = useState(false);
  const [chapterTimeDrafts, setChapterTimeDrafts] = useState<Record<string, string>>({});
  const [showChapterStyleEditor, setShowChapterStyleEditor] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadedOnce, setDownloadedOnce] = useState(false);
  const [copiedTab, setCopiedTab] = useState<PreviewTab | null>(null);

  const hasSubtitlesAvailable = activeSubtitleSegments.length > 0;
  const effectiveBurnSubtitles = burnSubtitles && hasSubtitlesAvailable;
  const hasChaptersAvailable = chapterTitles.length > 0;
  const effectiveBurnChapters = burnChapterTitles && hasChaptersAvailable;
  const { fadeInMs: chFadeInMs, fadeOutMs: chFadeOutMs } = getChapterFadeTiming(chapterTitleStyle);
  const packageFileCount =
    3 + (effectiveBurnSubtitles ? 1 : 0) + (effectiveBurnChapters ? 1 : 0);
  const isUsingSelective =
    subtitleSourceMode === 'selective' && selectiveSubtitles.length > 0;

  const isLosslessAudio = /\.(wav|aif|aiff|flac)$/i.test(audioFileName);
  const outputVideoName = isLosslessAudio ? 'belgesel_1080p.mov' : 'belgesel_1080p.mp4';

  const timelineJsonStr = useMemo(
    () =>
      JSON.stringify(
        buildTimelineJson(
          audioFileName,
          totalAudioDuration,
          zoomSpeedPerSec,
          scenes,
          effectiveBurnSubtitles,
          subtitleStyle,
          effectiveBurnChapters,
          chapterTitles,
          chapterTitleStyle
        ),
        null,
        2
      ),
    [
      audioFileName,
      totalAudioDuration,
      zoomSpeedPerSec,
      scenes,
      effectiveBurnSubtitles,
      subtitleStyle,
      effectiveBurnChapters,
      chapterTitles,
      chapterTitleStyle,
    ]
  );

  const renderPyStr = useMemo(() => generateRenderPy(), []);

  const subtitlesSrtStr = useMemo(
    () => (hasSubtitlesAvailable ? segmentsToSrt(activeSubtitleSegments) : ''),
    [hasSubtitlesAvailable, activeSubtitleSegments]
  );

  const chaptersAssStr = useMemo(
    () => (effectiveBurnChapters ? generateChaptersAss(chapterTitles, chapterTitleStyle) : ''),
    [effectiveBurnChapters, chapterTitles, chapterTitleStyle]
  );

  const readmeStr = useMemo(
    () =>
      generateExportReadme(
        audioFileName,
        totalAudioDuration,
        scenes.length,
        zoomSpeedPerSec,
        effectiveBurnSubtitles,
        effectiveBurnChapters
      ),
    [
      audioFileName,
      totalAudioDuration,
      scenes.length,
      zoomSpeedPerSec,
      effectiveBurnSubtitles,
      effectiveBurnChapters,
    ]
  );

  const currentTab: PreviewTab =
    activeTab === 'subtitles' && !effectiveBurnSubtitles
      ? 'readme'
      : activeTab === 'chapters' && !effectiveBurnChapters
        ? 'readme'
        : activeTab;

  const activeContent =
    currentTab === 'timeline'
      ? timelineJsonStr
      : currentTab === 'render'
        ? renderPyStr
        : currentTab === 'subtitles'
          ? subtitlesSrtStr
          : currentTab === 'chapters'
            ? chaptersAssStr
            : readmeStr;

  const activeFileName =
    currentTab === 'timeline'
      ? 'timeline.json'
      : currentTab === 'render'
        ? 'render.py'
        : currentTab === 'subtitles'
          ? 'subtitles.srt'
          : currentTab === 'chapters'
            ? 'chapters.ass'
            : 'README.md';

  const handleDownloadZip = async () => {
    setIsDownloading(true);
    try {
      await downloadKurguPaketiZip(
        audioFileName,
        totalAudioDuration,
        zoomSpeedPerSec,
        scenes,
        effectiveBurnSubtitles,
        activeSubtitleSegments,
        subtitleStyle,
        effectiveBurnChapters,
        chapterTitles,
        chapterTitleStyle
      );
      setDownloadedOnce(true);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleQuickAddChapter = () => {
    const nextIdx = chapterTitles.length + 1;
    const startSec =
      chapterTitles.length > 0
        ? Math.min(
            Math.max(0, totalAudioDuration - 5),
            Math.round(chapterTitles[chapterTitles.length - 1].startSec + 60)
          )
        : 0;
    const added: ChapterTitleEntry = {
      id: `chapter_step3_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      startSec,
      durationSec: chapterTitleStyle.defaultDurationSec,
      eyebrow: `BÖLÜM ${nextIdx}`,
      title: `Bölüm ${nextIdx}`,
    };
    onChangeChapterTitles([...chapterTitles, added].sort((a, b) => a.startSec - b.startSec));
    onToggleChapterTitles(true);
    setShowChapterListEditor(true);
  };

  const parseChapterTimeInput = (raw: string): number | null => {
    const cleaned = raw.trim().replace(',', '.');
    if (!cleaned) return null;
    if (/^\d+(?:\.\d+)?$/.test(cleaned)) return Math.max(0, Number(cleaned));
    const parts = cleaned.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  };

  const handleUpdateChapterRow = (id: string, patch: Partial<ChapterTitleEntry>) => {
    const next = chapterTitles.map((ch) => (ch.id === id ? { ...ch, ...patch } : ch));
    onChangeChapterTitles(next);
  };

  const handleCommitChapterTime = (id: string) => {
    const draft = chapterTimeDrafts[id];
    if (draft === undefined) return;
    const parsed = parseChapterTimeInput(draft);
    setChapterTimeDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    if (parsed === null) return;
    const clamped =
      totalAudioDuration > 0 ? Math.min(Math.max(0, totalAudioDuration - 1), parsed) : parsed;
    const updated = chapterTitles
      .map((ch) => (ch.id === id ? { ...ch, startSec: Math.round(clamped * 10) / 10 } : ch))
      .sort((a, b) => a.startSec - b.startSec);
    onChangeChapterTitles(updated);
  };

  const handleDeleteChapterRow = (id: string) => {
    onChangeChapterTitles(chapterTitles.filter((ch) => ch.id !== id));
  };

  const handleCopyActive = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopiedTab(currentTab);
      window.setTimeout(() => setCopiedTab(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] space-y-8 px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <p className="font-mono text-xs uppercase tracking-widest text-[#D99B26]">
            Adım 03 / 03
          </p>
          <h1 className="font-display text-2xl font-medium tracking-tight text-[#F1F5F9] sm:text-3xl">
            16:9 1080p Render Paketini İndir
          </h1>
          <p className="max-w-2xl text-sm text-[#94A3B8]">
            Büyük medya dosyaları yeniden indirilmez. Paket yalnızca {packageFileCount} hafif dosya içerir:{' '}
            <span className="font-mono text-[#CBD5E1]">timeline.json</span>,{' '}
            <span className="font-mono text-[#CBD5E1]">render.py</span>
            {effectiveBurnSubtitles && (
              <>
                , <span className="font-mono text-[#CBD5E1]">subtitles.srt</span>
              </>
            )}
            {effectiveBurnChapters && (
              <>
                , <span className="font-mono text-[#CBD5E1]">chapters.ass</span>
              </>
            )}{' '}
            ve <span className="font-mono text-[#CBD5E1]">README.md</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToTimeline}
          className="flex shrink-0 items-center gap-1.5 self-start rounded-md border border-white/[0.1] bg-[#131924] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-white/[0.2] hover:bg-[#1A2230] hover:text-[#F1F5F9] sm:self-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Zaman Çizelgesine Dön</span>
        </button>
      </div>

      {/* Main Export Card */}
      <section className="rounded-lg border border-white/[0.08] bg-[#131924] p-6">
        <div className="grid grid-cols-2 gap-4 border-b border-white/[0.07] pb-6 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <p className="text-[11px] text-[#64748B]">Ses Dosyası</p>
            <p
              className="mt-1 truncate font-mono text-xs text-[#F1F5F9]"
              title={audioFileName || 'Sadece görüntü (ses belirtilmedi)'}
            >
              {audioFileName || 'Sadece görüntü'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#64748B]">Toplam Süre</p>
            <p className="mt-1 font-mono text-xs tabular-nums text-[#F1F5F9]">
              {formatMMSS(totalAudioDuration)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#64748B]">Görsel Sayısı</p>
            <p className="mt-1 font-mono text-xs tabular-nums text-[#F1F5F9]">
              {scenes.length} adet
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#64748B]">Sabit Zoom Hızı</p>
            <p className="mt-1 font-mono text-xs tabular-nums text-[#D99B26]">
              {formatZoomSpeedPct(zoomSpeedPerSec)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#64748B]">Altyazı</p>
            <p className="mt-1 font-mono text-xs text-[#F1F5F9]">
              {effectiveBurnSubtitles
                ? `${isUsingSelective ? 'Seçme' : 'Tam'} (${activeSubtitleSegments.length} satır)`
                : 'Kapalı'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#64748B]">Çıktı Dosyası</p>
            <p className="mt-1 font-mono text-xs text-[#F1F5F9]">{outputVideoName}</p>
          </div>
        </div>

        {/* Optional Burn Subtitles Switch + Source Picker + Visual Style Editor */}
        <div className="mt-5 space-y-3 rounded-md border border-white/[0.07] bg-[#0B0F17]/70 p-4">
          <input
            ref={customSrtInputRef}
            type="file"
            accept=".srt,text/plain"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadCustomSelectiveSrt(file);
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Subtitles
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  effectiveBurnSubtitles ? 'text-[#D99B26]' : 'text-[#64748B]'
                }`}
              />
              <div>
                <p className="text-xs font-medium text-[#E2E8F0]">
                  Videoya Altyazı Göm (İsteğe Bağlı)
                </p>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                  Açık olduğunda pakete <span className="font-mono text-[#CBD5E1]">subtitles.srt</span> ve seçtiğiniz
                  yazı stili eklenir; <span className="font-mono text-[#CBD5E1]">render.py</span> 1080p videoya birebir işler.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => customSrtInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#131924] px-2.5 py-1.5 text-xs text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
              >
                <Upload className="h-3.5 w-3.5 text-[#D99B26]" />
                <span>Özel .SRT Yükle</span>
              </button>

              {hasSubtitlesAvailable && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={effectiveBurnSubtitles}
                  onClick={() => onToggleSubtitles(!burnSubtitles)}
                  className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    effectiveBurnSubtitles
                      ? 'border-[#D99B26]/60 bg-[#D99B26]/15 text-[#F1F5F9]'
                      : 'border-white/[0.1] bg-[#131924] text-[#94A3B8] hover:border-white/[0.2] hover:text-[#F1F5F9]'
                  }`}
                >
                  <span>{effectiveBurnSubtitles ? 'Altyazı Açık' : 'Altyazı Kapalı'}</span>
                </button>
              )}
            </div>
          </div>

          {effectiveBurnSubtitles && (
            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              {/* Source Switcher + Style Editor Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap rounded-md border border-white/[0.08] bg-[#131924] p-0.5">
                  {selectiveSubtitles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeSubtitleSourceMode('selective')}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        isUsingSelective
                          ? 'bg-[#D99B26]/20 text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Seçme Diyalog &amp; Ayet ({selectiveSubtitles.length} satır)
                    </button>
                  )}
                  {transcriptSegments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChangeSubtitleSourceMode('full')}
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        !isUsingSelective
                          ? 'bg-[#D99B26]/20 text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      Tam Transkript ({transcriptSegments.length} satır)
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowStyleEditor((v) => !v)}
                  className="flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#131924] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
                >
                  <Palette className="h-3.5 w-3.5 text-[#D99B26]" />
                  <span>Altyazı Stili</span>
                  {showStyleEditor ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {showStyleEditor && (
                <SubtitleStyleEditor
                  style={subtitleStyle}
                  onChange={onChangeSubtitleStyle}
                  showSourceToggle={isUsingSelective}
                  sampleSource={
                    isUsingSelective ? selectiveSubtitles[0]?.source || 'Kral' : ''
                  }
                  sampleText={
                    isUsingSelective
                      ? selectiveSubtitles[0]?.text ||
                        '"Bu topraklarda hakikat, kılıçtan daha uzun yaşar."'
                      : activeSubtitleSegments[0]?.text ||
                        'Tarihin en kritik dönemeçlerinden biri bu topraklarda yaşandı.'
                  }
                  compact
                />
              )}
            </div>
          )}
        </div>

        {/* Optional Burn Documentary Chapter Titles (Lower-Left Box + <1s Fade) */}
        <div className="mt-4 space-y-3 rounded-md border border-white/[0.07] bg-[#0B0F17]/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Bookmark
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  effectiveBurnChapters ? 'text-[#D99B26]' : 'text-[#64748B]'
                }`}
              />
              <div>
                <p className="text-xs font-medium text-[#E2E8F0]">
                  Videoya Bölüm Başlıkları Göm (Sol Alt · Giriş {(chFadeInMs / 1000).toFixed(2)} sn / Çıkış {(chFadeOutMs / 1000).toFixed(2)} sn)
                </p>
                <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                  {hasChaptersAvailable ? (
                    <>
                      {chapterTitles.length} bölüm başlığı hazır. Açık olduğunda pakete{' '}
                      <span className="font-mono text-[#CBD5E1]">chapters.ass</span> eklenir ve{' '}
                      <span className="font-mono text-[#CBD5E1]">render.py</span> tek geçişte sol alt
                      köşeye yumuşak fade ile işler.
                    </>
                  ) : (
                    <>
                      Henüz bölüm başlığı yok. Ön Hazırlık Stüdyosu → 4. Bölüm Başlıkları sekmesinden
                      Hydrogen ile otomatik bulabilir veya buradan hızlıca ekleyebilirsiniz.
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleQuickAddChapter}
                className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#131924] px-2.5 py-1.5 text-xs text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
              >
                <Plus className="h-3.5 w-3.5 text-[#D99B26]" />
                <span>Bölüm Ekle</span>
              </button>

              {hasChaptersAvailable && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={effectiveBurnChapters}
                  onClick={() => onToggleChapterTitles(!burnChapterTitles)}
                  className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    effectiveBurnChapters
                      ? 'border-[#D99B26]/60 bg-[#D99B26]/15 text-[#F1F5F9]'
                      : 'border-white/[0.1] bg-[#131924] text-[#94A3B8] hover:border-white/[0.2] hover:text-[#F1F5F9]'
                  }`}
                >
                  <span>
                    {effectiveBurnChapters
                      ? `Bölüm Başlıkları Açık (${chapterTitles.length})`
                      : 'Bölüm Başlıkları Kapalı'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {hasChaptersAvailable && (
            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#94A3B8]">
                  {chapterTitles.slice(0, 5).map((ch, i) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setShowChapterListEditor(true)}
                      title="Bölüm isimlerini düzenlemek için tıklayın"
                      className="rounded border border-white/[0.07] bg-[#131924] px-2 py-0.5 font-mono text-[11px] text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
                    >
                      {formatMMSS(ch.startSec)} · {ch.title}
                      {i === 4 && chapterTitles.length > 5 ? ` +${chapterTitles.length - 5}` : ''}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowChapterListEditor((v) => !v)}
                    className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      showChapterListEditor
                        ? 'border-[#D99B26]/60 bg-[#D99B26]/15 text-[#F1F5F9]'
                        : 'border-white/[0.1] bg-[#131924] text-[#CBD5E1] hover:border-[#D99B26]/50 hover:text-[#F1F5F9]'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#D99B26]" />
                    <span>Başlıkları Düzenle ({chapterTitles.length})</span>
                    {showChapterListEditor ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {effectiveBurnChapters && (
                    <button
                      type="button"
                      onClick={() => setShowChapterStyleEditor((v) => !v)}
                      className="flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#131924] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
                    >
                      <Palette className="h-3.5 w-3.5 text-[#D99B26]" />
                      <span>Başlık Stili &amp; Fade</span>
                      {showChapterStyleEditor ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {showChapterListEditor && (
                <div className="max-h-80 space-y-2 overflow-y-auto rounded-md border border-white/[0.08] bg-[#131924]/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                    <span>
                      Bölüm isimlerini, üst etiketleri ve başlangıç saniyelerini doğrudan buradan düzenleyebilirsiniz.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          'bolum_basliklari.txt',
                          chaptersToTxt(chapterTitles),
                          'text/plain;charset=utf-8'
                        )
                      }
                      className="flex items-center gap-1 rounded border border-white/[0.12] bg-[#0B0F17] px-2 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#D99B26]/50 hover:text-[#F1F5F9]"
                    >
                      <Download className="h-3 w-3 text-[#D99B26]" />
                      <span>Başlıkları İndir (.TXT)</span>
                    </button>
                  </div>
                  {chapterTitles.map((entry, idx) => {
                    const timeVal =
                      chapterTimeDrafts[entry.id] !== undefined
                        ? chapterTimeDrafts[entry.id]
                        : formatMMSS(entry.startSec);

                    return (
                      <div
                        key={entry.id}
                        className="space-y-2 rounded-md border border-white/[0.08] bg-[#0B0F17] p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#D99B26]">
                              #{idx + 1}
                            </span>

                            <div className="flex items-center gap-1.5 font-mono text-[11px]">
                              <span className="text-[#64748B]">Başlangıç:</span>
                              <input
                                type="text"
                                aria-label="Bölüm başlangıç zamanı"
                                value={timeVal}
                                onChange={(e) =>
                                  setChapterTimeDrafts((prev) => ({
                                    ...prev,
                                    [entry.id]: e.target.value,
                                  }))
                                }
                                onBlur={() => handleCommitChapterTime(entry.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur();
                                }}
                                className="w-20 rounded border border-white/[0.1] bg-[#131924] px-1.5 py-0.5 text-center tabular-nums text-[#F1F5F9] focus:border-[#D99B26]/60 focus:outline-none"
                              />
                            </div>

                            <div className="flex items-center gap-1 font-mono text-[11px]">
                              <span className="text-[#64748B]">Süre:</span>
                              <input
                                type="number"
                                aria-label="Bölüm başlığı görünme süresi (saniye)"
                                min={2}
                                max={15}
                                step={0.5}
                                value={entry.durationSec}
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  if (Number.isFinite(val)) {
                                    handleUpdateChapterRow(entry.id, {
                                      durationSec: Math.max(2, Math.min(15, val)),
                                    });
                                  }
                                }}
                                className="w-14 rounded border border-white/[0.1] bg-[#131924] px-1.5 py-0.5 text-center tabular-nums text-[#F1F5F9] focus:border-[#D99B26]/60 focus:outline-none"
                              />
                              <span className="text-[#64748B]">sn</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteChapterRow(entry.id)}
                            title="Bu bölüm başlığını sil"
                            className="rounded p-1 text-[#64748B] transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <div className="sm:col-span-4">
                            <input
                              type="text"
                              value={entry.eyebrow || ''}
                              onChange={(e) =>
                                handleUpdateChapterRow(entry.id, { eyebrow: e.target.value })
                              }
                              placeholder="Üst etiket (örn. BÖLÜM 1 — boş bırakılabilir)"
                              className="w-full rounded border border-white/[0.1] bg-[#131924] px-2.5 py-1.5 text-xs font-medium text-[#FDE68A] placeholder-[#475569] focus:border-[#D99B26]/60 focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-8">
                            <input
                              type="text"
                              value={entry.title}
                              onChange={(e) =>
                                handleUpdateChapterRow(entry.id, { title: e.target.value })
                              }
                              placeholder="Bölüm başlığı adı"
                              className="w-full rounded border border-white/[0.1] bg-[#131924] px-2.5 py-1.5 text-xs font-medium text-[#F1F5F9] placeholder-[#475569] focus:border-[#D99B26]/60 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {effectiveBurnChapters && showChapterStyleEditor && (
                <ChapterTitleStyleEditor
                  style={chapterTitleStyle}
                  onChange={onChangeChapterTitleStyle}
                  onApplyDurationToAll={(sec) =>
                    onChangeChapterTitles(chapterTitles.map((c) => ({ ...c, durationSec: sec })))
                  }
                  sampleEyebrow={chapterTitles[0]?.eyebrow || 'BÖLÜM 1'}
                  sampleTitle={chapterTitles[0]?.title || 'İslam Öncesi Hicaz'}
                  compact
                />
              )}
            </div>
          )}
        </div>

        {/* Optional Local Audio Filename Input (helpful when user uploaded SRT/TXT or wants silent video-only render) */}
        <div className="mt-5 flex flex-col justify-between gap-3 rounded-md border border-white/[0.07] bg-[#0B0F17]/70 px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <label htmlFor="export-audio-filename" className="block text-xs font-medium text-[#E2E8F0]">
              Medya Klasöründeki Ses Dosyası Adı <span className="font-normal text-[#64748B]">(İsteğe bağlı)</span>
            </label>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              Boş bırakırsanız veya klasörde ses dosyası yoksa <span className="font-mono text-[#CBD5E1]">render.py</span> hata vermez;
              otomatik olarak sessiz 16:9 1080p video (<span className="font-mono text-[#CBD5E1]">belgesel_1080p.mp4</span>) üretir.
            </p>
          </div>
          <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
            <input
              id="export-audio-filename"
              type="text"
              value={audioFileName}
              onChange={(e) => onChangeAudioFileName(e.target.value)}
              placeholder="Sessiz render için boş bırakın"
              className="w-full rounded-md border border-white/[0.1] bg-[#131924] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] placeholder-[#475569] focus:border-[#D99B26]/60 focus:outline-none sm:w-56"
            />
            {audioFileName.trim() && (
              <button
                type="button"
                onClick={() => onChangeAudioFileName('')}
                className="shrink-0 rounded-md border border-white/[0.1] bg-[#131924] px-2.5 py-1.5 text-xs text-[#94A3B8] transition-colors hover:border-white/[0.2] hover:text-[#F1F5F9]"
              >
                Sessiz Yap
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-col items-start justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-2 text-xs text-[#94A3B8]">
            <div className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D99B26]" />
              <p className="leading-relaxed">
                {audioFileName.trim() ? (
                  <>
                    <strong className="font-medium text-[#E2E8F0]">Orijinal ses dokunulmadan korunur:</strong>{' '}
                    {isLosslessAudio
                      ? 'Ses dosyanız kayıpsız (.wav/.flac) olduğu için betik sesi sıkıştırmadan (-c:a copy) doğrudan Filmora uyumlu belgesel_1080p.mov oluşturur.'
                      : 'Betik sesi yeniden kodlamadan (-c:a copy) doğrudan Filmora uyumlu belgesel_1080p.mp4 oluşturur.'}
                  </>
                ) : (
                  <>
                    <strong className="font-medium text-[#E2E8F0]">Ses dosyası belirtilmedi:</strong>{' '}
                    Betik yalnızca 16:9 1080p görsel akışını (<span className="font-mono text-[#CBD5E1]">belgesel_1080p.mp4</span>) üretir; Filmora&apos;da doğrudan ses kanalınızın üzerine bırakabilirsiniz.
                  </>
                )}
              </p>
            </div>
            <p className="pl-6 text-[#64748B]">
              ZIP içindeki <span className="font-mono text-[#94A3B8]">timeline.json</span>,{' '}
              <span className="font-mono text-[#94A3B8]">render.py</span>
              {effectiveBurnSubtitles && (
                <>
                  , <span className="font-mono text-[#94A3B8]">subtitles.srt</span>
                </>
              )}
              {effectiveBurnChapters && (
                <>
                  , <span className="font-mono text-[#94A3B8]">chapters.ass</span>
                </>
              )}{' '}
              dosyalarını ses ve görsellerinizin olduğu klasöre bırakıp{' '}
              <span className="font-mono text-[#CBD5E1]">python render.py</span> komutunu çalıştırmanız yeterli.
            </p>
          </div>

          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadZip}
            className="flex w-full shrink-0 items-center justify-center gap-2 rounded-md bg-[#D99B26] px-6 py-3 text-sm font-semibold text-[#0B0F17] transition-colors hover:bg-[#E5AA38] disabled:opacity-60 lg:w-auto"
          >
            {downloadedOnce ? (
              <Check className="h-4 w-4" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>
              {isDownloading
                ? 'Paket Hazırlanıyor...'
                : downloadedOnce
                  ? `kurgu_paketi.zip Tekrar İndir (${packageFileCount} Dosya)`
                  : `kurgu_paketi.zip İndir (${packageFileCount} Dosya)`}
            </span>
          </button>
        </div>
      </section>

      {/* File Inspector Tabs */}
      <section className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#131924]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('readme')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                currentTab === 'readme'
                  ? 'bg-[#1A2230] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5 text-[#D99B26]" />
              <span>README.md</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('render')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                currentTab === 'render'
                  ? 'bg-[#1A2230] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 text-[#D99B26]" />
              <span>render.py</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('timeline')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                currentTab === 'timeline'
                  ? 'bg-[#1A2230] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              <FileJson className="h-3.5 w-3.5 text-[#D99B26]" />
              <span>timeline.json</span>
            </button>
            {effectiveBurnSubtitles && (
              <button
                type="button"
                onClick={() => setActiveTab('subtitles')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  currentTab === 'subtitles'
                    ? 'bg-[#1A2230] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <Subtitles className="h-3.5 w-3.5 text-[#D99B26]" />
                <span>subtitles.srt</span>
              </button>
            )}
            {effectiveBurnChapters && (
              <button
                type="button"
                onClick={() => setActiveTab('chapters')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  currentTab === 'chapters'
                    ? 'bg-[#1A2230] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5 text-[#D99B26]" />
                <span>chapters.ass</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyActive}
              className="flex items-center gap-1.5 rounded border border-white/[0.08] bg-[#0B0F17] px-2.5 py-1 text-xs text-[#94A3B8] transition-colors hover:border-white/[0.16] hover:text-[#F1F5F9]"
            >
              {copiedTab === currentTab ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Kopyala</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile(activeFileName, activeContent)}
              className="flex items-center gap-1.5 rounded border border-white/[0.08] bg-[#0B0F17] px-2.5 py-1 text-xs text-[#94A3B8] transition-colors hover:border-white/[0.16] hover:text-[#F1F5F9]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tekil İndir</span>
            </button>
          </div>
        </div>

        <pre className="max-h-[440px] overflow-auto bg-[#0B0F17] p-5 font-mono text-xs leading-relaxed text-[#CBD5E1]">
          {activeContent}
        </pre>
      </section>
    </div>
  );
};
