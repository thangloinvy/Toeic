import { useEffect, useState, type RefObject } from 'react';
import type { VocabCardRecord } from '../../types';
import { speakEnglishWord } from '../../utils/vocabStudy';

function readingCue(sentence: string) {
  if (/\b(if|unless)\b/i.test(sentence)) return 'Tìm mệnh đề điều kiện và kết quả. Nếu đổi điều kiện thì kết quả thay đổi thế nào?';
  if (/\b(although|though|however|despite)\b/i.test(sentence)) return 'Hai ý nào đối lập nhau? Gạch chân từ nối và diễn đạt lại mỗi ý.';
  if (/\b(who|which|whose|whom)\b/i.test(sentence)) return 'Thử tìm mệnh đề quan hệ. Nó bổ nghĩa cho danh từ nào đứng trước?';
  if (/\b(have|has|had)\s+(?:\w+ed|been|gone|done|seen|taken|written)\b/i.test(sentence))
    return 'Kiểm tra dạng hoàn thành (have/has/had + V3). Hành động xảy ra trước mốc nào?';
  if (/\b(is|are|was|were|be|been)\s+(?:\w+ed|made|taken|sent|given|written)\b/i.test(sentence))
    return 'Thử phân tích cấu trúc bị động (be + V3). Chủ ngữ nhận hành động gì?';
  return 'Xác định chủ ngữ và động từ chính. Ai làm gì, vào lúc nào? Tìm chi tiết trong câu để chứng minh.';
}

export function ReadingAssistant({
  root,
  cards,
  allowListeningCloze = false,
}: {
  root: RefObject<HTMLDivElement | null>;
  cards: VocabCardRecord[];
  allowListeningCloze?: boolean;
}) {
  const [excerpt, setExcerpt] = useState<{ term: string; sentence: string }>();
  const [answer, setAnswer] = useState('');
  const [practice, setPractice] = useState(false);
  useEffect(() => {
    function update() {
      const selection = document.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return;
      const range = selection.getRangeAt(0);
      if (!root.current?.contains(range.commonAncestorContainer)) return;
      const term = selection.toString().trim().replace(/\s+/g, ' ');
      if (!term || term.length > 160 || !/[a-z]/i.test(term)) return;
      const parent = range.startContainer.parentElement?.closest('p, li, td, h3, h4, blockquote');
      const text = parent?.textContent?.replace(/\s+/g, ' ') ?? term;
      const sentence = text.split(/(?<=[.!?])\s+/).find(s => s.includes(term)) ?? term;
      setExcerpt({ term, sentence });
      setAnswer('');
      setPractice(false);
    }
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [root]);
  if (!excerpt) return <p className="bg-indigo-50 px-5 py-2 text-xs text-indigo-900">
    {allowListeningCloze
      ? 'Bôi đen từ hoặc câu để nghe, xem gợi ý ngữ pháp và luyện nghe điền từ còn thiếu.'
      : 'Bôi đen từ hoặc câu để xem nghĩa, gợi ý ngữ pháp và tô sáng bằng chứng theo từng câu.'}
  </p>;
  const { term, sentence } = excerpt;
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  const card = cards.find(c => (c.status ?? 'approved') === 'approved' && normalize(c.word) === normalize(term));
  const target = allowListeningCloze
    ? term === sentence
      ? term.match(/[a-z]{4,}/i)?.[0]
      : term
    : null;
  const showCloze = allowListeningCloze && practice && Boolean(target);
  return <aside className="bg-indigo-50 text-indigo-950 p-4 text-sm space-y-2 border-y border-indigo-200">
    <div className="flex justify-between gap-2">
      <b>{showCloze && target ? sentence.replace(target, '____') : term}</b>
      <button className="font-semibold underline shrink-0" onClick={() => setExcerpt(undefined)}>Đóng</button>
    </div>
    {!showCloze && card && <p>{card.toeic_meaning} · {card.example_sentence}</p>}
    <p className="text-xs">{readingCue(sentence)}</p>
    <div className="flex flex-wrap gap-2">
      {allowListeningCloze ? (
        <button type="button" className="rounded-lg bg-white px-3 py-2" onClick={() => speakEnglishWord(sentence)}>Nghe cả câu</button>
      ) : null}
      {allowListeningCloze && target ? (
        <button
          type="button"
          className="rounded-lg bg-indigo-700 text-white px-3 py-2"
          onClick={() => setPractice(!practice)}
        >
          {practice ? 'Xem lại' : 'Điền chỗ trống'}
        </button>
      ) : null}
    </div>
    {showCloze && target && <label className="flex items-center gap-2 flex-wrap">
      <input aria-label="Từ còn thiếu" value={answer} autoComplete="off" onChange={e => setAnswer(e.target.value)}
        className="rounded-lg border p-2 max-w-full bg-white" placeholder="Nhập từ còn thiếu" />
      <span role="status">{answer && (normalize(answer) === normalize(target) ? 'Đúng rồi!' : 'Đọc lại câu và thử tiếp.')}</span>
    </label>}
  </aside>;
}
