import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Plus,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { dataService } from '../../services/dataService';
import { StudentVocabRequestResult, VocabMediaType } from '../../types';
import { Modal } from '../ui/Modal';
import { QuickAddVocabDraft } from './QuickAddVocabModal';
import { VocabMediaInputField } from './VocabMediaInputField';
import {
  WikimediaImageSuggestion,
  fetchDictionaryExampleAndIpa,
  fetchWikimediaImageSuggestions,
  getCachedIpa,
  setCachedIpa,
} from '../../utils/vocabMediaHelper';
import { speakEnglishWord } from '../../utils/vocabStudy';

type StudentAddSharedVocabModalProps = {
  open: boolean;
  draft?: QuickAddVocabDraft | null;
  defaultSourceLabel?: string;
  onClose: () => void;
  onSaved?: (result: StudentVocabRequestResult) => void;
  onSwitchToBulk?: () => void;
} & (
  | { preview?: false; pin: string; studentId?: string | null }
  | { preview: true; pin?: never; studentId?: never }
);

const POS_QUICK_OPTIONS = [
  { value: '(n)', label: '(n) Danh từ' },
  { value: '(v)', label: '(v) Động từ' },
  { value: '(adj)', label: '(adj) Tính từ' },
  { value: '(adv)', label: '(adv) Trạng từ' },
  { value: 'phrase', label: 'Cụm từ / Idiom' },
];

export const StudentAddSharedVocabModal: React.FC<
  StudentAddSharedVocabModalProps
> = ({
  open,
  draft = null,
  preview,
  pin,
  studentId = null,
  defaultSourceLabel = 'Kho từ vựng chung',
  onClose,
  onSaved,
  onSwitchToBulk,
}) => {
  const [word, setWord] = useState('');
  const [partOfSpeech, setPartOfSpeech] = useState('');
  const [ipaText, setIpaText] = useState('');
  const [toeicMeaning, setToeicMeaning] = useState('');
  const [commonTrapMeaning, setCommonTrapMeaning] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<VocabMediaType>('image');

  const [autoFilling, setAutoFilling] = useState(false);
  const [autoFillHint, setAutoFillHint] = useState('');
  const [autoDefEn, setAutoDefEn] = useState('');
  const [wikimediaThumbs, setWikimediaThumbs] = useState<
    WikimediaImageSuggestion[]
  >([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const wordInputRef = useRef<HTMLInputElement | null>(null);
  const meaningInputRef = useRef<HTMLInputElement | null>(null);

  const normalizeDraftPos = (rawPos?: string): string => {
    const clean = (rawPos ?? '').trim().toLowerCase();
    if (!clean) return '';
    if (clean === 'noun' || clean === '(n)') return '(n)';
    if (clean === 'verb' || clean === '(v)') return '(v)';
    if (clean === 'adjective' || clean === 'adj' || clean === '(adj)') return '(adj)';
    if (clean === 'adverb' || clean === 'adv' || clean === '(adv)') return '(adv)';
    return rawPos!.trim();
  };

  useEffect(() => {
    if (!open) return;
    const initialWord = draft?.word?.trim() ?? '';
    setWord(initialWord);
    setPartOfSpeech(normalizeDraftPos(draft?.part_of_speech));
    setIpaText(draft?.ipa?.trim() || (initialWord ? getCachedIpa(initialWord) ?? '' : ''));
    setToeicMeaning(draft?.meaning?.trim() ?? '');
    setCommonTrapMeaning('');
    setExampleSentence(draft?.example_sentence?.trim() ?? '');
    setMediaUrl('');
    setMediaType('image');
    setAutoFilling(false);
    setAutoFillHint('');
    setAutoDefEn('');
    setWikimediaThumbs([]);
    setError('');

    const timer = window.setTimeout(() => {
      if (initialWord) {
        meaningInputRef.current?.focus();
      } else {
        wordInputRef.current?.focus();
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, draft]);

  const handleAutoFill = async () => {
    const clean = word.trim();
    if (!clean) {
      setError('Em hãy nhập Từ / Cụm từ tiếng Anh trước nhé.');
      wordInputRef.current?.focus();
      return;
    }
    setError('');
    setAutoFilling(true);
    setAutoFillHint('');
    setAutoDefEn('');

    const [dictRes, wikiRes] = await Promise.allSettled([
      fetchDictionaryExampleAndIpa(clean),
      fetchWikimediaImageSuggestions(clean, 4),
    ]);

    const notes: string[] = [];

    if (dictRes.status === 'fulfilled') {
      const info = dictRes.value;
      if (info.ipa) {
        setIpaText(info.ipa);
        setCachedIpa(clean, info.ipa);
        notes.push(`IPA ${info.ipa}`);
      }
      if (!partOfSpeech.trim() && info.partOfSpeech) {
        const normalizedPos = info.partOfSpeech.startsWith('(')
          ? info.partOfSpeech
          : `(${info.partOfSpeech.replace(/\.$/, '')})`;
        setPartOfSpeech(normalizedPos);
      }
      if (!exampleSentence.trim() && info.example) {
        setExampleSentence(info.example);
        notes.push('Câu ví dụ');
      }
      if (info.definitionEn) {
        setAutoDefEn(info.definitionEn);
      }
    }

    if (wikiRes.status === 'fulfilled') {
      const thumbs = wikiRes.value;
      setWikimediaThumbs(thumbs);
      if (thumbs.length > 0) {
        if (!mediaUrl.trim()) {
          setMediaUrl(thumbs[0].thumbUrl || thumbs[0].fullUrl);
          setMediaType('image');
        }
        notes.push(`${thumbs.length} ảnh minh họa`);
      }
    }

    if (notes.length > 0) {
      setAutoFillHint(`Đã tự điền: ${notes.join(' · ')}`);
    } else {
      setAutoFillHint(
        'Chưa tìm thấy dữ liệu từ điển tự động cho cụm từ này — em có thể gõ nghĩa ngắn gọn và Ctrl+V dán ảnh nhé.'
      );
    }
    setAutoFilling(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview) return;
    const cleanWord = word.trim();
    if (!cleanWord) {
      setError('Vui lòng nhập Từ / Cụm từ tiếng Anh.');
      wordInputRef.current?.focus();
      return;
    }

    const effectiveMeaning =
      toeicMeaning.trim() || autoDefEn.trim();
    if (!effectiveMeaning) {
      setError('Vui lòng nhập nghĩa ngắn gọn để thẻ Flashcard hiển thị rõ ràng.');
      meaningInputRef.current?.focus();
      return;
    }

    if (!pin.trim() && !studentId) {
      setError('Không tìm thấy phiên học sinh. Vui lòng đăng nhập lại bằng mã PIN.');
      return;
    }

    if (ipaText.trim()) {
      setCachedIpa(cleanWord, ipaText.trim());
    }

    const posWithIpa =
      ipaText.trim() && partOfSpeech.trim() && !partOfSpeech.includes('/')
        ? `${partOfSpeech.trim()} ${ipaText.trim()}`
        : partOfSpeech.trim() || ipaText.trim();

    setSubmitting(true);
    setError('');
    try {
      const res = await dataService.studentAddSharedVocabWord({
        pin: pin.trim(),
        studentId,
        word: cleanWord,
        partOfSpeech: posWithIpa,
        toeicMeaning: effectiveMeaning,
        commonTrapMeaning: commonTrapMeaning.trim(),
        exampleSentence: exampleSentence.trim(),
        mediaUrl: mediaUrl.trim(),
        mediaType,
        sourceLabel: draft?.source_label || defaultSourceLabel,
      });
      onSaved?.(res);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu từ mới vào Kho chung.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="➕ Thêm từ mới vào Kho Từ vựng chung"
      subtitle={preview
        ? 'Bản xem thử không lưu từ vào kho chung hay thẻ ôn tập của học sinh.'
        : 'Từ sẽ được kích hoạt ngay lập tức vào bộ Flashcard SRS hôm nay và chia sẻ cùng kho của lớp'}
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        {onSwitchToBulk && !draft?.word ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-fc-selected/70 border border-fc-selected-border text-xs">
            <span className="text-fc-pressed font-medium">
              Muốn nhập nhiều từ cùng lúc?
            </span>
            <button
              type="button"
              onClick={onSwitchToBulk}
              className="font-bold text-fc-hover hover:underline"
            >
              Chuyển sang Nhập hàng loạt →
            </button>
          </div>
        ) : null}
        {error ? (
          <div className="p-2.5 rounded-lg bg-fc-error-bg border border-fc-error/30 text-xs text-fc-error font-semibold">
            {error}
          </div>
        ) : null}

        {/* Từ / Cụm từ + Từ loại + Tự điền */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-7">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Từ / Cụm từ tiếng Anh *
            </label>
            <div className="flex items-center gap-1.5">
              <input
                ref={wordInputRef}
                type="text"
                value={word}
                onChange={(e) => {
                  setWord(e.target.value);
                  if (error) setError('');
                }}
                placeholder="VD: itinerary, reimburse, put off..."
                required
                className="flex-1 px-3 py-2 text-sm font-bold text-fc-text border border-fc-control rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
              />
              {word.trim() ? (
                <button
                  type="button"
                  onClick={() => speakEnglishWord(word.trim())}
                  title="Nghe phát âm"
                  className="p-2 rounded-lg border border-fc-divider bg-fc-workspace hover:bg-fc-divider text-fc-text shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="sm:col-span-5">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Loại từ &amp; IPA
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={
                  POS_QUICK_OPTIONS.some((o) => o.value === partOfSpeech)
                    ? partOfSpeech
                    : ''
                }
                onChange={(e) => setPartOfSpeech(e.target.value)}
                className="w-28 px-2 py-2 text-xs font-semibold bg-white border border-fc-control rounded-lg"
              >
                <option value="">Loại từ</option>
                {POS_QUICK_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={ipaText}
                onChange={(e) => setIpaText(e.target.value)}
                placeholder="/ˈaɪ.tɪ.nə/"
                className="flex-1 min-w-0 px-2.5 py-2 text-xs text-fc-text border border-fc-divider rounded-lg bg-fc-workspace/70"
              />
            </div>
          </div>
        </div>

        {/* Nút 1-click Tự điền */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-fc-selected/80 border border-fc-selected-border">
          <button
            type="button"
            disabled={autoFilling || !word.trim()}
            onClick={() => void handleAutoFill()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fc-primary hover:bg-fc-hover disabled:opacity-50 text-white text-xs font-bold shadow-2xs transition-colors"
          >
            {autoFilling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>✨ Tự điền Phiên âm, Câu ví dụ &amp; Ảnh minh hoạ</span>
          </button>
          <span className="text-[11px] text-fc-pressed">
            Hoặc Ctrl+V dán ảnh chụp trực tiếp ở khung dưới
          </span>
        </div>

        {autoFillHint ? (
          <div className="text-[11px] font-medium text-fc-pressed bg-fc-selected/60 border border-fc-selected-border rounded-lg px-2.5 py-1.5">
            {autoFillHint}
            {autoDefEn ? (
              <div className="mt-1 text-fc-muted">
                Gợi ý định nghĩa Anh-Anh: <i>{autoDefEn}</i>
              </div>
            ) : null}
          </div>
        ) : null}

        {wikimediaThumbs.length > 0 ? (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-fc-muted">
              Chọn nhanh 1 ảnh minh họa từ Wikimedia Commons:
            </div>
            <div className="grid grid-cols-4 gap-2">
              {wikimediaThumbs.map((item) => {
                const candidateUrl = item.thumbUrl || item.fullUrl;
                const active = mediaUrl === candidateUrl;
                return (
                  <button
                    key={candidateUrl}
                    type="button"
                    onClick={() => {
                      setMediaUrl(candidateUrl);
                      setMediaType('image');
                    }}
                    className={`relative rounded-lg overflow-hidden border-2 h-16 bg-fc-workspace transition-all ${
                      active
                        ? 'border-fc-primary ring-2 ring-fc-selected-border'
                        : 'border-fc-divider hover:border-fc-selected-border'
                    }`}
                    title={item.title}
                  >
                    <img
                      src={item.thumbUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                    {active ? (
                      <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-fc-primary text-white inline-flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Nghĩa ngắn gọn */}
        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Nghĩa ngắn gọn / Nghĩa TOEIC *
          </label>
          <input
            ref={meaningInputRef}
            type="text"
            value={toeicMeaning}
            onChange={(e) => {
              setToeicMeaning(e.target.value);
              if (error) setError('');
            }}
            placeholder="VD: lịch trình chuyến công tác / hoàn trả chi phí..."
            className="w-full px-3 py-2 text-sm font-medium text-fc-text border border-fc-control rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
          />
        </div>

        {/* Câu ví dụ */}
        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Câu ví dụ tiếng Anh
          </label>
          <textarea
            rows={2}
            value={exampleSentence}
            onChange={(e) => setExampleSentence(e.target.value)}
            placeholder="Câu chứa từ vựng giúp nhớ theo ngữ cảnh..."
            className="w-full px-3 py-2 text-xs text-fc-text border border-fc-divider rounded-lg bg-fc-workspace/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-fc-primary"
          />
        </div>

        {/* Nghĩa dễ nhầm (tuỳ chọn) */}
        <div>
          <label className="block text-xs font-semibold text-fc-muted mb-1">
            Nghĩa cũ hay nhầm / Ghi chú bẫy{' '}
            <span className="font-normal text-fc-muted">(không bắt buộc)</span>
          </label>
          <input
            type="text"
            value={commonTrapMeaning}
            onChange={(e) => setCommonTrapMeaning(e.target.value)}
            placeholder="VD: Hay nhầm với từ cùng gốc hoặc nghĩa thông thường..."
            className="w-full px-3 py-1.5 text-xs border border-fc-divider rounded-lg"
          />
        </div>

        {/* Ảnh / GIF / Ctrl+V WebP */}
        <VocabMediaInputField
          word={word}
          mediaUrl={mediaUrl}
          mediaType={mediaType}
          onChangeMedia={(url, nextType) => {
            setMediaUrl(url);
            setMediaType(nextType);
          }}
          compact
        />

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-fc-divider">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-fc-muted bg-white border border-fc-divider rounded-lg hover:bg-fc-workspace"
          >
            <X className="w-3.5 h-3.5" />
            <span>Hủy</span>
          </button>

          <button
            type="submit"
            disabled={preview || submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-fc-primary rounded-lg hover:bg-fc-hover disabled:opacity-50 shadow-2xs"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>
              {preview ? 'Chỉ xem thử' : submitting ? 'Đang lưu...' : 'Lưu ngay vào Kho chung & SRS'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
