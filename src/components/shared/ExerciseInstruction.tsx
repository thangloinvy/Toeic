import { createContext, useContext, useState, type ReactNode } from 'react';
import { Languages } from 'lucide-react';
import './exerciseInstruction.css';

type Language = 'en' | 'vi';

// An exercise with several steps can give all its hints a single language switch.
// This state belongs to the mounted exercise, never to the answer or student profile.
export const InstructionLanguage = createContext<Language | null>(null);

export function useInstructionLanguage() {
  const group = useContext(InstructionLanguage);
  const [local, setLocal] = useState<Language>('en');
  const lang = group ?? local;
  const vi = lang === 'vi';
  const target = vi ? 'en' : 'vi';
  const label = vi ? 'Show instructions in English' : 'Xem hướng dẫn bằng tiếng Việt';
  const toggle = group === null && (
    <button type="button" className="fc-instruction-toggle" lang={target}
      aria-label={label} title={label}
      onKeyDown={event => {
        // Keep Enter and Space on the button out of the exercise shortcuts.
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      }}
      onClick={event => {
        // Some instructions live inside a tappable flashcard or question.
        event.stopPropagation();
        setLocal(target);
      }}>
      <Languages size={16} aria-hidden />
      {vi ? 'English' : 'Tiếng Việt'}
    </button>
  );
  return { lang, vi, toggle };
}

export function ExerciseInstruction({ en, vi }: { en: ReactNode; vi: ReactNode }) {
  const { lang, toggle } = useInstructionLanguage();
  const text = <span lang={lang}>{lang === 'vi' ? vi : en}</span>;
  return toggle ? <span className="fc-instruction">{text}{toggle}</span> : text;
}
