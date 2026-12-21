import { ContextMascot } from '../mascots/ContextMascot';
// Lucian UX/UI Prompt #275 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#275
import { useEffect, useState, type RefObject } from 'react';
import { List } from 'lucide-react';
import { parseStoryInlineTokens, type StoryBlock } from '../../utils/readingStoryParser';

export type StoryJump = { index: number; label: string; nested?: boolean };

export function getStoryJumps(blocks: readonly StoryBlock[]): StoryJump[] {
  const headings: StoryJump[] = [];
  const paragraphs: StoryJump[] = [];
  let words = 0;
  for (const [index, block] of blocks.entries()) {
    if (block.kind === 'heading') {
      const label = parseStoryInlineTokens(block.text).map(token => 'text' in token ? token.text : ' ').join('').trim();
      if (label) headings.push({ index, label, nested: block.level > 2 });
    } else if (block.kind === 'paragraph') {
      words += block.text.trim().split(/\s+/u).filter(Boolean).length;
      paragraphs.push({ index, label: `Đoạn ${paragraphs.length + 1}` });
    }
  }
  if (headings.length >= 2) return headings;
  if (paragraphs.length < 6 || (paragraphs.length < 12 && words < 420)) return [];
  const first = headings.at(0);
  const stride = Math.ceil(paragraphs.length / 5);
  const jumps = paragraphs.filter((_, index) => index % stride === 0 &&
    (!first || Math.abs(paragraphs[index].index - first.index) > 1));
  if (first) jumps.push(first);
  return jumps.sort((a,b) => a.index - b.index);
}

interface ReadingStoryContentsProps {
  compact?: boolean;
  jumps: readonly StoryJump[];
  storyRoot: RefObject<HTMLDivElement | null>;
  idForJump: (index: number) => string;
  theme: 'light' | 'dark' | 'sepia';
}

export function ReadingStoryContents({ jumps, storyRoot, idForJump, theme, compact }: ReadingStoryContentsProps) {
  const [current, setCurrent] = useState<number | null>(null);
  useEffect(() => {
    const root = storyRoot.current;
    if (!root) return;
    let frame = 0;
    const inspect = () => {
      frame = 0;
      const rect = root.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
        setCurrent(null);
        return;
      }
      // When the panel itself scrolls, use its visible top, not the page top.
      const scrollPanel = root.scrollHeight > root.clientHeight + 2 &&
        /auto|scroll/u.test(getComputedStyle(root).overflowY);
      const currentLine = Math.max(scrollPanel ? rect.top : 0, 0) + (scrollPanel ? 32 : 80);
      const candidates = jumps.flatMap(jump => {
        const target = document.getElementById(idForJump(jump.index));
        return target && root.contains(target) ? [{ index: jump.index, top: target.getBoundingClientRect().top }] : [];
      });
      setCurrent(candidates.findLast(candidate => candidate.top <= currentLine)?.index ?? null);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(inspect); };
    schedule();
    root.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      root.removeEventListener('scroll', schedule);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [jumps, storyRoot, idForJump]);

  const panelTone = theme === 'dark' ? 'border-fc-muted bg-[#21242D] text-fc-on-primary'
    : theme === 'sepia' ? 'border-[#E4D7BE] bg-[#F3E9D6] text-[#2B2118]'
      : 'border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] text-[var(--fc-ui-text)]';
  const activeTone = theme === 'dark' ? 'bg-fc-muted text-white' :
    theme === 'sepia' ? 'bg-[#E4D7BE] text-[#1F160E]' : 'bg-[var(--fc-ui-workspace)]';
  return (
    <nav aria-label="Mục lục bài đọc" data-testid="reading-story-contents"
      className={compact ? "edition-contents" : `px-4 py-2.5 border-b ${panelTone}`}>
      <details
        data-escape-disclosure={compact || undefined}
        onKeyDown={event => {
          if (!compact || event.key !== 'Escape' || !event.currentTarget.open) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }}
        onBlur={event => {
          if (compact && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }}
      >
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold [list-style:revert]">
          <List className="ms-1 me-2 inline size-4 align-middle" aria-hidden="true" />Mục lục<span className={compact ? "sr-only" : undefined}> bài đọc</span>
          {!compact && <ContextMascot kind="focus" className="ml-auto hidden size-9 align-middle lg:inline-block" />}
        </summary>
        <ul className={`flex max-h-56 flex-col overflow-y-auto py-1 ${compact ? panelTone : ""}`}>
          {jumps.map(jump => (
            <li key={jump.index} className={jump.nested ? 'ps-3' : undefined}>
              <a href={`#${idForJump(jump.index)}`}
                aria-current={current === jump.index ? 'location' : undefined}
                className={`flex min-h-11 items-center rounded px-2 py-1.5 text-sm underline underline-offset-4 break-words [overflow-wrap:anywhere] ${current === jump.index ? activeTone : ''}`}
                onClick={event => {
                  // A native, keyboard-activatable link, but leave the app's hash route intact.
                  event.preventDefault();
                  const target = document.getElementById(idForJump(jump.index));
                  if (!target || !storyRoot.current?.contains(target)) return;
                  if (compact) event.currentTarget.closest('details')?.removeAttribute('open');
                  target.focus({ preventScroll: true });
                  target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
                }}>
                {jump.label}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}
