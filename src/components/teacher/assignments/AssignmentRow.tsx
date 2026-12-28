import { useState } from 'react';
import {
  Archive, Check, Copy, Ellipsis, FileText, FlaskConical,
  Folder, KeyRound, Link2, Pencil, RotateCcw, Send, Tag, Trash2, Users,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS, TRACK_META, type AssignmentRecord, type StudentRecord, type SubmissionRecord, type ToeicPart,
} from '../../../types';
import { computeAssignmentStudentProgress } from '../../../services/modules/classTrackService';
import type { FlattenedFolderNode } from '../../../utils/assignmentFolderTree';
import { formatDateVi } from '../../../utils/srs';
import { LibraryTagChips } from '../library/LibraryTagChips';
import { BookCover } from './BookCover';
import { statusLabels } from './assignmentBank';

interface Props {
  assignment: AssignmentRecord;
  audience: string;
  questionCount: number;
  parts: ToeicPart[];
  targets: StudentRecord[];
  deadlines?: ReadonlyMap<string, string | null>;
  submissions: SubmissionRecord[];
  tests: number;
  waveCount?: number;
  folders: FlattenedFolderNode[];
  copied: boolean;
  pin?: string;
  selected?: boolean;
  split?: boolean;
  onSelect?: () => void;
  onDrag: (id: string | null) => void;
  move?: (id: string, folderId: string | null) => Promise<void>;
  onEditTags?: () => void;
  onManageDistributions?: () => void;
  preview: (progress: { submitted: number; total: number }) => void;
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

export function AssignmentRow({
  assignment: a, questionCount, parts, audience, targets, deadlines, submissions, tests, waveCount = 0, folders, copied, pin,
  selected = false, split = false, onSelect,
  onDrag, move, onEditTags, onManageDistributions, preview, edit, audit, track, copy, invite, open, publish, change, reset, remove,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const status = a.status ?? 'published';
  const published = status === 'published';
  const trackId = a.track ?? 'toeic';
  const progress = targets.map(s => computeAssignmentStudentProgress(a, s.id, submissions, Date.now(), deadlines));
  const done = progress.filter(p => p.status === 'completed').length;
  const submitted = progress.filter(p => p.latestSubmission).length;
  const redo = progress.filter(p => p.status === 'needs_redo').length;
  const overdue = published ? progress.filter(p => p.isOverdue).length : 0;
  const type = ASSIGNMENT_TYPE_LABELS[a.type];
  const showPreview = () => preview({ submitted, total: targets.length });
  const showCount = status !== 'draft' && targets.length > 0;
  if (split) {
    return (
      <li
        className="bank-row bank-row--split"
        data-selected={selected || undefined}
        draggable={Boolean(move)}
        onDragStart={() => onDrag(a.id)}
        onDragEnd={() => onDrag(null)}
      >
        <button
          type="button"
          className="bank-split-row-btn"
          aria-current={selected ? 'true' : undefined}
          onClick={() => onSelect?.()}
          onDoubleClick={showPreview}
        >
          <BookCover mini track={trackId} parts={parts} />
          <div className="bank-split-row-main">
            <h3 title={a.title}>{a.title}</h3>
            <div className="bank-caption">
              <span>{trackId === 'toeic' && parts.length === 1 ? `Part ${parts[0]}` : TRACK_META[trackId].shortLabel}</span>
              <span>{questionCount} câu</span>
              <span>{a.time_limit_minutes} phút</span>
              <span>{a.code}</span>
              {waveCount > 0 && <span className="font-bold text-[var(--fc-study-primary)]">{waveCount} đợt giao</span>}
            </div>
            {(a.tags?.length ?? 0) > 0 && (
              <div className="mt-1">
                <LibraryTagChips tags={a.tags ?? []} maxVisible={3} />
              </div>
            )}
            {overdue > 0 && (
              <p className="bank-deadline" data-late="true">
                {overdue} học sinh quá hạn
              </p>
            )}
          </div>
          <div className="bank-split-row-side">
            <span className="bank-state" data-state={status}>{statusLabels[status]}</span>
            <span className="bank-split-row-meta">
              {showCount ? `${submitted}/${targets.length}` : `${targets.length} HS`}
              {redo > 0 ? ` · ${redo} sửa` : ''}
            </span>
          </div>
        </button>
      </li>
    );
  }
  return (
    <li className="bank-row" draggable={Boolean(move) && !expanded}
      onDragStart={() => onDrag(a.id)} onDragEnd={() => onDrag(null)}>
      <div className="bank-summary">
        <div className="bank-subject">
          <BookCover mini track={trackId} parts={parts} />
          <div className="min-w-0">
            <h3><button type="button" onClick={showPreview} title="Xem trước đề">{a.title}</button></h3>
            <div className="bank-caption">
              <span>{trackId === 'toeic' && parts.length === 1 ? `Part ${parts[0]}` : TRACK_META[trackId].shortLabel}</span>
              <span>{questionCount} câu</span>
              <span>{a.time_limit_minutes} phút</span>
              <span>{a.code}</span>
              {waveCount > 0 && <span className="font-bold text-[var(--fc-study-primary)]">{waveCount} đợt giao</span>}
            </div>
            {(a.tags?.length ?? 0) > 0 && (
              <div className="mt-1">
                <LibraryTagChips tags={a.tags ?? []} maxVisible={3} />
              </div>
            )}
            {a.due_at && <p className="bank-deadline" data-late={overdue > 0}>
              Hạn {new Date(a.due_at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              {overdue > 0 && ` · ${overdue} quá hạn`}
            </p>}
          </div>
        </div>
        <button type="button" className="bank-progress" onClick={track}
          aria-label={`Theo dõi ${a.title} · ${audience} · ${submitted}/${targets.length} đã nộp`}>
          <span className="bank-audience"><Users size={16} /><span className="line-clamp-2" title={audience}>{audience}</span></span>
          <span className="bank-count">
            {showCount ? <>
              <span className="bank-meter" data-full={submitted === targets.length} aria-hidden="true"><span style={{width: `${100 * submitted / targets.length}%`}} /></span>
              <span>{submitted}/{targets.length}<span className="bank-submitted-label"> đã nộp</span></span>
              {redo > 0 && <b>{redo} cần sửa</b>}
            </> : <span>{targets.length} học sinh</span>}
          </span>
        </button>
        <span className="bank-state" data-state={status}>{statusLabels[status]}</span>
        <div className="bank-actions">
          {published ? (
            <button
              type="button"
              className="bank-cta"
              data-primary
              aria-label={copied ? 'Đã chép link' : 'Sao chép link bài tập'}
              title={copied ? 'Đã chép link' : 'Sao chép link gửi học sinh'}
              onClick={copy}
            >
              {copied ? <Check size={16} /> : <Link2 size={16} />}
              <span>{copied ? 'Đã chép' : 'Chép link'}</span>
            </button>
          ) : status === 'draft' ? (
            <button type="button" className="bank-cta" data-primary title="Giao đề" onClick={publish}><Send size={16} /><span>Giao đề</span></button>
          ) : (
            <button type="button" className="bank-cta" title="Về bản nháp" onClick={() => change('draft')}><RotateCcw size={16} /><span className="sr-only">Về bản nháp</span></button>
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
            {onManageDistributions && (
              <button type="button" onClick={onManageDistributions}><Send />Giao đợt ({waveCount})</button>
            )}
            {onEditTags && (
              <button type="button" onClick={onEditTags}><Tag />Gắn tag</button>
            )}
            <button type="button" onClick={audit}><KeyRound />Đáp án</button>
            <button type="button" onClick={showPreview}><FileText />Xem trước</button>
            <button type="button" onClick={track}><Users />Tiến độ theo đề</button>
            <button type="button" onClick={open}><FlaskConical />Mở đề học sinh</button>
            {published ? (
              <>
                <button type="button" onClick={copy}><Link2 />{copied ? 'Đã chép link' : 'Chép link'}</button>
                <button type="button" onClick={invite}><Copy />Chép lời mời Zalo</button>
              </>
            ) : <button type="button" onClick={copy}><Link2 />{copied ? 'Đã chép' : 'Chép link thử'}</button>}
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-[var(--fc-ui-divider)] pt-2">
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
