import React, { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Headphones,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import { assertNoBase64MediaUrl, resolveAudioUrl } from '../../../services/audioUrlService';
import { compressReadingIllustrationToWebp } from '../../../utils/readingMinerUImporter';
import { insertSectionMarkdownImage } from '../../../utils/readingSectionImageEditor';
import { detectMatchingUpgradeFromActivity } from '../../../utils/matchingBoardHelper';
import {
  buildReadingWordSearchPayload,
  extractWordSearchTargetWords,
  isWordSearchActivityBlock,
} from '../../../utils/readingWordSearchHelper';
import {
  extractMultipleChoiceQuestions,
  parseBulkShortAnswerQuestions,
} from '../../../utils/readingBulkParser';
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
  activity,
  defaultSortOrder = 1,
  onSaved,
  onNotify,
}) => {
  const isEditing = Boolean(activity?.id);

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
  const [mcqBulkOpen, setMcqBulkOpen] = useState(false);
  const [mcqBulkDraft, setMcqBulkDraft] = useState('');
  const [shortAnswerBulkOpen, setShortAnswerBulkOpen] = useState(false);
  const [shortAnswerBulkDraft, setShortAnswerBulkDraft] = useState('');

  useEffect(() => {
    if (!open) return;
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
    setMcqBulkDraft('');
    setShortAnswerBulkDraft('');
    if (activity?.activity_type === 'multiple_choice') {
      const mcItems = ((activity.payload as MultipleChoicePayload)?.items ?? []);
      setMcqBulkOpen(mcItems.length === 0 || mcItems.every((x) => !x.prompt.trim()));
      setShortAnswerBulkOpen(false);
    } else if (!activity || activity.activity_type === 'short_answer') {
      const saQs = ((activity?.payload as ShortAnswerPayload)?.questions ?? []);
      setMcqBulkOpen(false);
      setShortAnswerBulkOpen(
        !activity || saQs.length === 0 || saQs.every((x) => !x.prompt.trim())
      );
    } else {
      setMcqBulkOpen(false);
      setShortAnswerBulkOpen(false);
    }
  }, [open, activity, defaultSortOrder]);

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
    setPayload(nextPayload);
    setAnswerKey(nextKey);
    setItemExplanations({});
    setRawJsonText(JSON.stringify(nextPayload, null, 2));
    if (nextType === 'multiple_choice') {
      const mcItems = (nextPayload as MultipleChoicePayload)?.items ?? [];
      setMcqBulkOpen(mcItems.length === 0 || mcItems.every((x) => !x.prompt.trim()));
      setShortAnswerBulkOpen(false);
    } else if (nextType === 'short_answer') {
      const saQs = (nextPayload as ShortAnswerPayload)?.questions ?? [];
      setMcqBulkOpen(false);
      setShortAnswerBulkOpen(saQs.length === 0 || saQs.every((x) => !x.prompt.trim()));
    } else {
      setMcqBulkOpen(false);
      setShortAnswerBulkOpen(false);
    }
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
    const cleanActAudio = String(finalPayload?.audio_url ?? '').trim();
    const cleanActLabel = String(finalPayload?.audio_label ?? '').trim();
    finalPayload = {
      ...finalPayload,
      audio_url: cleanActAudio || null,
      ...(cleanActAudio && cleanActLabel ? { audio_label: cleanActLabel } : {}),
    };

    setSaving(true);
    try {
      const saved = await dataService.upsertReadingActivity({
        id: activity?.id,
        section_id: section.id,
        sort_order: Math.max(1, Number(sortOrder) || 1),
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
        isEditing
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
            <label className="block text-xs font-bold text-slate-700 mb-1">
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
              className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={p.require_missed_evidence !== false}
              onChange={(e) =>
                updatePayload({
                  ...p,
                  require_missed_evidence: e.target.checked,
                })
              }
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Bắt HS tìm bằng chứng cả cho câu bỏ sót</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Đoạn trích bài đọc (Passage — hỗ trợ bôi đen tìm bằng chứng)
          </label>
          <textarea
            rows={6}
            value={p.passage ?? ''}
            onChange={(e) => updatePayload({ ...p, passage: e.target.value })}
            placeholder="Dán đoạn văn đọc hiểu của chương này (nếu muốn HS chọn bằng chứng trực tiếp)..."
            className="w-full min-h-[130px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-slate-200 rounded-lg"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold text-slate-800">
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold hover:bg-indigo-100"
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
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-500 w-6">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={it.text}
                      onChange={(e) => updateItem(idx, { text: e.target.value })}
                      placeholder="Nội dung câu phát biểu..."
                      className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg"
                    />
                    {gradingMode === 'auto' ? (
                      <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={isTrue}
                          onChange={() => toggleCorrect(it.id)}
                          className="rounded border-slate-300 text-emerald-600"
                        />
                        <span className={isTrue ? 'text-emerald-700' : 'text-slate-500'}>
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
                      className="p-1.5 text-slate-400 hover:text-rose-600"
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
                        className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    ) : null}
                    <input
                      type="text"
                      value={it.evidence ?? ''}
                      onChange={(e) =>
                        updateItem(idx, { evidence: e.target.value || undefined })
                      }
                      placeholder="Bằng chứng trong bài đọc (tuỳ chọn)"
                      className={`px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg ${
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
                      className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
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
        <div className="flex items-center justify-between">
          <label className="text-xs font-extrabold text-slate-800">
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
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm câu</span>
          </button>
        </div>

        {items.map((it, idx) => (
          <div
            key={`${it.id}-${idx}`}
            className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-500 w-6">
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
                className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg"
              />
              {gradingMode === 'auto' ? (
                <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-white">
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
                              ? 'bg-emerald-600 text-white'
                              : 'bg-rose-600 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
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
                className="p-1.5 text-slate-400 hover:text-rose-600"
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
              className="w-full px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
            />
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
    const hasExistingPrompts = items.some((x) => Boolean(x.prompt.trim()));
    const parsedBulkMcq = mcqBulkDraft.trim()
      ? extractMultipleChoiceQuestions(mcqBulkDraft.split(/\r?\n/))
      : null;

    const handleApplyBulkMcq = (mode: 'replace' | 'append') => {
      if (!parsedBulkMcq || parsedBulkMcq.items.length === 0) {
        onNotify(
          'Chưa nhận diện được câu hỏi trắc nghiệm nào. Mỗi câu cần tiêu đề và ít nhất 2 lựa chọn (A., B., C., D...).',
          'error'
        );
        return;
      }
      if (mode === 'replace' || !hasExistingPrompts) {
        updatePayload({ ...p, items: parsedBulkMcq.items });
        setAnswerKey(
          Object.keys(parsedBulkMcq.answerKey).length > 0
            ? { ...parsedBulkMcq.answerKey }
            : {}
        );
        setGradingMode('auto');
        setMcqBulkOpen(false);
        onNotify(
          `Đã nhập hàng loạt ${parsedBulkMcq.items.length} câu hỏi Trắc nghiệm!`,
          'success'
        );
        return;
      }

      // Append mode: re-index IDs cleanly after existing items
      const cleanExisting = items.filter(
        (x) => x.prompt.trim() || x.options.some((o) => o.text.trim())
      );
      const nextKeyMap: Record<string, string> = { ...keyObj };
      const appendedItems = parsedBulkMcq.items.map((it, idx) => {
        const nextId = String(cleanExisting.length + idx + 1);
        if (parsedBulkMcq.answerKey[it.id]) {
          nextKeyMap[nextId] = parsedBulkMcq.answerKey[it.id];
        }
        return {
          ...it,
          id: nextId,
        };
      });
      updatePayload({ ...p, items: [...cleanExisting, ...appendedItems] });
      setAnswerKey(nextKeyMap);
      setGradingMode('auto');
      setMcqBulkDraft('');
      setMcqBulkOpen(false);
      onNotify(
        `Đã nối thêm ${appendedItems.length} câu hỏi Trắc nghiệm (tổng ${
          cleanExisting.length + appendedItems.length
        } câu)!`,
        'success'
      );
    };

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-slate-800">
            Câu hỏi Trắc nghiệm ({items.length} câu)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMcqBulkOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors ${
                mcqBulkOpen
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Nhập hàng loạt (Markdown / Text)</span>
            </button>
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm từng câu
            </button>
          </div>
        </div>

        {mcqBulkOpen ? (
          <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-indigo-950">
                Dán hàng loạt câu hỏi Trắc nghiệm (Markdown / Text / MinerU / Answer Key)
              </div>
              <span className="text-[11px] font-semibold text-indigo-700">
                Hỗ trợ A./B./C./D., A)/B), □ A, ngang hàng &amp; Answer: B hoặc Answers: 1.B 2.C
              </span>
            </div>
            <textarea
              rows={7}
              value={mcqBulkDraft}
              onChange={(e) => setMcqBulkDraft(e.target.value)}
              placeholder={`1. Why did Robin hide in Sherwood Forest?\nA. To meet King Henry\n*B. To escape from the Sheriff of Nottingham\nC. To sell horses\n\n2. Who was King Henry's son?\nA. Little John   B. Prince John   C. Friar Tuck\n\nAnswers:\n1. B\n2. B`}
              className="w-full min-h-[150px] resize-y px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold">
                {!mcqBulkDraft.trim() ? (
                  <span className="text-slate-500">
                    Mẹo: Đánh dấu <code>*B.</code> hoặc <code>[x]</code> hoặc thêm mục <code>Answers:</code> ở cuối để tự điền luôn đáp án đúng.
                  </span>
                ) : parsedBulkMcq && parsedBulkMcq.items.length > 0 ? (
                  <span className="text-emerald-700 font-bold">
                    ✓ Nhận diện được {parsedBulkMcq.items.length} câu trắc nghiệm
                    {Object.keys(parsedBulkMcq.answerKey).length > 0
                      ? ` (${Object.keys(parsedBulkMcq.answerKey).length} câu có sẵn đáp án)`
                      : ' (sẽ chọn đáp án sau khi nạp)'}
                  </span>
                ) : (
                  <span className="text-amber-700 font-bold">
                    Chưa nhận diện được câu hỏi hợp lệ — hãy kiểm tra mỗi câu có ít nhất 2 phương án A, B...
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hasExistingPrompts ? (
                  <button
                    type="button"
                    disabled={!parsedBulkMcq || parsedBulkMcq.items.length === 0}
                    onClick={() => handleApplyBulkMcq('append')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-50 text-xs font-bold text-indigo-800 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nối thêm</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!parsedBulkMcq || parsedBulkMcq.items.length === 0}
                  onClick={() => handleApplyBulkMcq('replace')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white shadow-2xs disabled:opacity-40"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {hasExistingPrompts
                      ? 'Thay thế toàn bộ câu hỏi'
                      : `Nạp ${parsedBulkMcq?.items.length ?? 0} câu vào bài tập`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {items.map((it, qIdx) => {
          const pickedKey = String(keyObj[it.id] ?? '').trim().toLowerCase();
          return (
            <div
              key={`${it.id}-${qIdx}`}
              className="p-3 rounded-xl border border-slate-200 bg-white space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-indigo-700 w-6 text-center shrink-0">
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
                  className="flex-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = items.filter((_, i) => i !== qIdx);
                    updatePayload({ ...p, items: next });
                  }}
                  className="p-1.5 text-slate-400 hover:text-rose-600"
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
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300'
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
                        className="flex-1 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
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
                    className="text-[11px] font-bold text-indigo-700 hover:underline"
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
                className="w-full px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg"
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
            <label className="block text-xs font-bold text-slate-700 mb-1">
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
              className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="sentence_list">Danh sách câu đơn</option>
              <option value="replace_underlined">Thay cụm từ gạch chân</option>
              <option value="cloze_passage">Đoạn văn có ô trống {'{{1}}'}</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(p.reusable)}
              onChange={(e) =>
                updatePayload({ ...p, reusable: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Cho phép dùng lặp lại từ trong Word Bank</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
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
            className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
          />
        </div>

        {p.variant === 'cloze_passage' ? (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Đoạn văn Cloze (dùng {'{{1}}'}, {'{{2}}'}... cho vị trí điền)
            </label>
            <textarea
              rows={7}
              value={p.passage ?? ''}
              onChange={(e) => updatePayload({ ...p, passage: e.target.value })}
              className="w-full min-h-[160px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-slate-200 rounded-lg"
            />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-slate-800">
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm câu</span>
              </button>
            </div>
            {(p.items ?? []).map((it, idx) => (
              <div key={`${it.id}-${idx}`} className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 w-6">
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
                  className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={keyObj[it.id] ?? ''}
                  onChange={(e) =>
                    setAnswerKey({ ...keyObj, [it.id]: e.target.value })
                  }
                  placeholder="Đáp án đúng"
                  className="w-36 px-2.5 py-1.5 text-xs font-bold border border-emerald-200 bg-emerald-50/40 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() =>
                    updatePayload({
                      ...p,
                      items: (p.items ?? []).filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1.5 text-slate-400 hover:text-rose-600"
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
    const hasExistingPrompts = questions.some((q) => Boolean(q.prompt.trim()));
    const parsedBulkShort = shortAnswerBulkDraft.trim()
      ? parseBulkShortAnswerQuestions(shortAnswerBulkDraft)
      : [];

    const handleApplyBulkShort = (mode: 'replace' | 'append') => {
      if (parsedBulkShort.length === 0) {
        onNotify(
          'Chưa nhận diện được câu hỏi mở nào — mỗi câu đặt trên 1 dòng.',
          'error'
        );
        return;
      }
      if (mode === 'replace' || !hasExistingPrompts) {
        updatePayload({
          ...p,
          questions: parsedBulkShort,
        });
        setShortAnswerBulkOpen(false);
        onNotify(
          `Đã nhập hàng loạt ${parsedBulkShort.length} câu hỏi mở / Discussion!`,
          'success'
        );
        return;
      }

      const cleanExisting = questions.filter((q) => Boolean(q.prompt.trim()));
      const appended = parsedBulkShort.map((q, idx) => ({
        ...q,
        id: `q${cleanExisting.length + idx + 1}`,
      }));
      updatePayload({
        ...p,
        questions: [...cleanExisting, ...appended],
      });
      setShortAnswerBulkDraft('');
      setShortAnswerBulkOpen(false);
      onNotify(
        `Đã nối thêm ${appended.length} câu hỏi mở (tổng ${
          cleanExisting.length + appended.length
        } câu)!`,
        'success'
      );
    };

    return (
      <div className="space-y-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-bold text-slate-700">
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
                className="sm:w-44 px-2.5 py-1 text-xs border border-slate-200 rounded-lg bg-white"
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold disabled:opacity-50"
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
              className="flex-1 min-w-[200px] px-2.5 py-1 text-[11px] border border-slate-200 rounded-lg bg-white"
            />
            <button
              type="button"
              disabled={!readingBoxImgUrl.trim()}
              onClick={handleInsertUrlIntoReadingBox}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-bold disabled:opacity-50"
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
            className="w-full min-h-[180px] resize-y px-3.5 py-2.5 text-sm leading-relaxed border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-extrabold text-slate-800">
              Danh sách câu hỏi mở ({questions.length})
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShortAnswerBulkOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors ${
                  shortAnswerBulkOpen
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-50'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Nhập hàng loạt (Markdown / Text)</span>
              </button>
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm câu hỏi</span>
              </button>
            </div>
          </div>

          {shortAnswerBulkOpen ? (
            <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-indigo-950">
                  Dán hàng loạt câu hỏi Mở / Tự luận / Discussion (Markdown / Text)
                </div>
                <span className="text-[11px] font-semibold text-indigo-700">
                  Mỗi dòng 1 câu; thêm gợi ý bằng <code>|</code> hoặc <code>Sample:</code> / <code>Possible answers:</code>
                </span>
              </div>
              <textarea
                rows={6}
                value={shortAnswerBulkDraft}
                onChange={(e) => setShortAnswerBulkDraft(e.target.value)}
                placeholder={`1. When did the Normans conquer England?\n2. Why did the peasants dislike the Sheriff? | Because he was cruel and dishonest.\n3. Would you like to live in Medieval England? Why or why not?\n\nPossible answers:\n1. After the Battle of Hastings in 1066.`}
                className="w-full min-h-[130px] resize-y px-3 py-2 text-xs font-mono leading-relaxed bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold">
                  {!shortAnswerBulkDraft.trim() ? (
                    <span className="text-slate-500">
                      Hỗ trợ đánh số <code>1.</code>, gạch đầu dòng <code>-</code> hoặc từng dòng câu hỏi tự do.
                    </span>
                  ) : parsedBulkShort.length > 0 ? (
                    <span className="text-emerald-700 font-bold">
                      ✓ Nhận diện được {parsedBulkShort.length} câu hỏi mở
                      {parsedBulkShort.some((x) => Boolean(x.sample_answer))
                        ? ` (${parsedBulkShort.filter((x) => Boolean(x.sample_answer)).length} câu có gợi ý đáp án)`
                        : ''}
                    </span>
                  ) : (
                    <span className="text-amber-700 font-bold">
                      Chưa nhận diện được câu hỏi nào — hãy dán mỗi câu hỏi trên một dòng riêng.
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasExistingPrompts ? (
                    <button
                      type="button"
                      disabled={parsedBulkShort.length === 0}
                      onClick={() => handleApplyBulkShort('append')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-50 text-xs font-bold text-indigo-800 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nối thêm</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={parsedBulkShort.length === 0}
                    onClick={() => handleApplyBulkShort('replace')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white shadow-2xs disabled:opacity-40"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {hasExistingPrompts
                        ? 'Thay thế toàn bộ câu hỏi'
                        : `Nạp ${parsedBulkShort.length} câu vào bài tập`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {questions.map((q, idx) => (
            <div
              key={`${q.id}-${idx}`}
              className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 w-6">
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
                  className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() =>
                    updatePayload({
                      ...p,
                      questions: questions.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1.5 text-slate-400 hover:text-rose-600"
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
                className="w-full px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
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
            className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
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
            <label className="text-xs font-extrabold text-slate-800">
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
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm câu</span>
            </button>
          </div>
          {items.map((it, idx) => (
            <div key={`${it.id}-${idx}`} className="flex items-center gap-2">
              <span className="px-2 py-1 rounded bg-slate-100 text-xs font-mono font-bold text-slate-700">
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
                className="flex-1 px-2.5 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={() =>
                  updatePayload({
                    ...p,
                    items: items.filter((_, i) => i !== idx),
                  })
                }
                className="p-1.5 text-slate-400 hover:text-rose-600"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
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
              className="w-full px-3 py-1.5 text-xs font-bold border border-emerald-200 bg-emerald-50/40 rounded-lg"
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
              <span className="text-xs font-extrabold text-slate-800">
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
                className="text-xs font-bold text-indigo-700 hover:underline"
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
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-200 rounded-lg"
                />
                <select
                  value={keyObj[li.id] ?? ''}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    const nextKey = { ...keyObj };
                    if (nextVal) nextKey[li.id] = nextVal;
                    else delete nextKey[li.id];
                    setAnswerKey(nextKey);
                  }}
                  className="max-w-[130px] px-2 py-1 text-xs font-bold border border-emerald-200 bg-emerald-50/40 rounded-lg shrink-0"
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
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 shrink-0"
                  title="Xóa mục này"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                Cột Phải ({rights.length})
              </span>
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
                className="text-xs font-bold text-indigo-700 hover:underline"
              >
                + Thêm phải
              </button>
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
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  disabled={rights.length <= 1}
                  onClick={() => removeRightItem(idx)}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 shrink-0"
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
            <label className="text-xs font-extrabold text-slate-800">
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
              className="text-xs font-bold text-indigo-700 hover:underline"
            >
              + Thêm câu
            </button>
          </div>
          {items.map((it, idx) => (
            <div
              key={`${it.id}-${idx}`}
              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs"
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
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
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
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg"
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
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg"
                />
                <select
                  value={keyObj[it.id] ?? ''}
                  onChange={(e) =>
                    setAnswerKey({ ...keyObj, [it.id]: e.target.value })
                  }
                  className="px-2.5 py-1 font-bold bg-emerald-50 border border-emerald-300 rounded-lg"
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
          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => updatePayload({ ...p, variant: 'decode' })}
              className={`px-3 py-1 rounded-lg font-bold transition-all ${
                !isWs
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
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
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ô chữ Truy tìm từ (Word Search)
            </button>
          </div>

          {isWs ? (
            <div className="space-y-2.5 p-3 rounded-xl bg-emerald-50/40 border border-emerald-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Danh sách từ cần tìm (mỗi dòng 1 từ, có thể thêm `| nghĩa gợi ý`):
                </label>
                <button
                  type="button"
                  onClick={() =>
                    rebuildWordSearchFromDraft(wordSearchWordsDraft, `${Math.random()}`)
                  }
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  Tạo / Xáo bảng Word Search
                </button>
              </div>
              <textarea
                rows={5}
                value={wordSearchWordsDraft}
                onChange={(e) => setWordSearchWordsDraft(e.target.value)}
                placeholder={'outlaw | criminal\ngreedy\nearl\nmerchants\nstaff\nstream\ncave'}
                className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-emerald-200 rounded-lg"
              />
              {p.word_search?.grid?.length ? (
                <div className="text-[11px] text-emerald-900 bg-white border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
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
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Đoạn văn DECODE *
                </label>
                <textarea
                  rows={7}
                  value={p.text ?? ''}
                  onChange={(e) => updatePayload({ ...p, text: e.target.value })}
                  className="w-full min-h-[160px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Gợi ý mục tiêu (target_hint)
                </label>
                <input
                  type="text"
                  value={p.target_hint ?? ''}
                  onChange={(e) =>
                    updatePayload({ ...p, target_hint: e.target.value || undefined })
                  }
                  className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg"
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
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Gợi ý đề bài viết (prompt_hint)
          </label>
          <textarea
            rows={4}
            value={wp.prompt_hint ?? ''}
            onChange={(e) =>
              updatePayload({ ...wp, prompt_hint: e.target.value || undefined })
            }
            className="w-full min-h-[96px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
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
            className="w-full min-h-[160px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-slate-200 rounded-lg"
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
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Tiêu đề bài tập
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Exercise 1, Chapter 4 Check"
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="sm:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Dạng bài tập
            </label>
            <select
              value={activityType}
              onChange={(e) =>
                handleChangeActivityType(e.target.value as ReadingActivityType)
              }
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white"
            >
              {Object.entries(READING_ACTIVITY_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Chế độ chấm
            </label>
            <select
              value={gradingMode}
              onChange={(e) =>
                setGradingMode(e.target.value as ReadingGradingMode)
              }
              className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="auto">Tự động chấm (Auto)</option>
              <option value="manual">GV tự chấm (Manual)</option>
              <option value="teacher_review">GV nhận xét (Mở)</option>
              <option value="opinion_only">Quan điểm / Thảo luận</option>
            </select>
          </div>

          <div className="sm:col-span-1">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              STT
            </label>
            <input
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 1)}
              className="w-full px-2 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg text-center"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Yêu cầu / Đề bài (Instruction) *
          </label>
          <textarea
            rows={3}
            required
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Nhập hướng dẫn hoặc đề bài chi tiết cho học sinh..."
            className="w-full min-h-[76px] resize-y px-3 py-2 text-xs sm:text-sm leading-relaxed border border-slate-200 rounded-lg"
          />
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3 max-h-[58vh] overflow-y-auto">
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
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-950">
              <Headphones className="w-4 h-4 text-amber-600" />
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
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-rose-200 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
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
              className="sm:col-span-8 px-3 py-1.5 text-xs border border-amber-200 rounded-lg bg-white"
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
              className="sm:col-span-4 px-3 py-1.5 text-xs border border-amber-200 rounded-lg bg-white"
            />
          </div>
          {payload?.audio_url?.trim() ? (
            <audio
              controls
              preload="metadata"
              src={resolveAudioUrl(payload.audio_url.trim()) ?? payload.audio_url.trim()}
              className="w-full h-8"
            />
          ) : null}
        </div>

        {/* Teacher reference + allow student ref */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start pt-1">
          <div className="md:col-span-8">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Ghi chú / Đáp án tham khảo cho GV (tuỳ chọn)
            </label>
            <input
              type="text"
              value={teacherReference}
              onChange={(e) => setTeacherReference(e.target.value)}
              placeholder="Ghi chú riêng cho giáo viên khi chấm hoặc đối chiếu..."
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <label className="md:col-span-4 flex items-center gap-2 md:pt-6 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowStudentReference}
              onChange={(e) => setAllowStudentReference(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Cho HS xem gợi ý đáp án sau khi nộp</span>
          </label>
        </div>

        {/* Advanced JSON Toggle */}
        <div className="border-t border-slate-200 pt-2">
          <button
            type="button"
            onClick={() => {
              if (!showRawJson) {
                setRawJsonText(JSON.stringify(payload, null, 2));
              }
              setShowRawJson((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-700"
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
                className="w-full px-3 py-2 text-xs font-mono bg-slate-900 text-emerald-300 rounded-xl"
              />
              <button
                type="button"
                onClick={handleApplyRawJson}
                className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
              >
                Áp dụng JSON vào biểu mẫu
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50"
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
