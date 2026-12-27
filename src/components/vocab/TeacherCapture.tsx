import { createContext, lazy, Suspense, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import type { WorkspaceSnapshot } from '../../types';
import type { QuickAddVocabDraft } from './QuickAddVocabModal';

const QuickAdd = lazy(() => import('./QuickAddVocabModal').then(m => ({ default: m.QuickAddVocabModal })));

type CaptureActions = {
  requestCard: (draft: QuickAddVocabDraft, studentId?: string) => void;
  notify: (message: string) => void;
};
const TeacherCaptureContext = createContext<CaptureActions | null>(null);
export const useTeacherCapture = () => useContext(TeacherCaptureContext);

export function TeacherCapture({ workspace, onSave, notify, children }: {
  workspace: WorkspaceSnapshot;
  onSave: ComponentProps<typeof QuickAdd>['onSave'];
  notify: CaptureActions['notify'];
  children: ReactNode;
}) {
  const [request, setRequest] = useState<{ draft: QuickAddVocabDraft; studentId?: string }>();
  return <TeacherCaptureContext.Provider value={{ requestCard: (draft, studentId) => setRequest({ draft, studentId }), notify }}>
    {children}
    {request && <Suspense fallback={<p role="status">Đang mở thẻ SRS…</p>}>
      <QuickAdd open draft={request.draft} students={workspace.students} defaultStudentId={request.studentId}
        existingVocabCards={workspace.vocabCards} vocabLibrary={workspace.vocabLibrary}
        onSave={onSave} onClose={() => setRequest(undefined)} />
    </Suspense>}
  </TeacherCaptureContext.Provider>;
}
