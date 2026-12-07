import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Image as ImageIcon,
  Loader2,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { VocabMediaType } from '../../types';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import {
  WikimediaImageSuggestion,
  compressImageToWebpDataUrl,
  extractImageFileFromClipboardData,
  fetchDictionaryExampleAndIpa,
  fetchWikimediaImageSuggestions,
} from '../../utils/vocabMediaHelper';
import { VocabMediaPreview } from './VocabMediaPreview';

export interface VocabMediaInputFieldProps {
  word: string;
  mediaUrl: string;
  mediaType: VocabMediaType;
  onChangeMedia: (url: string, type: VocabMediaType) => void;
  compact?: boolean;
}

export const VocabMediaInputField: React.FC<VocabMediaInputFieldProps> = ({
  word,
  mediaUrl,
  mediaType,
  onChangeMedia,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [mediaError, setMediaError] = useState('');

  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<WikimediaImageSuggestion[]>([]);
  const [suggestMessage, setSuggestMessage] = useState('');

  useEffect(() => {
    setSuggestions([]);
    setSuggestMessage('');
  }, [word]);

  const handleCompressFile = async (file: File) => {
    setCompressing(true);
    setMediaError('');
    setStatusNote('');
    try {
      const result = await compressImageToWebpDataUrl(file, {
        maxDimension: 420,
        quality: 0.8,
      });
      onChangeMedia(result.dataUrl, 'image');
      setStatusNote(
        `Đã nén WebP (${result.width}×${result.height}px · ${result.sizeKb} KB)`
      );
    } catch (err) {
      setMediaError(
        err instanceof Error ? err.message : 'Không thể xử lý ảnh từ clipboard/file.'
      );
    } finally {
      setCompressing(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const imgFile = extractImageFileFromClipboardData(e.clipboardData);
    if (imgFile) {
      e.preventDefault();
      void handleCompressFile(imgFile);
    }
  };

  const handleSuggestImages = async () => {
    const targetWord = word.trim();
    if (!targetWord) {
      setSuggestMessage('Hãy nhập Từ / Cụm từ tiếng Anh trước khi tìm ảnh gợi ý.');
      return;
    }
    setSuggestLoading(true);
    setSuggestMessage('');
    setSuggestions([]);
    try {
      const items = await fetchWikimediaImageSuggestions(targetWord, 4);
      if (items.length === 0) {
        setSuggestMessage(
          `Chưa tìm thấy ảnh Wikimedia phù hợp cho "${targetWord}". Thầy/Cô có thể dán ảnh Ctrl+V trực tiếp.`
        );
      } else {
        setSuggestions(items);
      }
    } catch (err) {
      setSuggestMessage(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối Wikimedia Commons lúc này.'
      );
    } finally {
      setSuggestLoading(false);
    }
  };

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 ${
        compact ? 'p-2.5' : 'p-3'
      }`}
      onPaste={handlePaste}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
          <span>🖼 Hình ảnh minh hoạ</span>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleCompressFile(file);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={compressing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-semibold disabled:opacity-50"
            title="Chọn file ảnh từ máy (tự nén WebP ≤ 420px)"
          >
            {compressing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Upload className="w-3 h-3" />
            )}
            <span>Chọn ảnh</span>
          </button>

          <button
            type="button"
            disabled={suggestLoading || !word.trim()}
            onClick={() => void handleSuggestImages()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-45"
            title="Tìm nhanh 4 ảnh minh họa từ Wikimedia Commons"
          >
            {suggestLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Search className="w-3 h-3" />
            )}
            <span>🔍 Tự gợi ý ảnh theo từ</span>
          </button>
        </div>
      </div>

      {/* Vùng dán URL hoặc Ctrl+V trực tiếp ảnh chụp màn hình */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <ClipboardPaste className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={mediaUrl.startsWith('data:image/') ? '[Ảnh đã nén WebP sẵn sàng lưu]' : mediaUrl}
            onChange={(e) => {
              const v = e.target.value;
              if (v === '[Ảnh đã nén WebP sẵn sàng lưu]') return;
              const norm = normalizeMediaUrl(v);
              onChangeMedia(norm.url || v, v.trim() ? norm.type : mediaType);
              setStatusNote('');
            }}
            placeholder="Dán trực tiếp ảnh (Ctrl+V / Cmd+V) hoặc link Ảnh / GIF / Video..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <select
          value={mediaType}
          onChange={(e) => onChangeMedia(mediaUrl, e.target.value as VocabMediaType)}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
        >
          <option value="image">Ảnh</option>
          <option value="gif">GIF</option>
          <option value="video">Video MP4</option>
        </select>

        {mediaUrl.trim() ? (
          <button
            type="button"
            onClick={() => {
              onChangeMedia('', 'image');
              setStatusNote('');
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
            title="Xóa ảnh minh họa"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {statusNote ? (
        <div className="text-[11px] font-semibold text-emerald-700">{statusNote}</div>
      ) : null}

      {mediaError ? (
        <div className="text-[11px] font-medium text-rose-700">{mediaError}</div>
      ) : null}

      {suggestMessage ? (
        <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          {suggestMessage}
        </div>
      ) : null}

      {/* Grid 4 ảnh gợi ý Wikimedia Commons */}
      {suggestions.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
            <span>Chọn nhanh 1 ảnh minh họa cho &ldquo;{word.trim()}&rdquo;:</span>
            <button
              type="button"
              onClick={() => setSuggestions([])}
              className="text-slate-400 hover:text-slate-700"
            >
              Đóng gợi ý
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {suggestions.map((item) => {
              const selected = mediaUrl === item.thumbUrl;
              return (
                <button
                  key={item.thumbUrl}
                  type="button"
                  onClick={() => {
                    onChangeMedia(item.thumbUrl, 'image');
                    setStatusNote('Đã chọn ảnh minh họa Wikimedia Commons');
                  }}
                  className={`group relative rounded-lg overflow-hidden border-2 bg-white text-left transition-all ${
                    selected
                      ? 'border-indigo-600 ring-2 ring-indigo-200'
                      : 'border-slate-200 hover:border-indigo-400'
                  }`}
                  title={item.title}
                >
                  <img
                    src={item.thumbUrl}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-20 object-cover bg-slate-100"
                  />
                  {selected ? (
                    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                      <Check className="w-3 h-3" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {mediaUrl.trim() ? (
        <VocabMediaPreview
          mediaUrl={mediaUrl}
          mediaType={mediaType}
          alt={word || 'Minh họa từ vựng'}
          onResolvedUrl={(resolved, mt) => onChangeMedia(resolved, mt)}
          className="max-h-32 w-auto rounded-lg border border-slate-200 object-contain bg-white"
        />
      ) : null}
    </div>
  );
};

interface ExampleLookupButtonProps {
  word: string;
  onApply: (res: {
    example: string | null;
    ipa: string | null;
    partOfSpeech: string | null;
  }) => void;
}

export const ExampleLookupButton: React.FC<ExampleLookupButtonProps> = ({
  word,
  onApply,
}) => {
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');

  const handleLookup = async () => {
    if (!word.trim()) {
      setFeedback('Nhập từ tiếng Anh trước');
      return;
    }
    setLoading(true);
    setFeedback('');
    try {
      const res = await fetchDictionaryExampleAndIpa(word);
      onApply({
        example: res.example,
        ipa: res.ipa,
        partOfSpeech: res.partOfSpeech,
      });
      if (!res.example && !res.ipa) {
        setFeedback('Không có câu ví dụ trên từ điển');
      } else if (!res.example && res.ipa) {
        setFeedback(`Đã điền IPA ${res.ipa}`);
      } else {
        setFeedback(res.ipa ? `Đã điền ví dụ & ${res.ipa}` : 'Đã điền câu ví dụ');
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Không tra được từ điển');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={loading || !word.trim()}
        onClick={() => void handleLookup()}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-semibold disabled:opacity-45"
        title="Lấy nhanh câu ví dụ chuẩn + phiên âm IPA từ Free Dictionary API"
      >
        {loading ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : (
          <Sparkles className="w-3 h-3 text-amber-600" />
        )}
        <span>✨ Gợi ý câu ví dụ chuẩn</span>
      </button>
      {feedback ? (
        <span className="text-[11px] text-slate-600 font-medium">{feedback}</span>
      ) : null}
    </div>
  );
};
