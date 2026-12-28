import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import type { VocabCardRecord } from '../../types';
import type { CefrLevel } from '../../types/speedReading';
import type { ProgressTimeRange } from '../../utils/unifiedStudentProgress';
import { nextVocabularyBand, summarizeVocabulary, VOCABULARY_BANDS } from '../../utils/vocabularyProgress';

interface Props {
  cards: readonly VocabCardRecord[];
  dueCount: number;
  currentLevel?: string | null;
  range: ProgressTimeRange;
  onOpen: () => void;
}

const number = new Intl.NumberFormat('vi-VN');

export function StudentVocabularyProgress({ cards, dueCount, currentLevel, range, onOpen }: Props) {
  const { total, mastered, added, distinctTerms } = useMemo(
    () => summarizeVocabulary(cards, range),
    [cards, range]
  );
  const next = nextVocabularyBand(currentLevel);
  const [selection, setSelection] = useState<CefrLevel>();
  const selected = VOCABULARY_BANDS.find((band) => band.level === selection) ?? next;

  return (
    <section aria-label="Tiến độ từ vựng" className="space-y-3 border-y border-[var(--fc-study-divider)] py-3 text-sm text-[var(--fc-study-text)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 className="inline-flex items-center gap-2 font-bold">
          <BookOpen aria-hidden="true" className="size-4 text-[var(--fc-study-primary)]" />
          Từ vựng
        </h3>
        <button type="button" onClick={onOpen}
          className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[var(--fc-study-primary)] hover:underline">
          {dueCount ? `Ôn ${number.format(dueCount)} thẻ đến hạn` : 'Mở kho từ vựng'}
          <ArrowRight aria-hidden="true" className="size-4" />
        </button>
      </div>
      {total ? (
        <div className="space-y-2 tabular-nums">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p><strong className="text-lg">{number.format(mastered)}/{number.format(total)}</strong> thẻ đã nhớ</p>
            <p className="text-xs font-semibold text-[var(--fc-study-primary)]">
              Đã thêm {number.format(added)} thẻ trong kỳ
            </p>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--fc-study-workspace)]" aria-hidden="true">
            <div className="h-full rounded-full bg-[var(--fc-study-success)]" style={{ width: `${100 * mastered / total}%` }} />
          </div>
          <p className="text-xs text-[var(--fc-study-muted)]">
            Kho hiện có {number.format(distinctTerms)} từ và cụm từ khác nhau. Thẻ đạt mức ghi nhớ từ 2/5 được tính là đã nhớ.
          </p>
        </div>
      ) : (
        <p className="text-[var(--fc-study-muted)]">Em chưa có thẻ nào. Hãy thêm từ đầu tiên để theo dõi mức ghi nhớ.</p>
      )}

      <div className="space-y-2">
        <h4 className="font-semibold">Số từ tiếng Anh tham khảo theo bậc CEFR</h4>
        <div role="group" aria-label="Chọn bậc CEFR để xem gợi ý luyện tập"
          className="grid grid-cols-2 min-[420px]:grid-cols-3 lg:grid-cols-6 gap-1.5">
          {VOCABULARY_BANDS.map((band) => (
            <button type="button" key={band.level}
              aria-pressed={selected === band}
              onClick={() => setSelection(band.level)}
              className="min-h-11 rounded-lg border border-[var(--fc-study-divider)] px-1 py-2 hover:bg-[var(--fc-study-workspace)] aria-pressed:border-[var(--fc-study-primary)] aria-pressed:bg-[var(--fc-study-selected)] aria-pressed:text-[var(--fc-study-primary)]">
              <span className="block font-bold">{band.level}</span>
              <span className="block text-xs tabular-nums">{band.range}</span>
            </button>
          ))}
        </div>
        <p aria-live="polite" className="text-xs leading-relaxed">
          {selected ? (
            <><strong>{selected === next ? 'Bậc tiếp theo · ' : ''}{selected.level}</strong> · {selected.tip}</>
          ) : 'Chọn một bậc để xem gợi ý luyện tập.'}
        </p>
        <p className="text-xs leading-relaxed text-[var(--fc-study-muted)]">
          Các khoảng trên ước tính số từ nhận biết trong 5.000 từ gốc thông dụng. Số thẻ đã nhớ không xác định bậc CEFR.
        </p>
        <details className="text-xs leading-relaxed text-[var(--fc-study-muted)]">
          <summary className="cursor-pointer py-2 font-semibold text-[var(--fc-study-primary)]">Cách đếm và nguồn tham khảo</summary>
          <p>
            Kho thẻ gộp các mục trùng chữ, bỏ qua viết hoa và khoảng trắng thừa. Bài đo X-Lex gộp các dạng biến đổi
            như <i>work</i> và <i>worked</i> vào cùng một mục từ. Mốc 5.000 là giới hạn của bài đo.
          </p>
          <p className="mt-1">
            Xem <a className="underline" href="https://www.mdpi.com/2226-471X/9/7/239" target="_blank" rel="noopener noreferrer">bảng 1, cột X-Lex theo Milton (2009)</a>
            {' '}và <a className="underline" href="https://rm.coe.int/cefr-companion-volume-with-new-descriptors-2020/16809ea0d4#page=131" target="_blank" rel="noopener noreferrer">mô tả vốn từ của Hội đồng châu Âu</a>.
          </p>
        </details>
      </div>
    </section>
  );
}
