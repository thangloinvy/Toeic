import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookPlus, Check, Image, Sparkles, X } from 'lucide-react';
import {
  StudentRecord,
  VocabCardRecord,
  VocabLibraryRecord,
  VocabMediaType,
} from '../../types';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import { Modal } from '../ui/Modal';
import { VocabMediaPreview } from './VocabMediaPreview';

export interface QuickAddVocabDraft {
  word: string;
  example_sentence: string;
  source_label?: string;
}

interface QuickAddVocabModalProps {
  open: boolean;
  draft: QuickAddVocabDraft | null;
  students: StudentRecord[];
  defaultStudentId?: string;
  mode?: 'student' | 'teacher';
  existingVocabCards: VocabCardRecord[];
  vocabLibrary?: VocabLibraryRecord[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    student_id: string;
    word: string;
    part_of_speech: string;
    common_trap_meaning: string;
    toeic_meaning: string;
    example_sentence: string;
    media_url?: string | null;
    media_type?: VocabMediaType | null;
    source_label: string;
    cohort: 'recent' | 'older';
    next_review_at: string;
    mastery_level: number;
  }) => Promise<void>;
}

export const QuickAddVocabModal: React.FC<QuickAddVocabModalProps> = ({
  open,
  draft,
  students,
  defaultStudentId,
  mode = 'teacher',
  existingVocabCards,
  vocabLibrary = [],
  onClose,
  onSave,
}) => {
  const [word, setWord] = useState('');
  const [pos, setPos] = useState('');
  const [studentId, setStudentId] = useState('');
  const [trapMeaning, setTrapMeaning] = useState('');
  const [toeicMeaning, setToeicMeaning] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<VocabMediaType>('image');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const toeicInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !draft) return;
    setWord(draft.word);
    setPos('');
    setExampleSentence(draft.example_sentence);
    setStudentId(defaultStudentId || students[0]?.id || '');
    setTrapMeaning('');
    setToeicMeaning('');
    setMediaUrl('');
    setMediaType('image');
    setError('');
    const timer = window.setTimeout(() => {
      toeicInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, draft, defaultStudentId, students]);

  const duplicateCard = useMemo(() => {
    const clean = word.trim().toLowerCase();
    if (!clean) return null;
    return (
      existingVocabCards.find(
        (c) =>
          (!studentId || c.student_id === studentId) &&
          (c.status ?? 'approved') === 'approved' &&
          c.word.trim().toLowerCase() === clean
      ) ?? null
    );
  }, [existingVocabCards, studentId, word]);

  const matchedLibraryItem = useMemo(() => {
    const clean = word.trim().toLowerCase();
    if (!clean) return null;
    const fromLib = vocabLibrary.find((l) => l.word.trim().toLowerCase() === clean);
    if (fromLib) return fromLib;
    const fromAnyApproved = existingVocabCards.find(
      (c) =>
        (c.status ?? 'approved') === 'approved' &&
        c.word.trim().toLowerCase() === clean &&
        Boolean(c.toeic_meaning?.trim())
    );
    if (!fromAnyApproved) return null;
    return {
      id: fromAnyApproved.library_id || fromAnyApproved.id,
      word: fromAnyApproved.word,
      part_of_speech: fromAnyApproved.part_of_speech ?? '',
      toeic_meaning: fromAnyApproved.toeic_meaning,
      common_trap_meaning: fromAnyApproved.common_trap_meaning ?? '',
      example_sentence: fromAnyApproved.example_sentence ?? '',
      media_url: fromAnyApproved.media_url ?? null,
      media_type: fromAnyApproved.media_type ?? null,
    };
  }, [vocabLibrary, existingVocabCards, word]);

  const applyLibraryMatch = () => {
    if (!matchedLibraryItem) return;
    setWord(matchedLibraryItem.word);
    if (matchedLibraryItem.part_of_speech) setPos(matchedLibraryItem.part_of_speech);
    setToeicMeaning(matchedLibraryItem.toeic_meaning);
    setTrapMeaning(matchedLibraryItem.common_trap_meaning ?? '');
    if (!exampleSentence.trim() && matchedLibraryItem.example_sentence) {
      setExampleSentence(matchedLibraryItem.example_sentence);
    }
    if (matchedLibraryItem.media_url) {
      setMediaUrl(matchedLibraryItem.media_url);
      setMediaType(
        matchedLibraryItem.media_type ??
          normalizeMediaUrl(matchedLibraryItem.media_url).type
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent, isOverwrite = false) => {
    e.preventDefault();
    const cleanWord = word.trim();
    const cleanMeaning = toeicMeaning.trim();
    if (!cleanWord) {
      setError('Vui lòng nhập từ hoặc cụm từ.');
      return;
    }
    if (!cleanMeaning) {
      setError('Vui lòng nhập Nghĩa công sở TOEIC.');
      toeicInputRef.current?.focus();
      return;
    }

    setSaving(true);
    setError('');
    try {
      const targetStudentId = studentId || students[0]?.id || '';
      if (duplicateCard && isOverwrite) {
        const mergedExample =
          exampleSentence.trim() &&
          !duplicateCard.example_sentence
            .toLowerCase()
            .includes(exampleSentence.trim().toLowerCase())
            ? duplicateCard.example_sentence
              ? `${duplicateCard.example_sentence}\n• ${exampleSentence.trim()}`
              : exampleSentence.trim()
            : duplicateCard.example_sentence || exampleSentence.trim();

        await onSave({
          id: duplicateCard.id,
          student_id: duplicateCard.student_id || targetStudentId,
          word: cleanWord,
          part_of_speech: pos.trim() || duplicateCard.part_of_speech || '',
          common_trap_meaning:
            trapMeaning.trim() || duplicateCard.common_trap_meaning,
          toeic_meaning: cleanMeaning,
          example_sentence: mergedExample,
          media_url: mediaUrl.trim() || duplicateCard.media_url || null,
          media_type: mediaUrl.trim()
            ? mediaType
            : (duplicateCard.media_type ?? null),
          source_label: draft?.source_label || duplicateCard.source_label || 'Highlight',
          cohort: duplicateCard.cohort,
          next_review_at: duplicateCard.next_review_at,
          mastery_level: duplicateCard.mastery_level,
        });
      } else {
        await onSave({
          student_id: targetStudentId,
          word: cleanWord,
          part_of_speech: pos.trim(),
          common_trap_meaning: trapMeaning.trim(),
          toeic_meaning: cleanMeaning,
          example_sentence: exampleSentence.trim(),
          media_url: mediaUrl.trim() || null,
          media_type: mediaUrl.trim() ? mediaType : null,
          source_label: draft?.source_label || 'Highlight',
          cohort: 'recent',
          next_review_at: new Date().toISOString(),
          mastery_level: 1,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu từ vựng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lưu nhanh vào Bộ từ vựng"
      subtitle="Gõ nghĩa TOEIC và bấm Enter để lưu ngay mà không làm gián đoạn buổi dạy"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e, Boolean(duplicateCard))} className="space-y-3.5">
        {duplicateCard ? (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-800">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Từ này đã có trong bộ từ vựng</span>
            </div>
            <p className="text-amber-800">
              Hiện tại: <b>{duplicateCard.word}</b> → {duplicateCard.toeic_meaning}
            </p>
          </div>
        ) : null}

        {matchedLibraryItem && !duplicateCard ? (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Đã có sẵn trong Kho từ vựng chung</span>
              </div>
              <p className="text-emerald-900 truncate">
                <b>{matchedLibraryItem.word}</b>
                {matchedLibraryItem.part_of_speech
                  ? ` (${matchedLibraryItem.part_of_speech})`
                  : ''}{' '}
                → {matchedLibraryItem.toeic_meaning}
              </p>
            </div>
            <button
              type="button"
              onClick={applyLibraryMatch}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0"
            >
              Tái sử dụng từ Kho chung
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Từ / Cụm từ *
            </label>
            <input
              type="text"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className="w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {mode !== 'student' && students.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Học sinh
              </label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nghĩa công sở TOEIC *{' '}
            <span className="font-normal text-slate-400">(Bấm Enter để lưu nhanh)</span>
          </label>
          <input
            ref={toeicInputRef}
            type="text"
            value={toeicMeaning}
            onChange={(e) => setToeicMeaning(e.target.value)}
            placeholder="VD: giải quyết, xử lý (vấn đề)..."
            required
            className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nghĩa phổ thông hay nhầm{' '}
            <span className="font-normal text-slate-400">(tùy chọn)</span>
          </label>
          <input
            type="text"
            value={trapMeaning}
            onChange={(e) => setTrapMeaning(e.target.value)}
            placeholder="VD: địa chỉ nhà"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Câu ví dụ gốc
          </label>
          <textarea
            rows={2}
            value={exampleSentence}
            onChange={(e) => setExampleSentence(e.target.value)}
            className="w-full px-3 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg bg-slate-50/60"
          />
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Image className="w-3.5 h-3.5 text-blue-600" />
            <span>Link Ảnh / GIF / Video minh họa (tùy chọn)</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={mediaUrl}
              onChange={(e) => {
                const v = e.target.value;
                const norm = normalizeMediaUrl(v);
                setMediaUrl(norm.url || v);
                if (v.trim()) setMediaType(norm.type);
              }}
              placeholder="Dán link Ảnh / GIF / Video hoặc mã nhúng <img/iframe>..."
              className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <select
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as VocabMediaType)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="image">Ảnh</option>
              <option value="gif">GIF</option>
              <option value="video">Video MP4</option>
            </select>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Mẹo: Có thể dán link từ Tenor, GIPHY, GitHub Release, hoặc chuột phải vào ảnh trên Google → chọn &ldquo;Sao chép địa chỉ hình ảnh&rdquo;.
          </p>
          {mediaUrl.trim() ? (
            <VocabMediaPreview
              mediaUrl={mediaUrl}
              mediaType={mediaType}
              alt={word}
              onResolvedUrl={(resolved, mt) => {
                setMediaUrl(resolved);
                setMediaType(mt);
              }}
              className="max-h-32 w-auto rounded-lg border border-slate-200 object-contain"
            />
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <X className="w-3.5 h-3.5" />
            <span>Hủy</span>
          </button>

          {duplicateCard ? (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-400 rounded-lg hover:bg-amber-500 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang cập nhật...' : 'Cập nhật thêm ví dụ/nghĩa mới'}</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <BookPlus className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu từ vựng'}</span>
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
};
