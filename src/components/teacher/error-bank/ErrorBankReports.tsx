import React from 'react';
import { AssignmentRecord, ClassMemberRecord, ClassRecord, ErrorBankRecord, ErrorRedoTaskRecord, ErrorStatus, ListeningRedoWithSubmission, QuestionRecord, ReadingBookRecord, ReadingSectionRecord, ReadingSubmissionRecord, StudentRecord, StudentTagAttemptRecord, SubmissionAnswerRecord, SubmissionRecord, ToeicPart, VocabCardRecord } from '../../../types';
import { Suspense } from 'react';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { ModalLoadingSkeleton } from '../../ui/Skeleton';
import { type ClassHotspotGroup, type ErrorBankMode } from './errorBankTabTypes';

const ErrorBankReportModal = lazyWithRetry(
  () => import('../ErrorBankReportModal').then((m) => ({ default: m.ErrorBankReportModal })),
  'ErrorBankReportModal',
);
const StudentDiagnosticReportModal = lazyWithRetry(
  () =>
    import('../StudentDiagnosticReportModal').then((m) => ({
      default: m.StudentDiagnosticReportModal,
    })),
  'StudentDiagnosticReportModal',
);

interface ErrorBankReportsProps {
  reportModalOpen: boolean;
  setReportModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  viewMode: ErrorBankMode;
  selectedIdList: string[];
  activeStudentErrors: ErrorBankRecord[];
  filtered: ErrorBankRecord[];
  classHotspots: ClassHotspotGroup[];
  questions: QuestionRecord[];
  scriptOverrides: Record<string, string>;
  activeStudent: StudentRecord | null;
  scopedStudents: StudentRecord[];
  selectedClassId: string;
  classes: ClassRecord[];
  partFilter: "all" | ToeicPart;
  statusFilter: ErrorStatus | "all" | "untagged";
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  diagnosticReportOpen: boolean;
  studentTagAttempts: StudentTagAttemptRecord[];
  setDiagnosticReportOpen: React.Dispatch<React.SetStateAction<boolean>>;
  students: StudentRecord[];
  errorBank: ErrorBankRecord[];
  assignments: AssignmentRecord[];
  submissions: SubmissionRecord[];
  submissionAnswers: SubmissionAnswerRecord[];
  listeningRedos: ListeningRedoWithSubmission[];
  effectiveErrorRedos: ErrorRedoTaskRecord[];
  readingBooks: ReadingBookRecord[] | undefined;
  readingSections: ReadingSectionRecord[] | undefined;
  readingSubmissions: ReadingSubmissionRecord[] | undefined;
  vocabCards: VocabCardRecord[];
  classMembers: ClassMemberRecord[];
}

export function ErrorBankReports({ reportModalOpen, setReportModalOpen, viewMode, selectedIdList, activeStudentErrors, filtered,
  classHotspots, questions, scriptOverrides, activeStudent, scopedStudents, selectedClassId, classes,
  partFilter, statusFilter, onNotify, diagnosticReportOpen, studentTagAttempts,
  setDiagnosticReportOpen, students, errorBank, assignments, submissions, submissionAnswers,
  listeningRedos, effectiveErrorRedos, readingBooks, readingSections, readingSubmissions, vocabCards,
  classMembers }: ErrorBankReportsProps) {
  return (
    <>
      {/* Full-Text Error Bank Report Export Modal (Markdown / Zalo / Print A4 / CSV) */}
      {reportModalOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Báo cáo Kho Câu Yếu..." />}>
          <ErrorBankReportModal
            open={reportModalOpen}
            onClose={() => setReportModalOpen(false)}
            items={
              viewMode === 'individual'
                ? selectedIdList.length > 0
                  ? activeStudentErrors.filter((e) => selectedIdList.includes(e.id))
                  : filtered
                : classHotspots.map((h) => h.items[0]).filter(Boolean)
            }
            workspaceQuestions={questions}
            scriptOverrides={scriptOverrides}
            meta={{
              title:
                viewMode === 'individual' && activeStudent
                  ? `Báo cáo Câu yếu · ${activeStudent.name}`
                  : 'Báo cáo Điểm nóng Câu sai theo Lớp',
              studentName:
                viewMode === 'individual'
                  ? activeStudent?.name
                  : `Tổng hợp Lớp (${scopedStudents.length} học viên)`,
              classLabel:
                selectedClassId !== 'all'
                  ? classes.find((c) => c.id === selectedClassId)?.name
                  : undefined,
              filterSummary: [
                partFilter !== 'all' ? `Part ${partFilter}` : 'Tất cả các Part',
                statusFilter !== 'all' ? `Trạng thái: ${statusFilter}` : null,
                selectedIdList.length > 0
                  ? `Chọn thủ công ${selectedIdList.length} câu`
                  : null,
              ]
                .filter(Boolean)
                .join(' • '),
              generatedAtLabel: new Date().toLocaleDateString('vi-VN'),
            }}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

      {diagnosticReportOpen ? (
        <Suspense fallback={<ModalLoadingSkeleton label="Đang mở Báo cáo Chẩn đoán 5 Lớp..." />}>
          <StudentDiagnosticReportModal
            studentTagAttempts={studentTagAttempts}
            open={diagnosticReportOpen}
            onClose={() => setDiagnosticReportOpen(false)}
            student={activeStudent}
            allStudents={students}
            errorBank={errorBank}
            assignments={assignments}
            questions={questions}
            submissions={submissions}
            submissionAnswers={submissionAnswers}
            listeningRedos={listeningRedos}
            errorRedos={effectiveErrorRedos}
            readingBooks={readingBooks}
            readingSections={readingSections}
            readingSubmissions={readingSubmissions}
            vocabCards={vocabCards}
            classes={classes}
            classMembers={classMembers}
            selectedErrorIds={selectedIdList.length > 0 ? selectedIdList : undefined}
            onNotify={onNotify}
          />
        </Suspense>
      ) : null}

    </>
  );
}
