import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Dna,
  ExternalLink,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { getTagLabel, getTagShortLabel } from '../../constants/errorTaxonomy';
import type {
  AssignmentRecord,
  AssignmentTrack,
  ErrorBankRecord,
  StudentRecord,
  ToeicPart,
} from '../../types';
import type { DraftQuestionInput } from '../../utils/bulkParser';
import { recordErrorInterventions } from '../../utils/errorInterventionStore';
import { buildStudentExamLink } from '../../utils/routing';
import {
  buildTwinQuestionPrompt,
  buildTwinVerificationAssignmentPayload,
  parseTwinQuestionsInput,
  resolveTwinTargetSkillTag,
} from '../../utils/twinQuestionGenerator';
import { aiCoachService } from '../../services/modules/aiCoachService';
import {
  buildTwinQuestionAiRequestPayload,
  formatAiTwinQuestionsAsPasteJson,
  type AiCoachMeta,
} from '../../utils/aiCoachHelpers';
import { Modal } from '../ui/Modal';

export interface TwinQuestionGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentRecord;
  deadline?: number;
  targetPart: ToeicPart;
  targetSkillTag?: string | null;
  sourceErrors: readonly ErrorBankRecord[];
  track?: AssignmentTrack | null;
  onCreateAssignment: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<AssignmentRecord>;
  onAssigned?: (created: AssignmentRecord) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const TwinQuestionGeneratorModal: React.FC<
  TwinQuestionGeneratorModalProps
> = ({
  open,
  onClose,
  student,
  deadline,
  targetPart,
  targetSkillTag,
  sourceErrors,
  track,
  onCreateAssignment,
  onAssigned,
  onNotify,
}) => {
  const [twinCount, setTwinCount] = useState<2 | 3>(3);
  const [promptCopied, setPromptCopied] = useState(false);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [due, setDue] = useState(() => {
    if (!deadline) return '';
    const date = new Date(deadline > Date.now() ? deadline : Date.now() + 86400000);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [customTitle, setCustomTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiGenMeta, setAiGenMeta] = useState<AiCoachMeta | null>(null);
  const [createdAssignment, setCreatedAssignment] =
    useState<AssignmentRecord | null>(null);

  const resolvedSkillTag = useMemo(
    () => resolveTwinTargetSkillTag(sourceErrors, targetSkillTag, targetPart),
    [sourceErrors, targetSkillTag, targetPart]
  );
  const skillTagLabel = getTagLabel(resolvedSkillTag);
  const skillTagShort = getTagShortLabel(resolvedSkillTag);

  useEffect(() => {
    if (!open) return;
    setTwinCount(3);
    setPromptCopied(false);
    setShowPromptPreview(false);
    setPasteText('');
    setCustomTitle(
      `Phiếu Kiểm chứng Tầng 3 · ${skillTagShort} · ${student.name}`
    );
    setSubmitting(false);
    setAiGenerating(false);
    setAiGenMeta(null);
    setCreatedAssignment(null);
  }, [open, student.name, skillTagShort]);

  const generatedPrompt = useMemo(
    () =>
      buildTwinQuestionPrompt({
        sourceErrors,
        skillTag: resolvedSkillTag,
        part: targetPart,
        twinCount,
        studentName: student.name,
      }),
    [sourceErrors, resolvedSkillTag, targetPart, twinCount, student.name]
  );

  const parsedResult = useMemo(
    () =>
      parseTwinQuestionsInput(pasteText, {
        targetSkillTag: resolvedSkillTag,
        defaultPart: targetPart,
        sourceErrors,
      }),
    [pasteText, resolvedSkillTag, targetPart, sourceErrors]
  );

  const handleGenerateWithAi = async () => {
    if (aiGenerating) return;
    setAiGenerating(true);
    try {
      const req = buildTwinQuestionAiRequestPayload({
        part: targetPart,
        skillTag: resolvedSkillTag,
        twinCount,
        studentName: student.name,
        sourceErrors,
      });
      const res = await aiCoachService.generateTwinQuestions(req);
      if (!res.data.questions || res.data.questions.length === 0) {
        onNotify(
          'AI chưa trả về câu hỏi hợp lệ — thầy/cô hãy thử bấm lại hoặc dùng Copy AI Prompt thủ công.',
          'info'
        );
        return;
      }
      setPasteText(formatAiTwinQuestionsAsPasteJson(res.data.questions));
      setAiGenMeta(res.meta);
      onNotify(
        `AI đã sinh xong ${res.data.questions.length} Câu hỏi Song sinh (${resolvedSkillTag})! Hãy rà soát ở Bước 2 rồi bấm Duyệt & Giao.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Không thể sinh câu hỏi bằng AI.',
        'error'
      );
    } finally {
      setAiGenerating(false);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setPromptCopied(true);
      onNotify(
        `Đã copy Prompt sinh ${twinCount} Câu hỏi Song sinh (${resolvedSkillTag})! Hãy dán vào Gemini/ChatGPT rồi dán kết quả xuống Bước 2.`,
        'success'
      );
      window.setTimeout(() => setPromptCopied(false), 3000);
    } catch {
      onNotify(
        'Trình duyệt chặn copy tự động — hãy mở xem trước Prompt và copy thủ công.',
        'info'
      );
      setShowPromptPreview(true);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        onNotify('Clipboard đang trống.', 'info');
        return;
      }
      setPasteText(clipText);
    } catch {
      onNotify(
        'Vui lòng bấm Ctrl/Cmd+V trực tiếp vào khung dán bên dưới.',
        'info'
      );
    }
  };

  const handleApproveAndAssign = async () => {
    if (parsedResult.valid.length === 0 || parsedResult.errors.length > 0) {
      return;
    }
    if (due && !(Date.parse(due) > Date.now())) {
      onNotify('Chọn hạn nộp trong tương lai.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = buildTwinVerificationAssignmentPayload({
        student,
        targetSkillTag: resolvedSkillTag,
        part: targetPart,
        track: track ?? sourceErrors.find((e) => e.track)?.track ?? null,
        questions: parsedResult.valid,
        customTitle,
        dueAt: due ? new Date(due).toISOString() : null,
      });
      const created = await onCreateAssignment(
        payload.assignment,
        payload.questions
      );
      const sourceIds = sourceErrors.map((e) => e.id);
      const qIds = sourceErrors
        .map((e) => e.question_id)
        .filter((x): x is string => Boolean(x));

      recordErrorInterventions(student.id, sourceIds, qIds, {
        kind: 'booster_drill',
        title: created.title,
        code: created.code,
        note: `Phiếu Kiểm chứng Tầng 3 · Câu hỏi Song sinh (${resolvedSkillTag})`,
        assignedAt: new Date().toISOString(),
      });

      setCreatedAssignment(created);
      onAssigned?.(created);
      onNotify(
        `Đã giao Phiếu Kiểm chứng "${created.code}" (${parsedResult.valid.length} câu Unseen gắn tag ${resolvedSkillTag}) cho ${student.name}!`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : 'Không thể giao Phiếu Kiểm chứng Câu hỏi Song sinh.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Trợ lý Câu hỏi Song sinh (Tầng 3 Transfer Mastery) · ${student.name}`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        {/* Skill Tag Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-indigo-50 via-violet-50 to-sky-50 border border-[var(--fc-study-selected-border)] p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--fc-study-primary)]">
              <Dna className="w-4 h-4 text-[var(--fc-study-primary)]" />
              <span>Nhãn kỹ năng mục tiêu: {skillTagLabel}</span>
            </div>
            <p className="text-xs text-fc-text leading-relaxed">
              Sinh <b>2–3 câu hỏi MỚI 100%</b> khác ngữ cảnh bề mặt nhưng giữ nguyên cấu trúc bẫy{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-[var(--fc-study-selected-border)] font-mono text-[11px] text-[var(--fc-ui-text)]">
                {resolvedSkillTag}
              </code>{' '}
              (đề xuất chế độ <code className="font-mono">mini_test · is_unseen = true</code>) để mở khóa chính thức trạng thái <b>Mastered</b> trên Server khi học sinh làm đúng vào ngày khác.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-white border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)]">
            Part {targetPart} · {sourceErrors.length} câu gốc tham chiếu
          </span>
        </div>

        {createdAssignment ? (
          <div className="rounded-2xl bg-[var(--fc-study-success-bg)] border-2 border-[var(--fc-study-success)]/35 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-[var(--fc-study-success-ink)]">
                  Đã duyệt &amp; Giao Phiếu Kiểm chứng Tầng 3 thành công!
                </h3>
                <p className="text-xs text-[var(--fc-study-success-ink)] leading-relaxed">
                  Mã đề: <b className="font-mono">{createdAssignment.code}</b> · Tiêu đề:{' '}
                  <b>{createdAssignment.title}</b> · Khóa riêng cho học viên{' '}
                  <b>{student.name}</b> (`mini_test` · Unseen). Hãy dặn học viên làm bài vào <b>ngày mai</b> (≥ 1 ngày khác biệt) để Server mở khóa trạng thái <b>Mastered</b> cho nhãn <code className="font-mono">{resolvedSkillTag}</code>.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      buildStudentExamLink(createdAssignment.code)
                    );
                    onNotify(
                      `Đã copy link làm bài ${createdAssignment.code}!`,
                      'success'
                    );
                  } catch {
                    onNotify('Không thể copy tự động.', 'info');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white text-xs font-bold"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy link gửi Học sinh làm ngày mai</span>
              </button>
              <a
                href={buildStudentExamLink(createdAssignment.code)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[var(--fc-study-success)]/35 hover:bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] text-xs font-bold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Mở phòng thi ({createdAssignment.code})</span>
              </a>
              <button
                type="button"
                onClick={onClose}
                className="ml-auto px-3.5 py-2 rounded-xl bg-fc-rail text-white text-xs font-bold hover:bg-fc-rail"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* BƯỚC 1: 1-Click Copy AI Prompt */}
            <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[var(--fc-study-primary)] text-white text-xs font-extrabold inline-flex items-center justify-center">
                    1
                  </span>
                  <h3 className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                    Sinh trực tiếp bằng AI Server (hoặc Copy Prompt dùng tay)
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-fc-muted">
                    Số câu song sinh:
                  </span>
                  {([2, 3] as const).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setTwinCount(cnt)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                        twinCount === cnt
                          ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                          : 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
                      }`}
                    >
                      {cnt} câu
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => void handleGenerateWithAi()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold shadow-xs transition-all bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] disabled:opacity-55 text-white"
                >
                  {aiGenerating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {aiGenerating
                      ? `Đang sinh ${twinCount} câu bằng AI...`
                      : `✨ Sinh ngay bằng AI (${twinCount} câu · ${skillTagShort})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-extrabold border transition-colors ${
                    promptCopied
                      ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                      : 'bg-white hover:bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)]'
                  }`}
                >
                  {promptCopied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {promptCopied
                      ? 'Đã copy Prompt!'
                      : 'Copy AI Prompt (dùng tay)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPromptPreview((v) => !v)}
                  className="px-3 py-2.5 rounded-xl bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-bold"
                >
                  {showPromptPreview ? 'Ẩn Prompt' : 'Xem Prompt'}
                </button>
              </div>

              {aiGenMeta ? (
                <div className="rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--fc-ui-text)]">
                  <span>
                    <b>✨ AI gợi ý — kiểm tra trước khi giao</b> ({aiGenMeta.provider}/{aiGenMeta.model} · lượt hôm nay {aiGenMeta.usage.today_used}/{aiGenMeta.usage.daily_limit})
                  </span>
                </div>
              ) : null}

              {showPromptPreview ? (
                <pre className="p-3 rounded-xl bg-fc-rail text-fc-on-primary text-[11px] font-mono whitespace-pre-wrap max-h-52 overflow-y-auto leading-relaxed">
                  {generatedPrompt}
                </pre>
              ) : null}
            </div>

            {/* BƯỚC 2: Dán & Duyệt Nhanh trong 5 giây */}
            <div className="rounded-2xl border border-[var(--fc-ui-divider)] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[var(--fc-study-success)] text-white text-xs font-extrabold inline-flex items-center justify-center">
                    2
                  </span>
                  <h3 className="text-sm font-extrabold text-[var(--fc-ui-text)]">
                    Dán kết quả từ AI &amp; Duyệt giao trong 5 giây
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-bold"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Dán từ Clipboard</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-fc-text mb-1">
                  Tên Phiếu Kiểm chứng Tầng 3
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
              </div>

              <label className="block text-xs font-bold text-fc-text">
                Hạn nộp câu mới (giờ địa phương, có thể bỏ trống)
                <input type="datetime-local" value={due} onChange={e => setDue(e.target.value)}
                  className="block mt-1 rounded-xl border p-2 text-sm"/>
              </label>
              <textarea
                rows={6}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={`Dán ${twinCount} câu hỏi AI vừa sinh vào đây (định dạng văn bản chuẩn hoặc JSON)...`}
                className="w-full px-3 py-2.5 text-xs sm:text-sm font-mono border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
              />

              {parsedResult.errors.length > 0 ? (
                <div className="rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 p-3 space-y-1 text-xs text-[var(--fc-study-error)]">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[var(--fc-study-error)] shrink-0" />
                    <span>Cần chỉnh lại nội dung vừa dán:</span>
                  </div>
                  {parsedResult.errors.map((err, i) => (
                    <div key={i}>• {err}</div>
                  ))}
                </div>
              ) : null}

              {parsedResult.warnings.length > 0 ? (
                <div className="rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 p-3 space-y-1 text-xs text-[var(--fc-study-pending)]">
                  {parsedResult.warnings.map((w, i) => (
                    <div key={i}>⚠ {w}</div>
                  ))}
                </div>
              ) : null}

              {parsedResult.valid.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="text-xs font-extrabold text-[var(--fc-study-success-ink)] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Xem trước {parsedResult.valid.length} Câu hỏi Song sinh (tự gắn tag{' '}
                      <code className="font-mono">{resolvedSkillTag}</code>):
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {parsedResult.valid.map((q, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-[var(--fc-ui-text)]">
                            Câu #{idx + 1} · Part {q.part}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-fc-selected text-[var(--fc-study-primary)] font-bold">
                              {resolvedSkillTag}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-extrabold">
                              Đáp án: ({q.correct_option})
                            </span>
                          </div>
                        </div>
                        <div className="font-semibold text-[var(--fc-ui-text)]">
                          {q.question_text}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-fc-text">
                          {(['A', 'B', 'C', 'D'] as const)
                            .filter((k) => Boolean(q.options?.[k]))
                            .map((k) => (
                              <div
                                key={k}
                                className={
                                  k === q.correct_option
                                    ? 'font-bold text-[var(--fc-study-success-ink)]'
                                    : ''
                                }
                              >
                                ({k}) {q.options[k]}
                              </div>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-fc-divider">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-bold"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={
                    submitting ||
                    parsedResult.valid.length === 0 ||
                    parsedResult.errors.length > 0
                  }
                  onClick={() => void handleApproveAndAssign()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-45 text-white text-xs sm:text-sm font-extrabold shadow-xs"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Đang lưu phiếu...'
                      : `Duyệt & Giao Phiếu Kiểm chứng (${parsedResult.valid.length} câu)`}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
