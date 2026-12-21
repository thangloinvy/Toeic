import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Check,
  ClipboardPaste,
  Copy,
  Layers,
  Plus,
  Sparkles,
  Stethoscope,
  Zap,
} from 'lucide-react';
import type {
  AssignmentRecord,
  ClinicPrefillDraft,
  ErrorBankRecord,
  QuestionRecord,
  StructureClinicRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
  VocabCardRecord,
} from '../../types';
import { getTagShortLabel } from '../../constants/errorTaxonomy';
import { structureClinicService } from '../../services/modules/structureClinicService';
import {
  parseAssignmentBulkText,
  type DraftQuestionInput,
} from '../../utils/bulkParser';
import {
  buildAiBoosterPrompt,
  extractSuggestedVocabFromErrors,
  pickNewBoosterQuestionsFromBank,
} from '../../utils/boosterQuestionPicker';
import { recordErrorInterventions } from '../../utils/errorInterventionStore';
import { buildStudentExamLink } from '../../utils/routing';
import { Modal } from '../ui/Modal';

export interface TargetedBoosterModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  student: StudentRecord;
  targetPart: ToeicPart;
  targetTag?: string | null;
  sourceErrors: ErrorBankRecord[];
  allQuestions: QuestionRecord[];
  allAssignments: AssignmentRecord[];
  studentSubmissions: SubmissionRecord[];
  studentSubmissionAnswers: SubmissionAnswerRecord[];
  studentErrorBank: ErrorBankRecord[];
  structureClinics: StructureClinicRecord[];
  vocabCards: VocabCardRecord[];
  onCreateAssignment: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<AssignmentRecord>;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onOpenStructureClinicBuilder?: (prefill: ClinicPrefillDraft) => void;
  onRefreshModules?: () => void;
  onAssigned?: (errorIds: string[], questionIds: string[]) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

type BoosterTabMode = 'bank' | 'clinic' | 'vocab';

function makeBoosterCode(): string {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BOOST-${suffix}`;
}

export const TargetedBoosterModal: React.FC<TargetedBoosterModalProps> = ({
  open,
  onClose,
  teacherId,
  student,
  targetPart,
  targetTag,
  sourceErrors,
  allQuestions,
  allAssignments,
  studentSubmissions,
  studentSubmissionAnswers,
  studentErrorBank,
  structureClinics,
  vocabCards,
  onCreateAssignment,
  onSaveVocabCard,
  onOpenStructureClinicBuilder,
  onRefreshModules,
  onAssigned,
  onNotify,
}) => {
  const [activeMode, setActiveMode] = useState<BoosterTabMode>('bank');
  const [pickLimit, setPickLimit] = useState<number>(5);
  const [customTitle, setCustomTitle] = useState('');
  const [submittingBank, setSubmittingBank] = useState(false);

  // Quick paste AI booster fallback
  const [showQuickPaste, setShowQuickPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [submittingPaste, setSubmittingPaste] = useState(false);

  // Structure clinic state
  const [assigningClinicId, setAssigningClinicId] = useState<string | null>(null);
  const [assignedClinicIds, setAssignedClinicIds] = useState<Record<string, boolean>>({});

  // Vocab SRS state
  const [vocabDrafts, setVocabDrafts] = useState<
    Array<{
      key: string;
      word: string;
      toeicMeaning: string;
      trapMeaning: string;
      exampleSentence: string;
      sourceLabel: string;
      checked: boolean;
      alreadyInSrs: boolean;
    }>
  >([]);
  const [newVocabWord, setNewVocabWord] = useState('');
  const [newVocabMeaning, setNewVocabMeaning] = useState('');
  const [submittingVocab, setSubmittingVocab] = useState(false);

  const [createdBooster, setCreatedBooster] = useState<AssignmentRecord | null>(null);

  const tagLabel = targetTag ? getTagShortLabel(targetTag) : 'Tổng hợp lỗ hổng';

  useEffect(() => {
    if (!open) return;
    setActiveMode('bank');
    setPickLimit(5);
    setCustomTitle(`Bài bổ sung Part ${targetPart} (${tagLabel}) · ${student.name}`);
    setPasteText('');
    setCreatedBooster(null);
    setAssignedClinicIds({});

    const existingWords = new Set(
      vocabCards
        .filter((vc) => vc.student_id === student.id)
        .map((vc) => vc.word.trim().toLowerCase())
    );
    const suggestions = extractSuggestedVocabFromErrors(sourceErrors, 10);
    setVocabDrafts(
      suggestions.map((s, idx) => {
        const exists = existingWords.has(s.word.toLowerCase());
        return {
          key: `sug-${idx}-${s.word}`,
          word: s.word,
          toeicMeaning: s.toeicMeaning,
          trapMeaning: s.trapMeaning,
          exampleSentence: s.exampleSentence,
          sourceLabel: s.sourceLabel,
          checked: !exists && idx < 4,
          alreadyInSrs: exists,
        };
      })
    );
    setNewVocabWord('');
    setNewVocabMeaning('');
  }, [open, student.id, student.name, targetPart, tagLabel, sourceErrors, vocabCards]);

  const excludeQuestionIds = useMemo(
    () =>
      sourceErrors
        .map((e) => e.question_id)
        .filter((id): id is string => Boolean(id)),
    [sourceErrors]
  );

  const bankResult = useMemo(
    () =>
      pickNewBoosterQuestionsFromBank({
        studentId: student.id,
        targetPart,
        targetTag,
        allQuestions,
        allAssignments,
        studentSubmissions,
        studentSubmissionAnswers,
        studentErrorBank,
        excludeQuestionIds,
        limit: pickLimit,
      }),
    [
      student.id,
      targetPart,
      targetTag,
      allQuestions,
      allAssignments,
      studentSubmissions,
      studentSubmissionAnswers,
      studentErrorBank,
      excludeQuestionIds,
      pickLimit,
    ]
  );

  useEffect(() => {
    if (open) {
      setShowQuickPaste(bankResult.matched.length === 0);
    }
  }, [open, bankResult.matched.length]);

  const parsedPaste = useMemo(() => {
    if (!pasteText.trim()) return { valid: [], errors: [] };
    return parseAssignmentBulkText(pasteText, { defaultPart: targetPart });
  }, [pasteText, targetPart]);

  const sortedClinics = useMemo(() => {
    const tagLower = `${tagLabel} ${targetTag ?? ''}`.toLowerCase();
    return structureClinics.toSorted((a, b) => {
      const aHit =
        `${a.title} ${a.target_structure}`.toLowerCase().includes(tagLower) ? 1 : 0;
      const bHit =
        `${b.title} ${b.target_structure}`.toLowerCase().includes(tagLower) ? 1 : 0;
      if (aHit !== bHit) return bHit - aHit;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [structureClinics, tagLabel, targetTag]);

  const sourceErrorIds = useMemo(
    () => sourceErrors.map((e) => e.id),
    [sourceErrors]
  );
  const sourceQuestionIds = useMemo(
    () =>
      sourceErrors
        .map((e) => e.question_id)
        .filter((x): x is string => Boolean(x)),
    [sourceErrors]
  );

  const track =
    sourceErrors.find((e) => e.track)?.track ??
    student.active_tracks?.[0] ??
    'toeic';

  const handleAssignQuestionsList = async (
    drafts: DraftQuestionInput[],
    isFromPaste: boolean
  ) => {
    if (drafts.length === 0) return;
    if (isFromPaste) setSubmittingPaste(true);
    else setSubmittingBank(true);

    try {
      const code = makeBoosterCode();
      const created = await onCreateAssignment(
        {
          title:
            customTitle.trim() ||
            `Bài bổ sung Part ${targetPart} (${tagLabel}) · ${student.name}`,
          code,
          type: 'weakness_drill',
          status: 'published',
          track,
          target_class_ids: [],
          assigned_student_ids: [student.id],
          student_id: student.id,
          due_at: null,
          time_limit_minutes: Math.max(5, drafts.length * 2),
          show_result_immediately: true,
        },
        drafts
      );

      recordErrorInterventions(student.id, sourceErrorIds, sourceQuestionIds, {
        kind: 'booster_drill',
        title: created.title,
        code: created.code,
        assignedAt: new Date().toISOString(),
      });

      setCreatedBooster(created);
      onAssigned?.(sourceErrorIds, sourceQuestionIds);
      onNotify(
        `Đã giao Bộ bài tập Bổ sung (${drafts.length} câu MỚI · ${created.code}) khóa riêng cho ${student.name}!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể tạo bộ bài tập bổ sung.',
        'error'
      );
    } finally {
      setSubmittingBank(false);
      setSubmittingPaste(false);
    }
  };

  const handleAssignFromBank = async () => {
    const drafts: DraftQuestionInput[] = bankResult.matched.map((q) => ({
      part: q.part,
      group_id: q.group_id ?? null,
      source_label: q.source_label,
      passage_text: q.passage_text ?? null,
      audio_script: q.audio_script ?? null,
      audio_url: q.audio_url ?? null,
      question_text: q.question_text,
      options: q.options,
      correct_option: q.correct_option,
      explanation: q.explanation,
      evidence_sentence: q.evidence_sentence ?? null,
      question_format: q.question_format ?? 'mcq_single',
      accepted_answers: q.accepted_answers,
    }));
    await handleAssignQuestionsList(drafts, false);
  };

  const handleAssignClinic = async (clinic: StructureClinicRecord) => {
    setAssigningClinicId(clinic.id);
    try {
      const nextStudents = Array.from(
        new Set([...(clinic.assigned_student_ids ?? []), student.id])
      );
      await structureClinicService.upsertClinic(teacherId, {
        id: clinic.id,
        title: clinic.title,
        target_structure: clinic.target_structure,
        track: clinic.track,
        cefr_or_band: clinic.cefr_or_band,
        status: 'published',
        theory_guide: clinic.theory_guide,
        practice_steps: clinic.practice_steps,
        trap_rules: clinic.trap_rules,
        target_class_ids: clinic.target_class_ids ?? [],
        assigned_student_ids: nextStudents,
        teacher_personal_note: clinic.teacher_personal_note ?? null,
        student_personal_notes: clinic.student_personal_notes ?? {},
        due_at: clinic.due_at ?? null,
      });

      recordErrorInterventions(student.id, sourceErrorIds, sourceQuestionIds, {
        kind: 'structure_clinic',
        title: clinic.target_structure || clinic.title,
        assignedAt: new Date().toISOString(),
      });

      setAssignedClinicIds((prev) => ({ ...prev, [clinic.id]: true }));
      onRefreshModules?.();
      onAssigned?.(sourceErrorIds, sourceQuestionIds);
      onNotify(
        `Đã giao Phiếu Phòng khám Cấu trúc "${clinic.target_structure}" cho ${student.name}!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể giao Phiếu Phòng khám Cấu trúc.',
        'error'
      );
    } finally {
      setAssigningClinicId(null);
    }
  };

  const handleAddCustomVocab = () => {
    const cleanW = newVocabWord.trim();
    if (!cleanW) return;
    setVocabDrafts((prev) => [
      {
        key: `custom-${Date.now()}`,
        word: cleanW,
        toeicMeaning: newVocabMeaning.trim() || '(Chưa nhập nghĩa)',
        trapMeaning: '',
        exampleSentence: sourceErrors[0]?.question_text?.slice(0, 120) ?? '',
        sourceLabel: sourceErrors[0]?.source_label ?? `Part ${targetPart}`,
        checked: true,
        alreadyInSrs: false,
      },
      ...prev,
    ]);
    setNewVocabWord('');
    setNewVocabMeaning('');
  };

  const handlePushSelectedVocab = async () => {
    if (!onSaveVocabCard) {
      onNotify('Chức năng lưu thẻ từ vựng chưa sẵn sàng.', 'error');
      return;
    }
    const chosen = vocabDrafts.filter((v) => v.checked && v.word.trim());
    if (chosen.length === 0) {
      onNotify('Hãy chọn ít nhất 1 từ vựng để đẩy vào SRS.', 'info');
      return;
    }
    setSubmittingVocab(true);
    try {
      const nextReviewIso = new Date().toISOString();
      for (const v of chosen) {
        await onSaveVocabCard({
          student_id: student.id,
          word: v.word.trim(),
          toeic_meaning: v.toeicMeaning.trim() || '(Cần ôn lại)',
          common_trap_meaning: v.trapMeaning.trim(),
          example_sentence: v.exampleSentence.trim(),
          source_label: v.sourceLabel || `Part ${targetPart}`,
          cohort: 'recent',
          status: 'approved',
          requested_by: 'teacher',
          next_review_at: nextReviewIso,
          mastery_level: 0,
        });
      }

      recordErrorInterventions(student.id, sourceErrorIds, sourceQuestionIds, {
        kind: 'vocab_srs',
        title: `Đẩy ${chosen.length} từ vựng vào SRS (${tagLabel})`,
        assignedAt: new Date().toISOString(),
      });

      onAssigned?.(sourceErrorIds, sourceQuestionIds);
      onNotify(
        `Đã đẩy ${chosen.length} từ vựng vào Kho SRS của ${student.name}!`,
        'success'
      );
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể đẩy từ vựng vào SRS.',
        'error'
      );
    } finally {
      setSubmittingVocab(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kê đơn Bài tập Bổ sung trị tận gốc"
      subtitle={`Học viên: ${student.name} · Part ${targetPart} · Dạng lỗi: ${tagLabel} (${sourceErrors.length} câu sai)`}
      maxWidthClass="max-w-3xl"
    >
      {createdBooster ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 p-4 space-y-2">
            <div className="flex items-center gap-2 text-[var(--fc-study-success-ink)] font-bold text-sm">
              <Check className="w-4 h-4 text-[var(--fc-study-success)]" />
              <span>Đã tạo &amp; giao thành công Bộ bài tập Bổ sung!</span>
            </div>
            <p className="text-xs text-[var(--fc-study-success-ink)] leading-relaxed">
              Mã bài: <strong className="font-mono">{createdBooster.code}</strong> · Tiêu đề:{' '}
              <strong>{createdBooster.title}</strong> · Khóa riêng cho học sinh{' '}
              <strong>{student.name}</strong> (học sinh khác hoàn toàn không thấy).
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(
                  buildStudentExamLink(createdBooster.code)
                );
                onNotify('Đã sao chép link bài bổ sung!', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy link gửi HS</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text"
            >
              Đóng
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mode Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              {
                id: 'bank' as const,
                icon: Zap,
                title: '1. Rút câu MỚI cùng dạng',
                desc: 'Lọc câu HS chưa từng làm',
              },
              {
                id: 'clinic' as const,
                icon: Stethoscope,
                title: '2. Phiếu Phòng khám Cấu trúc',
                desc: 'Chữa bài viết câu & mẫu ngữ pháp',
              },
              {
                id: 'vocab' as const,
                icon: Brain,
                title: '3. Đẩy từ vựng Flashcard SRS',
                desc: 'Nhắc lại ngắt quãng cụm bẫy/từ mới',
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveMode(tab.id)}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? 'bg-[var(--fc-study-selected)] border-fc-primary ring-1 ring-fc-selected-border'
                      : 'bg-white border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--fc-ui-text)]">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-[var(--fc-study-primary)]' : 'text-fc-muted'
                      }`}
                    />
                    <span>{tab.title}</span>
                  </div>
                  <div className="text-[11px] text-fc-muted mt-0.5">{tab.desc}</div>
                </button>
              );
            })}
          </div>

          {/* MODE 1: Pick Unused Questions + Copy Prompt / Quick Paste */}
          {activeMode === 'bank' ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-bold text-fc-text">
                    Tên bài bổ sung (khóa riêng cho {student.name})
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[var(--fc-ui-divider)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-fc-text">
                    Số lượng rút từ Kho đề
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[5, 10, 15].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setPickLimit(cnt)}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-colors ${
                          pickLimit === cnt
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-white'
                        }`}
                      >
                        {cnt} câu
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-fc-text flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>
                      Tìm thấy{' '}
                      <strong className="text-[var(--fc-study-primary)]">
                        {bankResult.totalPoolAvailable}
                      </strong>{' '}
                      câu Part {targetPart} chưa từng xuất hiện trong bài làm của{' '}
                      {student.name}
                    </span>
                  </span>
                  {bankResult.matched.length > 0 ? (
                    <span className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-2 py-0.5 rounded-full">
                      Sẵn sàng giao {bankResult.matched.length} câu
                    </span>
                  ) : null}
                </div>

                {bankResult.matched.length > 0 ? (
                  <>
                    <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                      {bankResult.matched.map((q, idx) => (
                        <div
                          key={q.id}
                          className="p-2.5 rounded-lg bg-white border border-[var(--fc-ui-divider)] text-xs flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-[var(--fc-ui-text)] mr-1.5">
                              #{idx + 1} · Part {q.part} ({q.source_label}):
                            </span>
                            <span className="text-fc-text line-clamp-1">
                              {q.question_text || q.audio_script || '(Câu Audio)'}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-fc-workspace text-fc-muted shrink-0">
                            Mới 100%
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={submittingBank}
                        onClick={() => void handleAssignFromBank()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 text-white text-xs font-bold shadow-2xs"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>
                          {submittingBank
                            ? 'Đang tạo bộ bổ sung...'
                            : `Giao ngay ${bankResult.matched.length} câu MỚI từ Kho đề`}
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[var(--fc-study-pending)] bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 rounded-lg px-3 py-2.5">
                    Kho đề hiện chưa còn câu Part {targetPart} nào mà {student.name} chưa làm. Hãy dùng khung <strong>Copy Prompt AI + Nhập nhanh câu bổ sung</strong> ngay bên dưới để sinh thêm 5 câu tương tự trong 10 giây!
                  </div>
                )}
              </div>

              {/* Quick Paste + Copy AI Prompt Fallback */}
              <div className="rounded-xl border border-[var(--fc-study-selected-border)]/80 bg-[var(--fc-study-selected)]/40 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickPaste((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fc-ui-text)] hover:underline"
                  >
                    <ClipboardPaste className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>
                      📋 Nhập nhanh câu bổ sung / Copy Prompt tạo 5 câu tương tự
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const promptText = buildAiBoosterPrompt({
                        part: targetPart,
                        primaryTag: targetTag,
                        sampleErrors: sourceErrors,
                        count: 5,
                      });
                      void navigator.clipboard?.writeText(promptText);
                      setShowQuickPaste(true);
                      onNotify(
                        'Đã Copy Prompt tạo 5 câu tương tự! Dán vào ChatGPT/Gemini rồi dán kết quả xuống ô bên dưới.',
                        'success'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[var(--fc-study-primary)]/45 hover:bg-[var(--fc-study-selected)] text-xs font-bold text-[var(--fc-study-primary)]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Prompt tạo 5 câu tương tự</span>
                  </button>
                </div>

                {showQuickPaste ? (
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder={
                        'Dán bộ câu hỏi mới (từ AI hoặc tự soạn) theo chuẩn:\nQ1. The quarterly report will be submitted ____ Friday.\n(A) on  (B) in  (C) at  (D) by\nĐáp án: D | Giải thích: ...'
                      }
                      className="w-full p-3 text-xs bg-white border border-[var(--fc-study-selected-border)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-fc-muted">
                        {parsedPaste.valid.length > 0
                          ? `✓ Đọc thành công ${parsedPaste.valid.length} câu hợp lệ sẵn sàng giao.`
                          : 'Dán văn bản câu hỏi có đáp án để tự động tách câu.'}
                      </span>
                      <button
                        type="button"
                        disabled={submittingPaste || parsedPaste.valid.length === 0}
                        onClick={() =>
                          void handleAssignQuestionsList(parsedPaste.valid, true)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-45 text-white text-xs font-bold"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {submittingPaste
                            ? 'Đang tạo bài...'
                            : `Giao ngay ${parsedPaste.valid.length} câu vừa dán`}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* MODE 2: Structure Clinic */}
          {activeMode === 'clinic' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-fc-success-bg/70 border border-fc-success/30 rounded-xl p-3 text-xs text-fc-success-ink">
                <span>
                  Giao 1-click Phiếu <strong>Phòng khám Cấu trúc</strong> cho{' '}
                  <strong>{student.name}</strong> luyện ghép cụm &amp; đặt câu chống sai lặp lại.
                </span>
                {onOpenStructureClinicBuilder ? (
                  <button
                    type="button"
                    onClick={() => {
                      const first = sourceErrors[0];
                      onOpenStructureClinicBuilder({
                        studentId: student.id,
                        studentName: student.name,
                        wrongExcerpt: first?.question_text ?? '',
                        suggestedStructure: tagLabel,
                        teacherComment: `Luyện sâu Part ${targetPart} (${tagLabel}) từ Kho Câu yếu`,
                      });
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-fc-success hover:bg-fc-success-ink text-white font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Soạn Phiếu Cấu trúc mới từ lỗi này</span>
                  </button>
                ) : null}
              </div>

              {sortedClinics.length === 0 ? (
                <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-6 text-center text-xs text-fc-muted">
                  Chưa có Phiếu Phòng khám Cấu trúc nào trong kho. Bấm nút Soạn Phiếu Cấu trúc mới ở trên để tạo.
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                  {sortedClinics.map((clinic) => {
                    const alreadyAssigned =
                      assignedClinicIds[clinic.id] ||
                      (clinic.assigned_student_ids ?? []).includes(student.id);
                    return (
                      <div
                        key={clinic.id}
                        className="p-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded bg-fc-success-bg text-fc-success-ink border border-fc-success/30 text-[10px] font-bold uppercase">
                              {clinic.track} · {clinic.cefr_or_band}
                            </span>
                            <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                              {clinic.target_structure}
                            </span>
                          </div>
                          <div className="text-xs text-fc-muted mt-0.5 truncate">
                            {clinic.title}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyAssigned || assigningClinicId === clinic.id}
                          onClick={() => void handleAssignClinic(clinic)}
                          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                            alreadyAssigned
                              ? 'bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                              : 'bg-fc-success hover:bg-fc-success-ink text-white'
                          }`}
                        >
                          {alreadyAssigned ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Đã giao cho {student.name}</span>
                            </>
                          ) : assigningClinicId === clinic.id ? (
                            <span>Đang giao...</span>
                          ) : (
                            <>
                              <Stethoscope className="w-3.5 h-3.5" />
                              <span>Giao Phiếu này</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* MODE 3: Push Vocab SRS */}
          {activeMode === 'vocab' ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2 bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] p-3 rounded-xl">
                <input
                  type="text"
                  value={newVocabWord}
                  onChange={(e) => setNewVocabWord(e.target.value)}
                  placeholder="Thêm nhanh từ vựng / cụm từ (VD: implement)..."
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none"
                />
                <input
                  type="text"
                  value={newVocabMeaning}
                  onChange={(e) => setNewVocabMeaning(e.target.value)}
                  placeholder="Nghĩa tiếng Việt..."
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddCustomVocab}
                  className="px-3 py-1.5 rounded-lg bg-fc-rail hover:bg-fc-rail-hover text-white text-xs font-bold shrink-0"
                >
                  + Thêm từ
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                {vocabDrafts.length === 0 ? (
                  <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-5 text-center text-xs text-fc-muted">
                    Chưa trích xuất được từ nổi bật từ câu sai này — hãy gõ từ mới vào ô ở trên.
                  </div>
                ) : (
                  vocabDrafts.map((v) => (
                    <div
                      key={v.key}
                      className={`p-2.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center gap-2 ${
                        v.checked
                          ? 'bg-[var(--fc-study-selected)]/40 border-[var(--fc-study-selected-border)]'
                          : 'bg-white border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      <label className="flex items-center gap-2 min-w-[150px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={v.checked}
                          onChange={(e) =>
                            setVocabDrafts((prev) =>
                              prev.map((item) =>
                                item.key === v.key
                                  ? { ...item, checked: e.target.checked }
                                  : item
                              )
                            )
                          }
                          className="w-4 h-4 rounded text-[var(--fc-study-primary)]"
                        />
                        <span className="font-extrabold text-[var(--fc-ui-text)]">{v.word}</span>
                        {v.alreadyInSrs ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-semibold">
                            Đã có
                          </span>
                        ) : null}
                      </label>
                      <input
                        type="text"
                        value={v.toeicMeaning}
                        onChange={(e) =>
                          setVocabDrafts((prev) =>
                            prev.map((item) =>
                              item.key === v.key
                                ? { ...item, toeicMeaning: e.target.value }
                                : item
                            )
                          )
                        }
                        className="flex-1 px-2.5 py-1 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none"
                      />
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-fc-divider">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-muted"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={
                    submittingVocab || vocabDrafts.every((item) => !item.checked)
                  }
                  onClick={() => void handlePushSelectedVocab()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-50 text-white text-xs font-bold"
                >
                  <Brain className="w-3.5 h-3.5" />
                  <span>
                    {submittingVocab
                      ? 'Đang đẩy SRS...'
                      : `Đẩy ${vocabDrafts.filter((i) => i.checked).length} từ vào Kho SRS của ${student.name}`}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
};
