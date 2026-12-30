import React from 'react';
import { Sparkles } from 'lucide-react';
import { getTagLabel } from '../../../constants/errorTaxonomy';
import { AssignmentRecord, ErrorBankRecord, ErrorTag, ErrorTagId, QuestionRecord, StudentRecord, StudentTagMasteryRecord, ToeicPart } from '../../../types';
import type { DraftQuestionInput } from '../../../utils/bulkParser';

interface ErrorSkillListProps {
  individualSubView: "questions" | "skills" | "history";
  activeTagMasteries: StudentTagMasteryRecord[];
  activeStudent: StudentRecord;
  unseenQuestionsByTag: Map<ErrorTagId, QuestionRecord[]>;
  activeStudentErrors: ErrorBankRecord[];
  creatingTransferTag: string | null;
  onCreateAssignment: ((assignment: Omit<AssignmentRecord, "id" | "created_at">, questions: DraftQuestionInput[]) => Promise<AssignmentRecord>) | undefined;
  handleBuildUnseenSkillDrill: (tagId: ErrorTagId) => Promise<void>;
  setTwinTarget: React.Dispatch<React.SetStateAction<{ deadline?: number | undefined; part: ToeicPart; skillTag: string | null; items: ErrorBankRecord[]; } | null>>;
  openQuestionView: (filters?: { part?: "all" | ToeicPart | undefined; tag?: ErrorTag | null | undefined; }) => void;
}

export function ErrorSkillList({ individualSubView, activeTagMasteries, activeStudent, unseenQuestionsByTag, activeStudentErrors,
  creatingTransferTag, onCreateAssignment, handleBuildUnseenSkillDrill, setTwinTarget,
  openQuestionView }: ErrorSkillListProps) {
  return (
    <>
      {individualSubView === 'skills' ? (
        <div className="space-y-2">
          {activeTagMasteries.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--fc-ui-muted)]">
              Học sinh {activeStudent.name} chưa có kỹ năng nào được theo dõi.
            </p>
          ) : (
            <div className="divide-y divide-[var(--fc-ui-divider)] border-y border-[var(--fc-ui-divider)]">
              {activeTagMasteries.map((tm) => {
                const unseenCount = (unseenQuestionsByTag.get(tm.tag_id) ?? []).length;
                const oldErrCount = activeStudentErrors.filter(
                  (e) => e.primary_tag === tm.tag_id && e.status !== 'mastered'
                ).length;
                const statusLabel =
                  tm.status === 'mastered'
                    ? 'Đã thành thạo'
                    : tm.status === 'in_transfer'
                      ? 'Đang tiến bộ'
                      : 'Cần ôn tập';
                const statusCls =
                  tm.status === 'mastered'
                    ? 'text-[var(--fc-study-success-ink)]'
                    : tm.status === 'in_transfer'
                      ? 'text-[var(--fc-study-primary)]'
                      : 'text-[var(--fc-study-pending)]';
                return (
                  <div
                    key={tm.tag_id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-semibold text-[var(--fc-ui-text)]">
                          {getTagLabel(tm.tag_id)}
                        </h4>
                        <span className={`text-xs font-semibold ${statusCls}`}>
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                        Cần ôn: {oldErrCount} · Đúng câu mới: {tm.unseen_correct_count} · Gần nhất: {Math.round(tm.recent_unseen_accuracy)}%
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold shrink-0">
                      <button
                        type="button"
                        disabled={
                          creatingTransferTag !== null ||
                          unseenCount === 0 ||
                          !onCreateAssignment
                        }
                        title={
                          unseenCount === 0
                            ? 'Chưa có câu hỏi mới chưa từng làm cho kỹ năng này.'
                            : !onCreateAssignment
                              ? 'Chức năng tạo bài luyện chưa được kết nối ở màn hình này.'
                              : undefined
                        }
                        onClick={() => void handleBuildUnseenSkillDrill(tm.tag_id)}
                        className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
                        <span>
                          {creatingTransferTag === tm.tag_id
                            ? 'Đang tạo...'
                            : unseenCount === 0
                              ? 'Không còn câu mới (0)'
                              : `Tạo bài luyện mới (${Math.min(10, unseenCount)})`}
                        </span>
                      </button>
                      {onCreateAssignment && (
                        <button
                          type="button"
                          onClick={() => {
                            const matchingErrors = activeStudentErrors.filter(
                              (e) =>
                                e.primary_tag === tm.tag_id ||
                                (e.error_tags ?? []).includes(tm.tag_id)
                            );
                            const fallbackPart: ToeicPart =
                              matchingErrors[0]?.part ??
                              (tm.tag_id.startsWith('p1_')
                                ? 1
                                : tm.tag_id.startsWith('p2_')
                                  ? 2
                                  : tm.tag_id.startsWith('p34_')
                                    ? 3
                                    : tm.tag_id.startsWith('p7_')
                                      ? 7
                                      : 5);
                            setTwinTarget({
                              part: fallbackPart,
                              skillTag: tm.tag_id,
                              items:
                                matchingErrors.length > 0
                                  ? matchingErrors
                                  : activeStudentErrors.slice(0, 2),
                            });
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2.5 text-[var(--fc-study-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                        >
                          <span>Tạo câu tương tự</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openQuestionView({ tag: tm.tag_id })}
                        className="inline-flex min-h-[44px] items-center px-2 text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                      >
                        Xem câu
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
