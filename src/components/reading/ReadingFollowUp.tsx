import { ArrowDown, ArrowUp } from 'lucide-react';
import { correctionLines, type Continuation } from './readingCarryOver';
import type { ShortAnswerPayload } from '../../types/reading';

export function FollowUpNotes({ context }: { context: Extract<Continuation, { kind: 'reference' }> }) {
  return <aside className="rt-notes">
    <strong>{context.heading}</strong>
    {context.lines.length ? context.lines.map((line, i) => <p className="whitespace-pre-line" key={i}>{line}</p>)
      : <p>Em chưa có câu trả lời ở bài này.</p>}
    {context.prompts?.length ? <details><summary>Câu hỏi gợi ý cho cuốn sách em chọn</summary>
      {context.prompts.map((p,i) => <p key={i}>{i+1}. {p}</p>)}</details> : null}
  </aside>;
}

export function CorrectionFields({ value, context, change }: {
  value: string; context: Extract<Continuation, { kind: 'corrections' }>; change: (s: string) => void;
}) {
  const parsed = value ? correctionLines(value) : new Map<number,string>();
  const legacy = !parsed || [...parsed.keys()].some(n => !context.statements.some(s => s.number === n));
  if (legacy) return <label>Kiểm tra lại số câu đã sửa theo lựa chọn của em ở phần A.
    <textarea className="rt-input w-full" rows={5} value={value} onChange={e => change(e.target.value)} /></label>;
  return <div className="space-y-3">
    {context.pending > 0 && <p>Em còn {context.pending} câu chưa chọn ở phần A.</p>}
    {context.statements.map(s => <label key={s.number} className="block space-y-2">
      <span><b>{s.number}.</b> {s.text}</span>
      <input className="rt-input w-full" placeholder="Viết lại câu đúng" value={parsed.get(s.number) ?? ''}
        onChange={event => {
          parsed.set(s.number, event.target.value);
          change(context.statements.flatMap(row => parsed.get(row.number) ? [row.number + '. ' + parsed.get(row.number)] : []).join('\n'));
        }} />
    </label>)}
    {!context.statements.length && <p>Những câu em chọn Sai ở phần A sẽ hiện ở đây.</p>}
  </div>;
}

export function PassageFields({ model, values, change }: {
  model: string; values: string[]; change: (text: string, fields: string[]) => void;
}) {
  const parts = model.split(/_{3,}/u);
  return <div className="leading-loose whitespace-pre-wrap" lang="en">{parts.map((part,i) =>
    <span key={i}>{part}{i < parts.length - 1 && <input className="rt-input"
      aria-label={'Chỗ trống ' + (i + 1)} placeholder={'(' + (i + 1) + ')'} value={values[i] ?? ''}
      size={Math.min(36, Math.max(9, (values[i]?.length ?? 0) + 1))}
      onChange={e => {
        const fields = parts.slice(1).map((_, n) => n === i ? e.target.value : values[n] ?? '');
        const text = fields.some(s => s.trim()) ? parts.reduce((s, p, n) => s + (n ? fields[n-1] || '___' : '') + p, '') : '';
        change(text, fields);
      }} />}</span>)}</div>;
}

type Turn = { id: string; text: string; role: string };
export function numberedList(box: ShortAnswerPayload['reading_box'], prompt: string, value: string) {
  if (!box?.text || !/order/iu.test(prompt)) return;
  const roles = prompt.match(/using (.+?) and (.+?) to identify the speakers/iu)?.slice(1);
  if (!roles && !/event numbers/iu.test(prompt)) return;
  const lines = box.text.trim().split(/\n+/u).map(s => s.match(/^(\d+)\.?\s+(.+)$/u));
  if (lines.length < 2 || lines.some(m => !m)) return;
  const rows = lines.map(m => ({ id: m![1], text: m![2], role: '' }));
  if (!value) return { rows, roles };
  const entries = value.split(roles ? '\n' : ', ');
  const ordered: Turn[] = [];
  for (const entry of entries) {
    const row = rows.find(r => roles ? entry.endsWith(' · ' + r.text) : r.id === entry);
    if (!row || ordered.some(r => r.id === row.id)) return;
    const role = roles ? entry.slice(0, -row.text.length-3) : '';
    if (roles && (entry !== role + ' · ' + row.text || (role !== '___' && !roles.includes(role)))) return;
    ordered.push({ ...row, role: role === '___' ? '' : role });
  }
  if (ordered.length === rows.length) return { rows: ordered, roles };
}

export function ListEditor({ rows, roles, change }: { rows: Turn[]; roles?: string[]; change: (s: string) => void }) {
  const save = (next: Turn[]) => change(roles
    ? next.map(r => (r.role || '___') + ' · ' + r.text).join('\n')
    : next.map(r => r.id).join(', '));
  const move = (i: number, j: number) => {
    const next = rows.slice();
    next.splice(j, 0, ...next.splice(i,1));
    save(next);
  };
  return <div className="space-y-2">{rows.map((r,i) => <div key={r.id} className="rt-turn">
    <div className="flex-1">{roles && <select className="rt-input" aria-label={'Người nói lượt ' + (i+1)}
      value={r.role} onChange={e => save(rows.map(x => x === r ? { ...x, role: e.target.value } : x))}>
      <option value="">Chọn người nói</option>{roles.map(name => <option key={name}>{name}</option>)}
    </select>}<p>{r.id}. {r.text}</p></div>
    <button type="button" aria-label={'Đưa dòng ' + r.id + ' lên'} disabled={!i} onClick={() => move(i,i-1)}><ArrowUp size={18}/></button>
    <button type="button" aria-label={'Đưa dòng ' + r.id + ' xuống'} disabled={i+1===rows.length} onClick={() => move(i,i+1)}><ArrowDown size={18}/></button>
  </div>)}{!roles && <button type="button" className="rt-input" onClick={() => save(rows)}>Giữ thứ tự này</button>}</div>;
}
