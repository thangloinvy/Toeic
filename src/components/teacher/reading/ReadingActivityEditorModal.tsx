import { ChapterScopeFields } from './ChapterScopeFields';
import { chapterList, resolveScope } from '../../reading/chapterScope';
import { writingLabels, writingOptions, sentencePair } from '../../reading/writingTemplateModel';
import { requiresCorrection, trueFalseTemplates } from '../../../utils/trueFalse';
import React, { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Headphones,
  Key,
  Loader2,
  Plus,
  Save,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { ListeningEvidenceClipEditor } from './ListeningEvidenceClipEditor';
import { dataService } from '../../../services/dataService';
import { assertNoBase64MediaUrl, resolveAudioUrl } from '../../../services/audioUrlService';
import { getInitialPlayableAudioUrl } from '../../../utils/audioPlaybackHelper';
import { compressReadingIllustrationToWebp } from '../../../utils/readingMinerUImporter';
import { insertSectionMarkdownImage } from '../../../utils/readingSectionImageEditor';
import {
  detectMatchingUpgradeFromActivity,
  normalizeMatchingAnswerMap,
  normalizeMatchingItems,
} from '../../../utils/matchingBoardHelper';
import {
  buildReadingWordSearchPayload,
  extractWordSearchTargetWords,
  isWordSearchActivityBlock,
} from '../../../utils/readingWordSearchHelper';
import {
  extractMultipleChoiceQuestions,
  mergeBulkTypedActivityContent,
  parseBulkTypedActivityContent,
} from '../../../utils/readingBulkParser';
import { parseActivityBulkAnswerKey } from '../../../utils/readingBulkAnswerKeyParser';
import {
  parseOptionalSecond,
  sanitizeTrueFalseItem,
  validateAudioMaxPlays,
} from '../../../utils/listeningTrueFalseTemplate';
import {
  FillWordBankPayload,
  FillWordBankVariant,
  InlineChoicePayload,
  MatchingPayload,
  MultiSelectItem,
  MultiSelectPayload,
  MultipleChoicePayload,
  OrderingPayload,
  READING_ACTIVITY_TYPE_LABELS,
  ReadingActivityPayload,
  ReadingActivityRecord,
  ReadingActivityType,
  ReadingAnswerKey,
  ReadingGradingMode,
  ReadingSectionRecord,
  ShortAnswerPayload,
  TextHighlightPayload,
  TrueFalsePayload,
  WritingProjectPayload,
} from '../../../types/reading';

interface ReadingActivityEditorModalProps {
  open: boolean;
  onClose: () => void;
  section: ReadingSectionRecord;
  bookSections?: ReadingSectionRecord[];
  bookActivities?: ReadingActivityRecord[];
  fixedSections?: ReadonlySet<string>;
  activity: ReadingActivityRecord | null;
  defaultSortOrder?: number;
  onSaved: (saved: ReadingActivityRecord) => Promise<void> | void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

function createDefaultPayloadForType(type: ReadingActivityType): {
  payload: ReadingActivityPayload;
  answerKey: ReadingAnswerKey;
  gradingMode: ReadingGradingMode;
} {
  switch (type) {
    case 'multi_select':
      return {
        gradingMode: 'auto',
        payload: {
          max_select: 2,
          require_missed_evidence: true,
          passage: '',
          items: [
            { id: '1', text: 'Statement 1' },
            { id: '2', text: 'Statement 2' },
          ],
        } satisfies MultiSelectPayload,
        answerKey: ['1'],
      };
    case 'multiple_choice':
      return {
        gradingMode: 'auto',
        payload: {
          items: [
            {
              id: '1',
              prompt: 'Question 1?',
              options: [
                { id: 'a', text: 'Option A' },
                { id: 'b', text: 'Option B' },
                { id: 'c', text: 'Option C' },
              ],
            },
          ],
        } satisfies MultipleChoicePayload,
        answerKey: { '1': 'a' },
      };
    case 'true_false':
      return {
        gradingMode: 'auto',
        payload: {
          items: [
            { id: '1', text: 'Statement 1' },
            { id: '2', text: 'Statement 2' },
          ],
        } satisfies TrueFalsePayload,
        answerKey: { '1': true, '2': false },
      };
    case 'fill_word_bank':
      return {
        gradingMode: 'auto',
        payload: {
          variant: 'sentence_list',
          reusable: false,
          word_bank: ['word1', 'word2'],
          items: [
            { id: '1', text: 'Sentence 1 with _________.' },
            { id: '2', text: 'Sentence 2 with _________.' },
          ],
        } satisfies FillWordBankPayload,
        answerKey: { '1': 'word1', '2': 'word2' },
      };
    case 'ordering':
      return {
        gradingMode: 'auto',
        payload: {
          items: [
            { id: 'a', label: 'a', text: 'First event' },
            { id: 'b', label: 'b', text: 'Second event' },
          ],
        } satisfies OrderingPayload,
        answerKey: ['a', 'b'],
      };
    case 'matching':
      return {
        gradingMode: 'auto',
        payload: {
          left_items: [{ id: '1', text: 'Left item 1' }],
          right_items: [{ id: 'a', text: 'Right match A' }],
        } satisfies MatchingPayload,
        answerKey: { '1': 'a' },
      };
    case 'inline_choice':
      return {
        gradingMode: 'auto',
        payload: {
          items: [
            {
              id: '1',
              template: 'Rosalia {{travelled|traveled}} by {{ship|train}}.',
              options: ['ship', 'train'],
            },
          ],
        } satisfies InlineChoicePayload,
        answerKey: { '1': 'ship' },
      };
    case 'text_highlight':
      return {
        gradingMode: 'auto',
        payload: {
          text: 'Paste the short paragraph here for students to highlight target words.',
          target_hint: 'Find and highlight the target words.',
        } satisfies TextHighlightPayload,
        answerKey: [],
      };
    case 'short_answer':
      return {
        gradingMode: 'manual',
        payload: {
          questions: [
            {
              id: 'q1',
              prompt: 'Question 1?',
              sample_answer: '',
              placeholder: 'Type your answer in English...',
            },
          ],
          reference_note: '',
        } satisfies ShortAnswerPayload,
        answerKey: null,
      };
    case 'writing_project':
      return {
        gradingMode: 'manual',
        payload: {
          prompt_hint: 'Write a short paragraph based on what you learned.',
          placeholder: 'Write your project here...',
        } satisfies WritingProjectPayload,
        answerKey: null,
      };
  }
}

export const ReadingActivityEditorModal: React.FC<
  ReadingActivityEditorModalProps
> = ({
  open,
  onClose,
  section,
  bookSections = [],
  bookActivities = [],
  fixedSections = new Set<string>(),
  activity,
  defaultSortOrder = 1,
  onSaved,
  onNotify,
}) => {
  const isEditing = Boolean(activity?.id);
  const chapters = section.category === 'chapter_check' ? chapterList(bookSections, section.book_id) : [];
  const [hostId, setHostId] = useState(section.id);

  const [uploadingBoxImg, setUploadingBoxImg] = useState(false);
  const [readingBoxImgUrl, setReadingBoxImgUrl] = useState('');
  const readingBoxTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const readingBoxCursorRef = useRef<number>(0);
  const readingBoxImgInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [instruction, setInstruction] = useState('');
  const [activityType, setActivityType] =
    useState<ReadingActivityType>('short_answer');
  const [gradingMode, setGradingMode] = useState<ReadingGradingMode>('manual');
  const [sortOrder, setSortOrder] = useState<number>(defaultSortOrder);
  const [payload, setPayload] = useState<ReadingActivityPayload>(
    () => createDefaultPayloadForType('short_answer').payload
  );
  const [answerKey, setAnswerKey] = useState<ReadingAnswerKey>(null);
  const [itemExplanations, setItemExplanations] = useState<
    Record<string, string>
  >({});
  const [teacherReference, setTeacherReference] = useState('');
  const [allowStudentReference, setAllowStudentReference] = useState(false);

  const [showRawJson, setShowRawJson] = useState(false);
  const [rawJsonText, setRawJsonText] = useState('');
  const [saving, setSaving] = useState(false);
  const [wordSearchWordsDraft, setWordSearchWordsDraft] = useState('');
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [bulkImportDraft, setBulkImportDraft] = useState('');
  const [bulkKeyOpen, setBulkKeyOpen] = useState(false);
  const [bulkKeyDraft, setBulkKeyDraft] = useState('');
  const [evidenceQuestion, setEvidenceQuestion] = useState<string | null>(null);
  const evidenceDuration = useRef<{ url: string; duration: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setHostId(section.id);
    setEvidenceQuestion(null);
    evidenceDuration.current = null;
    if (activity) {
      setTitle(activity.title ?? '');
      setInstruction(activity.instruction ?? '');
      setActivityType(activity.activity_type);
      setGradingMode(activity.grading_mode);
      setSortOrder(activity.sort_order ?? defaultSortOrder);
      setPayload(structuredClone(activity.payload));
      setAnswerKey(
        activity.answer_key ? structuredClone(activity.answer_key) : null
      );
      setItemExplanations({ ...(activity.item_explanations ?? {}) });
      setTeacherReference(activity.teacher_reference ?? '');
      setAllowStudentReference(Boolean(activity.allow_student_reference));
      setRawJsonText(JSON.stringify(activity.payload, null, 2));
      const thP = activity.payload as TextHighlightPayload;
      if (activity.activity_type === 'text_highlight' && thP?.word_search?.words) {
        setWordSearchWordsDraft(
          thP.word_search.words
            .map((w) => (w.hint ? `${w.word} | ${w.hint}` : w.word))
            .join('\n')
        );
      } else {
        setWordSearchWordsDraft('');
      }
    } else {
      const def = createDefaultPayloadForType('short_answer');
      setTitle('');
      setInstruction('Answer the questions below.');
      setActivityType('short_answer');
      setGradingMode(def.gradingMode);
      setSortOrder(defaultSortOrder);
      setPayload(def.payload);
      setAnswerKey(def.answerKey);
      setItemExplanations({});
      setTeacherReference('');
      setAllowStudentReference(false);
      setRawJsonText(JSON.stringify(def.payload, null, 2));
      setWordSearchWordsDraft('');
    }
    setShowRawJson(false);
    setSaving(false);
    setBulkImportDraft('');
    setBulkImportOpen(!activity);
    setBulkKeyDraft('');
    setBulkKeyOpen(false);
  }, [open, activity, defaultSortOrder, section.id]);

  const handleChangeActivityType = (nextType: ReadingActivityType) => {
    if (nextType === activityType) return;
    const def = createDefaultPayloadForType(nextType);
    let nextPayload = def.payload;
    let nextKey = def.answerKey;

    if (nextType === 'matching') {
      const detected = detectMatchingUpgradeFromActivity({
        id: activity?.id ?? 'draft',
        section_id: section.id,
        sort_order: sortOrder,
        title,
        instruction,
        activity_type: activityType,
        grading_mode: gradingMode,
        payload,
        answer_key: answerKey,
      });
      if (detected) {
        nextPayload = detected.payload;
        nextKey = null;
      }
    } else if (nextType === 'text_highlight' && activityType === 'short_answer') {
      const sa = payload as ShortAnswerPayload;
      const lines = [
        ...(sa?.reading_box?.text ? sa.reading_box.text.split(/\r?\n/) : []),
        ...((sa?.questions ?? []).flatMap((q) => (q.prompt ? q.prompt.split(/\r?\n/) : []))),
      ];
      if (isWordSearchActivityBlock(lines, instruction)) {
        const wsWords = extractWordSearchTargetWords(lines, instruction);
        const built = buildReadingWordSearchPayload(wsWords, instruction, activity?.id);
        nextPayload = built.payload;
        nextKey = built.answerKey;
        setWordSearchWordsDraft(
          wsWords.map((w) => (w.hint ? `${w.word} | ${w.hint}` : w.word)).join('\n')
        );
      }
    } else if (nextType === 'multiple_choice' && activityType === 'short_answer') {
      const sa = payload as ShortAnswerPayload;
      const lines = (sa?.questions ?? []).flatMap((q) =>
        q.prompt ? q.prompt.split(/\r?\n/) : []
      );
      const parsedMcq = extractMultipleChoiceQuestions(lines);
      if (parsedMcq && parsedMcq.items.length > 0) {
        nextPayload = { items: parsedMcq.items } satisfies MultipleChoicePayload;
        nextKey = Object.keys(parsedMcq.answerKey).length > 0 ? parsedMcq.answerKey : null;
      }
    }

    setActivityType(nextType);
    setGradingMode(def.gradingMode);
    if (payload.chapter_scope) nextPayload = { ...nextPayload, chapter_scope: payload.chapter_scope };
    setPayload(nextPayload);
    setAnswerKey(nextKey);
    setItemExplanations({});
    setRawJsonText(JSON.stringify(nextPayload, null, 2));
    if (nextType !== 'text_highlight' && nextType !== 'writing_project') {
      setBulkImportOpen(!activity);
    } else {
      setBulkImportOpen(false);
    }
    setBulkKeyDraft('');
    setBulkKeyOpen(false);
  };

  const handleApplyRawJson = () => {
    try {
      const parsed = JSON.parse(rawJsonText) as ReadingActivityPayload;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('JSON phải là object.');
      }
      setPayload(parsed);
      onNotify('Đã nạp payload từ JSON vào trình chỉnh sửa.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'JSON không hợp lệ.',
        'error'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim()) {
      onNotify('Vui lòng nhập yêu cầu / đề bài cho bài tập.', 'error');
      return;
    }

    let finalPayload = payload;
    if (showRawJson) {
      try {
        finalPayload = JSON.parse(rawJsonText) as ReadingActivityPayload;
      } catch {
        onNotify('JSON nâng cao chưa hợp lệ, vui lòng kiểm tra lại.', 'error');
        return;
      }
    }

    try {
      assertNoBase64MediaUrl(finalPayload?.audio_url ?? null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Link audio không hợp lệ.', 'error');
      return;
    }
    if (activityType === 'short_answer') {
      const p = finalPayload as ShortAnswerPayload;
      const options = writingOptions(p);
      if (p.writing_template === 'dialogue' && options.length < 2) {
        onNotify('Nhập ít nhất hai tên nhân vật khác nhau.', 'error');
        return;
      }
      if (p.writing_template === 'combine' && (!options.length || !p.questions?.length ||
        p.questions.some(q => !sentencePair(q.prompt)))) {
        onNotify('Nhập từ nối và hai câu cách nhau bằng dấu chấm cho từng câu hỏi.', 'error');
        return;
      }
    }
    const cleanActAudio = String(finalPayload?.audio_url ?? '').trim();
    const cleanActLabel = String(finalPayload?.audio_label ?? '').trim();
    const cleanMaxPlays = validateAudioMaxPlays(finalPayload?.audio_max_plays);
    finalPayload = {
      ...finalPayload,
      audio_url: cleanActAudio || null,
      ...(cleanActAudio && cleanActLabel ? { audio_label: cleanActLabel } : {}),
      audio_max_plays: cleanActAudio ? cleanMaxPlays : null,
    };
    if (activityType === 'true_false') {
      const tfPayload = finalPayload as TrueFalsePayload;
      const invalidRange = (tfPayload.items ?? []).findIndex(item => {
        const start = item.evidenceStartSec;
        const end = item.evidenceEndSec;
        return (start != null || end != null) &&
          (typeof start !== 'number' || typeof end !== 'number' ||
            !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start ||
            (evidenceDuration.current?.url === cleanActAudio && end > evidenceDuration.current.duration));
      });
      if (invalidRange >= 0) {
        onNotify(`Câu ${invalidRange + 1}: mốc bắt đầu và kết thúc phải hợp lệ, không vượt thời lượng audio.`, 'error');
        return;
      }
      finalPayload = {
        ...tfPayload,
        items: (tfPayload.items ?? []).map(sanitizeTrueFalseItem),
        require_false_reason: requiresCorrection(tfPayload, instruction),
      };
    }

    const scope = finalPayload.chapter_scope;
    const target = scope ? hostId : section.id;
    if (scope && !resolveScope(scope, chapters, target).valid) {
      onNotify('Kiểm tra lại các chương liên quan và đặt bài sau chương cuối cùng đã chọn hoặc muộn hơn.', 'error');
      return;
    }
    if (target !== section.id && (fixedSections.has(section.id) || fixedSections.has(target))) {
      onNotify('Không thể chuyển bài khi chương đã có bản nháp hoặc bài nộp.', 'error');
      return;
    }
    const destination = chapters.find(c => c.id === target) ?? section;
    setSaving(true);
    try {
      const saved = await dataService.upsertReadingActivity({
        id: activity?.id,
        section_id: target,
        sort_order: target === section.id ? Math.max(1, Number(sortOrder) || 1) :
          1 + Math.max(0, ...bookActivities.filter(a => a.section_id === target).map(a => a.sort_order)),
        title: title.trim() || null,
        instruction: instruction.trim(),
        activity_type: activityType,
        grading_mode: gradingMode,
        payload: finalPayload,
        answer_key: gradingMode === 'auto' ? answerKey : null,
        item_explanations: itemExplanations,
        possible_answers: activity?.possible_answers ?? null,
        teacher_reference: teacherReference.trim() || null,
        allow_student_reference: allowStudentReference,
      });
      await onSaved(saved);
      onNotify(
        target !== section.id ? 'Đã lưu bài tập sau ' + destination.title + '.' : isEditing
          ? `Đã cập nhật bài tập "${saved.title || saved.instruction.slice(0, 30)}".`
          : `Đã thêm bài tập mới vào mục "${section.title}".`,
        'success'
      );
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể lưu bài tập.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  // Helper to update payload + keep rawJsonText synced
  const updatePayload = (next: ReadingActivityPayload) => {
    setPayload(next);
    setRawJsonText(JSON.stringify(next, null, 2));
  };

  const renderMultiSelectEditor = () => {
    const p = (payload as MultiSelectPayload) ?? { items: [] };
    const items = p.items ?? [];
    const keySet = new Set(
      Array.isArray(answerKey) ? answerKey.map((x) => String(x)) : []
    );

    const updateItem = (idx: number, patch: Partial<MultiSelectItem>) => {
      const nextItems = items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
      updatePayload({ ...p, items: nextItems });
    };

    const toggleCorrect = (id: string) => {
      const next = new Set(keySet);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setAnswerKey(Array.from(next));
    };

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Số câu đúng tối đa (max_select)
            </label>
            <input
              type="number"
              min={1}
              value={p.max_select ?? ''}
              onChange={(e) =>
                updatePayload({
                  ...p,
                  max_select: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              placeholder="VD: 4"
              className="w-full px-3 py-1.5 text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-fc-text cursor-pointer">
            <input
              type="checkbox"
              checked={p.require_missed_evidence !== false}
              onChange={(e) =>
                updatePayload({
                  ...p,
                  require_missed_evidence: e.target.checked,
                })
              }
              className="rounded border-fc-control text-[var(--fc-study-primary)]"
            />
            <span>Bắt HS tìm bằng chứng cả cho câu bỏ sót</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Đoạn trích bài đọc (Passage — hỗ trợ bôi đen tìm bằng chứng)
          </label>
          <textarea
            rows={6}
            value={p.passage ?? ''}
            onChange={(e) => updatePayload({ ...p, passage: e.target.value })}
            placeholder="Dán đoạn văn đọc hiểu của chương này (nếu muốn HS chọn bằng chứng trực tiếp)..."
            className="w-full min-h-[130px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-[var(--fc-ui-divider)] rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold text-fc-text">
              Danh sách câu lựa chọn ({items.length})
            </label>
            <button
              type="button"
              onClick={() => {
                const nextId = String(items.length + 1);
                updatePayload({
                  ...p,
                  items: [...items, { id: nextId, text: '' }],
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold hover:bg-[var(--fc-study-selected)]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm lựa chọn</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {items.map((it, idx) => {
              const isTrue = keySet.has(it.id);
              return (
                <div
                  key={`${it.id}-${idx}`}
                  className="p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-fc-muted w-6">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={it.text}
                      onChange={(e) => updateItem(idx, { text: e.target.value })}
                      placeholder="Nội dung câu phát biểu..."
                      className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                    />
                    {gradingMode === 'auto' ? (
                      <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-xs font-bold cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={isTrue}
                          onChange={() => toggleCorrect(it.id)}
                          className="rounded border-fc-control text-[var(--fc-study-success)]"
                        />
                        <span className={isTrue ? 'text-[var(--fc-study-success-ink)]' : 'text-fc-muted'}>
                          Đúng
                        </span>
                      </label>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        const nextItems = items.filter((_, i) => i !== idx);
                        updatePayload({ ...p, items: nextItems });
                        if (keySet.has(it.id)) {
                          const nextSet = new Set(keySet);
                          nextSet.delete(it.id);
                          setAnswerKey(Array.from(nextSet));
                        }
                      }}
                      className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
                      title="Xóa lựa chọn"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Optional remediation fields */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pl-6">
                    {!isTrue ? (
                      <input
                        type="text"
                        value={it.correction ?? ''}
                        onChange={(e) =>
                          updateItem(idx, { correction: e.target.value || undefined })
                        }
                        placeholder="Đáp án sửa cho đúng (tuỳ chọn)"
                        className="px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                      />
                    ) : null}
                    <input
                      type="text"
                      value={it.evidence ?? ''}
                      onChange={(e) =>
                        updateItem(idx, { evidence: e.target.value || undefined })
                      }
                      placeholder="Bằng chứng trong bài đọc (tuỳ chọn)"
                      className={`px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg ${
                        isTrue ? 'md:col-span-2' : ''
                      }`}
                    />
                    <input
                      type="text"
                      value={(it.keywords ?? []).join(', ')}
                      onChange={(e) => {
                        const kws = e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        updateItem(idx, {
                          keywords: kws.length > 0 ? kws : undefined,
                        });
                      }}
                      placeholder="Từ khóa (VD: Angelina, angry)"
                      className="px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderTrueFalseEditor = () => {
    const p = (payload as TrueFalsePayload) ?? { items: [] };
    const items = p.items ?? [];
    const keyObj =
      answerKey && !Array.isArray(answerKey) && typeof answerKey === 'object'
        ? (answerKey as Record<string, boolean>)
        : {};

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-fc-text">
            Các câu True / False ({items.length})
          </label>
          <button
            type="button"
            onClick={() => {
              const nextId = String(items.length + 1);
              updatePayload({
                ...p,
                items: [...items, { id: nextId, text: '' }],
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm câu</span>
          </button>
        </div>

        <label className="grid gap-1.5 text-sm font-semibold">
          Mẫu True / False
          <select className="fc-field min-h-11 w-full px-3"
            value={requiresCorrection(p, instruction) ? 'true_false_correction' : 'true_false'}
            onChange={e => updatePayload({ ...p, require_false_reason: e.target.value === 'true_false_correction' })}>
            {trueFalseTemplates.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
          </select>
          <span className="text-xs font-normal text-fc-muted">
            {requiresCorrection(p, instruction)
              ? 'Khi chọn False, học sinh phải viết lại câu đúng ngay bên dưới. Giáo viên xem câu sửa khi chấm.'
              : 'Học sinh chỉ cần chọn True hoặc False.'}
          </span>
        </label>

        {items.map((it, idx) => (
          <div
            key={`${it.id}-${idx}`}
            className="p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-fc-muted w-6">
                {idx + 1}.
              </span>
              <input
                type="text"
                value={it.text}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx ? { ...x, text: e.target.value } : x
                    ),
                  })
                }
                placeholder="Nội dung nhận định..."
                className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
              {gradingMode === 'auto' ? (
                <div className="inline-flex rounded-lg border border-[var(--fc-ui-divider)] overflow-hidden bg-white">
                  {([true, false] as const).map((val) => {
                    const active = keyObj[it.id] === val;
                    return (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() =>
                          setAnswerKey({ ...keyObj, [it.id]: val })
                        }
                        className={`px-2.5 py-1 text-xs font-bold ${
                          active
                            ? val
                              ? 'bg-[var(--fc-study-success)] text-white'
                              : 'bg-[var(--fc-study-error)] text-white'
                            : 'text-fc-muted hover:bg-[var(--fc-study-workspace)]'
                        }`}
                      >
                        {val ? 'True' : 'False'}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  const nextItems = items.filter((_, i) => i !== idx);
                  updatePayload({ ...p, items: nextItems });
                }}
                className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={itemExplanations[it.id] ?? ''}
              onChange={(e) =>
                setItemExplanations((prev) => ({
                  ...prev,
                  [it.id]: e.target.value,
                }))
              }
              placeholder="Giải thích ngắn khi HS xem lại (tuỳ chọn)..."
              className="w-full px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
            />
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 border-t border-[var(--fc-ui-divider)]/60">
              <input
                type="text"
                value={it.speaker ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx ? { ...x, speaker: e.target.value || null } : x
                    ),
                  })
                }
                placeholder="Speaker (VD: Speaker 1)"
                className="sm:col-span-4 px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
              <input
                type="number"
                min={0}
                step={0.5}
                value={it.evidenceStartSec ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx
                        ? { ...x, evidenceStartSec: parseOptionalSecond(e.target.value) }
                        : x
                    ),
                  })
                }
                placeholder="Bắt đầu (s)"
                className="sm:col-span-2 px-2 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
              />
              <input
                type="number"
                min={0}
                step={0.5}
                value={it.evidenceEndSec ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx
                        ? { ...x, evidenceEndSec: parseOptionalSecond(e.target.value) }
                        : x
                    ),
                  })
                }
                placeholder="Kết thúc (s)"
                className="sm:col-span-2 px-2 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg tabular-nums"
              />
              <input
                type="text"
                value={it.transcript ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx ? { ...x, transcript: e.target.value || null } : x
                    ),
                  })
                }
                placeholder="Câu transcript bằng chứng (mở lần nghe 2)..."
                className="sm:col-span-4 px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>
            {payload.audio_url?.trim() ? (
              <div className="space-y-2">
                <button type="button" aria-expanded={evidenceQuestion === it.id}
                  aria-label={`Chọn đoạn audio bằng chứng câu ${idx + 1}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-bold text-fc-text"
                  onClick={() => setEvidenceQuestion(previous => previous === it.id ? null : it.id)}>
                  <Headphones className="size-4" aria-hidden="true" />
                  {evidenceQuestion === it.id ? 'Đóng chọn đoạn' : 'Chọn / nghe thử đoạn'}
                </button>
                {evidenceQuestion === it.id && (
                  <ListeningEvidenceClipEditor key={`${it.id}:${payload.audio_url}`}
                    url={resolveAudioUrl(payload.audio_url) ?? payload.audio_url}
                    question={idx + 1} start={it.evidenceStartSec} end={it.evidenceEndSec}
                    onDuration={duration => { evidenceDuration.current = { url: payload.audio_url?.trim() ?? '', duration }; }}
                    onStart={value => updatePayload({...p, items: items.map((x,i) => i === idx ? {...x, evidenceStartSec: value} : x)})}
                    onEnd={value => updatePayload({...p, items: items.map((x,i) => i === idx ? {...x, evidenceEndSec: value} : x)})}
                  />
                )}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    );
  };

  const renderMultipleChoiceEditor = () => {
    const p = (payload as MultipleChoicePayload) ?? { items: [] };
    const items = p.items ?? [];
    const keyObj =
      answerKey && !Array.isArray(answerKey) && typeof answerKey === 'object'
        ? (answerKey as Record<string, string>)
        : {};

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-fc-text">
            Câu hỏi Trắc nghiệm ({items.length} câu)
          </label>
          <button
            type="button"
            onClick={() =>
              updatePayload({
                ...p,
                items: [
                  ...items,
                  {
                    id: String(items.length + 1),
                    prompt: '',
                    options: [
                      { id: 'a', text: '' },
                      { id: 'b', text: '' },
                      { id: 'c', text: '' },
                    ],
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] text-xs font-bold hover:bg-[var(--fc-study-selected)]"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm từng câu
          </button>
        </div>

        {items.map((it, qIdx) => {
          const pickedKey = String(keyObj[it.id] ?? '').trim().toLowerCase();
          return (
            <div
              key={`${it.id}-${qIdx}`}
              className="p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-[var(--fc-study-primary)] w-6 text-center shrink-0">
                  {it.id || qIdx + 1}.
                </span>
                <input
                  type="text"
                  value={it.prompt}
                  onChange={(e) => {
                    const next = items.map((x, i) =>
                      i === qIdx ? { ...x, prompt: e.target.value } : x
                    );
                    updatePayload({ ...p, items: next });
                  }}
                  placeholder="Nội dung câu hỏi..."
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = items.filter((_, i) => i !== qIdx);
                    updatePayload({ ...p, items: next });
                  }}
                  className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
                  title="Xóa câu hỏi"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1.5 pl-6">
                {it.options.map((opt, oIdx) => {
                  const optNorm = opt.id.trim().toLowerCase();
                  const isCorrect = pickedKey === optNorm;
                  return (
                    <div key={`${opt.id}-${oIdx}`} className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setAnswerKey({ ...keyObj, [it.id]: optNorm })
                        }
                        title="Bấm để chọn làm đáp án đúng"
                        className={`w-7 h-7 rounded-lg text-[11px] font-extrabold border shrink-0 transition-colors ${
                          isCorrect
                            ? 'bg-[var(--fc-study-success)] border-[var(--fc-study-success)] text-white'
                            : 'bg-[var(--fc-study-workspace)] border-[var(--fc-ui-divider)] text-fc-muted hover:border-[var(--fc-study-primary)]/45'
                        }`}
                      >
                        {optNorm.toUpperCase()}
                      </button>
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const next = items.map((x, i) =>
                            i === qIdx
                              ? {
                                  ...x,
                                  options: x.options.map((oo, oi) =>
                                    oi === oIdx ? { ...oo, text: e.target.value } : oo
                                  ),
                                }
                              : x
                          );
                          updatePayload({ ...p, items: next });
                        }}
                        placeholder={`Phương án ${optNorm.toUpperCase()}...`}
                        className="flex-1 px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                      />
                    </div>
                  );
                })}
                {it.options.length < 5 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const nextId = String.fromCharCode(97 + it.options.length);
                      const next = items.map((x, i) =>
                        i === qIdx
                          ? { ...x, options: [...x.options, { id: nextId, text: '' }] }
                          : x
                      );
                      updatePayload({ ...p, items: next });
                    }}
                    className="text-[11px] font-bold text-[var(--fc-study-primary)] hover:underline"
                  >
                    + Thêm lựa chọn {String.fromCharCode(65 + it.options.length)}
                  </button>
                ) : null}
              </div>

              <input
                type="text"
                value={itemExplanations[it.id] ?? ''}
                onChange={(e) =>
                  setItemExplanations((prev) => ({
                    ...prev,
                    [it.id]: e.target.value,
                  }))
                }
                placeholder="Giải thích ngắn khi HS xem lại (tuỳ chọn)..."
                className="w-full px-2.5 py-1 text-xs bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>
          );
        })}
      </div>
    );
  };

  const renderFillWordBankEditor = () => {
    const p = (payload as FillWordBankPayload) ?? {
      variant: 'sentence_list',
      reusable: false,
      word_bank: [],
      items: [],
    };
    const keyObj =
      answerKey && !Array.isArray(answerKey) && typeof answerKey === 'object'
        ? (answerKey as Record<string, string>)
        : {};

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Kiểu điền từ (Variant)
            </label>
            <select
              value={p.variant ?? 'sentence_list'}
              onChange={(e) =>
                updatePayload({
                  ...p,
                  variant: e.target.value as FillWordBankVariant,
                })
              }
              className="w-full px-3 py-1.5 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
            >
              <option value="sentence_list">Danh sách câu đơn</option>
              <option value="replace_underlined">Thay cụm từ gạch chân</option>
              <option value="cloze_passage">Đoạn văn có ô trống {'{{1}}'}</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-fc-text cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(p.reusable)}
              onChange={(e) =>
                updatePayload({ ...p, reusable: e.target.checked })
              }
              className="rounded border-fc-control text-[var(--fc-study-primary)]"
            />
            <span>Cho phép dùng lặp lại từ trong Word Bank</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Ngân hàng từ (Word Bank — cách nhau dấu phẩy, để trống nếu cho HS tự gõ)
          </label>
          <input
            type="text"
            value={(p.word_bank ?? []).join(', ')}
            onChange={(e) =>
              updatePayload({
                ...p,
                word_bank: e.target.value
                  .split(',')
                  .map((w) => w.trim())
                  .filter(Boolean),
              })
            }
            placeholder="VD: steerage, sketchbook, ticket, harbor"
            className="w-full px-3 py-1.5 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Câu ví dụ mẫu — Câu 0 (không chấm điểm, dùng *từ* để tô đậm gạch chân)
          </label>
          <input
            type="text"
            value={p.example_text ?? ''}
            onChange={(e) =>
              updatePayload({
                ...p,
                example_text: e.target.value.trim() ? e.target.value : undefined,
              })
            }
            placeholder="VD: Robin Hood was an *outlaw* who lived in Sherwood Forest."
            className="w-full px-3 py-1.5 text-xs sm:text-sm border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/30 rounded-lg"
          />
          <p className="mt-1 text-[11px] text-fc-muted">
            Mẹo: Khi dán từ sách (có dòng <code>0. ...</code> hoặc <code>Example: ...</code>), hệ thống tự tách Câu 0 vào đây và chỉ chấm điểm từ Câu 1 trở đi.
          </p>
        </div>

        {p.variant === 'cloze_passage' ? (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-fc-text">
              Đoạn văn Cloze (dùng {'{{1}}'}, {'{{2}}'}... cho vị trí điền)
            </label>
            <textarea
              rows={7}
              value={p.passage ?? ''}
              onChange={(e) => updatePayload({ ...p, passage: e.target.value })}
              className="w-full min-h-[160px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-fc-text">
                Các câu cần điền ({(p.items ?? []).length})
              </label>
              <button
                type="button"
                onClick={() => {
                  const list = p.items ?? [];
                  updatePayload({
                    ...p,
                    items: [...list, { id: String(list.length + 1), text: '' }],
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm câu</span>
              </button>
            </div>
            {(p.items ?? []).map((it, idx) => (
              <div key={`${it.id}-${idx}`} className="flex items-center gap-2">
                <span className="text-xs font-bold text-fc-muted w-6">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={it.text}
                  onChange={(e) =>
                    updatePayload({
                      ...p,
                      items: (p.items ?? []).map((x, i) =>
                        i === idx ? { ...x, text: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="Câu có chỗ trống _________..."
                  className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <input
                  type="text"
                  value={keyObj[it.id] ?? ''}
                  onChange={(e) =>
                    setAnswerKey({ ...keyObj, [it.id]: e.target.value })
                  }
                  placeholder="Đáp án đúng"
                  className="w-36 px-2.5 py-1.5 text-xs font-bold border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/40 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() =>
                    updatePayload({
                      ...p,
                      items: (p.items ?? []).filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const handleInsertImageIntoReadingBox = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...).', 'error');
      return;
    }
    setUploadingBoxImg(true);
    try {
      const compressed = await compressReadingIllustrationToWebp(file, {
        maxWidth: 960,
        quality: 0.78,
      });
      const safeName = `actbox_${section.id.slice(0, 8)}_${Date.now()}.webp`;
      const uploadedUrl = await dataService.uploadReadingMediaImage(
        section.book_id,
        safeName,
        compressed.blob,
        compressed.dataUrl
      );
      setPayload((prev) => {
        const cur = (prev as ShortAnswerPayload) ?? { questions: [] };
        const currentText = cur.reading_box?.text ?? '';
        const nextText = insertSectionMarkdownImage(
          currentText,
          uploadedUrl,
          cur.reading_box?.title?.trim() || section.title || 'Minh họa',
          { cursorOffset: readingBoxCursorRef.current }
        );
        return {
          ...cur,
          reading_box: {
            title: cur.reading_box?.title ?? 'Read',
            text: nextText,
          },
        };
      });
      onNotify(`Đã chèn ảnh (.webp ${compressed.width}px) vào giữa Reading Box!`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể tải ảnh lên Reading Box.',
        'error'
      );
    } finally {
      setUploadingBoxImg(false);
    }
  };

  const handleInsertUrlIntoReadingBox = () => {
    const raw = readingBoxImgUrl.trim();
    if (!raw) {
      onNotify('Hãy dán link ảnh (GitHub / Web) trước khi chèn.', 'error');
      return;
    }
    setPayload((prev) => {
      const cur = (prev as ShortAnswerPayload) ?? { questions: [] };
      const currentText = cur.reading_box?.text ?? '';
      const nextText = insertSectionMarkdownImage(
        currentText,
        raw,
        cur.reading_box?.title?.trim() || section.title || 'Minh họa',
        { cursorOffset: readingBoxCursorRef.current }
      );
      return {
        ...cur,
        reading_box: {
          title: cur.reading_box?.title ?? 'Read',
          text: nextText,
        },
      };
    });
    setReadingBoxImgUrl('');
    onNotify('Đã chèn link ảnh vào đúng vị trí con trỏ trong Reading Box!', 'success');
  };

  const renderShortAnswerEditor = () => {
    const p = (payload as ShortAnswerPayload) ?? { questions: [] };
    const questions = p.questions ?? [];

    return (
      <div className="space-y-3">
        <label className="block text-sm font-semibold">Mẫu trả lời trong sách
          <select value={p.writing_template ?? ''} className="block w-full p-2 border rounded-lg"
            onChange={e => updatePayload({ ...p, writing_options: undefined,
              writing_template: (e.target.value || undefined) as ShortAnswerPayload['writing_template'] })}>
            <option value="">Trả lời ngắn</option>
            {Object.entries(writingLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        {p.writing_template && ['speaker', 'dialogue', 'combine'].includes(p.writing_template) &&
          <label className="block text-sm">{p.writing_template === 'combine'
            ? 'Từ nối, cách nhau bằng dấu phẩy. Mỗi câu hỏi gồm hai câu ngăn bằng dấu chấm.'
            : 'Tên nhân vật cho học sinh, cách nhau bằng dấu phẩy.'}
            <input className="block w-full p-2 border rounded-lg" value={p.writing_options ?? ''}
              placeholder={p.writing_template === 'combine' ? 'because, while, so' : 'Mia, Noah'}
              onChange={e => updatePayload({ ...p, writing_options: e.target.value })} />
          </label>}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-bold text-fc-text">
              Đoạn văn / Reading Box đính kèm (nhấn Enter xuống dòng hoặc chèn ảnh giữa đoạn)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={p.reading_box?.title ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    reading_box:
                      p.reading_box?.text || e.target.value.trim()
                        ? { title: e.target.value, text: p.reading_box?.text ?? '' }
                        : undefined,
                  })
                }
                placeholder="Tiêu đề hộp (VD: Read...)"
                className="sm:w-44 px-2.5 py-1 text-xs border border-[var(--fc-ui-divider)] rounded-lg bg-white"
              />
              <input
                ref={readingBoxImgInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) {
                    void handleInsertImageIntoReadingBox(f);
                  }
                }}
              />
              <button
                type="button"
                disabled={uploadingBoxImg}
                onClick={() => readingBoxImgInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-success-bg)] hover:bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] text-[11px] font-bold disabled:opacity-50"
                title="Đặt con trỏ vào giữa đoạn văn rồi bấm để chèn ảnh"
              >
                {uploadingBoxImg ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Upload className="w-3 h-3" />
                )}
                <span>{uploadingBoxImg ? 'Đang chèn...' : 'Chèn ảnh từ máy'}</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="url"
              value={readingBoxImgUrl}
              onChange={(e) => setReadingBoxImgUrl(e.target.value)}
              placeholder="Dán link ảnh GitHub (blob / raw / releases) hoặc URL ảnh để chèn tại con trỏ..."
              className="flex-1 min-w-[200px] px-2.5 py-1 text-[11px] border border-[var(--fc-ui-divider)] rounded-lg bg-white"
            />
            <button
              type="button"
              disabled={!readingBoxImgUrl.trim()}
              onClick={handleInsertUrlIntoReadingBox}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-[11px] font-bold disabled:opacity-50"
            >
              <Plus className="w-3 h-3" />
              <span>Chèn link ảnh tại con trỏ</span>
            </button>
          </div>
          <textarea
            ref={readingBoxTextareaRef}
            rows={8}
            value={p.reading_box?.text ?? ''}
            onChange={(e) => {
              readingBoxCursorRef.current = e.target.selectionStart ?? e.target.value.length;
              updatePayload({
                ...p,
                reading_box:
                  e.target.value.length > 0 || p.reading_box?.title?.trim()
                    ? { title: p.reading_box?.title ?? 'Read', text: e.target.value }
                    : undefined,
              });
            }}
            onSelect={(e) => {
              readingBoxCursorRef.current = e.currentTarget.selectionStart ?? 0;
            }}
            onKeyUp={(e) => {
              readingBoxCursorRef.current = e.currentTarget.selectionStart ?? 0;
            }}
            onClick={(e) => {
              readingBoxCursorRef.current = e.currentTarget.selectionStart ?? 0;
            }}
            onPaste={(e) => {
              const imgFile = Array.from(e.clipboardData?.files ?? []).find((f) =>
                f.type.startsWith('image/')
              );
              if (imgFile) {
                e.preventDefault();
                readingBoxCursorRef.current = e.currentTarget.selectionStart ?? 0;
                void handleInsertImageIntoReadingBox(imgFile);
              }
            }}
            placeholder="Nội dung đoạn đọc phụ (nhấn Enter để xuống dòng, hoặc dán/chèn ảnh ![alt](url) ngay giữa đoạn)..."
            className="w-full min-h-[180px] resize-y px-3.5 py-2.5 text-sm leading-relaxed border border-fc-control rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold text-fc-text">
              Danh sách câu hỏi mở ({questions.length})
            </label>
            <button
              type="button"
              onClick={() =>
                updatePayload({
                  ...p,
                  questions: [
                    ...questions,
                    {
                      id: `q${questions.length + 1}`,
                      prompt: '',
                      sample_answer: '',
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm câu hỏi</span>
            </button>
          </div>

          {questions.map((q, idx) => (
            <div
              key={`${q.id}-${idx}`}
              className="p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-fc-muted w-6">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={q.prompt}
                  onChange={(e) =>
                    updatePayload({
                      ...p,
                      questions: questions.map((x, i) =>
                        i === idx ? { ...x, prompt: e.target.value } : x
                      ),
                    })
                  }
                  placeholder="Câu hỏi cho học sinh..."
                  className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <button
                  type="button"
                  onClick={() =>
                    updatePayload({
                      ...p,
                      questions: questions.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={q.sample_answer ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    questions: questions.map((x, i) =>
                      i === idx ? { ...x, sample_answer: e.target.value } : x
                    ),
                  })
                }
                placeholder="Gợi ý đáp án tham khảo (Sample answer — tuỳ chọn)..."
                className="w-full px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Ghi chú gợi ý chung (Reference note — tuỳ chọn)
          </label>
          <input
            type="text"
            value={p.reference_note ?? ''}
            onChange={(e) =>
              updatePayload({
                ...p,
                reference_note: e.target.value || undefined,
              })
            }
            className="w-full px-3 py-1.5 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg"
          />
        </div>
      </div>
    );
  };

  const renderGenericVisualEditor = () => {
    if (activityType === 'ordering') {
      const p = (payload as OrderingPayload) ?? { items: [] };
      const items = p.items ?? [];
      const orderKeys = Array.isArray(answerKey)
        ? answerKey.map((x) => String(x))
        : items.map((x) => x.id);

      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold text-fc-text">
              Các mục sắp xếp ({items.length})
            </label>
            <button
              type="button"
              onClick={() => {
                const nextChar = String.fromCharCode(97 + items.length);
                const nextItems = [
                  ...items,
                  { id: nextChar, label: nextChar, text: '' },
                ];
                updatePayload({ ...p, items: nextItems });
                setAnswerKey([...orderKeys, nextChar]);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm câu</span>
            </button>
          </div>
          {items.map((it, idx) => (
            <div key={`${it.id}-${idx}`} className="flex items-center gap-2">
              <span className="px-2 py-1 rounded bg-fc-workspace text-xs font-mono font-bold text-fc-text">
                {it.label || it.id}
              </span>
              <input
                type="text"
                value={it.text}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx ? { ...x, text: e.target.value } : x
                    ),
                  })
                }
                className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg"
              />
              <button
                type="button"
                onClick={() =>
                  updatePayload({
                    ...p,
                    items: items.filter((_, i) => i !== idx),
                  })
                }
                className="p-1.5 text-fc-muted hover:text-[var(--fc-study-error)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div>
            <label className="block text-xs font-bold text-fc-text mb-1">
              Thứ tự đáp án chuẩn (cách nhau dấu phẩy, VD: c, b, f, d, a, e)
            </label>
            <input
              type="text"
              value={orderKeys.join(', ')}
              onChange={(e) =>
                setAnswerKey(
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full px-3 py-1.5 text-xs font-bold border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/40 rounded-lg"
            />
          </div>
        </div>
      );
    }

    if (activityType === 'matching') {
      const p = (payload as MatchingPayload) ?? { left_items: [], right_items: [] };
      const lefts = p.left_items ?? [];
      const rights = p.right_items ?? [];
      const keyObj =
        answerKey && !Array.isArray(answerKey) && typeof answerKey === 'object'
          ? (answerKey as Record<string, string>)
          : {};
      const normalizedLefts = normalizeMatchingItems(lefts, 'left');
      const normalizedRights = normalizeMatchingItems(rights, 'right');
      const normalizedKeyObj = normalizeMatchingAnswerMap(
        keyObj,
        normalizedLefts,
        normalizedRights
      );

      const handleShuffleRightItems = () => {
        if (rights.length < 2) return;
        const tagged = rights.map((item, origIdx) => ({ item, origIdx }));
        for (let i = tagged.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = tagged[i];
          tagged[i] = tagged[j];
          tagged[j] = tmp;
        }
        // Đảm bảo thứ tự thực sự thay đổi khi có >= 2 thẻ
        if (tagged.every((entry, idx) => entry.origIdx === idx)) {
          const first = tagged[0];
          tagged[0] = tagged[tagged.length - 1];
          tagged[tagged.length - 1] = first;
        }
        const oldToNewRightId = new Map<string, string>();
        const nextRights = tagged.map((entry, idx) => {
          const newId = idx < 26 ? String.fromCharCode(97 + idx) : `r${idx + 1}`;
          oldToNewRightId.set(entry.item.id, newId);
          return { ...entry.item, id: newId };
        });
        updatePayload({ ...p, right_items: nextRights });
        const remappedKey: Record<string, string> = {};
        for (const li of lefts) {
          const curRight = normalizedKeyObj[li.id] ?? keyObj[li.id];
          if (!curRight) continue;
          const mappedRight = oldToNewRightId.get(curRight) ?? curRight;
          remappedKey[li.id] = mappedRight;
        }
        setAnswerKey(remappedKey);
      };

      const removeLeftItem = (idx: number) => {
        const removedId = lefts[idx]?.id;
        const nextLefts = lefts.filter((_, i) => i !== idx);
        updatePayload({ ...p, left_items: nextLefts });
        if (removedId && removedId in keyObj) {
          const nextKey = { ...keyObj };
          delete nextKey[removedId];
          setAnswerKey(nextKey);
        }
      };

      const removeRightItem = (idx: number) => {
        const removedId = rights[idx]?.id;
        const nextRights = rights.filter((_, i) => i !== idx);
        updatePayload({ ...p, right_items: nextRights });
        if (removedId) {
          const nextKey: Record<string, string> = {};
          for (const [k, v] of Object.entries(keyObj)) {
            if (v !== removedId) nextKey[k] = v;
          }
          setAnswerKey(nextKey);
        }
      };

      return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-fc-text">
                Cột Trái ({lefts.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  let nextNum = lefts.length + 1;
                  const used = new Set(lefts.map((x) => x.id));
                  while (used.has(String(nextNum))) nextNum += 1;
                  updatePayload({
                    ...p,
                    left_items: [
                      ...lefts,
                      { id: String(nextNum), text: '' },
                    ],
                  });
                }}
                className="text-xs font-bold text-[var(--fc-study-primary)] hover:underline"
              >
                + Thêm trái
              </button>
            </div>
            {lefts.map((li, idx) => (
              <div key={`${li.id}-${idx}`} className="flex items-center gap-1.5">
                <span className="text-xs font-bold w-6 shrink-0">{li.id}.</span>
                <input
                  type="text"
                  value={li.text}
                  onChange={(e) =>
                    updatePayload({
                      ...p,
                      left_items: lefts.map((x, i) =>
                        i === idx ? { ...x, text: e.target.value } : x
                      ),
                    })
                  }
                  placeholder={`Nội dung mục ${li.id}...`}
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <select
                  value={normalizedKeyObj[li.id] ?? keyObj[li.id] ?? ''}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    const nextKey = { ...normalizedKeyObj };
                    if (nextVal) nextKey[li.id] = nextVal;
                    else delete nextKey[li.id];
                    setAnswerKey(nextKey);
                  }}
                  className="max-w-[130px] px-2 py-1 text-xs font-bold border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/40 rounded-lg shrink-0"
                  title="Chọn đáp án đúng ở Cột Phải"
                >
                  <option value="">—</option>
                  {rights.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id}
                      {r.text.trim()
                        ? ` · ${r.text.trim().slice(0, 22)}${r.text.trim().length > 22 ? '…' : ''}`
                        : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={lefts.length <= 1}
                  onClick={() => removeLeftItem(idx)}
                  className="p-1 rounded-lg text-fc-muted hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] disabled:opacity-30 shrink-0"
                  title="Xóa mục này"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-fc-text">
                Cột Phải ({rights.length})
              </span>
              <div className="flex items-center gap-2.5">
                {rights.length >= 2 ? (
                  <button
                    type="button"
                    onClick={handleShuffleRightItems}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--fc-study-success-ink)] hover:underline"
                    title="Xáo trộn ngẫu nhiên thứ tự cột Phải và tự động giữ đúng liên kết đáp án"
                  >
                    <Shuffle className="w-3 h-3" />
                    <span>Xáo trộn cột Phải</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const used = new Set(rights.map((x) => x.id));
                    let code = 97 + rights.length;
                    let nextId =
                      code <= 122 ? String.fromCharCode(code) : `r${rights.length + 1}`;
                    while (used.has(nextId)) {
                      code += 1;
                      nextId = code <= 122 ? String.fromCharCode(code) : `r${code}`;
                    }
                    updatePayload({
                      ...p,
                      right_items: [...rights, { id: nextId, text: '' }],
                    });
                  }}
                  className="text-xs font-bold text-[var(--fc-study-primary)] hover:underline"
                >
                  + Thêm phải
                </button>
              </div>
            </div>
            {rights.map((ri, idx) => (
              <div key={`${ri.id}-${idx}`} className="flex items-center gap-1.5">
                <span className="text-xs font-bold w-6 shrink-0">{ri.id}.</span>
                <input
                  type="text"
                  value={ri.text}
                  onChange={(e) =>
                    updatePayload({
                      ...p,
                      right_items: rights.map((x, i) =>
                        i === idx ? { ...x, text: e.target.value } : x
                      ),
                    })
                  }
                  placeholder={`Nội dung đáp án ${ri.id}...`}
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <button
                  type="button"
                  disabled={rights.length <= 1}
                  onClick={() => removeRightItem(idx)}
                  className="p-1 rounded-lg text-fc-muted hover:text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] disabled:opacity-30 shrink-0"
                  title="Xóa mục này"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (activityType === 'inline_choice') {
      const p = (payload as InlineChoicePayload) ?? { items: [] };
      const items = p.items ?? [];
      const keyObj =
        answerKey && !Array.isArray(answerKey) && typeof answerKey === 'object'
          ? (answerKey as Record<string, string>)
          : {};

      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold text-fc-text">
              Câu chọn từ trong câu ({items.length})
            </label>
            <button
              type="button"
              onClick={() =>
                updatePayload({
                  ...p,
                  items: [
                    ...items,
                    {
                      id: String(items.length + 1),
                      template: 'Sample {{opt1|opt2}} sentence.',
                      options: ['opt1', 'opt2'],
                    },
                  ],
                })
              }
              className="text-xs font-bold text-[var(--fc-study-primary)] hover:underline"
            >
              + Thêm câu
            </button>
          </div>
          {items.map((it, idx) => (
            <div
              key={`${it.id}-${idx}`}
              className="p-2.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] space-y-2 text-xs"
            >
              <input
                type="text"
                value={it.template}
                onChange={(e) =>
                  updatePayload({
                    ...p,
                    items: items.map((x, i) =>
                      i === idx ? { ...x, template: e.target.value } : x
                    ),
                  })
                }
                placeholder="Câu chứa {{Lựa chọn 1|Lựa chọn 2}}..."
                className="w-full px-2.5 py-1.5 bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={it.options[0]}
                  onChange={(e) =>
                    updatePayload({
                      ...p,
                      items: items.map((x, i) =>
                        i === idx
                          ? {
                              ...x,
                              options: [e.target.value, x.options[1]] as [
                                string,
                                string,
                              ],
                            }
                          : x
                      ),
                    })
                  }
                  placeholder="Option A"
                  className="px-2.5 py-1 bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <input
                  type="text"
                  value={it.options[1]}
                  onChange={(e) =>
                    updatePayload({
                      ...p,
                      items: items.map((x, i) =>
                        i === idx
                          ? {
                              ...x,
                              options: [x.options[0], e.target.value] as [
                                string,
                                string,
                              ],
                            }
                          : x
                      ),
                    })
                  }
                  placeholder="Option B"
                  className="px-2.5 py-1 bg-white border border-[var(--fc-ui-divider)] rounded-lg"
                />
                <select
                  value={keyObj[it.id] ?? ''}
                  onChange={(e) =>
                    setAnswerKey({ ...keyObj, [it.id]: e.target.value })
                  }
                  className="px-2.5 py-1 font-bold bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 rounded-lg"
                >
                  <option value="">Chọn đáp án đúng</option>
                  {it.options.map((opt) => (
                    <option key={opt} value={opt}>
                      ✓ {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (activityType === 'text_highlight') {
      const p = (payload as TextHighlightPayload) ?? { text: '' };
      const isWs = p.variant === 'word_search';

      const rebuildWordSearchFromDraft = (rawDraft: string, seedNonce = '') => {
        const lines = rawDraft
          .split(/\r?\n|,/)
          .map((l) => l.trim())
          .filter(Boolean);
        const inputs = lines.map((line) => {
          const [wPart, ...hintParts] = line.split('|');
          const word = (wPart ?? '').trim();
          const hint = hintParts.join('|').trim();
          return { word, ...(hint ? { hint } : {}) };
        });
        const built = buildReadingWordSearchPayload(
          inputs,
          instruction || 'Find the hidden vocabulary words in the word square.',
          seedNonce || `${Date.now()}`
        );
        updatePayload(built.payload);
        setAnswerKey(built.answerKey);
        setGradingMode('auto');
      };

      return (
        <div className="space-y-3">
          <div className="inline-flex bg-fc-workspace p-0.5 rounded-xl border border-[var(--fc-ui-divider)] text-xs">
            <button
              type="button"
              onClick={() => updatePayload({ ...p, variant: 'decode' })}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                !isWs
                  ? 'bg-white text-[var(--fc-study-primary)] shadow-2xs'
                  : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
              }`}
            >
              Gạch chân từ trong đoạn (DECODE)
            </button>
            <button
              type="button"
              onClick={() => {
                if (p.word_search) {
                  updatePayload({ ...p, variant: 'word_search' });
                } else {
                  const defaultText = wordSearchWordsDraft.trim() || 'outlaw\ngreedy\nearl\nmerchants\nstaff\nstream\ncave';
                  setWordSearchWordsDraft(defaultText);
                  rebuildWordSearchFromDraft(defaultText);
                }
              }}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                isWs
                  ? 'bg-white text-[var(--fc-study-success-ink)] shadow-2xs'
                  : 'text-fc-muted hover:text-[var(--fc-ui-text)]'
              }`}
            >
              Ô chữ Truy tìm từ (Word Search)
            </button>
          </div>

          {isWs ? (
            <div className="space-y-2.5 p-3 rounded-xl bg-[var(--fc-study-success-bg)]/40 border border-[var(--fc-study-success)]/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-fc-text">
                  Danh sách từ cần tìm (mỗi dòng 1 từ, có thể thêm `| nghĩa gợi ý`):
                </label>
                <button
                  type="button"
                  onClick={() =>
                    rebuildWordSearchFromDraft(wordSearchWordsDraft, `${Math.random()}`)
                  }
                  className="px-3 py-1 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
                >
                  Tạo / Xáo bảng Word Search
                </button>
              </div>
              <textarea
                rows={5}
                value={wordSearchWordsDraft}
                onChange={(e) => setWordSearchWordsDraft(e.target.value)}
                placeholder={'outlaw | criminal\ngreedy\nearl\nmerchants\nstaff\nstream\ncave'}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-[var(--fc-study-success)]/25 rounded-lg"
              />
              {p.word_search?.grid?.length ? (
                <div className="text-[11px] text-[var(--fc-study-success-ink)] bg-white border border-[var(--fc-study-success)]/25 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    ✓ Đã tạo lưới <b>{p.word_search.size}×{p.word_search.size}</b> chứa{' '}
                    <b>{p.word_search.words.length}</b> từ:{' '}
                    {p.word_search.words.map((w) => w.word).join(', ')}
                  </span>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-fc-text mb-1">
                  Đoạn văn DECODE *
                </label>
                <textarea
                  rows={7}
                  value={p.text ?? ''}
                  onChange={(e) => updatePayload({ ...p, text: e.target.value })}
                  className="w-full min-h-[160px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-fc-text mb-1">
                  Gợi ý mục tiêu (target_hint)
                </label>
                <input
                  type="text"
                  value={p.target_hint ?? ''}
                  onChange={(e) =>
                    updatePayload({ ...p, target_hint: e.target.value || undefined })
                  }
                  className="w-full px-3 py-1.5 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg"
                />
              </div>
            </div>
          )}
        </div>
      );
    }

    const wp = (payload as WritingProjectPayload) ?? {};
    return (
      <div className="space-y-2.5">
        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Gợi ý đề bài viết (prompt_hint)
          </label>
          <textarea
            rows={4}
            value={wp.prompt_hint ?? ''}
            onChange={(e) =>
              updatePayload({ ...wp, prompt_hint: e.target.value || undefined })
            }
            className="w-full min-h-[96px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-[var(--fc-ui-divider)] rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Bài mẫu tham khảo (Model Profile — tuỳ chọn)
          </label>
          <textarea
            rows={7}
            value={wp.model_profile?.text ?? ''}
            onChange={(e) =>
              updatePayload({
                ...wp,
                model_profile: e.target.value.trim()
                  ? {
                      title: wp.model_profile?.title ?? 'Model Profile',
                      text: e.target.value,
                    }
                  : undefined,
              })
            }
            className="w-full min-h-[160px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-[var(--fc-ui-divider)] rounded-lg"
          />
        </div>
      </div>
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? `Chỉnh sửa bài tập — ${section.title}`
          : `Thêm bài tập mới vào "${section.title}"`
      }
      maxWidthClass="max-w-5xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Tiêu đề bài tập
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Exercise 1, Chapter 4 Check"
              className="w-full px-3 py-2 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Dạng bài tập
            </label>
            <select
              value={activityType}
              onChange={(e) =>
                handleChangeActivityType(e.target.value as ReadingActivityType)
              }
              className="w-full px-3 py-2 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
            >
              {Object.entries(READING_ACTIVITY_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Chế độ chấm
            </label>
            <select
              value={gradingMode}
              onChange={(e) =>
                setGradingMode(e.target.value as ReadingGradingMode)
              }
              className="w-full px-3 py-2 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg bg-white"
            >
              <option value="auto">Tự động chấm (Auto)</option>
              <option value="manual">GV tự chấm (Manual)</option>
              <option value="teacher_review">GV nhận xét (Mở)</option>
              <option value="opinion_only">Quan điểm / Thảo luận</option>
            </select>
          </div>

          <div className="sm:col-span-1">
            <label className="block text-xs font-bold text-fc-text mb-1">
              STT
            </label>
            <input
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 1)}
              className="w-full px-2 py-2 text-xs sm:text-sm border border-[var(--fc-ui-divider)] rounded-lg text-center"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-fc-text mb-1">
            Yêu cầu / Đề bài (Instruction) *
          </label>
          <textarea
            rows={3}
            required
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Nhập hướng dẫn hoặc đề bài chi tiết cho học sinh..."
            className="w-full min-h-[76px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-[var(--fc-ui-divider)] rounded-lg"
          />
        </div>

        {chapters.length > 0 && !showRawJson && <ChapterScopeFields chapters={chapters} value={payload.chapter_scope}
          change={chapter_scope => updatePayload({ ...payload, chapter_scope })} hostId={hostId} setHost={setHostId}
          originalId={section.id} fixed={fixedSections} />}
        {['short_answer', 'true_false', 'ordering', 'writing_project'].includes(activityType) &&
          <label className="block text-sm">Hướng dẫn tiếng Việt (tùy chọn)
            <textarea rows={2} value={payload.instruction_vi ?? ''}
              className="block w-full p-2 border rounded-lg"
              onChange={e => updatePayload({ ...payload, instruction_vi: e.target.value || undefined })} />
          </label>}

        <div className="p-3.5 rounded-2xl bg-[var(--fc-study-workspace)]/70 border border-[var(--fc-ui-divider)] space-y-3 max-h-[58vh] overflow-y-auto">
          {activityType !== 'text_highlight' && activityType !== 'writing_project' ? (() => {
            const parsedBulk = bulkImportDraft.trim()
              ? parseBulkTypedActivityContent(activityType, bulkImportDraft, instruction)
              : null;
            const supportsAppend =
              activityType !== 'matching' &&
              !(
                activityType === 'fill_word_bank' &&
                ((payload as FillWordBankPayload)?.variant === 'cloze_passage' ||
                  (parsedBulk?.payload as FillWordBankPayload)?.variant === 'cloze_passage')
              );
            const BULK_PLACEHOLDERS: Partial<Record<ReadingActivityType, { hint: string; example: string }>> = {
              true_false: {
                hint: 'Hỗ trợ (T)/(F), [T]/[F], | true / | false, dòng Câu 0 mẫu (0. ...) hoặc khối Answers: 1 T ở cuối',
                example:
                  '0. Robin Hood lived in Sherwood Forest. (T)\n1. Prince John helped poor peasants. (F)\n2. King Richard went on a Crusade.',
              },
              multiple_choice: {
                hint: 'Hỗ trợ A./B./C./D., A)/B), □ A, ngang hàng & *B. / [x] / Answer: B / Answers: 1.B',
                example:
                  '1. Why did Robin hide in Sherwood Forest?\nA. To meet King Henry\n*B. To escape from the Sheriff\nC. To sell horses',
              },
              short_answer: {
                hint: 'Mỗi dòng 1 câu; kèm gợi ý bằng | hoặc Sample: / Possible answers:',
                example:
                  '1. When did the Normans conquer England?\n2. Why did the peasants hate the Sheriff? | He invented heavy taxes.',
              },
              multi_select: {
                hint: 'Đánh dấu câu đúng bằng [x] / [✓] ở đầu hoặc cuối dòng, hoặc Answers: 1, 3',
                example:
                  '1. Robin Hood stole from rich nobles. [x]\n2. King John lived peacefully in Nottingham.\n3. Little John was Robin’s loyal friend. [✓]',
              },
              fill_word_bank: {
                hint: 'Dòng đầu có thể ghi Word Bank (từ1, từ2...), hỗ trợ 0. ... làm Câu ví dụ (không chấm), dưới là 1..N ____ hoặc đoạn văn',
                example:
                  'outlaw, archer, taxes, forest\n0. Robin Hood was an *outlaw* in Nottingham.\n1. He was a skilled _________. | archer\n2. King Henry invented heavy new _________. | taxes',
              },
              matching: {
                hint: 'Nhập mỗi dòng 1 cặp "trái | phải" hoặc tách 2 khối 1..N và a..f + Answers: 1 a',
                example:
                  '1. outlaw | a person outside the protection of the law\n2. earl | a nobleman in medieval England\n3. merchant | someone who buys and sells goods',
              },
              ordering: {
                hint: 'Dán các câu a., b., c. hoặc 1., 2., 3. kèm dòng Order: c, a, b ở cuối (nếu cần)',
                example:
                  'a. Robin meets Little John on the bridge.\nb. King Richard returns to England.\nc. Robin becomes an outlaw.\n\nOrder: c, a, b',
              },
              inline_choice: {
                hint: 'Dùng dấu / hoặc {{opt1|opt2}} trong câu, kèm | đáp án đúng nếu có',
                example:
                  '1. Robin Hood lived in Sherwood / Nottingham Forest. | Sherwood\n2. The Sheriff {{hated|loved}} Robin Hood. | hated',
              },
            };
            const guide = BULK_PLACEHOLDERS[activityType];
            const applyBulk = (mode: 'replace' | 'append') => {
              if (!parsedBulk) {
                onNotify('Chưa nhận diện được dữ liệu hợp lệ từ nội dung vừa dán.', 'error');
                return;
              }
              const merged = mergeBulkTypedActivityContent({
                activityType,
                currentPayload: payload,
                currentAnswerKey: answerKey,
                parsed: parsedBulk,
                mode,
              });
              updatePayload(merged.payload);
              setAnswerKey(merged.answerKey);
              if (parsedBulk.gradingMode) setGradingMode(parsedBulk.gradingMode);
              setBulkImportDraft('');
              setBulkImportOpen(false);
              onNotify(
                `${mode === 'append' ? 'Đã nối thêm' : 'Đã nhập hàng loạt'} ${parsedBulk.summaryLabel}!`,
                'success'
              );
            };

            return (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)]/90 bg-[var(--fc-study-selected)]/40 overflow-hidden">
                <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-white/80 border-b border-fc-selected-border">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-text)]">
                    <Code2 className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                    <span>Nhập hàng loạt câu hỏi (Markdown / Text) — {READING_ACTIVITY_TYPE_LABELS[activityType]}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBulkImportOpen((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      bulkImportOpen
                        ? 'bg-[var(--fc-study-primary)] border-[var(--fc-study-primary)] text-white'
                        : 'bg-[var(--fc-study-selected)] border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
                    }`}
                  >
                    {bulkImportOpen ? 'Thu gọn khung dán' : 'Mở khung dán hàng loạt'}
                  </button>
                </div>

                {bulkImportOpen ? (
                  <div className="p-3 space-y-2">
                    {guide ? (
                      <div className="text-[11px] font-semibold text-[var(--fc-study-primary)]">
                        {guide.hint}
                      </div>
                    ) : null}
                    <textarea
                      rows={5}
                      value={bulkImportDraft}
                      onChange={(e) => setBulkImportDraft(e.target.value)}
                      placeholder={guide?.example ?? 'Dán danh sách câu hỏi tại đây...'}
                      className="w-full min-h-[120px] resize-y px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-[var(--fc-study-selected-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-primary"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold">
                        {!bulkImportDraft.trim() ? (
                          <span className="text-fc-muted">
                            Dán nhiều dòng câu hỏi để tạo hoặc nối thêm trong 1 lần bấm.
                          </span>
                        ) : parsedBulk ? (
                          <span className="text-[var(--fc-study-success-ink)] font-bold">
                            ✓ Nhận diện được {parsedBulk.summaryLabel}
                            {parsedBulk.keyedCount > 0
                              ? ` (${parsedBulk.keyedCount} mục có sẵn đáp án)`
                              : ''}
                            {parsedBulk.exampleText
                              ? ' + 1 Câu ví dụ mẫu (Câu 0)'
                              : ''}
                          </span>
                        ) : (
                          <span className="text-[var(--fc-study-pending)] font-bold">
                            Chưa nhận diện được định dạng phù hợp cho dạng bài này — hãy kiểm tra ví dụ gợi ý.
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {supportsAppend ? (
                          <button
                            type="button"
                            disabled={!parsedBulk}
                            onClick={() => applyBulk('append')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[var(--fc-study-primary)]/45 hover:bg-[var(--fc-study-selected)] text-xs font-bold text-[var(--fc-study-primary)] disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Nối thêm</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={!parsedBulk}
                          onClick={() => applyBulk('replace')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-xs font-bold text-white shadow-2xs disabled:opacity-40"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>Thay thế bằng nội dung vừa dán</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })() : null}

          {activityType !== 'writing_project' ? (() => {
            const parsedBulkKey = bulkKeyDraft.trim()
              ? parseActivityBulkAnswerKey({
                  activityType,
                  rawText: bulkKeyDraft,
                  payload,
                  currentAnswerKey: answerKey,
                  currentExplanations: itemExplanations,
                })
              : null;
            const KEY_GUIDE: Partial<Record<ReadingActivityType, { hint: string; example: string }>> = {
              multiple_choice: {
                hint: 'Hỗ trợ 1. B, 2. C, 3. A hoặc B C A D hoặc kèm giải thích sau dấu | / ngoặc ()',
                example: '1. B\n2. C (Robin hid in Sherwood Forest)\n3. A\n\nHoặc viết gọn: 1 B, 2 C, 3 A',
              },
              true_false: {
                hint: 'Hỗ trợ 1 true / 1 false (giải thích), 1. T, 2. F hoặc viết gọn T F T T (tự bỏ qua Câu 0)',
                example: '1. true\n2. false (Rosalia did not know where it was.)\n3. T | Đoạn 2 trang 12',
              },
              multi_select: {
                hint: 'Nhập số thứ tự các câu đúng (1, 3, 5) hoặc câu chữ "The true sentences are 1, 3 and 5"',
                example: '1, 3, 5',
              },
              fill_word_bank: {
                hint: 'Hỗ trợ từ rời (1. archer) HOẶC dán cả câu hoàn chỉnh / cả đoạn văn đã điền (VD: 1. No one liked King John.) — hệ thống tự đối chiếu để rút đúng từ điền vào chỗ trống.',
                example: '1. No one liked King John.\n2. King Henry invented a new tax.\n\nHoặc chỉ dán từ:\n1. archer, 2. taxes',
              },
              matching: {
                hint: 'Hỗ trợ 1 e, 2 a, 3 c hoặc 1. earl - a nobleman (tự khớp cột phải, bỏ qua Câu 0)',
                example: '1. e\n2. a\n3. c\n\nHoặc: 1 e, 2 a, 3 c',
              },
              ordering: {
                hint: 'Nhập thứ tự b, c, a, d hoặc 1 e, 2 c HOẶC dán nguyên các câu theo đúng thứ tự',
                example: 'c, a, b\n\nHoặc dán cả câu:\n1. King Richard leaves England.\n2. Robin becomes an outlaw.',
              },
              inline_choice: {
                hint: 'Hỗ trợ 1. Sherwood, 2. hated, 1 a, 2 b HOẶC dán cả câu hoàn chỉnh (1. Robin lived in Sherwood Forest.)',
                example: '1. Sherwood\n2. hated\n\nHoặc dán cả câu:\n1. Robin Hood lived in Sherwood Forest.',
              },
              short_answer: {
                hint: 'Dán hàng loạt gợi ý đáp án mẫu (Sample answer) theo số câu 1..N cho học sinh tham khảo',
                example: '1. It is in Upper New York Bay, near Manhattan.\n2. People moved there looking for better lives.',
              },
              text_highlight: {
                hint:
                  (payload as TextHighlightPayload)?.variant === 'word_search'
                    ? 'Dán danh sách từ cần tìm (cách nhau dấu phẩy hoặc từng dòng, kèm | nghĩa nếu có) để dựng lưới tự động'
                    : 'Dán danh sách từ cần tô sáng DECODE (VD: her, his, him) — tự tìm toàn bộ vị trí trong đoạn',
                example:
                  (payload as TextHighlightPayload)?.variant === 'word_search'
                    ? '1. outlaw | criminal\n2. archer\n3. forest'
                    : 'her, his, him',
              },
            };
            const keyGuide = KEY_GUIDE[activityType];

            const applyBulkKeys = () => {
              if (!parsedBulkKey) {
                onNotify('Chưa nhận diện được định dạng đáp án phù hợp cho dạng bài này.', 'error');
                return;
              }
              if (parsedBulkKey.updatedPayload) {
                updatePayload(parsedBulkKey.updatedPayload);
                const thUpd = parsedBulkKey.updatedPayload as TextHighlightPayload;
                if (activityType === 'text_highlight' && thUpd?.word_search?.words) {
                  setWordSearchWordsDraft(
                    thUpd.word_search.words
                      .map((w) => (w.hint ? `${w.word} | ${w.hint}` : w.word))
                      .join('\n')
                  );
                }
              }
              if (parsedBulkKey.answerKey !== undefined) {
                setAnswerKey(parsedBulkKey.answerKey);
                if (activityType !== 'short_answer') {
                  setGradingMode('auto');
                }
              }
              if (parsedBulkKey.itemExplanations) {
                setItemExplanations((prev) => ({
                  ...prev,
                  ...parsedBulkKey.itemExplanations,
                }));
              }
              if (parsedBulkKey.teacherReference) {
                setTeacherReference(parsedBulkKey.teacherReference);
              }
              setBulkKeyDraft('');
              setBulkKeyOpen(false);
              onNotify(`Đã nạp hàng loạt ${parsedBulkKey.summaryLabel}!`, 'success');
            };

            return (
              <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/40 overflow-hidden">
                <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-white/80 border-b border-fc-success/30">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-study-success-ink)]">
                    <Key className="w-3.5 h-3.5 text-[var(--fc-study-success)]" />
                    <span>Cung cấp đáp án hàng loạt — {READING_ACTIVITY_TYPE_LABELS[activityType]}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBulkKeyOpen((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                      bulkKeyOpen
                        ? 'bg-[var(--fc-study-success)] border-[var(--fc-study-success)] text-white'
                        : 'bg-[var(--fc-study-success-bg)] border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] hover:bg-[var(--fc-study-success-bg)]'
                    }`}
                  >
                    {bulkKeyOpen ? 'Thu gọn khung đáp án' : 'Mở khung dán đáp án'}
                  </button>
                </div>

                {bulkKeyOpen ? (
                  <div className="p-3 space-y-2">
                    {keyGuide ? (
                      <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)]">
                        {keyGuide.hint}
                      </div>
                    ) : null}
                    <textarea
                      rows={4}
                      value={bulkKeyDraft}
                      onChange={(e) => setBulkKeyDraft(e.target.value)}
                      placeholder={keyGuide?.example ?? 'Dán đáp án hàng loạt tại đây...'}
                      className="w-full min-h-[100px] resize-y px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-[var(--fc-study-success)]/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-fc-success"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold">
                        {!bulkKeyDraft.trim() ? (
                          <span className="text-fc-muted">
                            Dán nhanh đáp án cho các câu hỏi hiện có trong bài tập này.
                          </span>
                        ) : parsedBulkKey ? (
                          <span className="text-[var(--fc-study-success-ink)] font-bold">
                            ✓ Nhận diện được {parsedBulkKey.summaryLabel}
                            {parsedBulkKey.itemExplanations &&
                            Object.keys(parsedBulkKey.itemExplanations).length > 0
                              ? ` + ${Object.keys(parsedBulkKey.itemExplanations).length} giải thích`
                              : ''}
                          </span>
                        ) : (
                          <span className="text-[var(--fc-study-pending)] font-bold">
                            Chưa nhận diện được đáp án hợp lệ — hãy kiểm tra định dạng gợi ý.
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!parsedBulkKey}
                        onClick={applyBulkKeys}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-xs font-bold text-white shadow-2xs disabled:opacity-40"
                      >
                        <Key className="w-3.5 h-3.5" />
                        <span>Áp dụng đáp án hàng loạt</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })() : null}

          {activityType !== 'fill_word_bank' &&
          activityType !== 'text_highlight' &&
          activityType !== 'writing_project' &&
          payload?.example_text !== undefined ? (
            <div className="p-2.5 rounded-xl bg-[var(--fc-study-selected)]/50 border border-[var(--fc-study-selected-border)] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[var(--fc-ui-text)]">
                  Câu ví dụ mẫu — Câu 0 (không chấm điểm)
                </label>
                <button
                  type="button"
                  onClick={() => updatePayload({ ...payload, example_text: undefined })}
                  className="text-[11px] font-bold text-[var(--fc-study-error)] hover:underline"
                >
                  Xoá câu mẫu
                </button>
              </div>
              <input
                type="text"
                value={payload.example_text ?? ''}
                onChange={(e) =>
                  updatePayload({
                    ...payload,
                    example_text: e.target.value,
                  })
                }
                placeholder="VD: Robin Hood was an *outlaw*."
                className="w-full px-3 py-1.5 text-xs sm:text-sm border border-[var(--fc-study-selected-border)] bg-white rounded-lg"
              />
            </div>
          ) : null}

          {activityType === 'multi_select'
            ? renderMultiSelectEditor()
            : activityType === 'multiple_choice'
              ? renderMultipleChoiceEditor()
              : activityType === 'true_false'
                ? renderTrueFalseEditor()
                : activityType === 'fill_word_bank'
                  ? renderFillWordBankEditor()
                  : activityType === 'short_answer'
                    ? renderShortAnswerEditor()
                    : renderGenericVisualEditor()}
        </div>

        {/* Optional Audio for Listening Exercises */}
        <div className="rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-study-pending)]">
              <Headphones className="w-4 h-4 text-[var(--fc-study-pending)]" />
              <span>Audio riêng cho bài tập này (nếu là bài Listening / Nghe)</span>
            </span>
            {payload?.audio_url?.trim() ? (
              <button
                type="button"
                onClick={() =>
                  updatePayload({
                    ...payload,
                    audio_url: null,
                    audio_label: undefined,
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[var(--fc-study-error)]/25 text-[11px] font-bold text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)]"
              >
                <Trash2 className="w-3 h-3" />
                <span>Gỡ audio</span>
              </button>
            ) : null}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="url"
              value={payload?.audio_url ?? ''}
              onChange={(e) =>
                updatePayload({
                  ...payload,
                  audio_url: e.target.value,
                })
              }
              placeholder="https://.../listening-exercise.mp3 (để trống nếu không cần)"
              className="sm:col-span-6 px-3 py-1.5 text-xs border border-[var(--fc-study-pending)]/25 rounded-lg bg-white"
            />
            <input
              type="text"
              value={payload?.audio_label ?? ''}
              onChange={(e) =>
                updatePayload({
                  ...payload,
                  audio_label: e.target.value,
                })
              }
              placeholder="Nhãn hiển thị (VD: Track 03 - Listening)"
              className="sm:col-span-4 px-3 py-1.5 text-xs border border-[var(--fc-study-pending)]/25 rounded-lg bg-white"
            />
            <input
              type="number"
              min={1}
              max={99}
              step={1}
              value={payload?.audio_max_plays ?? ''}
              onChange={(e) =>
                updatePayload({
                  ...payload,
                  audio_max_plays: validateAudioMaxPlays(e.target.value),
                })
              }
              placeholder="Giới hạn lượt nghe"
              title="Để trống nếu không giới hạn số lượt nghe"
              className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-[var(--fc-study-pending)]/25 rounded-lg bg-white tabular-nums"
            />
          </div>
          {payload?.audio_url?.trim() && !(activityType === 'true_false' && evidenceQuestion && (payload as TrueFalsePayload).items.some(it => it.id === evidenceQuestion)) ? (
            <audio
              controls
              preload="metadata"
              src={getInitialPlayableAudioUrl(resolveAudioUrl(payload.audio_url.trim()) ?? payload.audio_url.trim())}
              className="w-full h-8"
            />
          ) : null}
        </div>

        {/* Teacher reference + allow student ref */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start pt-1">
          <div className="md:col-span-8">
            <label className="block text-xs font-bold text-fc-text mb-1">
              Ghi chú / Đáp án tham khảo cho GV (tuỳ chọn)
            </label>
            <input
              type="text"
              value={teacherReference}
              onChange={(e) => setTeacherReference(e.target.value)}
              placeholder="Ghi chú riêng cho giáo viên khi chấm hoặc đối chiếu..."
              className="w-full px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-lg"
            />
          </div>
          <label className="md:col-span-4 flex items-center gap-2 md:pt-6 text-xs font-semibold text-fc-text cursor-pointer">
            <input
              type="checkbox"
              checked={allowStudentReference}
              onChange={(e) => setAllowStudentReference(e.target.checked)}
              className="rounded border-fc-control text-[var(--fc-study-primary)]"
            />
            <span>Cho HS xem gợi ý đáp án sau khi nộp</span>
          </label>
        </div>

        {/* Advanced JSON Toggle */}
        <div className="border-t border-[var(--fc-ui-divider)] pt-2">
          <button
            type="button"
            onClick={() => {
              if (!showRawJson) {
                setRawJsonText(JSON.stringify(payload, null, 2));
              }
              setShowRawJson((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-muted hover:text-[var(--fc-study-primary)]"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showRawJson ? 'Ẩn JSON nâng cao' : 'Chỉnh JSON payload nâng cao'}</span>
          </button>

          {showRawJson ? (
            <div className="mt-2 space-y-2">
              <textarea
                rows={6}
                value={rawJsonText}
                onChange={(e) => setRawJsonText(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-fc-rail text-[var(--fc-explore-done)] rounded-xl"
              />
              <button
                type="button"
                onClick={handleApplyRawJson}
                className="px-3 py-1 rounded-lg bg-fc-workspace hover:bg-fc-divider text-xs font-bold text-fc-text"
              >
                Áp dụng JSON vào biểu mẫu
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-fc-muted border border-[var(--fc-ui-divider)] rounded-xl hover:bg-[var(--fc-study-workspace)]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-extrabold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-xl disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{saving ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Thêm bài tập'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
