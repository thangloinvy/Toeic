import { useMemo, useState } from 'react';
import { matchesProgressTrack, studentWork } from '../../../utils/classProgressMatrix';
import { useClassProgress, type ProgressSource, type OpenStudentProgress } from '../inbox/useClassProgress';

type Props = {
  source: ProgressSource;
  studentId: string;
  selectedClassId: string;
  onOpen: OpenStudentProgress;
};

export function StudentProgressShortcut({source, studentId, selectedClassId, onOpen}: Props) {
  const [choice, setChoice] = useState('');
  const {workspace, selectedTrack} = source;
  const groups = useMemo(() => {
    const membership = new Set(workspace.classMembers?.filter(row => row.student_id === studentId).map(row => row.class_id));
    return workspace.classes?.filter(group => !group.is_archived && membership.has(group.id)
      && matchesProgressTrack(group, selectedTrack) && (selectedClassId === 'all' || group.id === selectedClassId)) ?? [];
  }, [workspace.classes, workspace.classMembers, selectedClassId, selectedTrack, studentId]);
  const group = groups.find(g => g.id === choice) ?? groups[0] ?? null;
  const {matrixBusy, allMatrixColumns} = useClassProgress(source, group, true, Boolean(group));
  const {remaining, pending} = useMemo(() => studentWork(allMatrixColumns, studentId), [allMatrixColumns, studentId]);
  if (!group) return <p>Học viên chưa thuộc lớp đang hoạt động trong bộ lọc này.</p>;
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      {groups.length > 1 ? (
        <label className="grid min-w-0 gap-1">
          Lớp theo dõi
          <select className="min-h-11 w-full min-w-0 rounded-lg border border-fc-divider px-2"
            value={group.id} onChange={e => setChoice(e.target.value)}>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
      ) : <h4>{group.name}</h4>}
      {source.matrixFailed ? <p role="alert">Thiếu dữ liệu tiến độ. Hãy làm mới để kiểm tra.</p>
        : matrixBusy ? <p role="status">Đang cập nhật tiến độ…</p>
        : <p role="status"><strong>{remaining.length} mục chưa hoàn thành</strong> · {remaining.filter(item => item.overdue).length} quá hạn · {pending} chờ chấm</p>}
      <button type="button" className="fc-button min-h-11 px-3" data-variant="primary"
        onClick={() => onOpen(group.id, studentId)}>Xem bài chưa hoàn thành</button>
    </div>
  );
}
