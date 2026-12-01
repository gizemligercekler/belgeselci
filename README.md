# Belgesel Kurgu Asistanı (Belgesel Stüdyosu)

**Belgesel Kurgu Asistanı**, 30–60 dakikalık sinematik YouTube belgeselleri üretmek için tasarlanmış tam yığın (full-stack) bir ön hazırlık, yapay zekâ destekli kurgu, canlı 16:9 önizleme ve yüksek hızlı yerel FFmpeg render stüdyosudur.

Uygulama; ses dosyasını Türkçe metne çevirme, sahne zamanlama planı ve döneme sadık görsel üretim promptları oluşturma, yalnızca önemli ayet/diyalog/alıntılar için seçme altyazı çıkarma, bölüm başlıklarını (lower-third title) otomatik tespit etme, yüklenen sıralı görselleri sesle anlamsal olarak eşleştirme ve sonunda bilgisayarınızda **tek geçişte, sıfır kalite kaybıyla 1920×1080 @ 30fps** video üreten hafif bir render paketi (`kurgu_paketi.zip`) oluşturma süreçlerini uçtan uca birleştirir.

---

## İçindekiler

1. [Temel Özellikler](#temel-özellikler)
2. [Teknoloji Yığını (Tech Stack)](#teknoloji-yığını-tech-stack)
3. [Sistem Mimarisi ve Veri Akışı](#sistem-mimarisi-ve-veri-akışı)
4. [Klasör ve Dosya Yapısı](#klasör-ve-dosya-yapısı)
5. [Çalışma Modları ve Kullanıcı Akışı](#çalışma-modları-ve-kullanıcı-akışı)
   - [Ön Hazırlık Stüdyosu (4 Sekmeli Üretim Merkezi)](#ön-hazırlık-stüdyosu-4-sekmeli-üretim-merkezi)
   - [Kurgu Asistanı (3 Adımlı Sihirbaz)](#kurgu-asistanı-3-adımlı-sihirbaz)
6. [Backend API Uç Noktaları ve Yapay Zekâ Metodları](#backend-api-uç-noktaları-ve-yapay-zekâ-metodları)
7. [Matematiksel Kurgu & Render Algoritmaları](#matematiksel-kurgu--render-algoritmaları)
   - [Sabit Hızlı Ken Burns Zoom (Kural A + Dissolve Telafisi)](#sabit-hızlı-ken-burns-zoom-kural-a--dissolve-telafisi)
   - [Yalnızca Komşuyu Etkileyen Süre Düzenleme (Kural B)](#yalnızca-komşuyu-etkileyen-süre-düzenleme-kural-b)
   - [1920×1080 Piksel-Hassas Altyazı ve Bölüm Başlığı (ASS) Üretimi](#1920x1080-piksel-hassas-altyazı-ve-bölüm-başlığı-ass-üretimi)
   - [Yüksek Hızlı Tek-Geçişli Paralel `render.py` Motoru](#yüksek-hızlı-tek-geçişli-paralel-renderpy-motoru)
8. [Kalıcılık (Persistence), Yedekleme ve Geri Yükleme](#kalıcılık-persistence-yedekleme-ve-geri-yükleme)
9. [Kurulum ve Çalıştırma](#kurulum-ve-çalıştırma)
10. [Yerel Render Komutları ve Seçenekleri](#yerel-render-komutları-ve-seçenekleri)

---

## Temel Özellikler

- **Yüksek Doğruluklu Türkçe Transkript (Deepgram):** Ses dosyaları tarayıcıda 3 dakikalık 16 kHz mono WAV dilimlerine ayrılır, sunucu tarafında bellekte kompakt **OGG Opus (~32 kbps)** formatına sıkıştırılarak Deepgram `nova-3` / `nova-2` API'sine gönderilir. HTTP 408/429/5xx hatalarında hem sunucu hem istemci tarafında otomatik yeniden deneme ve parça bazlı devam önbelleği (resume cache) bulunur.
- **Döneme Sadık Sahne Planı ve Görsel Prompt Üretimi (Gemini 4 Hydrogen):** Transkriptten tarihsel döneme ve yüzyıla sadık (ör. her İngilizce promptun içine açıkça *"7th-century CE Arabia..."* gibi dönem/yüzyıl damgası işleyen), maksimum sahne süresi sınırı zorunlu kılınan, Nano Banana / Gemini görüntü üreticileriyle uyumlu sahne planları üretir.
- **Yüksek Kapsamlı Seçme Diyalog & Ayet Altyazısı:** 6 dakikalık, 20 saniye örtüşmeli blok taramasıyla noktalama işareti eksik ASR metinlerinde bile tüm ayet, hadis, kutsal metin ve doğrudan diyalogları kaçırmadan çıkarır ve akıllı tekilleştirme uygular.
- **Otomatik Bölüm Başlıkları (Lower-Third Titles):** Ses akışındaki gerçek konu geçişlerini saniye hassasiyetiyle tespit eder; sol alt köşede 1 saniyeden kısa bağımsız belirme (`fadeInMs`) ve kaybolma (`fadeOutMs`) animasyonlu 6 modern belgesel şablonu (NatGeo/TRT, BBC, Netflix/Vox, Tarih Arşivi, Modern Yayın, Saf Minimal) sunar.
- **Anlamsal Görsel–Ses Eşleştirme ve `.TXT` Doğrudan Zamanlama:** Yüklenen sıralı görseller (`1_...png`, `2_...png`, ...) sayısal olarak sıralanır. Kullanıcı `.txt` sahne planı yüklediyse zamanlamalar doğrudan uygulanır; yoksa Gemini dosya adları ile transkripti kronolojik ve boşluksuz olarak eşleştirir.
- **Canlı 16:9 Sinematik Önizleme:** Tarayıcı içinde 1.0 sn dissolve geçişleri, sabit hızlı Ken Burns hareketi, canlı altyazı ve fade animasyonlu bölüm başlıkları sesle birebir senkronize şekilde önizlenir.
- **Sıfır Kalite Kayıplı, Tek Geçişli Yerel Render (`render.py`):** Büyük medya dosyaları sunucuya yüklenmez. İndirilen hafif `kurgu_paketi.zip` içindeki `render.py`, kullanıcının bilgisayarında paralel FFmpeg işçileri ve otomatik GPU hızlandırma (NVIDIA NVENC / Apple VideoToolbox / Intel QSV / AMD AMF / CPU libx264) ile her kareyi yalnızca 1 kez kodlar, orijinal sese tek bir bit bile dokunmaz (`-c:a copy`) ve canlı **TOPLAM KALAN SÜRE** raporlar.

---

## Teknoloji Yığını (Tech Stack)

| Katman | Teknoloji / Kütüphane | Kullanım Amacı |
| :--- | :--- | :--- |
| **Frontend** | React 19 + TypeScript 7 + Vite 8 | Tek sayfalık (SPA) kurgu ve ön hazırlık arayüzü |
| **Stil & İkonlar** | Tailwind CSS 4 (`@tailwindcss/vite`), `lucide-react`, `motion` | Koyu sinematik stüdyo arayüzü ve akıcı geçişler |
| **Backend** | Node.js + Express 4 + `tsx` | API proxy sunucusu, dev ortamında Vite middleware barındırma |
| **Yapay Zekâ (LLM)** | `@google/genai` (Varsayılan: `gemini-4-hydrogen`, yedekler: `gemini-3.8-flash`, `gemini-3.1-flash-lite`) | Sahne planı, prompt yazımı, seçme altyazı, bölüm başlığı tespiti, görsel eşleştirme |
| **Konuşmadan Metne (ASR)** | Deepgram Pre-Recorded API (`nova-3` / `nova-2`) | Türkçe zaman damgalı kelime/cümle transkripti |
| **Tarayıcı Ses İşleme** | Web Audio API (`AudioContext.decodeAudioData`) | İstemci tarafında sese zarar vermeden 16 kHz mono WAV parçalama |
| **Sunucu Sıkıştırma** | FFmpeg (`libopus` -> `audio/ogg`, `pipe:0` -> `pipe:1`) | Deepgram yüklemelerini ~10× küçülterek 408 zaman aşımını önleme |
| **Paketleme** | `jszip` | Hafif `kurgu_paketi.zip` oluşturma (`timeline.json`, `render.py`, `subtitles.srt`, `chapters.ass`, `README.md`) |
| **Yerel Video Motoru** | Python 3 + FFmpeg (`perspective`, `xfade`, `libass`, `concat`) | 1920×1080 @ 30fps, sabit hızlı Ken Burns, altyazı & bölüm başlığı gömme |

---

## Sistem Mimarisi ve Veri Akışı

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                           TARAYICI (React 19 SPA)                          │
│                                                                            │
│  [Ön Hazırlık Stüdyosu]                 [Kurgu Asistanı: 3 Adım]           │
│   1. Ses -> Transkript (.SRT)            01. Ses, Görseller & Yedek Yükle  │
│   2. Sahne Planı & Promptlar (.TXT)      02. Canlı 16:9 Önizleme & Ayar    │
│   3. Seçme Diyalog & Ayet (.SRT)         03. Stil, Başlık & ZIP İndir      │
│   4. Bölüm Başlıkları (.TXT/.ASS)                                          │
│                                                                            │
│  Web Audio API (3 dk 16kHz WAV dilimleme)   localStorage (Proje + Tercih)  │
└───────────────────────────────┬────────────────────────────────────────────┘
                                │ HTTP / JSON / Binary WAV
                                ▼
┌────────────────────────────────────────────────────────────────────────────┐
│                      BACKEND SUNUCU (Express · server.ts)                  │
│                                                                            │
│  GET  /api/health                      -> Sunucu & API anahtar durumu      │
│  POST /api/transcribe-chunk            -> FFmpeg OGG Opus -> Deepgram API  │
│  POST /api/align-images                -> Gemini anlamsal görsel eşleme    │
│  POST /api/generate-scene-plan         -> Gemini blok sahne & prompt planı │
│  POST /api/extract-dialogue-subtitles  -> Gemini yüksek kapsamlı alıntılar │
│  POST /api/extract-chapter-titles      -> Gemini bölüm geçiş tespiti       │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │                                    │
                    ▼                                    ▼
         Deepgram Listen API                  Google Gemini API (@google/genai)
         (nova-3 / nova-2 · tr)               (gemini-4-hydrogen + yedek zincir)

══════════════════════════════════════════════════════════════════════════════
                    YEREL BİLGİSAYAR (kurgu_paketi.zip)
  [timeline.json + subtitles.srt + chapters.ass + görseller + orijinal ses]
                                │
                                ▼  python render.py
  ┌────────────────────────────────────────────────────────────────────────┐
  │ 1. SRT -> 1920×1080 ASS dönüşümü + aktif zaman aralığı indeksleme      │
  │ 2. Kare-hassas dilim planı: [Body 0, Dissolve 0→1, Body 1, ...]        │
  │ 3. Paralel FFmpeg işçileri (Auto GPU / CPU CRF 18) + alt-piksel zoom   │
  │ 4. Kayıpsız concat (-c:v copy) + orijinal ses (-c:a copy)              │
  └─────────────────────────────┬──────────────────────────────────────────┘
                                ▼
             belgesel_1080p.mp4 / belgesel_1080p.mov (Filmora Hazır)
```

---

## Klasör ve Dosya Yapısı

```text
/
├── server.ts                              # Express API sunucusu, FFmpeg OGG sıkıştırma, Deepgram & Gemini uç noktaları
├── index.html                             # SPA HTML giriş noktası ve başlık/meta tanımları
├── metadata.json                          # Uygulama adı, açıklaması ve yetenek bildirimleri
├── package.json                           # Bağımlılıklar ve npm betikleri (dev, build, start, lint)
├── vite.config.ts                         # Vite + React + Tailwind yapılandırması
├── .env.example                           # Gerekli/opsiyonel ortam değişkenleri şablonu
└── src/
    ├── main.tsx                           # React kök bağlantısı
    ├── index.css                          # Tailwind CSS girişi ve özel tema stilleri
    ├── App.tsx                            # Global proje & kullanıcı tercihi durumu, localStorage kalıcılığı, 2 görünüm yönetimi
    ├── types/
    │   └── editor.ts                      # Tüm TypeScript arayüzleri, varsayılan stiller, zoom hız önayarları
    ├── services/
    │   └── editorApi.ts                   # İstemci API katmanı: Deepgram parça yükleme/önbellek, Gemini model yedekleme (failover), blok işleme
    ├── utils/
    │   ├── mediaUtils.ts                  # Doğal sayısal görsel sıralama, WAV parçalama, SRT/TXT/ASS ayrıştırıcı & dışa aktarıcılar
    │   ├── timelineMath.ts                # Sabit hızlı zoom hesabı (Kural A), komşu bazlı süre ayarı (Kural B), zaman çizelgesi doğrulama
    │   └── exportBundle.ts                # timeline.json, 1080p chapters.ass, paralel tek-geçişli render.py ve ZIP üretici
    └── components/
        ├── TopBar.tsx                     # Üst gezinme çubuğu (Ön Hazırlık / Kurgu Asistanı, Yeni Proje temizleme, Ayarlar)
        ├── SettingsModal.tsx              # Deepgram & Gemini API anahtarı ve model ayarları
        ├── StandaloneTranscriber.tsx      # 4 sekmeli Ön Hazırlık Stüdyosu (Transkript, Sahne Planı, Seçme Altyazı, Bölüm Başlıkları)
        ├── Step1Upload.tsx                # Adım 01: Ses, görseller, .SRT, .TXT plan, seçme altyazı & bölüm başlığı geri yükleme
        ├── Step2Timeline.tsx              # Adım 02: 16:9 canlı önizleme oynatıcısı, sahne listesi, zoom & süre ayarları
        ├── Step3Export.tsx                # Adım 03: Altyazı/başlık aç-kapa, satır içi başlık düzenleme, stil editörleri, ZIP indirme
        ├── SubtitleStyleEditor.tsx        # Altyazı font, renk, kutu rengi/opaklık, konum ve canlı 16:9 önizleme
        └── ChapterTitleStyleEditor.tsx    # 6 modern bölüm başlığı şablonu, bağımsız fade-in/fade-out (<1 sn) ve canlı test
```

---

## Çalışma Modları ve Kullanıcı Akışı

Uygulama üst çubuktan tek tıkla geçiş yapılabilen iki ana çalışma alanından oluşur:

### Ön Hazırlık Stüdyosu (4 Sekmeli Üretim Merkezi)

`StandaloneTranscriber.tsx` içinde yer alır ve henüz görselleri üretmeden önce belgeselin tüm metinsel/görsel hazırlığını çıkarır:

1. **Transkript (.SRT):** Ses dosyası yüklenir, Deepgram ile Türkçe zaman damgalı `.SRT` çıkarılır veya mevcut `.SRT` doğrudan yüklenir.
2. **Sahne Planı & Promptlar (.TXT):** Transkript analiz edilerek her sahnenin başlangıç–bitiş saniyesi, başlığı, tarihsel dönemi ve görsel üretim araçları (Nano Banana / Gemini) için döneme sadık İngilizce `imagePrompt` metinleri üretilir. İki formatta indirilebilir:
   - **Zamanlama + Promptlar (`.TXT`):** Hem Adım 01'e doğrudan zamanlama planı olarak yüklenebilir hem de görsel üretim rehberi olarak kullanılır.
   - **Yalnızca Promptlar (`.TXT`):** Toplu görsel üretimi için saf prompt listesi.
3. **Seçme Diyalog & Ayet Altyazısı (.SRT):** Anlatıcı metnini dışarıda bırakıp yalnızca ayetleri, kutsal metinleri, tarihsel konuşmaları ve doğrudan alıntıları ayıklar. Satırlar düzenlenebilir, silinebilir, `.SRT` olarak indirilebilir ve tek tıkla Kurgu Asistanı'na aktarılabilir.
4. **Bölüm Başlıkları (.TXT / .ASS):** Belgeseldeki ana bölüm geçişlerini (tarih, dönem, olay dönüm noktası) tespit eder. Üst etiket (`eyebrow`), başlık, başlangıç saniyesi ve ekranda kalma süresi (varsayılan `7 sn`) düzenlenebilir; hem `.TXT` yedeği olarak indirilebilir hem de Kurgu Asistanı'na aktarılabilir.

### Kurgu Asistanı (3 Adımlı Sihirbaz)

1. **Adım 01 — Ses & Görseller (`Step1Upload.tsx`):**
   - Belgesel ses dosyası (`.mp3`, `.wav`, `.m4a`, `.flac`, `.aac` vb.) ve sıralı görseller yüklenir.
   - Görseller dosya adındaki baştaki sayıya göre kesin sayısal sıraya dizilir (`1, 2, ..., 9, 10, ..., 52` — asla alfabetik `1, 10, 11, 2` olmaz).
   - İsteğe bağlı olarak daha önce yedeklenmiş **Tam Transkript (.SRT)**, **Sahne Zamanlama Planı (.TXT)**, **Seçme Diyalog/Ayet Altyazısı (.SRT)** ve **Bölüm Başlıkları (.TXT / .ASS)** doğrudan bu ekrandan geri yüklenebilir.
2. **Adım 02 — Zaman Çizelgesi & Canlı Önizleme (`Step2Timeline.tsx`):**
   - Gerçek zamanlı 16:9 oynatıcı; 1.0 sn dissolve geçişlerini, sabit hızlı zoom hareketini, seçili altyazı stilini ve fade animasyonlu bölüm başlıklarını canlı olarak simüle eder.
   - Küresel zoom hızı 5 önayardan seçilebilir (`%0.15/sn` Çok Yavaş → `%0.75/sn` Çok Hızlı; varsayılan `%0.25/sn`).
   - Her sahnenin süresi saniye bazında değiştirilebilir (Kural B ile yalnızca bir sonraki sahne ayarlanır) ve zoom yönü (`Uzaklaş` / `Yakınlaş`) tek tıkla çevrilebilir.
3. **Adım 03 — Dışa Aktarma (`Step3Export.tsx`):**
   - Altyazı kaynağı (**Seçme Diyalog & Ayet** veya **Tam Transkript**), yazı tipi, boyut, yazı rengi, kutu arka plan rengi/opaklığı ve konum ayarlanır.
   - Bölüm başlıkları buradan da doğrudan düzenlenebilir, yeni başlık eklenebilir, `.TXT` yedeği alınabilir; 6 modern şablondan biri seçilip giriş/çıkış fade süreleri (150–950 ms) ve görünme süresi özelleştirilebilir.
   - Tek tıkla `kurgu_paketi.zip` indirilir; ayrıca `README.md`, `render.py`, `timeline.json`, `subtitles.srt` ve `chapters.ass` dosyaları tekil olarak incelenip kopyalanabilir veya indirilebilir.

---

## Backend API Uç Noktaları ve Yapay Zekâ Metodları

Tüm harici API çağrıları sunucu tarafında (`server.ts`) çalışır; istemci doğrudan anahtar sızdırmaz (kullanıcı Ayarlar penceresinden kendi anahtarını girerse güvenli istek başlıklarıyla sunucuya iletilir).

| Uç Nokta | Metot | Görev ve Teknik Detaylar |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Sunucuda `GEMINI_API_KEY` ve `DEEPGRAM_API_KEY` yapılandırılıp yapılandırılmadığını döner. |
| `/api/transcribe-chunk` | `POST` | Tarayıcıdan gelen 3 dakikalık 16 kHz mono WAV dilimini (`express.raw`, max 25 MB) alır; FFmpeg varsa bellekte `libopus 32k` OGG'a sıkıştırır (`~600 KB`), Deepgram `listen` uç noktasına `language=tr&smart_format=true&punctuate=true&utterances=true&paragraphs=true` parametreleriyle gönderir. `408/499/500/502/503/504` hatalarında sunucu içi 2 otomatik tekrar + istemciye `retryable: true` döner. |
| `/api/align-images` | `POST` | Transkript segmentleri ile yüklenen görsellerin temiz başlıklarını Gemini'ye göndererek kronolojik, kesin artan `startSec` eşleştirmesi üretir. |
| `/api/generate-scene-plan` | `POST` | Transkripti zaman bloklarına bölerek sahne başlıkları, zaman aralıkları, tarihsel dönem (`era`) ve İngilizce `imagePrompt` üretir. **İki kritik garanti uygular:** (1) `maxSceneSec` üst sınırını aşan sahneler otomatik alt sahnelere bölünür (split pass); (2) her İngilizce `imagePrompt` metninin içine açık dönem/yüzyıl bilgisi (ör. *7th-century CE*) model + sunucu doğrulamasıyla zorunlu olarak işlenir. |
| `/api/extract-dialogue-subtitles` | `POST` | Transkripti 6 dakikalık, 20 sn örtüşmeli bloklar halinde tarar. Yapay satır kotası yoktur; noktalama işareti eksik ASR metinlerinde bile *"dedi ki, şöyle buyurdu, ayetinde..."* gibi konuşma/ayet işaretçilerini yakalar, ardından örtüşen kayıtları akıllı tekilleştirme ile birleştirir. |
| `/api/extract-chapter-titles` | `POST` | Büyük anlatı kırılımlarını ve konu başlangıçlarını gerçek cümle başlangıç saniyesine hizalı şekilde (erken gelme hatasını engelleyen katı senkronizasyon yönergeleriyle) tespit eder. |

### Otomatik Gemini Model Yedekleme Zinciri (Failover)

`src/services/editorApi.ts` içindeki `sendWithModelFailover()` mekanizması, bir model kota (`429`) veya geçici yoğunluk (`502/503/504`) hatası verirse otomatik olarak bir sonraki modele geçer ve gerekirse geri sayımlı yeniden deneme yapar:

```text
gemini-4-hydrogen (Birincil)  ──▶  gemini-3.8-flash (Yedek 1)  ──▶  gemini-3.1-flash-lite (Yedek 2)
```

---

## Matematiksel Kurgu & Render Algoritmaları

### Sabit Hızlı Ken Burns Zoom (Kural A + Dissolve Telafisi)

Belgesel kurgusunda klipler farklı uzunluklarda (ör. 12 sn ve 48 sn) olabilir. Sabit yüzde (`%100 -> %115`) kullanmak kısa kliplerde aşırı hızlı, uzun kliplerde ise neredeyse durgun zoom yaratır. Bu nedenle uygulama **saniye başına sabit zoom hızı** (`zoomSpeedPerSec`, varsayılan `%0.25/sn`) kullanır.

Ayrıca 1.0 saniyelik dissolve geçişi sırasında zoom hızının yavaşlamaması veya kırılmaması için her klibin gerçek render uzunluğu $L_i$ üzerinden ölçek hesaplanır (`src/utils/timelineMath.ts`):

$$L_i = \begin{cases} D_i + 1.0, & i < N - 1 \\ D_{N-1}, & i = N - 1 \end{cases}$$

$$\text{maxScale}_i = \min\big(1.0 + L_i \cdot v_{\text{zoom}},\; 2.0\big)$$

- **Yakınlaş (`yakinlas`):** `startScale = 1.0` $\rightarrow$ `endScale = maxScale`
- **Uzaklaş (`uzaklas`):** `startScale = maxScale` $\rightarrow$ `endScale = 1.0`
- Varsayılan yönler görseller arasında kesin dönüşümlü atanır (`0: Uzaklaş`, `1: Yakınlaş`, `2: Uzaklaş`, ...).

### Yalnızca Komşuyu Etkileyen Süre Düzenleme (Kural B)

Kullanıcı zaman çizelgesinde `i`. görselin süresini değiştirdiğinde (`adjustSceneDurationAdjacentOnly`), tüm sonraki görsellerin sesle senkronunun bozulmaması için **dalgalanma (ripple) engellenir**:

- Yalnızca `scenes[i].endSec` ve `scenes[i + 1].startSec` sınır noktası kaydırılır.
- `scenes[i + 1].endSec` **kilitli** kalır; `i + 2` ve sonrasındaki tüm görsellerin zamanlamasına hiç dokunulmaz.
- Her iki komşu sahne için minimum güvenli süre (`2.0 sn`) korunur ve `recalculateAllScenes()` tüm ölçekleri günceller.

### 1920×1080 Piksel-Hassas Altyazı ve Bölüm Başlığı (ASS) Üretimi

- **Altyazılar (`convert_srt_to_1080p_ass`):** FFmpeg'in standart `subtitles=*.srt` filtresi `libass` motorunu varsayılan `384×288` çözünürlükte başlattığı için 1080p videoda yazı boyutunu `3.75×` büyüterek devleştirir. Bu sorunu kökten çözmek için `render.py`, `subtitles.srt` dosyasını çalışma anında gerçek `PlayResX: 1920`, `PlayResY: 1080` başlıklı ASS dosyasına çevirir (`font_px = fontSize * 2.0`, `MarginL/R = 140`, `MarginV = 56`, kutu kenar payı `Outline = 8`).
- **Bölüm Başlıkları (`generateChaptersAss`):** `src/utils/exportBundle.ts` doğrudan 1920×1080 vektör çizimli (`\p1` katmanlı arka plan kutusu, sol şerit, alt çizgi, çerçeve veya rozet) ve bağımsız `\fad(fadeInMs, fadeOutMs)` etiketli `chapters.ass` dosyası üretir. Desteklenen 6 şablon:
  1. `sol_serit` — **Belgesel Kutu** (NatGeo / TRT)
  2. `alt_cizgi` — **BBC Sinematik**
  3. `etiket_rozet` — **Netflix / Vox**
  4. `sinematik_cerceve` — **Tarih Arşivi**
  5. `vurgulu_blok` — **Modern Yayın** (DW)
  6. `minimal_saf` — **Saf Minimal** (A24)

### Yüksek Hızlı Tek-Geçişli Paralel `render.py` Motoru

`exportBundle.ts` içindeki `generateRenderPy()` tarafından üretilen betik, geleneksel çok geçişli (4 kez yeniden kodlamalı) FFmpeg akışını ortadan kaldırır:

1. **Sıfır Yeniden Kodlama (Zero Re-encode) Dilimleme:**
   Zaman çizelgesi kümülatif kare sınırlarıyla (`boundary_frames`) birbirini örtmeyen kesin kare dilimlerine ayrılır:
   `[Body 0, Dissolve 0→1, Body 1, Dissolve 1→2, ..., Body N-1]`
   Toplam kare sayısı hedef video süresiyle tek kare hassasiyetinde eşleşir (sıfır ses/görüntü kayması).
2. **Titreşimsiz Alt-Piksel Zoom:**
   FFmpeg'in `zoompan` filtresi her karede kırpma koordinatlarını tam sayıya yuvarladığı için yavaş belgesel zoomlarında titreme (jitter) oluşturur. Bunun yerine 1920×1080 `yuv420p` üzerinde kayan noktalı alt-piksel `perspective=interpolation=linear:eval=frame` kullanılır; her dilimin başlangıç/bitiş ölçeği (`scale_at_frame`) kesintisiz devam eder.
3. **Akıllı Tek-Geçişli Altyazı & Başlık İşleme:**
   Altyazı ve bölüm başlıklarının aktif zaman aralıkları önceden çıkarılır. Yalnızca metinle çakışan dilimlere `setpts=PTS+{t0_sec}/TB,ass='...',setpts=PTS-STARTPTS` eklenir; metin olmayan dilimlerde `libass` yükü tamamen atlanır.
4. **Otomatik GPU Algılama + Paralel İşçi Havuzu (`ThreadPoolExecutor`):**
   Başlangıçta gerçek 1920×1080 test karesiyle donanım kodlayıcıları yoklanır (`h264_nvenc` → `h264_videotoolbox` → `h264_qsv` → `h264_amf`); uygun GPU yoksa çok çekirdekli yüksek kaliteli CPU `libx264` (`-crf 18 -preset veryfast -profile:v high`) kullanılır.
5. **Kayıpsız Birleştirme ve Dokunulmayan Ses:**
   Tüm dilimler `-f concat -safe 0 -i concat_list.txt -c:v copy` ile saniyeler içinde birleştirilir. Orijinal ses `-c:a copy` ile tek bir bit değişmeden eklenir (`.wav/.flac/.aiff` için Filmora uyumlu `belgesel_1080p.mov`, `.mp3/.m4a/.aac` için `belgesel_1080p.mp4`).
6. **Canlı Kalan Süre ve Periyodik Hatırlatıcı:**
   Her tamamlanan sahnede kare ağırlıklı **TOPLAM KALAN SÜRE** ve tahmini bitiş saati yazdırılır; ayrıca arka planda çalışan bir zamanlayıcı iş parçacığı (varsayılan **5 dakikada bir**, ilk özet 60. saniyede) belirgin bir `DURUM OZETI` kutusu basar.

---

## Kalıcılık (Persistence), Yedekleme ve Geri Yükleme

Sayfa yenilendiğinde emeğin kaybolmaması için durum iki ayrı katmanda `localStorage` üzerinde saklanır:

| Anahtar | Saklanan Veri | "Yeni Proje / Temizle" Davranışı |
| :--- | :--- | :--- |
| `belgesel_kurgu_prefs_v1` | Zoom hızı, altyazı stili ve renkleri, bölüm başlığı şablonu/fade/süresi, API anahtarları ve sahne planı tercihleri | **KORUNUR** (kullanıcının son ayarları asla sıfırlanmaz) |
| `belgesel_kurgu_asistani_v1` | Aktif proje zaman çizelgesi, transkript, seçme altyazılar, bölüm başlıkları | Temizlenir |
| `belgesel_on_hazirlik_v1` | Ön Hazırlık Stüdyosu transkript, sahne planı, seçme altyazı ve bölüm başlığı çıktıları | Temizlenir |
| `belgesel_kurgu_view_v1` | Son açık görünüm (`editor` veya `transcribe`) | Korunur |

> **Medya Dosyaları Notu:** Büyük ses ve görsel dosyaları tarayıcı güvenliği gereği yalnızca bellekte (`ObjectURL`) tutulur; sayfa yenilendiğinde tüm kurgu ve metin verileri korunur, gerekirse ses/görseller tek tıkla yeniden bağlanabilir. Ayrıca **Seçme Altyazılar (`.SRT`)** ve **Bölüm Başlıkları (`.TXT` / `.ASS`)** oluşturulduktan sonra indirilebilir ve **Adım 01: Ses & Görseller** ekranından istendiği zaman kayıpsız olarak geri yüklenebilir.

---

## Kurulum ve Çalıştırma

### Gereksinimler
- **Node.js** 20+ (ve `npm`)
- **FFmpeg** (sunucuda OGG Opus sıkıştırması ve kullanıcının bilgisayarında yerel video render için)
- **Python 3.10+** (yalnızca indirilen `render.py` betiğini çalıştırmak için)

### 1. Ortam Değişkenleri

`.env.example` dosyasını `.env` olarak kopyalayıp anahtarlarınızı tanımlayın (veya uygulama içindeki **Ayarlar** penceresinden girin):

```env
GEMINI_API_KEY="your-gemini-api-key"
DEEPGRAM_API_KEY="your-deepgram-api-key"
APP_URL="http://localhost:3000"
```

### 2. Bağımlılıkları Yükleme ve Geliştirme Sunucusu

```bash
npm install
npm run dev
```

Uygulama varsayılan olarak **`http://localhost:3000`** adresinde çalışır (`server.ts`, geliştirme modunda Vite middleware'ini Express üzerine bağlar).

### 3. Üretim Derlemesi ve Tip Kontrolü

```bash
npm run lint    # TypeScript tip kontrolü (tsc --noEmit)
npm run build   # İstemci üretim derlemesi (dist/)
npm start       # Üretim sunucusunu başlat (node server.ts)
```

---

## Yerel Render Komutları ve Seçenekleri

**Adım 03: Dışa Aktarma** ekranından indirdiğiniz `kurgu_paketi.zip` içeriğini (`timeline.json`, `render.py`, varsa `subtitles.srt` ve `chapters.ass`), orijinal ses ve sıralı görsellerinizin bulunduğu klasöre çıkarıp terminalde çalıştırın:

```bash
# Standart hızlı render (otomatik GPU + paralel çekirdek + 5 dk'da bir kalan süre özeti)
python render.py

# Toplam kalan süre hatırlatma aralığını 10 dakikaya çıkarma
python render.py --eta-interval 10

# GPU yerine her zaman CPU (libx264 CRF 18) kullanma
python render.py --cpu

# Paralel FFmpeg işçi sayısını elle belirleme
python render.py --workers 4

# Ses dosyası olmadan yalnızca 16:9 1080p görüntü üretme
python render.py --no-audio
```

Render tamamlandığında klasörde oluşan **`belgesel_1080p.mp4`** (veya kayıpsız WAV/FLAC seslerde **`belgesel_1080p.mov`**) doğrudan Wondershare Filmora veya herhangi bir kurgu programına sürüklenip kullanılabilir.
