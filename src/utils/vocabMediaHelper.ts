import { cleanTargetVocabWord } from './flashcardClozeMasker';

export interface CompressedWebpResult {
  dataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
}

export interface WikimediaImageSuggestion {
  title: string;
  thumbUrl: string;
  fullUrl: string;
}

export interface DictionaryLookupResult {
  word: string;
  ipa: string | null;
  partOfSpeech: string | null;
  example: string | null;
  definitionEn: string | null;
}

const IPA_CACHE_STORAGE_KEY = 'toeic_vocab_ipa_cache_v1';

const POS_ABBREV_MAP: Record<string, string> = {
  noun: 'n.',
  verb: 'v.',
  adjective: 'adj.',
  adverb: 'adv.',
  preposition: 'prep.',
  conjunction: 'conj.',
  pronoun: 'pron.',
  interjection: 'interj.',
  determiner: 'det.',
};

export function getCachedIpa(word: string): string | null {
  if (typeof window === 'undefined') return null;
  const clean = cleanTargetVocabWord(word).toLowerCase();
  if (!clean) return null;
  try {
    const raw = window.localStorage.getItem(IPA_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed[clean] || null;
  } catch {
    return null;
  }
}

export function setCachedIpa(word: string, ipa: string | null | undefined): void {
  if (typeof window === 'undefined' || !ipa?.trim()) return;
  const clean = cleanTargetVocabWord(word).toLowerCase();
  if (!clean) return;
  try {
    const raw = window.localStorage.getItem(IPA_CACHE_STORAGE_KEY);
    const parsed: Record<string, string> = raw ? JSON.parse(raw) : {};
    parsed[clean] = ipa.trim();
    window.localStorage.setItem(IPA_CACHE_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}

export function extractImageFileFromClipboardData(
  dataTransfer: DataTransfer | null
): File | null {
  if (!dataTransfer) return null;
  const items = dataTransfer.items;
  if (items && items.length > 0) {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item && item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) return f;
      }
    }
  }
  const files = dataTransfer.files;
  if (files && files.length > 0) {
    for (let i = 0; i < files.length; i += 1) {
      const f = files[i];
      if (f && f.type.startsWith('image/')) return f;
    }
  }
  return null;
}

function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc file ảnh này.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Nén ảnh dán từ Clipboard / File trên trình duyệt thành WebP nhỏ gọn (max 420px, quality 0.8).
 */
export async function compressImageToWebpDataUrl(
  fileOrBlob: Blob,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedWebpResult> {
  const maxDimension = options?.maxDimension ?? 420;
  const quality = options?.quality ?? 0.8;
  const img = await loadImageElementFromBlob(fileOrBlob);

  const srcW = img.naturalWidth || img.width || 420;
  const srcH = img.naturalHeight || img.height || 420;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ Canvas để nén ảnh.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  if (dataUrl.length > 140_000) {
    const tighter = canvas.toDataURL('image/webp', 0.68);
    if (tighter.startsWith('data:image/webp')) {
      dataUrl = tighter;
    } else {
      dataUrl = canvas.toDataURL('image/jpeg', 0.68);
    }
  }

  const approxBytes = Math.round((dataUrl.length * 3) / 4);
  return {
    dataUrl,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
    width,
    height,
  };
}

/**
 * Truy vấn tối đa 4 ảnh minh họa miễn phí an toàn từ Wikimedia Commons theo từ tiếng Anh.
 */
export async function fetchWikimediaImageSuggestions(
  rawWord: string,
  limit = 4
): Promise<WikimediaImageSuggestion[]> {
  const clean = cleanTargetVocabWord(rawWord);
  if (!clean) return [];

  const endpoint =
    'https://commons.wikimedia.org/w/api.php' +
    `?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(clean)}` +
    '&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=400&format=json&origin=*';

  const res = await fetch(endpoint);
  if (!res.ok) {
    throw new Error(`Wikimedia Commons trả về lỗi ${res.status}`);
  }
  const payload = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            mime?: string;
          }>;
        }
      >;
    };
  };

  const pages = Object.values(payload.query?.pages ?? {});
  const rasterResults: WikimediaImageSuggestion[] = [];
  const svgFallbackResults: WikimediaImageSuggestion[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const thumbUrl = info.thumburl || info.url || '';
    const fullUrl = info.url || thumbUrl;
    const mime = (info.mime || '').toLowerCase();
    const title = (page.title || '').replace(/^File:/i, '');

    if (!thumbUrl || /\.(?:pdf|djvu|ogg|ogv|webm|tif|tiff|stl)$/i.test(fullUrl)) {
      continue;
    }

    if (/^image\/(?:jpeg|jpg|png|webp|gif)$/i.test(mime)) {
      rasterResults.push({ title, thumbUrl, fullUrl });
    } else if (mime === 'image/svg+xml' && thumbUrl) {
      svgFallbackResults.push({ title, thumbUrl, fullUrl });
    }
  }

  return [...rasterResults, ...svgFallbackResults].slice(0, limit);
}

/**
 * Gợi ý nhanh Câu ví dụ chuẩn + Phiên âm IPA từ Free Dictionary API (dictionaryapi.dev).
 */
export async function fetchDictionaryExampleAndIpa(
  rawWord: string
): Promise<DictionaryLookupResult> {
  const clean = cleanTargetVocabWord(rawWord);
  if (!clean) {
    throw new Error('Vui lòng nhập từ tiếng Anh trước khi gợi ý.');
  }

  const queryWord = async (term: string) => {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(term.toLowerCase())}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data) ? data : null;
  };

  let entries = await queryWord(clean);
  if (!entries && clean.includes(' ')) {
    const headWord = clean.split(/\s+/)[0];
    if (headWord) {
      entries = await queryWord(headWord);
    }
  }

  if (!entries || entries.length === 0) {
    throw new Error(`Không tìm thấy mục từ "${clean}" trên Dictionary API.`);
  }

  let ipa: string | null = null;
  let partOfSpeech: string | null = null;
  let bestExample: string | null = null;
  let fallbackExample: string | null = null;
  let definitionEn: string | null = null;
  const cleanLower = clean.toLowerCase();

  for (const entry of entries as Array<{
    phonetic?: string;
    phonetics?: Array<{ text?: string }>;
    meanings?: Array<{
      partOfSpeech?: string;
      definitions?: Array<{ definition?: string; example?: string }>;
    }>;
  }>) {
    if (!ipa) {
      if (entry.phonetic?.trim()) {
        ipa = entry.phonetic.trim();
      } else if (Array.isArray(entry.phonetics)) {
        const found = entry.phonetics.find((p) => p.text?.trim());
        if (found?.text) ipa = found.text.trim();
      }
    }

    for (const meaning of entry.meanings ?? []) {
      if (!partOfSpeech && meaning.partOfSpeech?.trim()) {
        const rawPos = meaning.partOfSpeech.trim().toLowerCase();
        partOfSpeech = POS_ABBREV_MAP[rawPos] ?? rawPos;
      }
      for (const def of meaning.definitions ?? []) {
        if (!definitionEn && def.definition?.trim()) {
          definitionEn = def.definition.trim();
        }
        const ex = def.example?.trim();
        if (ex) {
          if (!fallbackExample) fallbackExample = ex;
          if (!bestExample && ex.toLowerCase().includes(cleanLower)) {
            bestExample = ex;
          }
        }
      }
    }
  }

  if (ipa) {
    setCachedIpa(clean, ipa);
  }

  return {
    word: clean,
    ipa,
    partOfSpeech,
    example: bestExample ?? fallbackExample,
    definitionEn,
  };
}
