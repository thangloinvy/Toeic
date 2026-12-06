import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  Flag,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  ErrorBankRecord,
  ErrorTag,
  ScoreCheckpointRecord,
  TRACK_META,
  VocabCardRecord,
  WorkspaceSnapshot,
} from '../../types';
import { formatScaledScoreLabel } from '../../utils/examScoringEngine';
import { AnalyzedAnswerRow, formatDurationVi } from '../../utils/reporting';
import { formatDateVi } from '../../utils/srs';
import { ConfirmModal } from '../ui/ConfirmModal';
import { SubmissionReportView } from './SubmissionReportView';

interface SubmissionsInboxTabProps {
  workspace: WorkspaceSnapshot;
  onRefresh: () => void;
  onMarkReviewed: (submissionId: string) => Promise<void>;
  onDeleteSubmission?: (submissionId: string) => Promise<void>;
  onUpdateErrorItem: (id: string, patch: Partial<ErrorBankRecord>) => Promise<void>;
  onCreateErrorItemFromRow: (
    studentId: string,
    row: AnalyzedAnswerRow,
    tag?: ErrorTag
  ) => Promise<void>;
  onSaveVocabCard?: (
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SubmissionsInboxTab: React.FC<SubmissionsInboxTabProps> = ({
  workspace,
  onRefresh,
  onMarkReviewed,
  onDeleteSubmission,
  onUpdateErrorItem,
  onCreateErrorItemFromRow,
  onSaveVocabCard,
  onNotify,
}) => {
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);
  const [deleteSubTarget, setDeleteSubTarget] = useState<string | null>(null);

  const sortedSubmissions = useMemo(
    () =>
      [...workspace.submissions].sort((a, b) =>
        b.submitted_at.localeCompare(a.submitted_at)
      ),
    [workspace.submissions]
  );

  const selectedSub = sortedSubmissions.find((s) => s.id === selectedSubmissionId) ?? null;

  const handleOpenSubmission = (subId: string, status: string) => {
    setSelectedSubmissionId(subId);
    if (status === 'submitted') {
      void onMarkReviewed(subId);
    }
  };

  if (selectedSub) {
    const assignment = workspace.assignments.find(
      (a) => a.id === selectedSub.assignment_id
    );
    const student = workspace.students.find((s) => s.id === selectedSub.student_id);
    const questions = workspace.questions.filter(
      (q) => q.assignment_id === selectedSub.assignment_id
    );
    const answers = workspace.submissionAnswers.filter(
      (sa) => sa.submission_id === selectedSub.id
    );

    if (assignment && student) {
      const studentClassNames = (workspace.classMembers ?? [])
        .filter((m) => m.student_id === student.id)
        .map(
          (m) =>
            (workspace.classes ?? []).find((c) => c.id === m.class_id)?.name ?? ''
        )
        .filter(Boolean);
      const studentAllSubmissions = workspace.submissions.filter(
        (s) => s.student_id === student.id
      );

      return (
        <SubmissionReportView
          submission={selectedSub}
          assignment={assignment}
          student={student}
          studentClassNames={studentClassNames}
          studentAllSubmissions={studentAllSubmissions}
          isReviewed={selectedSub.status === 'reviewed'}
          onMarkReviewed={() => onMarkReviewed(selectedSub.id)}
          questions={questions}
          workspaceQuestions={workspace.questions}
          answers={answers}
          errorBank={workspace.errorBank}
          students={workspace.students}
          vocabCards={workspace.vocabCards}
          checkpoints={workspace.checkpoints as ScoreCheckpointRecord[]}
          onBack={() => setSelectedSubmissionId(null)}
          onUpdateErrorItem={onUpdateErrorItem}
          onCreateErrorItemFromRow={(row, tag) =>
            onCreateErrorItemFromRow(student.id, row, tag)
          }
          onSaveVocabCard={onSaveVocabCard}
          onNotify={onNotify}
        />
      );
    }
  }

  const unreadCount = sortedSubmissions.filter((s) => s.status === 'submitted').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Hộp thư Bài đã nộp & Báo cáo Chẩn đoán
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {unreadCount > 0
              ? `Có ${unreadCount} bài nộp mới chưa xem — bấm vào để mở Báo cáo chẩn đoán 1 trang.`
              : 'Tất cả bài nộp của học sinh được đồng bộ tự động ngay khi bấm Nộp bài.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
          <span>Đồng bộ bài mới</span>
        </button>
      </div>

      {sortedSubmissions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <FileCheck2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-700">Chưa có bài nộp nào từ học sinh.</p>
          <p className="text-xs text-slate-500">
            Vào mục "Giao bài & Link" để copy link gửi cho học sinh làm thử.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedSubmissions.map((sub) => {
            const assign = workspace.assignments.find((a) => a.id === sub.assignment_id);
            const stu = workspace.students.find((s) => s.id === sub.student_id);
            const subAnswers = workspace.submissionAnswers.filter(
              (sa) => sa.submission_id === sub.id
            );
            const luckyCount = subAnswers.filter(
              (sa) => sa.is_correct && sa.is_lucky_guess
            ).length;
            const wrongCount = subAnswers.filter((sa) => !sa.is_correct).length;
            const isNew = sub.status === 'submitted';
            const pct =
              sub.score_total > 0
                ? Math.round((sub.score_correct / sub.score_total) * 100)
                : 0;

            return (
              <div
                key={sub.id}
                onClick={() => handleOpenSubmission(sub.id, sub.status)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    handleOpenSubmission(sub.id, sub.status);
                  }
                }}
                className={`bg-white border rounded-xl p-4 hover:border-blue-400 transition-all flex flex-wrap items-center justify-between gap-4 ${
                  isNew ? 'border-emerald-300 ring-1 ring-emerald-200/70' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-1.5 shrink-0">
                    {isNew ? (
                      <span
                        className="block w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100"
                        title="Bài mới chưa xem"
                      />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {isNew ? (
                        <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded-full">
                          Mới nộp
                        </span>
                      ) : null}
                      {assign?.track && assign.track !== 'toeic' ? (
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${
                            TRACK_META[assign.track]?.badgeClass ?? ''
                          }`}
                        >
                          {TRACK_META[assign.track]?.shortLabel}
                        </span>
                      ) : null}
                      {assign ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-blue-50 text-blue-700 rounded-full">
                          {ASSIGNMENT_TYPE_LABELS[assign.type]}
                        </span>
                      ) : null}
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {assign?.title ?? 'Bài tập TOEIC'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                      <span>
                        Học sinh: <b className="text-slate-700">{stu?.name ?? 'Học sinh'}</b>
                      </span>
                      <span>•</span>
                      <span>Nộp ngày {formatDateVi(sub.submitted_at)}</span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {formatDurationVi(sub.total_seconds)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {luckyCount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      <Flag className="w-3 h-3" /> {luckyCount} khoanh đại
                    </span>
                  ) : null}
                  {sub.tab_switch_count > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                      <AlertTriangle className="w-3 h-3" /> {sub.tab_switch_count}x chuyển tab
                    </span>
                  ) : null}

                  <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-right tabular-nums">
                    {(() => {
                      const scaledLbl = formatScaledScoreLabel({
                        track: assign?.track,
                        score_scale_type: sub.score_scale_type,
                        scaled_score: sub.scaled_score,
                        score_correct: sub.score_correct,
                        score_total: sub.score_total,
                      });
                      return scaledLbl ? (
                        <span className="px-2 py-0.5 mr-2 rounded-md bg-indigo-600 text-white text-xs font-extrabold">
                          {scaledLbl}
                        </span>
                      ) : null;
                    })()}
                    <span className="text-sm font-bold text-slate-900">
                      {sub.score_correct}/{sub.score_total}
                    </span>
                    <span className="text-xs text-slate-500 ml-1">({pct}%)</span>
                    {wrongCount > 0 ? (
                      <span className="text-[11px] text-rose-600 ml-2 font-medium">
                        {wrongCount} sai
                      </span>
                    ) : null}
                  </div>

                  <span className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg">
                    Xem báo cáo →
                  </span>

                  {onDeleteSubmission ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteSubTarget(sub.id);
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      title="Xóa riêng lượt nộp này"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteSubTarget)}
        title="Xóa lượt nộp bài này?"
        message="Thao tác này chỉ xóa riêng lượt làm thử/nháp này và các đáp án của nó, không ảnh hưởng các bài nộp khác."
        confirmLabel="Xóa lượt nộp"
        onConfirm={() => {
          if (deleteSubTarget && onDeleteSubmission) {
            void onDeleteSubmission(deleteSubTarget);
          }
          setDeleteSubTarget(null);
        }}
        onCancel={() => setDeleteSubTarget(null)}
      />
    </div>
  );
};
