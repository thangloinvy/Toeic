import type { ReadingChapterScope, ReadingSectionRecord } from '../../../types/reading';
import { resolveScope } from '../../reading/chapterScope';

export function ChapterScopeFields({ chapters, value, change, hostId, setHost, originalId, fixed }: {
  chapters: ReadingSectionRecord[]; value?: ReadingChapterScope;
  change: (scope?: ReadingChapterScope) => void; hostId: string; setHost: (id: string) => void;
  originalId: string; fixed: ReadonlySet<string>;
}) {
  const current = value && resolveScope(value, chapters, hostId);
  const options = chapters.filter(c => c.sort_order >= (current?.last?.sort_order ?? 0) &&
    (c.id === originalId || (!fixed.has(originalId) && !fixed.has(c.id))));
  function update(scope?: ReadingChapterScope) {
    change(scope);
    if (!scope) { setHost(originalId); return; }
    const { last, valid } = resolveScope(scope, chapters, hostId);
    if (!valid && last && !fixed.has(originalId) && !fixed.has(last.id)) setHost(last.id);
  }
  return <fieldset className="space-y-3 rounded-xl border border-fc-divider p-3 text-sm">
    <label className="block font-semibold">Phạm vi bài tập
      <select className="block w-full border rounded-lg p-2" value={value?.mode ?? ''}
        onChange={e => {
          const mode = e.target.value as ReadingChapterScope['mode'] | '';
          update(mode ? { mode, chapter_ids: mode === 'book' ? [] : [originalId],
            allow_reread: value?.allow_reread ?? true, require_read: value?.require_read ?? false } : undefined);
        }}>
        <option value="">Theo mục hiện tại</option>
        <option value="single">Một chương</option>
        <option value="multiple">Nhiều chương</option>
        <option value="book">Toàn sách</option>
      </select>
    </label>
    {value && <>
      {value.mode === 'book' ? <p>Tất cả {chapters.length} chương truyện theo thứ tự trong sách.</p> :
        <fieldset><legend className="font-semibold">Chương liên quan</legend>
          <div className="max-h-44 overflow-auto">
            {chapters.map(c => <label key={c.id} className="flex items-center gap-2 min-h-11">
              <input type={value.mode === 'single' ? 'radio' : 'checkbox'} name="chapter-sources"
                checked={value.chapter_ids?.includes(c.id) ?? false} onChange={e => {
                  const ids = current?.sources.map(s => s.id) ?? [];
                  update({ ...value, chapter_ids: value.mode === 'single' ? [c.id] :
                    e.target.checked ? [...ids, c.id] : ids.filter(id => id !== c.id) });
                }} />
              {c.title}{!c.is_unlocked && ' · Chưa mở'}
            </label>)}
          </div>
        </fieldset>}
      <label className="block font-semibold">Hiển thị sau
        <select className="block w-full border rounded-lg p-2" value={hostId} onChange={e => setHost(e.target.value)}>
          {!options.some(c => c.id === hostId) && <option value={hostId} disabled>Chọn chương cuối hoặc muộn hơn</option>}
          {options.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </label>
      <p className="text-xs text-fc-muted">Các bài trong cùng chương được nộp chung một lần và dùng chung điều kiện đọc. Nếu một bài tắt đọc lại, cả nhóm sẽ ẩn khung đối chiếu. Không chuyển bài giữa các chương đã có bản nháp hoặc bài nộp.</p>
      <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={value.allow_reread}
        onChange={e => change({ ...value, allow_reread: e.target.checked })} />Cho phép đọc lại khi làm bài</label>
      <label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={value.require_read}
        onChange={e => change({ ...value, require_read: e.target.checked })} />Yêu cầu đọc hết các chương trước khi làm</label>
      {value.require_read && current?.sources.some(s => !s.is_unlocked) &&
        <p role="status">Học sinh cần được mở tất cả chương đã chọn mới có thể làm bài.</p>}
    </>}
  </fieldset>;
}
