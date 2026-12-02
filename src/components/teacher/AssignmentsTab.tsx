import React, { useState } from 'react';
import {
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  AssignmentRecord,
  ErrorBankRecord,
  StudentRecord,
  WorkspaceSnapshot,
} from '../../types';
import { DraftQuestionInput, EditableQuestionDraft } from '../../utils/bulkParser';
import { buildStudentExamLink } from '../../utils/routing';
import { formatDateVi } from '../../utils/srs';
import { ConfirmModal } from '../ui/ConfirmModal';
import { AssignmentBuilderModal } from './AssignmentBuilderModal';

interface AssignmentsTabProps {
  workspace: WorkspaceSnapshot;
  preselectedErrorIds?: string[];
  builderOpenExternal?: boolean;
  onCloseBuilderExternal?: () => void;
  onCreateAssignment: (
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ) => Promise<AssignmentRecord>;
  onUpdateAssignment: (
    assignmentId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: EditableQuestionDraft[]
  ) => Promise<AssignmentRecord>;
  onDeleteAssignment: (id: string) => Promise<void>;
  onOpenStudentLink: (code: string) => void;
  onNotify: (msg: string) => void;
}

export const AssignmentsTab: React.FC<AssignmentsTabProps> = ({
  workspace,
  preselectedErrorIds,
  builderOpenExternal,
  onCloseBuilderExternal,
  onCreateAssignment,
  onUpdateAssignment,
  onDeleteAssignment,
  onOpenStudentLink,
  onNotify,
}) => {
  const [localBuilderOpen, setLocalBuilderOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    assignment: AssignmentRecord;
    viewMode: 'edit' | 'preview';
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssignmentRecord | null>(null);
  const [justCreated, setJustCreated] = useState<{
    assignment: AssignmentRecord;
    student?: StudentRecord;
  } | null>(null);

  const isBuilderOpen =
    Boolean(builderOpenExternal) || localBuilderOpen || Boolean(editingTarget);
  const closeBuilder = () => {
    setLocalBuilderOpen(false);
    setEditingTarget(null);
    onCloseBuilderExternal?.();
  };

  const handleCopyZaloInvite = (assign: AssignmentRecord, student?: StudentRecord) => {
    const link = buildStudentExamLink(assign.code);
    const msg = [
      `Chào ${student?.name ?? 'em'}, thầy/cô gửi bài luyện tập TOEIC mới:`,
      `• Bài: ${assign.title}`,
      `• Thời gian: ${assign.time_limit_minutes} phút`,
      `• Link làm bài: ${link}`,
      student ? `• Mã PIN vào bài: ${student.pin_code}` : null,
      `Làm xong bấm Nộp bài để hệ thống gửi kết quả tự động nhé!`,
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard
      ?.writeText(msg)
      .then(() => onNotify('Đã copy Link + Mã PIN gửi Zalo!'))
      .catch(() => onNotify(`Link bài tập: ${link}`));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Giao bài tập & Link gửi Học sinh
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tạo bài Micro-Homework hoặc Weakness Drill, copy link & mã PIN 4 số gửi học sinh làm online
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingTarget(null);
            setLocalBuilderOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          <Plus className="w-4 h-4" />
          <span>Tạo bài tập mới</span>
        </button>
      </div>

      {/* Newly Created Link Banner */}
      {justCreated ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
              Đã tạo link gửi học sinh thành công
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {justCreated.assignment.title} • Link:{' '}
              <code className="font-mono text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                /exam/{justCreated.assignment.code}
              </code>
              {justCreated.student ? (
                <span className="ml-2 text-xs font-semibold text-slate-700">
                  (PIN: <b>{justCreated.student.pin_code}</b>)
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopyZaloInvite(justCreated.assignment, justCreated.student)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Link + PIN gửi Zalo</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenStudentLink(justCreated.assignment.code)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Mở thử</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Assignment Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {workspace.assignments.map((assign) => {
          const qCount = workspace.questions.filter(
            (q) => q.assignment_id === assign.id
          ).length;
          const subCount = workspace.submissions.filter(
            (s) => s.assignment_id === assign.id
          ).length;
          const stu = assign.student_id
            ? workspace.students.find((s) => s.id === assign.student_id)
            : undefined;
          const examUrl = buildStudentExamLink(assign.code);

          return (
            <div
              key={assign.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-full">
                      {ASSIGNMENT_TYPE_LABELS[assign.type]}
                    </span>
                    <span className="px-2 py-0.5 text-xs font-mono font-bold bg-slate-100 text-slate-700 rounded">
                      {assign.code}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTarget({ assignment: assign, viewMode: 'preview' })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                      title="Xem trước đề thi"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Xem</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTarget({ assignment: assign, viewMode: 'edit' })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                      title="Chỉnh sửa bài tập & câu hỏi"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Sửa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(assign)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                      title="Xóa bài tập"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="text-base font-bold text-slate-900">{assign.title}</h3>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                  <span>
                    Số câu: <b>{qCount} câu</b>
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <b>{assign.time_limit_minutes} phút</b>
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    {assign.show_result_immediately ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Hiện đáp án ngay</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                        <span>Ẩn đáp án sau nộp</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-1">
                  <span>
                    Giao cho: <b className="text-slate-800">{stu?.name ?? 'Tất cả'}</b>
                  </span>
                  {stu ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                      <KeyRound className="w-3 h-3" /> PIN: {stu.pin_code}
                    </span>
                  ) : null}
                  <span>•</span>
                  <span>
                    Đã nộp: <b>{subCount}</b> lượt • {formatDateVi(assign.created_at)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate font-mono">{examUrl}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyZaloInvite(assign, stu)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link + PIN gửi Zalo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStudentLink(assign.code)}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Mở cổng HS</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <AssignmentBuilderModal
        open={isBuilderOpen}
        onClose={closeBuilder}
        students={workspace.students}
        errorBank={workspace.errorBank as ErrorBankRecord[]}
        preselectedErrorIds={editingTarget ? undefined : preselectedErrorIds}
        editingAssignment={editingTarget?.assignment ?? null}
        initialQuestions={
          editingTarget
            ? workspace.questions.filter(
                (q) => q.assignment_id === editingTarget.assignment.id
              )
            : undefined
        }
        initialViewMode={editingTarget?.viewMode ?? 'edit'}
        onCreate={async (assign, qs) => {
          const created = await onCreateAssignment(assign, qs);
          const stu = workspace.students.find((s) => s.id === created.student_id);
          setJustCreated({ assignment: created, student: stu });
        }}
        onUpdate={async (assignmentId, assign, qs) => {
          const updated = await onUpdateAssignment(assignmentId, assign, qs);
          const stu = workspace.students.find((s) => s.id === updated.student_id);
          if (justCreated?.assignment.id === assignmentId) {
            setJustCreated({ assignment: updated, student: stu });
          }
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Xóa bài tập?"
        message={
          deleteTarget
            ? `Xóa "${deleteTarget.title}" sẽ xóa luôn link làm bài và các lượt nộp gắn với bài này.`
            : ''
        }
        confirmLabel="Xóa bài tập"
        onConfirm={() => {
          if (deleteTarget) void onDeleteAssignment(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
