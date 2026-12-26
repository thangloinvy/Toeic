import { useEffect, useMemo, useRef, useState } from 'react';
import { getInitialPlayableAudioUrl } from '../../utils/audioPlaybackHelper';
import { ArrowLeft, Check, ChevronDown, Clock, FileText, Link2, Pencil, Send, Sparkles } from 'lucide-react';
import {
  ASSIGNMENT_TYPE_LABELS, TRACK_META, getChoicesForPart,
  type AssignmentStatus, type AssignmentTrack, type AssignmentType,
} from '../../types';
import type { EditableQuestionDraft } from '../../utils/bulkParser';
import { extractQuestionNumber, groupQuestionsForDisplay } from '../../utils/questionGrouping';
import { statusLabels } from './assignments/assignmentBank';
import { BookCover } from './assignments/BookCover';
import { buildStudentExamLink } from '../../utils/routing';
import { copyTextToClipboard } from '../../utils/studentAssignmentLinks';
import './assignments/assignmentPreview.css';

interface Props {
  title: string;
  code: string;
  type: AssignmentType;
  track: AssignmentTrack;
  timeLimit: number;
  studentName: string;
  showResultImmediately: boolean;
  questions: EditableQuestionDraft[];
  savedStatus?: AssignmentStatus;
  progress?: { submitted: number; total: number };
  onEditQuestion: (idx: number) => void;
  onPublish?: () => void;
  onEdit: () => void;
  onBack: () => void;
}

const partsEn = ['', 'Photographs', 'Question–Response', 'Conversations', 'Talks',
  'Incomplete Sentences', 'Text Completion', 'Reading Comprehension'];

function getOptions(q: EditableQuestionDraft, toeic: boolean) {
  if (q.question_format === 'matching' && q.shared_options_pool?.length) return q.shared_options_pool;
  if (q.question_format === 'tfng_ynng') {
    const yesNo = Object.keys(q.options).includes('YES') || /yes\s*\/\s*no/i.test(q.question_text);
    return (yesNo ? ['YES', 'NO', 'NOT GIVEN'] : ['TRUE', 'FALSE', 'NOT GIVEN'])
      .map(key => ({ key, text: '' }));
  }
  if (toeic && q.question_format !== 'mcq_multi') {
    return getChoicesForPart(q.part).map(key => ({ key, text: q.options[key] }));
  }
  return Object.entries(q.options).filter(([, value]) => value?.trim()).map(([key, text]) => ({ key, text }));
}

function Answers({ q, showKey, toeic }: { q: EditableQuestionDraft; showKey: boolean; toeic: boolean }) {
  const freeText = q.question_format === 'gap_fill' || q.question_format === 'short_answer';
  const accepted = q.accepted_answers?.length ? q.accepted_answers : [q.correct_option];
  const missing = q.correct_option_missing || !accepted.some(answer => answer?.trim());
  const correct = q.question_format === 'mcq_multi'
    ? accepted.flatMap(answer => answer?.toUpperCase().split(/[,;\s]+/) ?? [])
    : [q.correct_option?.toUpperCase()];
  return <>
    {showKey && missing && <p className="preview-warning">Chưa chọn đáp án đúng</p>}
    {freeText ? (
      <p className="preview-written">{showKey && !missing ? accepted.join(' / ') : '________________'}</p>
    ) : (
      <ul className="preview-options">
        {getOptions(q, toeic).map(({ key, text }) => {
          const highlight = showKey && !missing && correct.includes(key.toUpperCase());
          return <li key={key} data-correct={highlight}>
            <b>{key}</b><span>{text}</span>
            {highlight && <Check size={16} aria-label="Đáp án đúng" />}
          </li>;
        })}
      </ul>
    )}
  </>;
}

function Explanation({ q, first }: { q: EditableQuestionDraft; first: boolean }) {
  const [expanded, setExpanded] = useState(first);
  return (
    <div className="preview-explanation">
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Ẩn giải thích' : 'Xem giải thích'} <ChevronDown size={15} />
      </button>
      {expanded && <div>
        {q.explanation && <p>{q.explanation}</p>}
        {q.evidence_sentence && <blockquote>{q.evidence_sentence}</blockquote>}
      </div>}
    </div>
  );
}

export function AssignmentPreviewPane({
  title, code, type, track, timeLimit, studentName, showResultImmediately, questions, savedStatus,
  progress, onPublish, onEditQuestion, onEdit, onBack,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [showKey, setShowKey] = useState(true);
  const [copyState, setCopyState] = useState<'ready' | 'done' | 'failed'>('ready');
  const units = useMemo(() => groupQuestionsForDisplay(questions), [questions]);
  const parts = [...new Set(questions.map(q => q.part))];
  const toeic = track === 'toeic';
  const titleLine = toeic && parts.length === 1 ? `Part ${parts[0]}  /  ${partsEn[parts[0]]}`
    : [TRACK_META[track].shortLabel, ASSIGNMENT_TYPE_LABELS[type]].join('  /  ');

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (copyState === 'ready') return;
    const timer = window.setTimeout(() => setCopyState('ready'), 2600);
    return () => window.clearTimeout(timer);
  }, [copyState]);
  const copyLink = async () => {
    const ok = await copyTextToClipboard(buildStudentExamLink(code));
    setCopyState(ok ? 'done' : 'failed');
  };

  return (
    <dialog ref={dialog} className="exam-preview" aria-labelledby="exam-preview-title"
      onCancel={e => { e.preventDefault(); onBack(); }}>
      <header className="preview-toolbar">
        <button type="button" onClick={onBack}><ArrowLeft size={17} />{savedStatus ? 'Kho đề' : 'Soạn đề'}</button>
        <span>Xem trước</span>
        {savedStatus && <button type="button" className="preview-edit" onClick={onEdit} aria-label="Sửa thông tin">
          <Pencil size={17} /><span>Sửa thông tin</span>
        </button>}
        {onPublish ? (
          <button type="button" className="preview-action" onClick={onPublish}><Send size={17} />Giao đề</button>
        ) : savedStatus && code ? (
          <button type="button" className="preview-action" onClick={copyLink} aria-live="polite">
            {copyState === 'done' ? <Check size={17} /> : <Link2 size={17} />}
            {copyState === 'done' ? 'Đã chép link' : copyState === 'failed' ? 'Không chép được' : 'Sao chép link'}
          </button>
        ) : null}
      </header>

      <div className="preview-spread">
        <aside className="preview-aside">
          <div className="preview-cover">
            <Sparkles size={22} /><BookCover track={track} parts={parts} />
          </div>
          <h3>Danh sách câu</h3>
          <nav className="exercise-map" aria-label="Chuyển đến câu hỏi">
            {questions.map((question, i) => {
              const number = extractQuestionNumber(question, i + 1);
              return (
                <button key={i} type="button" aria-label={`Đến câu ${number}`}
                  onClick={() => dialog.current?.querySelector<HTMLElement>(`#preview-item-${i}`)?.focus()}>
                  {number}
                </button>
              );
            })}
          </nav>
          <h3>Thông tin đề</h3>
          {savedStatus && <span className="bank-state" data-state={savedStatus}>{statusLabels[savedStatus]}</span>}
          <dl>
            <div><dt>Mã đề</dt><dd>{code || 'Chưa có mã'}</dd></div>
            <div><dt>Người nhận</dt><dd>{studentName}</dd></div>
            <div><dt>Sau khi nộp</dt><dd>{showResultImmediately ? 'Hiện' : 'Ẩn'} đáp án</dd></div>
          </dl>
          {progress && savedStatus !== 'draft' && progress.total > 0 && (
            <div className="preview-progress">
              <span>Đã nộp</span><b>{progress.submitted}/{progress.total}</b>
              <span className="bank-meter"><span style={{width: `${100 * progress.submitted / progress.total}%`}} /></span>
            </div>
          )}
        </aside>
        <section className="preview-paper">
          <header>
            <p className="preview-kicker">{titleLine}</p>
            <h2 id="exam-preview-title">{title.trim() || 'Đề chưa đặt tên'}</h2>
            <div className="preview-meta">
              <span><FileText size={16} />{questions.length} câu</span>
              <span><Clock size={16} />{timeLimit} phút</span>
              <button type="button" role="switch" aria-checked={showKey} onClick={() => setShowKey(!showKey)}>
                Hiện đáp án <i />
              </button>
            </div>
          </header>
          {!questions.length && <button className="preview-empty" type="button" onClick={onEdit}>Thêm câu hỏi vào đề</button>}
          {units.map(unit => {
            const grouped = unit.questions.length > 1;
            const sharedAudio = unit.sharedAudioUrl?.trim();
            const passage = unit.sharedPassageText?.trim();
            return <div key={unit.indices[0]} className="preview-unit">
              {grouped && <h3 className="preview-kicker">
                {toeic && `Part ${unit.part}  /  `}Câu {unit.startNumber}–{unit.endNumber}
              </h3>}
              {sharedAudio ? <audio controls preload="none" src={getInitialPlayableAudioUrl(sharedAudio)} aria-label={`Nghe từ câu ${unit.startNumber}`} />
                : toeic && unit.part <= 4 && <p className="preview-warning">Chưa có tệp nghe cho Part {unit.part}.</p>}
              {passage && <p className="preview-passage">{passage}</p>}
              {unit.questions.map((q, pos) => {
                const index = unit.indices[pos];
                const num = extractQuestionNumber(q, index + 1);
                const label = [!grouped && toeic && parts.length > 1 && `Part ${q.part}`, q.source_label].filter(Boolean).join(' · ');
                return (
                  <article className="preview-question" key={index} id={`preview-item-${index}`} tabIndex={-1}>
                    <span className="preview-number">{String(num).padStart(2, '0')}</span>
                    <div className="preview-stem">
                      {label && <p>{label}</p>}
                      {q.audio_url?.trim() && q.audio_url.trim() !== sharedAudio &&
                        <audio controls preload="none" src={getInitialPlayableAudioUrl(q.audio_url)} aria-label={`Nghe câu ${num}`} />}
                      {q.passage_text?.trim() && q.passage_text.trim() !== passage &&
                        <p className="preview-passage">{q.passage_text}</p>}
                      <h4>{q.question_text}</h4>
                    </div>
                    <button type="button" className="preview-edit-question" onClick={() => onEditQuestion(index)}
                      aria-label={`Sửa câu ${num}`} title="Sửa câu này"><Pencil size={15} /><span>Sửa</span></button>
                    <div className="preview-answers">
                      <Answers q={q} showKey={showKey} toeic={toeic} />
                      {showKey && (q.explanation || q.evidence_sentence) && <Explanation q={q} first={index === 0} />}
                    </div>
                  </article>
                );
              })}
            </div>;
          })}
        </section>
      </div>
    </dialog>
  );
}
