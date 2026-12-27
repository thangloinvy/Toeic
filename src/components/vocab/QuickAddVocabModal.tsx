import { useMemo, useRef, useState } from 'react';
import { BookPlus, Check, Sparkles } from 'lucide-react';
import {
  StudentRecord,
  VocabCardRecord,
  VocabLibraryRecord,
  VocabMediaType,
} from '../../types';
import { mergePosAndIpa } from '../../utils/flashcardClozeMasker';
import { normalizeMediaUrl } from '../../utils/vocabMedia';
import { CaptureDialog, captureField, capturePrimary, captureSecondary } from './CaptureDialog';
import { anonymize, appendDistinct, wordKey } from '../../utils/studyCapture';
import { cleanSelectedWord } from '../../utils/vocabSelection';
import { ExampleLookupButton, VocabMediaInputField } from './VocabMediaInputField';

export interface QuickAddVocabDraft {
  word: string;
  example_sentence: string;
  source_label?: string;
  meaning?: string;
  part_of_speech?: string;
  ipa?: string;
  privateTerms?: string[];
  pairSaved?: boolean;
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

export function QuickAddVocabModal(props: QuickAddVocabModalProps) {
  if (!props.open || !props.draft) return null;
  return <CardEditor {...props} draft={props.draft} />;
}

function CardEditor({
  draft, students, defaultStudentId, mode = 'teacher', existingVocabCards, vocabLibrary = [], onClose, onSave,
}: QuickAddVocabModalProps & { draft: QuickAddVocabDraft }) {
  const clean = (value: string) => anonymize(value, draft.privateTerms).trim();
  const [word, setWord] = useState(() => clean(draft.word));
  const [selectedExample, setSelectedExample] = useState('');
  const [pos, setPos] = useState(() => draft.ipa ? mergePosAndIpa(draft.part_of_speech ?? '', draft.ipa) : draft.part_of_speech ?? '');
  const [studentId, setStudentId] = useState(defaultStudentId ?? '');
  const [trapMeaning, setTrapMeaning] = useState('');
  const [toeicMeaning, setToeicMeaning] = useState(() => clean(draft.meaning ?? ''));
  const [exampleSentence, setExampleSentence] = useState(() => clean(draft.example_sentence));
  const [includeExample, setIncludeExample] = useState(!draft.privateTerms);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<VocabMediaType>('image');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState('');
  const toeicInputRef = useRef<HTMLInputElement>(null);
  const student = students.find(s => s.id === studentId);
  const key = wordKey(clean(word));

  const duplicateCard = useMemo(() => existingVocabCards.find(c =>
    c.student_id === studentId && (c.status ?? 'approved') === 'approved' && wordKey(c.word) === key
  ), [existingVocabCards, studentId, key]);

  const matchedLibraryItem = useMemo(() => {
    const clean = key;
    if (!clean) return null;
    const fromLib = vocabLibrary.find((l) => wordKey(l.word) === clean);
    if (fromLib) return fromLib;
    const fromAnyApproved = existingVocabCards.find(
      (c) =>
        (c.status ?? 'approved') === 'approved' &&
        wordKey(c.word) === clean &&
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
  }, [vocabLibrary, existingVocabCards, key]);

  const applyLibraryMatch = () => {
    if (!matchedLibraryItem) return;
    setWord(matchedLibraryItem.word);
    if (matchedLibraryItem.part_of_speech) setPos(matchedLibraryItem.part_of_speech);
    setToeicMeaning(previous => appendDistinct(previous, matchedLibraryItem.toeic_meaning, ' / '));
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

  const existing = duplicateCard;
  const meaning = existing ? appendDistinct(existing.toeic_meaning, clean(toeicMeaning), ' / ') : clean(toeicMeaning);
  const example = includeExample ? clean(exampleSentence) : '';
  const mergedExample = existing ? appendDistinct(existing.example_sentence ?? '', example, '\n• ') : example;
  const unchanged = existing && existing.toeic_meaning === meaning && (existing.example_sentence ?? '') === mergedExample
    && !pos.trim() && !trapMeaning.trim() && !mediaUrl.trim();
  const needsConfirmation = existing && confirmed !== existing.id;

  async function handleSubmit() {
    if (!student || !key || needsConfirmation || unchanged || saving) return;
    if (!meaning) {
      setError('Nhập nghĩa hoặc cách diễn đạt tương đương.');
      toeicInputRef.current?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({
        id: existing?.id, student_id: student.id,
        word: existing?.word ?? clean(word).replace(/\s+/g, ' '),
        part_of_speech: pos.trim() || existing?.part_of_speech || '',
        common_trap_meaning: clean(trapMeaning) || existing?.common_trap_meaning || '',
        toeic_meaning: meaning, example_sentence: mergedExample,
        media_url: mediaUrl.trim() || existing?.media_url || null,
        media_type: mediaUrl.trim() ? mediaType : existing?.media_type ?? null,
        source_label: existing?.source_label || draft.source_label || 'Highlight',
        cohort: existing?.cohort ?? 'recent',
        next_review_at: existing?.next_review_at ?? new Date().toISOString(),
        mastery_level: existing?.mastery_level ?? 1,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa lưu được thẻ. Hãy thử lại.');
    } finally { setSaving(false); }
  }

  return <CaptureDialog title="Thêm từ vựng SRS" icon={<BookPlus size={20} />}
    subtitle={draft.pairSaved
      ? 'Đã lưu cặp vào thư viện. Kiểm tra hai mặt thẻ và học sinh trước khi thêm vào SRS.'
      : 'Thẻ dành cho học sinh đã chọn. Từ mới cũng được lưu vào Kho chung.'}
    onClose={onClose} onSubmit={handleSubmit} busy={saving} error={error}
    footer={<div className="flex items-center justify-end gap-2">
      <button type="button" disabled={saving} className={captureSecondary} onClick={onClose}>Hủy</button>
      <button type="submit" disabled={saving || !student || !key || needsConfirmation || unchanged} className={capturePrimary}>
        <Check size={16} />{saving ? 'Đang lưu…' : existing ? 'Cập nhật thẻ' : 'Thêm vào SRS'}
      </button>
    </div>}>
    {draft.pairSaved && <p className="text-xs text-fc-muted dark:text-fc-divider">Từ mới cũng được lưu vào Kho chung.</p>}
    {mode === 'teacher' && <label>Học sinh
      <select required className={captureField} value={student?.id ?? ''} data-initial-focus={!defaultStudentId || undefined}
        onChange={e => { setStudentId(e.target.value); setConfirmed(''); }}>
        <option value="">{students.length ? 'Chọn học sinh nhận thẻ' : 'Chưa có học sinh'}</option>
        {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </label>}
    <label>Từ hoặc cụm từ
      <input required className={captureField} value={word} placeholder="put off" data-initial-focus={!draft.word || undefined}
        onChange={e => { setWord(e.target.value); setConfirmed(''); setError(''); }} />
    </label>
    {matchedLibraryItem && !existing && <div className="flex items-center gap-2 rounded-xl bg-fc-success-bg px-3 text-xs text-fc-success-ink">
      <Sparkles size={16} className="shrink-0" />
      <span className="min-w-0 flex-1 break-words">Kho chung · {matchedLibraryItem.toeic_meaning}</span>
      <button type="button" className={captureSecondary} onClick={applyLibraryMatch}>Dùng gợi ý</button>
    </div>}
    <label>{existing ? 'Bổ sung nghĩa hoặc cách diễn đạt (tùy chọn)' : 'Nghĩa hoặc cách diễn đạt tương đương'}
      <input ref={toeicInputRef} className={captureField} required={!existing} value={toeicMeaning}
        data-initial-focus={Boolean(draft.word) || undefined} placeholder="trì hoãn / postpone"
        onChange={e => { setToeicMeaning(e.target.value); setError(''); }} />
    </label>
    {existing && <div className="space-y-1 rounded-xl bg-fc-pending-bg p-3 text-sm text-fc-pending" role="status">
      <p className="break-words"><b>Đã có thẻ</b> · {existing.word} → {existing.toeic_meaning}</p>
      {unchanged ? <p>Chưa có nội dung mới. Thêm nghĩa hoặc ví dụ để cập nhật.</p> :
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={!needsConfirmation} onChange={e => setConfirmed(e.target.checked ? existing.id : '')} />
          Bổ sung vào thẻ này, giữ lịch ôn và nghĩa cũ
        </label>}
    </div>}
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Câu ví dụ</span>
        <ExampleLookupButton word={word} onApply={({ example: suggested, ipa, partOfSpeech }) => {
          if (suggested) { setExampleSentence(suggested); setSelectedExample(''); setIncludeExample(true); }
          if (ipa) setPos(prev => mergePosAndIpa(prev || partOfSpeech || '', ipa));
          else if (partOfSpeech && !pos.trim()) setPos(partOfSpeech);
        }} />
      </div>
      <textarea aria-label="Câu ví dụ" className={captureField} rows={3} value={exampleSentence}
        onChange={e => { setExampleSentence(e.target.value); setSelectedExample(''); }}
        onSelect={e => {
          const el = e.currentTarget;
          setSelectedExample(cleanSelectedWord(el.value.slice(el.selectionStart, el.selectionEnd)));
        }} />
      {selectedExample && wordKey(selectedExample) !== key ? (
        <button type="button" className={captureSecondary + ' max-w-full text-fc-primary dark:text-fc-selected'}
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            setWord(selectedExample);
            setConfirmed('');
            setSelectedExample('');
            toeicInputRef.current?.focus();
          }}>
          <span className="truncate">Dùng cụm “{selectedExample}”</span>
        </button>
      ) : exampleSentence && (
        <p className="mt-1 text-xs text-fc-muted dark:text-fc-divider">Bôi đen trong câu ví dụ để chọn cụm từ.</p>
      )}
      {draft.privateTerms && <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={includeExample} onChange={e => setIncludeExample(e.target.checked)} />
        Lưu cả ví dụ đã bỏ thông tin riêng tư
      </label>}
    </div>
    <details>
      <summary className="cursor-pointer py-2 font-semibold">Từ loại, phiên âm, nghĩa dễ nhầm và hình ảnh</summary>
      <div className="grid gap-3">
        <label>Từ loại và phiên âm<input className={captureField} value={pos} onChange={e => setPos(e.target.value)} /></label>
        <label>Nghĩa dễ nhầm<input className={captureField} value={trapMeaning} onChange={e => setTrapMeaning(e.target.value)} /></label>
        <VocabMediaInputField word={word} mediaUrl={mediaUrl} mediaType={mediaType}
          onChangeMedia={(url, mt) => { setMediaUrl(url); setMediaType(mt); }} />
      </div>
    </details>
  </CaptureDialog>;
}
