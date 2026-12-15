import { useState } from 'react';
import {
  Archive, BookOpen, Check, ClipboardList, Clock, Copy, Ellipsis, FileText, FlaskConical,
  Folder, KeyRound, Link2, Pencil, RotateCcw, Send, Trash2, Users, Zap,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS, TRACK_META, type AssignmentRecord, type StudentRecord, type SubmissionRecord,
} from '../../../types';
import { computeAssignmentStudentProgress } from '../../../services/modules/classTrackService';
import type { FlattenedFolderNode } from '../../../utils/assignmentFolderTree';
import { formatDateVi } from '../../../utils/srs';
import { statusLabels } from './assignmentBank';

interface Props {
  assignment: AssignmentRecord;
  audience: string;
  questionCount: number;
  targets: StudentRecord[];
  submissions: SubmissionRecord[];
  tests: number;
  folders: FlattenedFolderNode[];
  copied: boolean;
  pin?: string;
  onDrag: (id: string | null) => void;
  move?: (id: string, folderId: string | null) => Promise<void>;
  preview: () => void;
  edit: () => void;
  audit: () => void;
  track: () => void;
  copy: () => void;
  invite: () => void;
  open: () => void;
  publish: () => void;
  change: (status: 'draft' | 'archived') => void;
  reset: () => void;
  remove: () => void;
}

const typeIcons = {
  mini_test: ClipboardList, full_test: BookOpen, micro_homework: FileText, weakness_drill: Zap,
};

export function AssignmentRow({
  assignment: a, questionCount, audience, targets, submissions, tests, folders, copied, pin,
  onDrag, move, preview, edit, audit, track, copy, invite, open, publish, change, reset, remove,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const status = a.status ?? 'published';
  const published = status === 'published';
  const Icon = typeIcons[a.type];
  const progress = targets.map(s => computeAssignmentStudentProgress(a, s.id, submissions));
  const done = progress.filter(p => p.status === 'completed').length;
  const submitted = progress.filter(p => p.latestSubmission).length;
  const redo = progress.filter(p => p.status === 'needs_redo').length;
  const overdue = published ? progress.filter(p => p.isOverdue).length : 0;
  const type = ASSIGNMENT_TYPE_LABELS[a.type];
  return (
    <li className="bank-row" draggable={Boolean(move) && !expanded}
      onDragStart={() => onDrag(a.id)} onDragEnd={() => onDrag(null)}>
      <div className="bank-summary">
        <div className="bank-subject">
          <span className="bank-symbol" data-type={a.type} title={type}><Icon size={20} /></span>
          <div className="min-w-0">
            <div className="bank-caption">
              <span className="bank-state" data-state={status}>{statusLabels[status]}</span>
              <span className="font-mono">{a.code}</span>
            </div>
            <h3><button type="button" onClick={preview} title="Xem trước đề" className="text-left hover:underline">{a.title}</button></h3>
            <div className="bank-caption">
              <span>{TRACK_META[a.track ?? 'toeic'].shortLabel}</span>
              <span>{questionCount} câu</span>
              <span className="inline-flex items-center gap-1"><Clock size={13} />{a.time_limit_minutes} phút</span>
            </div>
          </div>
        </div>
        <button type="button" className="bank-progress" onClick={track}
          aria-label={`Theo dõi ${a.title} · ${audience} · ${submitted}/${targets.length} đã nộp`}>
          <span className="flex items-center gap-1.5 font-semibold">
            <Users size={15} className="shrink-0" /><span className="line-clamp-2" title={audience}>{audience}</span>
          </span>
          {published && targets.length > 0 ? <>
            <span className="bank-meter" aria-hidden="true"><span style={{width: `${100 * submitted / targets.length}%`}} /></span>
            <span>{submitted}/{targets.length} đã nộp{redo > 0 && <b> · {redo} cần sửa</b>}</span>
          </> : <span>{targets.length} học sinh</span>}
          {a.due_at && <span className={overdue ? 'text-[var(--atelier-danger)]' : ''}>
            Hạn {new Date(a.due_at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
            {overdue > 0 && ` · ${overdue} quá hạn`}
          </span>}
        </button>
        <div className="bank-actions">
          {published ? (
            <button type="button" className="bank-cta" onClick={copy}>
              {copied ? <Check size={15} /> : <Link2 size={15} />}{copied ? 'Đã chép' : 'Sao chép link'}
            </button>
          ) : status === 'draft' ? (
            <button type="button" className="bank-cta" data-primary onClick={publish}><Send size={15} />Giao đề</button>
          ) : (
            <button type="button" className="bank-cta" onClick={() => change('draft')}><RotateCcw size={15} />Về bản nháp</button>
          )}
          <button type="button" onClick={edit} aria-label={`Sửa đề ${a.code}`} title="Sửa đề và người nhận">
            <Pencil size={16} />
          </button>
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            aria-label={`Thao tác khác với ${a.code}`} title="Thao tác khác"><Ellipsis size={19} /></button>
        </div>
      </div>
      {expanded && (
        <div className="bank-extra">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {pin && <span>Mã PIN cá nhân <b className="font-mono">{pin}</b></span>}
            <span>{type} · Tạo ngày {formatDateVi(a.created_at)}</span>
            <span>{a.show_result_immediately ? 'Hiện đáp án sau khi nộp' : 'Ẩn đáp án sau khi nộp'}</span>
            <span>{submissions.length - tests} lượt nộp · {done} hoàn thành{tests > 0 && ` · ${tests} lượt thử`}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button type="button" onClick={audit}><KeyRound />Đáp án</button>
            <button type="button" onClick={preview}><FileText />Xem trước</button>
            <button type="button" onClick={track}><Users />Tiến độ</button>
            <button type="button" onClick={open}><FlaskConical />Mở đề học sinh</button>
            {published ? <button type="button" onClick={invite}><Copy />Chép lời mời Zalo</button>
              : <button type="button" onClick={copy}><Link2 />{copied ? 'Đã chép' : 'Chép link thử'}</button>}
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-[var(--atelier-rule)] pt-2">
            {move && folders.length > 0 && (
              <label className="mr-auto inline-flex max-w-full items-center gap-2 font-semibold">
                <Folder className="shrink-0" />
                <select value={a.folder_id ?? ''} aria-label="Chuyển đề vào thư mục"
                  onChange={e => void move(a.id, e.target.value || null)}>
                  <option value="">Chưa phân loại</option>
                  {folders.map(({ folder, depth }) => (
                    <option key={folder.id} value={folder.id}>{'  '.repeat(depth)}{depth ? '↳ ' : ''}{folder.name}</option>
                  ))}
                </select>
              </label>
            )}
            {published && <button type="button" onClick={() => change('draft')}><Pencil />Về bản nháp</button>}
            {status !== 'archived' && <button type="button" onClick={() => change('archived')}><Archive />Lưu trữ</button>}
            <button type="button" data-danger onClick={reset}><RotateCcw />Dọn dữ liệu</button>
            <button type="button" data-danger onClick={remove}><Trash2 />Xóa đề</button>
          </div>
        </div>
      )}
    </li>
  );
}
