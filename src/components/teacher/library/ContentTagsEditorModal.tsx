import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Tag } from 'lucide-react';
import { Modal } from '../../ui/Modal';
import {
  TAG_CATEGORY_META,
  TAG_CATEGORY_ORDER,
  type LibraryTagCategory,
} from '../../../types/library';
import {
  formatStructuredTag,
  normalizeTagList,
  parseStructuredTag,
  toggleStructuredTag,
} from '../../../utils/contentLibrary';
import { LibraryTagChips } from './LibraryTagChips';

interface ContentTagsEditorModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  initialTags: readonly string[];
  onSave: (nextTags: string[]) => Promise<void>;
}

export const ContentTagsEditorModal: React.FC<ContentTagsEditorModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  initialTags,
  onSave,
}) => {
  const [tags, setTags] = useState<string[]>([]);
  const [customCategory, setCustomCategory] = useState<LibraryTagCategory>('topic');
  const [customInput, setCustomInput] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTags(normalizeTagList(initialTags));
      setCustomInput('');
      setCustomCategory('topic');
    }
  }, [open, initialTags]);

  const isSelected = (category: LibraryTagCategory, value: string) => {
    const target = parseStructuredTag(formatStructuredTag(category, value));
    const targetKey = `${target.category}:${target.value.toLowerCase()}`;
    return tags.some((t) => {
      const p = parseStructuredTag(t);
      return `${p.category}:${p.value.toLowerCase()}` === targetKey;
    });
  };

  const addCustomTag = () => {
    const clean = customInput.trim();
    if (!clean) return;
    const formatted = formatStructuredTag(customCategory, clean);
    setTags((prev) => normalizeTagList([...prev, formatted]));
    setCustomInput('');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(normalizeTagList(tags));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Gắn tag · ${title}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {subtitle ? (
          <p className="text-xs text-[var(--fc-ui-muted)]">{subtitle}</p>
        ) : null}

        {/* Current selected tags */}
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fc-ui-text)]">
              <Tag className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" aria-hidden="true" />
              <span>Tag đang gắn ({tags.length})</span>
            </span>
            {tags.length > 0 ? (
              <button
                type="button"
                onClick={() => setTags([])}
                className="text-xs font-semibold text-[var(--fc-study-error)] hover:underline"
              >
                Xóa tất cả
              </button>
            ) : null}
          </div>
          {tags.length > 0 ? (
            <LibraryTagChips
              tags={tags}
              size="sm"
              onRemove={(raw) => setTags((prev) => prev.filter((t) => t !== raw))}
            />
          ) : (
            <p className="text-xs italic text-[var(--fc-ui-muted)]">
              Chưa gắn tag nào. Chọn nhanh ở bên dưới hoặc gõ tag riêng.
            </p>
          )}
        </div>

        {/* Quick add custom tag */}
        <form
          className="flex flex-wrap sm:flex-nowrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addCustomTag();
          }}
        >
          <select
            aria-label="Nhóm tag"
            value={customCategory}
            onChange={(e) => setCustomCategory(e.target.value as LibraryTagCategory)}
            className="min-h-[44px] rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)]"
          >
            {TAG_CATEGORY_ORDER.map((cat) => (
              <option key={cat} value={cat}>
                {TAG_CATEGORY_META[cat].shortLabel}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder={TAG_CATEGORY_META[customCategory].placeholder}
            className="min-h-[44px] flex-1 min-w-[160px] rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-sm text-[var(--fc-ui-text)]"
          />
          <button
            type="submit"
            disabled={!customInput.trim()}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-[var(--fc-radius-button)] border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3.5 text-xs font-bold text-[var(--fc-study-primary)] disabled:opacity-45"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm tag</span>
          </button>
        </form>

        {/* Preset groups */}
        <div className="space-y-3 max-h-[38vh] overflow-y-auto pr-1">
          {TAG_CATEGORY_ORDER.map((category) => {
            const meta = TAG_CATEGORY_META[category];
            return (
              <div key={category} className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                  {meta.label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {meta.presets.map((preset) => {
                    const active = isSelected(category, preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setTags((prev) => toggleStructuredTag(prev, category, preset))
                        }
                        className={`min-h-9 rounded-full border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white'
                            : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] hover:bg-[var(--fc-study-selected)]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[44px] rounded-[var(--fc-radius-button)] border border-[var(--fc-ui-divider)] bg-white px-4 text-sm font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--fc-radius-button)] bg-[var(--fc-study-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-55"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : null}
            <span>Lưu tag</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
