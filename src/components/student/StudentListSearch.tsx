import { useRef } from 'react';
import { Search, X } from 'lucide-react';

interface Props {
  label: string;
  placeholder: string;
  value: string;
  onChange: (query: string) => void;
  autoFocus?: boolean;
}

export function StudentListSearch({ label, placeholder, value, onChange, autoFocus }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="student-list-search flex min-w-0 items-center gap-2 rounded-xl pl-3">
      <Search size={16} aria-hidden="true" className="shrink-0" />
      <input ref={input} type="text" role="searchbox" enterKeyHint="search" autoComplete="off"
        aria-label={label} autoFocus={autoFocus} placeholder={placeholder} value={value}
        className="min-h-11 min-w-0 flex-1 bg-transparent text-base"
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape' && value) {
            event.stopPropagation();
            onChange('');
          } else if (event.key === 'Enter' && window.matchMedia('(pointer: coarse)').matches) {
            event.currentTarget.blur();
          }
        }} />
      {value && (
        <button type="button" aria-label="Xóa từ khóa" className="grid size-11 shrink-0 place-items-center rounded-xl"
          onClick={() => { onChange(''); input.current?.focus(); }}>
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
