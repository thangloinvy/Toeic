import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import {
  AnswerOption,
  getChoicesForPart,
  QuestionRecord,
  SubmissionAnswerRecord,
} from '../../types';
import {
  getMaxConsecutiveOptionRun,
  getOptionRatio,
  matchAnswerKeysToQuestions,
  parseAnswerKeyString,
} from '../../utils/answerKeyMatcher';
import { detectSuspiciousKeyConflict } from '../../utils/listeningErrorAnalyzer';
import {
  extractExplicitAnswerKeyFromScript,
  isPlaceholderListeningQuestionText,
  isPlaceholderOptionText,
  parsePart2Script,
  splitPipeTeacherNote,
} from '../../utils/listeningScriptParser';
import { Modal } from '../ui/Modal';

export interface QuickKeyChangeEntry {
  questionId: string;
  newCorrectOption: AnswerOption;
  syncSameCode?: boolean;
}

interface QuickAnswerKeyAuditModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  questions: QuestionRecord[];
  answers?: SubmissionAnswerRecord[];
  onApplyChanges: (changes: QuickKeyChangeEntry[]) => Promise<void>;
}

export const QuickAnswerKeyAuditModal: React.FC<QuickAnswerKeyAuditModalProps> = ({
  open,
  onClose,
  title,
  questions,
  answers = [],
  onApplyChanges,
}) => {
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  const [pasteInput, setPasteInput] = useState('');
  const [pasteMsg, setPasteMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedQuestions = useMemo(
    () => questions.toSorted((a, b) => a.order_index - b.order_index),
    [questions]
  );

  const answerByQId = useMemo(() => {
    const map = new Map<string, SubmissionAnswerRecord>();
    for (const a of answers) {
      map.set(a.question_id, a);
    }
    return map;
  }, [answers]);

  useEffect(() => {
    if (!open) return;
    const init: Record<string, string> = {};
    for (const q of sortedQuestions) {
      init[q.id] = String(q.correct_option ?? '').trim().toUpperCase();
    }
    setDraftKeys(init);
    setPasteInput('');
    setPasteMsg(null);
    setErrorMsg(null);
  }, [open, sortedQuestions]);

  const effectiveDraftQuestions = useMemo(
    () =>
      sortedQuestions.map((q) => ({
        ...q,
        correct_option: draftKeys[q.id] ?? q.correct_option,
      })),
    [sortedQuestions, draftKeys]
  );

  const aRatioStats = useMemo(
    () => getOptionRatio(effectiveDraftQuestions, 'A'),
    [effectiveDraftQuestions]
  );
  const consecutiveARun = useMemo(
    () => getMaxConsecutiveOptionRun(effectiveDraftQuestions, 'A'),
    [effectiveDraftQuestions]
  );

  const rowConflicts = useMemo(() => {
    const map = new Map<
      string,
      { suggested: AnswerOption; reason: string; scriptKey: AnswerOption | null }
    >();
    for (const q of sortedQuestions) {
      const curKey = (draftKeys[q.id] ?? q.correct_option ?? '').trim().toUpperCase();
      const rawScript = (q.audio_script ?? '').trim();
      const explicitKey = rawScript ? extractExplicitAnswerKeyFromScript(rawScript) : null;
      if (explicitKey && explicitKey !== curKey && !(q.part === 2 && explicitKey === 'D')) {
        map.set(q.id, {
          suggested: explicitKey,
          reason: `Audio Script ghi đáp án là (${explicitKey}) nhưng đề đang lưu (${curKey || '?'})`,
          scriptKey: explicitKey,
        });
        continue;
      }

      if (q.part === 2) {
        const parsed = parsePart2Script(rawScript);
        const prompt =
          parsed.promptText ||
          (!isPlaceholderListeningQuestionText(q.question_text)
            ? splitPipeTeacherNote(q.question_text).englishText
            : '');
        const responses: Partial<Record<'A' | 'B' | 'C' | 'D', string>> = {
          A:
            parsed.responses.A ||
            (!isPlaceholderOptionText(q.options.A)
              ? splitPipeTeacherNote(String(q.options.A ?? '')).englishText
              : ''),
          B:
            parsed.responses.B ||
            (!isPlaceholderOptionText(q.options.B)
              ? splitPipeTeacherNote(String(q.options.B ?? '')).englishText
              : ''),
          C:
            parsed.responses.C ||
            (!isPlaceholderOptionText(q.options.C)
              ? splitPipeTeacherNote(String(q.options.C ?? '')).englishText
              : ''),
        };
        const ans = answerByQId.get(q.id);
        const conflict = detectSuspiciousKeyConflict({
          part: 2,
          promptText: prompt,
          promptType: parsed.promptType,
          responses,
          currentKey: curKey,
          selectedOption: ans?.selected_option ?? null,
        });
        if (conflict) {
          map.set(q.id, {
            suggested: conflict.suggestedOption,
            reason: conflict.reason_vi,
            scriptKey: null,
          });
        }
      }
    }
    return map;
  }, [sortedQuestions, draftKeys, answerByQId]);

  const isSuspiciousDefaultA =
    (aRatioStats.total >= 3 && aRatioStats.ratio >= 0.6) || consecutiveARun >= 4;

  const changedEntries = useMemo<QuickKeyChangeEntry[]>(() => {
    const out: QuickKeyChangeEntry[] = [];
    for (const q of sortedQuestions) {
      const orig = String(q.correct_option ?? '').trim().toUpperCase();
      const next = String(draftKeys[q.id] ?? orig).trim().toUpperCase();
      if (
        next &&
        next !== orig &&
        ['A', 'B', 'C', 'D'].includes(next) &&
        !(q.part === 2 && next === 'D')
      ) {
        out.push({
          questionId: q.id,
          newCorrectOption: next as AnswerOption,
          syncSameCode: true,
        });
      }
    }
    return out;
  }, [sortedQuestions, draftKeys]);

  const handleApplyQuickPaste = () => {
    const parsed = parseAnswerKeyString(pasteInput);
    if (parsed.mode === 'empty') {
      setPasteMsg(
        'Chưa nhận diện được chuỗi đáp án hợp lệ (VD: "B C A B", "1B 2C", hoặc "7.B 22.C").'
      );
      return;
    }
    const matched = matchAnswerKeysToQuestions(sortedQuestions, parsed);
    if (matched.matchedCount === 0) {
      setPasteMsg(
        'Không tìm thấy câu nào khớp số/mã câu trong đề (hãy kiểm tra lại số Q7, Q8...).'
      );
      return;
    }
    setDraftKeys((prev) => {
      const next = { ...prev };
      matched.matchedIndices.forEach((opt, idx) => {
        const q = sortedQuestions[idx];
        if (q) next[q.id] = opt;
      });
      return next;
    });
    setPasteMsg(
      `✓ Đã áp tạm ${matched.matchedCount}/${sortedQuestions.length} đáp án (${
        matched.mode === 'numbered' ? 'khớp chuẩn theo số/mã câu gốc' : 'theo thứ tự đề'
      }) — bấm "Lưu & Chấm lại toàn bộ bài nộp" để áp dụng.`
    );
  };

  const handleAutoFixAllConflicts = () => {
    if (rowConflicts.size === 0) return;
    setDraftKeys((prev) => {
      const next = { ...prev };
      rowConflicts.forEach((info, qId) => {
        next[qId] = info.suggested;
      });
      return next;
    });
    setPasteMsg(
      `✓ Đã chuyển tạm ${rowConflicts.size} câu nghi vấn lệch key sang phương án gợi ý.`
    );
  };

  const handleSubmit = async () => {
    if (changedEntries.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      await onApplyChanges(changedEntries);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Không thể lưu và chấm lại đáp án đề.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rà soát & Sửa nhanh Đáp án cả đề"
      subtitle={title}
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-fc-muted">
            {changedEntries.length > 0 ? (
              <b className="text-[var(--fc-study-primary)]">
                Đang có {changedEntries.length} câu thay đổi đáp án chuẩn
              </b>
            ) : (
              'Chạm vào nút A / B / C / D ở từng câu hoặc dán bảng đáp án phía trên'
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-fc-muted bg-white border border-[var(--fc-ui-divider)] rounded-xl hover:bg-[var(--fc-study-workspace)]"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={saving || changedEntries.length === 0}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-xl disabled:opacity-45 shadow-2xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Đang lưu & chấm lại...'
                  : `Lưu & Chấm lại toàn bộ bài nộp (${changedEntries.length})`}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3.5">
        {isSuspiciousDefaultA || rowConflicts.size > 0 ? (
          <div className="rounded-xl border-2 border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)] px-3.5 py-2.5 text-xs text-[var(--fc-study-pending)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {isSuspiciousDefaultA ? (
                  <div>
                    <b className="text-[var(--fc-study-pending)]">
                      ⚠ Nghi vấn kẹt đáp án mặc định A:
                    </b>{' '}
                    Đề hiện có <b>{aRatioStats.count}/{aRatioStats.total}</b> câu (
                    {Math.round(aRatioStats.ratio * 100)}%) mang đáp án <b>(A)</b>
                    {consecutiveARun >= 4 ? ` (chuỗi ${consecutiveARun} câu A liên tiếp)` : ''}.
                  </div>
                ) : null}
                {rowConflicts.size > 0 ? (
                  <div className="text-[var(--fc-study-error)] font-semibold">
                    Phát hiện <b>{rowConflicts.size}</b> câu có xung đột trực tiếp với Audio Script!
                  </div>
                ) : null}
              </div>
            </div>

            {rowConflicts.size > 0 ? (
              <button
                type="button"
                onClick={handleAutoFixAllConflicts}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--fc-study-error)] hover:opacity-90 shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Chuyển nhanh {rowConflicts.size} câu xung đột sang gợi ý</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Dán nhanh chuỗi đáp án chuẩn */}
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/90 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-fc-text">
            <ClipboardPaste className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
            <span>Dán nhanh chuỗi đáp án chuẩn (khớp tự động Q7, Q8... hoặc B C A B...)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={pasteInput}
              onChange={(e) => {
                setPasteInput(e.target.value);
                if (pasteMsg) setPasteMsg(null);
              }}
              placeholder="VD: 7.B 8.C 22.A | 2022-T1-Q7: B | 1B 2C 3A | hoặc B C A B..."
              className="flex-1 min-w-[240px] px-3 py-2 text-xs bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30"
            />
            <button
              type="button"
              disabled={!pasteInput.trim()}
              onClick={handleApplyQuickPaste}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-bold text-white bg-fc-rail hover:bg-fc-rail-hover disabled:opacity-45 rounded-lg"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Áp dụng vào bảng</span>
            </button>
          </div>
          {pasteMsg ? (
            <div className="text-[11px] font-semibold text-[var(--fc-study-primary)]">{pasteMsg}</div>
          ) : null}
        </div>

        {/* Danh sách toàn bộ các câu trong đề */}
        <div className="max-h-[380px] overflow-y-auto clean-scroll border border-[var(--fc-ui-divider)] rounded-xl divide-y divide-fc-divider">
          {sortedQuestions.map((q, idx) => {
            const origKey = String(q.correct_option ?? '').trim().toUpperCase();
            const curKey = String(draftKeys[q.id] ?? origKey).trim().toUpperCase();
            const isChanged = curKey !== origKey;
            const choices = getChoicesForPart(q.part);
            const ans = answerByQId.get(q.id);
            const studentPick = ans?.selected_option?.trim().toUpperCase() || null;
            const parsedP2 = q.part === 2 && q.audio_script ? parsePart2Script(q.audio_script) : null;
            const displayStem =
              parsedP2?.promptText ||
              (!isPlaceholderListeningQuestionText(q.question_text) ? q.question_text : '');
            const conflictInfo = rowConflicts.get(q.id);

            return (
              <div
                key={q.id}
                className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  conflictInfo
                    ? 'bg-[var(--fc-study-error-bg)]/70'
                    : isChanged
                      ? 'bg-[var(--fc-study-selected)]/60'
                      : 'bg-white'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-extrabold text-[var(--fc-ui-text)]">
                      Câu {idx + 1}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-fc-workspace text-fc-text font-semibold">
                      P{q.part}
                    </span>
                    <span className="font-semibold text-[var(--fc-study-primary)]">
                      {q.source_label}
                    </span>
                    {studentPick ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          studentPick === curKey
                            ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                            : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                        }`}
                      >
                        HS chọn ({studentPick})
                      </span>
                    ) : null}
                    {isChanged ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-fc-selected text-[var(--fc-study-primary)]">
                        {origKey || '?'} → {curKey}
                      </span>
                    ) : null}
                  </div>
                  {displayStem ? (
                    <div className="text-[11px] text-fc-muted line-clamp-1">
                      {displayStem}
                    </div>
                  ) : null}
                  {conflictInfo ? (
                    <div className="text-[11px] font-bold text-[var(--fc-study-error)]">
                      ⚠ {conflictInfo.reason}
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {choices.map((opt) => {
                    const active = curKey === opt;
                    const isSuggested = conflictInfo?.suggested === opt && !active;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setDraftKeys((prev) => ({ ...prev, [q.id]: opt }))
                        }
                        className={`w-8 h-8 rounded-lg text-xs font-extrabold border transition-all ${
                          active
                            ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)] shadow-2xs'
                            : isSuggested
                              ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-fc-error hover:bg-[var(--fc-study-error)] hover:text-white'
                              : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:border-fc-primary hover:text-[var(--fc-study-primary)]'
                        }`}
                        title={
                          isSuggested
                            ? `Gợi ý sửa sang (${opt})`
                            : `Đặt (${opt}) làm đáp án đúng`
                        }
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {errorMsg ? (
          <div className="rounded-xl border border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)] px-3 py-2 text-xs text-[var(--fc-study-error)] font-semibold">
            {errorMsg}
          </div>
        ) : null}
      </div>
    </Modal>
  );
};
