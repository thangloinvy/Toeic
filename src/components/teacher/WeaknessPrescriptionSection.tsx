import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import {
  DrillPresetConfig,
  ErrorBankRecord,
  QuestionRecord,
  StudentRecord,
  SubmissionAnswerRecord,
  SubmissionRecord,
  ToeicPart,
} from '../../types';
import {
  PartHealthLevel,
  buildZaloPracticePlanText,
  computePartHealthScores,
  computePartStatsFromWorkspace,
  rankStudentWeaknesses,
} from '../../utils/recommendationEngine';

interface WeaknessPrescriptionSectionProps {
  student: StudentRecord;
  submissions: SubmissionRecord[];
  submissionAnswers: SubmissionAnswerRecord[];
  questions: QuestionRecord[];
  errorItems: ErrorBankRecord[];
  onCreateDrillFromPreset: (preset: DrillPresetConfig) => void;
  onSelectPartToInspect?: (part: ToeicPart) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const HEALTH_STYLE: Record<
  PartHealthLevel,
  { badge: string; border: string; bar: string; label: string }
> = {
  critical: {
    badge: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35',
    border: 'border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)]/40',
    bar: 'bg-[var(--fc-study-error)]',
    label: 'Yếu nặng',
  },
  weak: {
    badge: 'bg-fc-pending-bg text-fc-pending border-fc-pending/30',
    border: 'border-fc-pending/30 bg-fc-pending-bg/40',
    bar: 'bg-fc-pending',
    label: 'Cần vá lỗi',
  },
  developing: {
    badge: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30',
    border: 'border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/30',
    bar: 'bg-[var(--fc-study-pending)]',
    label: 'Đang lên',
  },
  strong: {
    badge: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/35',
    border: 'border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/30',
    bar: 'bg-[var(--fc-study-success)]',
    label: 'Vững',
  },
  no_data: {
    badge: 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]',
    border: 'border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/40',
    bar: 'bg-fc-control',
    label: 'Chưa có bài',
  },
};

export const WeaknessPrescriptionSection: React.FC<
  WeaknessPrescriptionSectionProps
> = ({
  student,
  submissions,
  submissionAnswers,
  questions,
  errorItems,
  onCreateDrillFromPreset,
  onSelectPartToInspect,
  onNotify,
}) => {
  const partHealth = useMemo(() => {
    const stats = computePartStatsFromWorkspace(
      submissions,
      submissionAnswers,
      questions,
      student.id
    );
    return computePartHealthScores(stats, errorItems);
  }, [submissions, submissionAnswers, questions, student.id, errorItems]);

  const rankedWeaknesses = useMemo(
    () => rankStudentWeaknesses(errorItems, 5),
    [errorItems]
  );

  const handleCopyZaloPlan = () => {
    const text = buildZaloPracticePlanText(student.name, rankedWeaknesses);
    navigator.clipboard
      ?.writeText(text)
      .then(() => onNotify('Đã copy kế hoạch luyện tập tuần này để gửi qua Zalo!'))
      .catch(() => onNotify('Không thể copy tự động, vui lòng thử lại.', 'error'));
  };

  return (
    <div className="space-y-5">
      {/* 1. 7-Part Skill Health Matrix */}
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--fc-ui-text)] flex items-center gap-2">
              <Target className="w-4 h-4 text-[var(--fc-study-primary)]" />
              <span>Bản đồ Sức khỏe 7 Part (Part 1 → Part 7)</span>
            </h2>
            <p className="text-xs text-fc-muted mt-0.5">
              Tính theo % chính xác thực (câu khoanh đại chỉ tính 50%) kết hợp tốc độ làm bài. Bấm vào từng Part để xem lỗi chi tiết.
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyZaloPlan}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy kế hoạch luyện tập gửi Zalo</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {partHealth.map((ph) => {
            const st = HEALTH_STYLE[ph.level];
            return (
              <button
                key={ph.part}
                type="button"
                onClick={() => onSelectPartToInspect?.(ph.part)}
                className={`p-3 rounded-xl border text-left transition-all hover:shadow-xs space-y-2 ${st.border}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-[var(--fc-ui-text)]">
                    Part {ph.part}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${st.badge}`}
                  >
                    {st.label}
                  </span>
                </div>

                <div className="text-lg font-extrabold text-[var(--fc-ui-text)] tabular-nums">
                  {ph.level === 'no_data' ? '—' : `${ph.effectiveAccuracy}%`}
                </div>

                <div className="h-1.5 bg-white/80 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${st.bar}`}
                    style={{
                      width: `${ph.level === 'no_data' ? 0 : ph.healthScore}%`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-fc-muted tabular-nums">
                  <span>{ph.activeErrorCount} câu yếu</span>
                  {ph.part >= 5 && ph.avgTimeSeconds > 0 ? (
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      {ph.avgTimeSeconds}s
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Top 3-5 Priority Weakness Prescriptions */}
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--fc-ui-text)] flex items-center gap-2">
            <Flame className="w-4 h-4 text-[var(--fc-study-error)]" />
            <span>Chẩn đoán Điểm yếu &amp; Đề xuất Dạng bài cần vá ngay</span>
          </h2>
          <p className="text-xs text-fc-muted mt-0.5">
            Xếp hạng tự động theo số câu yếu tồn đọng, tần suất sai lặp lại, câu khoanh đại và tốc độ xử lý.
          </p>
        </div>

        {rankedWeaknesses.length === 0 ? (
          <div className="p-8 rounded-xl bg-[var(--fc-study-success-bg)]/50 border border-[var(--fc-study-success)]/25 text-center space-y-1.5">
            <CheckCircle2 className="w-7 h-7 text-[var(--fc-study-success)] mx-auto" />
            <div className="text-sm font-bold text-[var(--fc-study-success-ink)]">
              {submissions.length === 0
                ? 'Chưa có dữ liệu lỗi sai để chẩn đoán'
                : 'Không còn câu yếu tồn đọng!'}
            </div>
            <p className="text-xs text-[var(--fc-study-success-ink)]">
              {submissions.length === 0
                ? 'Sau khi học sinh nộp bài tập đầu tiên, hệ thống sẽ tự động gắn nhãn lỗi và đề xuất phác đồ luyện tập tại đây.'
                : 'Học sinh đang giữ phong độ tốt — bạn có thể giao bài nâng tốc độ hoặc tăng độ khó Part 7.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {rankedWeaknesses.map((w, idx) => (
              <div
                key={w.key}
                className="p-4 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/50 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                        idx === 0
                          ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                          : idx === 1
                            ? 'bg-fc-pending-bg text-fc-pending border-fc-pending/30'
                            : 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30'
                      }`}
                    >
                      Ưu tiên #{idx + 1}
                      {idx === 0 ? ' · Khẩn cấp' : ''} · Part {w.part}
                    </span>

                    <span className="text-xs font-semibold text-fc-muted tabular-nums">
                      {w.activeErrorCount} câu chưa khắc phục
                      {w.luckyGuessCount > 0
                        ? ` · ${w.luckyGuessCount} khoanh đại`
                        : ''}
                      {w.avgTimeSeconds > 0 ? ` · TB ${w.avgTimeSeconds}s/câu` : ''}
                    </span>
                  </div>

                  <div className="text-sm sm:text-base font-extrabold text-[var(--fc-ui-text)]">
                    {w.prescription.weaknessTitle}
                  </div>

                  <div className="space-y-1.5 text-xs text-fc-text bg-white p-3 rounded-xl border border-[var(--fc-ui-divider)]/80">
                    <p>
                      <b className="text-[var(--fc-study-primary)]">Dạng bài nên làm thêm:</b>{' '}
                      {w.prescription.recommendedDrillType}
                    </p>
                    <p>
                      <b className="text-[var(--fc-study-success-ink)]">Gợi ý dạy trên lớp:</b>{' '}
                      {w.prescription.teacherActionHint}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onCreateDrillFromPreset({
                        title: w.prescription.recommendedDrillTitle,
                        timeLimitMinutes: w.prescription.suggestedTimeMinutes,
                        errorBankIds: w.errorBankIds,
                        studentId: student.id,
                        primaryTag: w.tag,
                        preReadSeconds:
                          w.tag === 'p34_missed_opening' || w.tag === 'p34_weak_prereading'
                            ? 10
                            : null,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-bold shadow-2xs transition-colors"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      Tạo ngay bài Drill vá lỗi này ({w.errorBankIds.length} câu)
                    </span>
                  </button>

                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-fc-muted">
                    <Sparkles className="w-3 h-3 text-fc-primary" />
                    <span>Đề xuất {w.prescription.suggestedTimeMinutes} phút</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
