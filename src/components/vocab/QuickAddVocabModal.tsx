import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BookPlus, Check, Sparkles, X } from 'lucide-react';
import {
  StudentRecord,
  VocabCardRecord,
  VocabLibraryRecord,
  VocabMediaType,
} from '../../types';
import { mergePosAndIpa } from '../../utils/flashcardClozeMasker';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import { Modal } from '../ui/Modal';
import { ExampleLookupButton, VocabMediaInputField } from './VocabMediaInputField';

export interface QuickAddVocabDraft {
  word: string;
  example_sentence: string;
  source_label?: string;
  meaning?: string;
  part_of_speech?: string;
  ipa?: string;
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
          <div className="p-3 rounded-xl bg-fc-pending-bg border border-fc-pending/30 text-xs text-fc-pending space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-fc-pending">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Từ này đã có trong bộ từ vựng</span>
            </div>
            <p className="text-fc-pending">
              Hiện tại: <b>{duplicateCard.word}</b> → {duplicateCard.toeic_meaning}
            </p>
          </div>
        ) : null}

        {matchedLibraryItem && !duplicateCard ? (
          <div className="p-3 rounded-xl bg-fc-success-bg border border-fc-success/30 text-xs text-fc-success-ink flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 font-bold text-fc-success-ink">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Đã có sẵn trong Kho từ vựng chung</span>
              </div>
              <p className="text-fc-success-ink truncate">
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
              className="px-3 py-1.5 rounded-lg bg-fc-success hover:bg-fc-success-ink text-white font-bold text-xs shrink-0"
            >
              Tái sử dụng từ Kho chung
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="p-2.5 rounded-lg bg-fc-error-bg border border-fc-error/30 text-xs text-fc-error font-medium">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-fc-text mb-1">
              Từ / Cụm từ *
            </label>
            <input
              type="text"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className="w-full px-3 py-2 text-sm font-semibold border border-fc-divider rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
            />
          </div>

          {mode !== 'student' && students.length > 0 ? (
            <div>
              <label className="block text-xs font-semibold text-fc-text mb-1">
                Học sinh
              </label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-fc-divider rounded-lg bg-white"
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
          <label className="block text-xs font-semibold text-fc-text mb-1">
            Nghĩa công sở TOEIC *{' '}
            <span className="font-normal text-fc-muted">(Bấm Enter để lưu nhanh)</span>
          </label>
          <input
            ref={toeicInputRef}
            type="text"
            value={toeicMeaning}
            onChange={(e) => setToeicMeaning(e.target.value)}
            placeholder="VD: giải quyết, xử lý (vấn đề)..."
            required
            className="w-full px-3 py-2 text-sm border border-fc-selected-border rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-fc-text mb-1">
            Nghĩa phổ thông hay nhầm{' '}
            <span className="font-normal text-fc-muted">(tùy chọn)</span>
          </label>
          <input
            type="text"
            value={trapMeaning}
            onChange={(e) => setTrapMeaning(e.target.value)}
            placeholder="VD: địa chỉ nhà"
            className="w-full px-3 py-2 text-sm border border-fc-divider rounded-lg"
          />
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label className="block text-xs font-semibold text-fc-text">
              Câu ví dụ gốc
            </label>
            <ExampleLookupButton
              word={word}
              onApply={({ example: suggestedEx, ipa, partOfSpeech }) => {
                if (suggestedEx && !exampleSentence.trim()) {
                  setExampleSentence(suggestedEx);
                } else if (suggestedEx) {
                  setExampleSentence(suggestedEx);
                }
                if (ipa) {
                  setPos((prevPos) => mergePosAndIpa(prevPos || partOfSpeech || '', ipa));
                } else if (partOfSpeech && !pos.trim()) {
                  setPos(partOfSpeech);
                }
              }}
            />
          </div>
          <textarea
            rows={2}
            value={exampleSentence}
            onChange={(e) => setExampleSentence(e.target.value)}
            placeholder="VD: They took over the firm last year. | Họ đã tiếp quản công ty năm ngoái."
            className="w-full px-3 py-2 text-xs text-fc-text border border-fc-divider rounded-lg bg-fc-workspace/60"
          />
        </div>

        <VocabMediaInputField
          word={word}
          mediaUrl={mediaUrl}
          mediaType={mediaType}
          onChangeMedia={(url, mt) => {
            setMediaUrl(url);
            setMediaType(mt);
          }}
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

          {duplicateCard ? (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-fc-pending bg-fc-pending-bg rounded-lg hover:bg-fc-mark disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang cập nhật...' : 'Cập nhật thêm ví dụ/nghĩa mới'}</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-fc-primary rounded-lg hover:bg-fc-hover disabled:opacity-50"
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
