import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { VocabCardRecord } from '../../types';
import { generateEnglishLemmaCandidates } from '../../utils/englishLemmatizer';
import {
  lookupEnglishWordDefinition,
  type ReadingDictionaryLookupResult,
} from '../../utils/readingDictionaryLookup';
import { speakEnglishWord } from '../../utils/vocabStudy';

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
  const [dictLookup, setDictLookup] = useState<ReadingDictionaryLookupResult | null>(null);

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

  const termCandidates = useMemo(
    () => (excerpt ? generateEnglishLemmaCandidates(excerpt.term) : []),
    [excerpt]
  );

  const card = useMemo(() => {
    if (!excerpt || termCandidates.length === 0) return undefined;
    const candidateSet = new Set(termCandidates);
    return cards.find((c) => {
      if ((c.status ?? 'approved') !== 'approved') return false;
      const cardCandidates = generateEnglishLemmaCandidates(c.word);
      return cardCandidates.some((cand) => candidateSet.has(cand));
    });
  }, [cards, excerpt, termCandidates]);

  useEffect(() => {
    if (!excerpt || excerpt.term.includes(' ') || excerpt.term.length > 40) {
      setDictLookup(null);
      return;
    }
    let cancelled = false;
    void lookupEnglishWordDefinition(excerpt.term).then((res) => {
      if (!cancelled) setDictLookup(res);
    });
    return () => {
      cancelled = true;
    };
  }, [excerpt]);

  if (!excerpt) {
    return (
      <p className="bg-fc-selected px-5 py-2 text-xs text-fc-pressed">
        {allowListeningCloze
          ? 'Bôi đen từ hoặc câu để nghe phát âm, tra từ gốc (lemma), đối chiếu thẻ SRS và luyện nghe điền từ.'
          : 'Bôi đen từ hoặc cụm từ để tra từ gốc (lemma), phiên âm và đối chiếu thẻ từ vựng SRS của em.'}
      </p>
    );
  }

  const { term, sentence } = excerpt;
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  const target = allowListeningCloze
    ? term === sentence
      ? term.match(/[a-z]{4,}/i)?.[0]
      : term
    : null;
  const showCloze = allowListeningCloze && practice && Boolean(target);

  return (
    <aside className="bg-fc-selected text-fc-pressed p-4 text-sm space-y-2 border-y border-fc-selected-border">
      <div className="flex justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2 min-w-0">
          <b>{showCloze && target ? sentence.replace(target, '____') : term}</b>
          {!showCloze && dictLookup?.matchedLemma ? (
            <span className="text-xs font-semibold text-fc-hover">
              (gốc: {dictLookup.matchedLemma})
            </span>
          ) : null}
          {!showCloze && dictLookup?.phonetic ? (
            <span className="text-xs font-mono text-fc-hover">{dictLookup.phonetic}</span>
          ) : null}
        </div>
        <button
          type="button"
          className="font-semibold underline shrink-0"
          onClick={() => setExcerpt(undefined)}
        >
          Đóng
        </button>
      </div>
      {!showCloze && card ? (
        <p className="text-xs leading-relaxed">
          <span className="font-bold text-fc-success-ink">Trong bộ SRS ({card.word}):</span>{' '}
          {card.toeic_meaning}
          {card.example_sentence ? ` · ${card.example_sentence}` : ''}
        </p>
      ) : null}
      {!showCloze && dictLookup?.definitionEn ? (
        <p className="text-xs text-fc-pressed/90 leading-relaxed">
          {dictLookup.partOfSpeech ? <em className="mr-1">({dictLookup.partOfSpeech})</em> : null}
          {dictLookup.definitionEn}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {allowListeningCloze ? (
          <button
            type="button"
            className="rounded-lg bg-white px-3 py-2 text-xs font-semibold"
            onClick={() => speakEnglishWord(sentence)}
          >
            Nghe cả câu
          </button>
        ) : (
          <button
            type="button"
            className="rounded-lg bg-white px-3 py-2 text-xs font-semibold"
            onClick={() => speakEnglishWord(term)}
          >
            Nghe phát âm
          </button>
        )}
        {allowListeningCloze && target ? (
          <button
            type="button"
            className="rounded-lg bg-fc-hover text-white px-3 py-2 text-xs font-semibold"
            onClick={() => setPractice(!practice)}
          >
            {practice ? 'Xem lại' : 'Điền chỗ trống'}
          </button>
        ) : null}
      </div>
      {showCloze && target ? (
        <label className="flex items-center gap-2 flex-wrap">
          <input
            aria-label="Từ còn thiếu"
            value={answer}
            autoComplete="off"
            onChange={(e) => setAnswer(e.target.value)}
            className="rounded-lg border p-2 max-w-full bg-white"
            placeholder="Nhập từ còn thiếu"
          />
          <span role="status">
            {answer && (normalize(answer) === normalize(target) ? 'Đúng rồi!' : 'Đọc lại câu và thử tiếp.')}
          </span>
        </label>
      ) : null}
    </aside>
  );
}
