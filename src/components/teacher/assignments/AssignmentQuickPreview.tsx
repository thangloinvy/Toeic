import { useEffect, useMemo, useRef, useState } from 'react';
import { getInitialPlayableAudioUrl } from '../../../utils/audioPlaybackHelper';
import {
  Archive,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Ellipsis,
  FileText,
  FlaskConical,
  Folder,
  KeyRound,
  Link2,
  Maximize2,
  Pencil,
  RotateCcw,
  Send,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS,
  TRACK_META,
  getChoicesForPart,
  type AssignmentRecord,
  type AssignmentStatus,
  type QuestionRecord,
  type StudentRecord,
  type SubmissionRecord,
  type ToeicPart,
} from '../../../types';
import { computeAssignmentStudentProgress } from '../../../services/modules/classTrackService';
import type { FlattenedFolderNode } from '../../../utils/assignmentFolderTree';
import { extractQuestionNumber, groupQuestionsForDisplay } from '../../../utils/questionGrouping';
import { statusLabels } from './assignmentBank';
import './assignmentQuickPreview.css';

interface Props {
  assignment: AssignmentRecord;
  questions: QuestionRecord[];
  parts: ToeicPart[];
  audience: string;
  targets: StudentRecord[];
  deadlines?: ReadonlyMap<string, string | null>;
  submissions: SubmissionRecord[];
  tests: number;
  waveCount?: number;
  folders: FlattenedFolderNode[];
  copied: boolean;
  pin?: string;
  initialScrollTop?: number;
  onScrollChange?: (scrollTop: number) => void;
  onMoveFolder?: (id: string, folderId: string | null) => Promise<void>;
  onEditTags?: () => void;
  onManageDistributions?: () => void;
  onOpenFullscreen: (progress: { submitted: number; total: number }) => void;
  onEdit: () => void;
  onEditQuestion: () => void;
  onPublish: () => void;
  onCopyLink: () => void;
  onCopyInvite: () => void;
  onTrack: () => void;
  onAudit: () => void;
  onOpenStudent: () => void;
  onChangeStatus: (status: 'draft' | 'archived') => void;
  onReset: () => void;
  onRemove: () => void;
}

const partsEn = [
  '',
  'Photographs',
  'Question–Response',
  'Conversations',
  'Talks',
  'Incomplete Sentences',
  'Text Completion',
  'Reading Comprehension',
];

function getQuickOptions(q: QuestionRecord, toeic: boolean) {
  if (q.question_format === 'matching' && q.shared_options_pool?.length) {
    return q.shared_options_pool;
  }
  if (q.question_format === 'tfng_ynng') {
    const yesNo = Object.keys(q.options || {}).includes('YES') || /yes\s*\/\s*no/i.test(q.question_text);
    return (yesNo ? ['YES', 'NO', 'NOT GIVEN'] : ['TRUE', 'FALSE', 'NOT GIVEN']).map((key) => ({
      key,
      text: '',
    }));
  }
  if (toeic && q.question_format !== 'mcq_multi') {
    return getChoicesForPart(q.part).map((key) => ({ key, text: q.options?.[key] ?? '' }));
  }
  return Object.entries(q.options || {})
    .filter(([, value]) => value?.trim())
    .map(([key, text]) => ({ key, text }));
}

function QuickExplanation({ q }: { q: QuestionRecord }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="qprev-explain">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{open ? 'Ẩn giải thích' : 'Xem giải thích'}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="qprev-explain-body">
          {q.explanation && <p>{q.explanation}</p>}
          {q.evidence_sentence && <blockquote>{q.evidence_sentence}</blockquote>}
        </div>
      )}
    </div>
  );
}

export function AssignmentQuickPreview({
  assignment: a,
  questions,
  parts,
  audience,
  targets, deadlines,
  submissions,
  tests,
  waveCount = 0,
  folders,
  copied,
  pin,
  initialScrollTop = 0,
  onScrollChange,
  onMoveFolder,
  onEditTags,
  onManageDistributions,
  onOpenFullscreen,
  onEdit,
  onEditQuestion,
  onPublish,
  onCopyLink,
  onCopyInvite,
  onTrack,
  onAudit,
  onOpenStudent,
  onChangeStatus,
  onReset,
  onRemove,
}: Props) {
  const [showKey, setShowKey] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const restoredForIdRef = useRef<string | null>(null);

  const status = (a.status ?? 'published') as AssignmentStatus;
  const published = status === 'published';
  const trackId = a.track ?? 'toeic';
  const toeic = trackId === 'toeic';

  const progressRows = useMemo(
    () => targets.map((s) => computeAssignmentStudentProgress(a, s.id, submissions, Date.now(), deadlines)),
    [a, targets, submissions, deadlines]
  );
  const submitted = progressRows.filter((p) => p.latestSubmission).length;
  const redo = progressRows.filter((p) => p.status === 'needs_redo').length;
  const overdue = published ? progressRows.filter((p) => p.isOverdue).length : 0;

  const units = useMemo(() => groupQuestionsForDisplay(questions), [questions]);

  const kicker =
    toeic && parts.length === 1
      ? `Part ${parts[0]} · ${partsEn[parts[0]]}`
      : [TRACK_META[trackId].shortLabel, ASSIGNMENT_TYPE_LABELS[a.type]].join(' · ');

  // Close overflow menu when switching assignment or clicking outside.
  useEffect(() => {
    setMenuOpen(false);
  }, [a.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  // Restore saved scroll position once for the active assignment on mount/return.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (restoredForIdRef.current === null) {
      restoredForIdRef.current = a.id;
      if (initialScrollTop > 0) {
        requestAnimationFrame(() => {
          el.scrollTop = initialScrollTop;
        });
      }
    } else if (restoredForIdRef.current !== a.id) {
      restoredForIdRef.current = a.id;
      el.scrollTop = 0;
      onScrollChange?.(0);
    }
  }, [a.id, initialScrollTop, onScrollChange]);

  const openFullscreen = () => onOpenFullscreen({ submitted, total: targets.length });

  return (
    <aside className="bank-preview-pane" aria-label={`Xem nhanh đề ${a.title}`}>
      <header className="qprev-head">
        <div className="qprev-head-main">
          <div className="qprev-kicker">
            <span>{kicker}</span>
            <span className="qprev-code">{a.code}</span>
            <span className="bank-state" data-state={status}>{statusLabels[status]}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold normal-case tracking-normal text-[var(--fc-study-primary)] tabular-nums">
              <Users size={12} aria-hidden="true" />
              {targets.length} HS · {submitted}/{targets.length} đã nộp
            </span>
          </div>
          <h2>{a.title}</h2>
          <div className="qprev-meta">
            <span>
              <FileText size={14} aria-hidden="true" />
              {questions.length} câu
            </span>
            <span>
              <Clock size={14} aria-hidden="true" />
              {a.time_limit_minutes} phút
            </span>
            <span>{a.show_result_immediately ? 'Hiện đáp án sau nộp' : 'Ẩn đáp án sau nộp'}</span>
            {a.due_at && (
              <span className={overdue > 0 ? 'qprev-late' : undefined}>
                Hạn{' '}
                {new Date(a.due_at).toLocaleString('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {overdue > 0 ? ` · ${overdue} quá hạn` : ''}
              </span>
            )}
          </div>
        </div>
        <div className="qprev-head-tools">
          <button
            type="button"
            role="switch"
            aria-checked={showKey}
            className="qprev-switch"
            onClick={() => setShowKey(!showKey)}
          >
            <span>Đáp án</span>
            <i aria-hidden="true" />
          </button>
          <button
            type="button"
            className="qprev-fullscreen-btn"
            data-testid="bank-preview-fullscreen"
            aria-label="Mở toàn màn hình"
            title="Mở toàn màn hình để đọc kỹ"
            onClick={openFullscreen}
          >
            <Maximize2 size={16} aria-hidden="true" />
            <span>Toàn màn hình</span>
          </button>
        </div>
      </header>

      <div
        ref={bodyRef}
        className="qprev-body"
        onScroll={(e) => onScrollChange?.(e.currentTarget.scrollTop)}
      >
        {questions.length === 0 ? (
          <div className="qprev-empty">
            <FileText size={24} aria-hidden="true" />
            <p>Đề này chưa có câu hỏi nào.</p>
            <button type="button" onClick={onEditQuestion}>
              Thêm câu hỏi vào đề
            </button>
          </div>
        ) : (
          units.map((unit) => {
            const grouped = unit.questions.length > 1;
            const sharedAudio = unit.sharedAudioUrl?.trim();
            const sharedPassage = unit.sharedPassageText?.trim();
            return (
              <section key={unit.indices[0]} className="qprev-unit">
                {grouped && (
                  <h3 className="qprev-unit-label">
                    {toeic ? `Part ${unit.part} · ` : ''}Câu {unit.startNumber}–{unit.endNumber}
                  </h3>
                )}
                {sharedAudio ? (
                  <audio controls preload="none" src={getInitialPlayableAudioUrl(sharedAudio)} aria-label={`Nghe từ câu ${unit.startNumber}`} />
                ) : (
                  toeic && unit.part <= 4 && (
                    <p className="qprev-warn">Chưa có tệp nghe cho Part {unit.part}.</p>
                  )
                )}
                {sharedPassage && <p className="qprev-passage">{sharedPassage}</p>}

                {unit.questions.map((q, pos) => {
                  const index = unit.indices[pos];
                  const num = extractQuestionNumber(q, index + 1);
                  const freeText = q.question_format === 'gap_fill' || q.question_format === 'short_answer';
                  const accepted = q.accepted_answers?.length ? q.accepted_answers : [q.correct_option];
                  const missing = !accepted.some((ans) => ans?.trim());
                  const correctKeys =
                    q.question_format === 'mcq_multi'
                      ? accepted.flatMap((ans) => ans?.toUpperCase().split(/[,;\s]+/) ?? [])
                      : [q.correct_option?.toUpperCase()];
                  const qLabel = [!grouped && toeic && parts.length > 1 && `Part ${q.part}`, q.source_label]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <article className="qprev-item" key={q.id || index}>
                      <span className="qprev-num">{String(num).padStart(2, '0')}</span>
                      <div className="qprev-content">
                        {qLabel && <p className="qprev-source">{qLabel}</p>}
                        {q.audio_url?.trim() && q.audio_url.trim() !== sharedAudio && (
                          <audio controls preload="none" src={getInitialPlayableAudioUrl(q.audio_url)} aria-label={`Nghe câu ${num}`} />
                        )}
                        {q.passage_text?.trim() && q.passage_text.trim() !== sharedPassage && (
                          <p className="qprev-passage">{q.passage_text}</p>
                        )}
                        <h4>{q.question_text}</h4>

                        {showKey && missing && (
                          <p className="qprev-warn">Chưa chọn đáp án đúng</p>
                        )}

                        {freeText ? (
                          <p className="qprev-written">
                            {showKey && !missing ? `Đáp án: ${accepted.join(' / ')}` : 'Tự luận / điền từ ngắn'}
                          </p>
                        ) : (
                          <ul className="qprev-options">
                            {getQuickOptions(q, toeic).map(({ key, text }) => {
                              const isCorrect = showKey && !missing && correctKeys.includes(key.toUpperCase());
                              return (
                                <li key={key} data-correct={isCorrect || undefined}>
                                  <b>{key}</b>
                                  {text ? <span>{text}</span> : null}
                                  {isCorrect && <Check size={14} aria-label="Đáp án đúng" />}
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {showKey && (q.explanation || q.evidence_sentence) && (
                          <QuickExplanation q={q} />
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            );
          })
        )}
      </div>

      <footer className="qprev-footer">
        <div className="qprev-footer-info">
          <span className="bank-state" data-state={status}>
            {statusLabels[status]}
          </span>
          <span className="qprev-audience" title={audience}>
            <Users size={14} aria-hidden="true" />
            <span className="truncate">{audience}</span>
          </span>
          <span className="qprev-subcount">
            {status !== 'draft' && targets.length > 0
              ? `${submitted}/${targets.length} đã nộp${redo > 0 ? ` · ${redo} cần sửa` : ''}`
              : `${targets.length} học sinh`}
          </span>
        </div>

        <div className="qprev-footer-actions">
          <button type="button" className="qprev-btn-secondary" title="Sửa đề" onClick={onEdit}>
            <Pencil size={15} aria-hidden="true" />
            <span>Sửa đề</span>
          </button>
          <button type="button" className="qprev-btn-secondary" title="Xem trước" onClick={openFullscreen}>
            <Maximize2 size={15} aria-hidden="true" />
            <span>Xem trước</span>
          </button>
          <button type="button" className="qprev-btn-secondary" title="Tiến độ theo đề" onClick={onTrack}>
            <Users size={15} aria-hidden="true" />
            <span>Tiến độ theo đề</span>
          </button>
          <button
            type="button"
            className="qprev-btn-primary"
            data-testid="bank-primary-deliver-btn"
            onClick={onManageDistributions ?? onPublish}
          >
            <Send size={15} aria-hidden="true" />
            <span>Giao bài ↗</span>
          </button>

          <div className="qprev-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="qprev-btn-icon"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Thao tác khác"
              title="Thao tác khác"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Ellipsis size={18} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className="qprev-menu" role="menu">
                <div className="qprev-menu-meta">
                  {pin && (
                    <span>
                      PIN cá nhân: <b className="font-mono">{pin}</b>
                    </span>
                  )}
                  <span>{submissions.length - tests} lượt nộp{tests > 0 ? ` · ${tests} thử` : ''}</span>
                  {waveCount > 0 && <span>{waveCount} đợt giao</span>}
                </div>
                {onEditTags && (
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onEditTags(); }}>
                    <Tag size={15} aria-hidden="true" /> Gắn tag bài tập
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onCopyLink(); }}>
                  {copied ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
                  {copied ? 'Đã chép link' : 'Sao chép link'}
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onCopyInvite(); }}>
                  <Copy size={15} aria-hidden="true" /> Chép lời mời Zalo
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onAudit(); }}>
                  <KeyRound size={15} aria-hidden="true" /> Rà soát đáp án
                </button>
                <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onOpenStudent(); }}>
                  <FlaskConical size={15} aria-hidden="true" /> Mở đề học sinh
                </button>
                {onMoveFolder && folders.length > 0 && (
                  <label className="qprev-menu-folder">
                    <Folder size={15} aria-hidden="true" />
                    <select
                      value={a.folder_id ?? ''}
                      aria-label="Chuyển đề vào thư mục"
                      onChange={(e) => {
                        void onMoveFolder(a.id, e.target.value || null);
                        setMenuOpen(false);
                      }}
                    >
                      <option value="">Chưa phân loại</option>
                      {folders.map(({ folder, depth }) => (
                        <option key={folder.id} value={folder.id}>
                          {'\u00A0\u00A0'.repeat(depth)}
                          {depth ? '↳ ' : ''}
                          {folder.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="qprev-menu-sep" />
                {published && (
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onChangeStatus('draft'); }}>
                    <Pencil size={15} aria-hidden="true" /> Về bản nháp
                  </button>
                )}
                {status !== 'archived' && (
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onChangeStatus('archived'); }}>
                    <Archive size={15} aria-hidden="true" /> Lưu trữ
                  </button>
                )}
                <button type="button" role="menuitem" data-danger onClick={() => { setMenuOpen(false); onReset(); }}>
                  <RotateCcw size={15} aria-hidden="true" /> Dọn dữ liệu
                </button>
                <button type="button" role="menuitem" data-danger onClick={() => { setMenuOpen(false); onRemove(); }}>
                  <Trash2 size={15} aria-hidden="true" /> Xóa đề
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>
    </aside>
  );
}
