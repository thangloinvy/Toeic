import React from 'react';
import { Shuffle } from 'lucide-react';
import { VocabStudyDirection } from '../../utils/vocabStudy';

interface StudyDirectionSelectorProps {
  value: VocabStudyDirection;
  onChange: (direction: VocabStudyDirection) => void;
  size?: 'sm' | 'md';
  showDescriptions?: boolean;
}

const OPTIONS: Array<{
  id: VocabStudyDirection;
  label: string;
  shortDesc: string;
  isMixed?: boolean;
}> = [
  {
    id: 'en_to_vi',
    label: '🇬🇧 Anh ➔ 🇻🇳 Việt',
    shortDesc: 'Hiện từ tiếng Anh, đoán nghĩa Việt',
  },
  {
    id: 'vi_media_to_en',
    label: '🇻🇳 Việt ➔ 🇬🇧 Anh',
    shortDesc: 'Hiện nghĩa Việt, đoán từ tiếng Anh',
  },
  {
    id: 'mixed',
    label: '🔀 Trộn 2 chiều',
    shortDesc: 'Từ mới Anh➔Việt · Ôn tập Việt➔Anh',
    isMixed: true,
  },
];

export const StudyDirectionSelector: React.FC<StudyDirectionSelectorProps> = ({
  value,
  onChange,
  size = 'md',
  showDescriptions = false,
}) => {
  const isSm = size === 'sm';

  return (
    <div
      className={`inline-flex flex-wrap items-center bg-slate-100 border border-slate-200 rounded-xl ${
        isSm ? 'p-0.5 gap-0.5' : 'p-1 gap-1'
      }`}
      role="tablist"
      aria-label="Chọn chiều học Flashcard"
    >
      {OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={`${opt.label} (${opt.shortDesc})`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(opt.id);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg font-semibold transition-all ${
              isSm ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${
              active
                ? 'bg-white text-indigo-700 shadow-xs border border-indigo-200/80'
                : 'text-slate-600 hover:text-slate-900 border border-transparent'
            }`}
          >
            {opt.isMixed ? <Shuffle className={isSm ? 'w-3 h-3' : 'w-3.5 h-3.5'} /> : null}
            <span>{opt.label}</span>
            {showDescriptions && !isSm ? (
              <span
                className={`hidden md:inline font-normal ${
                  active ? 'text-indigo-500' : 'text-slate-400'
                }`}
              >
                • {opt.shortDesc}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};
