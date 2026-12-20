import React from 'react';
import {
  READING_CATEGORY_LABELS,
  type ReadingSectionCategory,
  type ReadingSectionRecord,
} from '../../../types';
import { Modal } from '../../ui/Modal';

export interface ReadingSectionEditorModalProps {
  open: boolean;
  editingSectionTarget: ReadingSectionRecord | null;
  category: ReadingSectionCategory;
  title: string;
  sortOrder: number;
  onCategoryChange: (cat: ReadingSectionCategory) => void;
  onTitleChange: (title: string) => void;
  onSortOrderChange: (sortOrder: number) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function shortSectionBadgeTitle(title: string): string {
  const m = title.match(/^Chapter\s+(\d+)$/i);
  if (m) return `Ch.${m[1]}`;
  if (/Think Ahead/i.test(title)) return 'Think';
  if (/Vocabulary/i.test(title)) return 'Vocab';
  if (/Language/i.test(title)) return 'Lang';
  if (/Discussion/i.test(title)) return 'Discuss';
  if (/Project/i.test(title)) return 'Project';
  return title.length > 10 ? `${title.slice(0, 9)}…` : title;
}

export const ReadingSectionEditorModal: React.FC<ReadingSectionEditorModalProps> = ({
  open,
  editingSectionTarget,
  category,
  title,
  sortOrder,
  onCategoryChange,
  onTitleChange,
  onSortOrderChange,
  onClose,
  onSubmit,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingSectionTarget
          ? `Chỉnh sửa chương — ${editingSectionTarget.title}`
          : 'Thêm chương / mục mới vào sách'
      }
    >
      <form onSubmit={onSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nhóm mục (Category)
          </label>
          <select
            value={category}
            onChange={(e) => onCategoryChange(e.target.value as ReadingSectionCategory)}
            className="w-full px-3 py-2 text-sm border border-[var(--atelier-rule)] rounded-lg bg-white"
          >
            {Object.entries(READING_CATEGORY_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-9">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tiêu đề chương / mục *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="VD: Chapter 10"
              className="w-full px-3 py-2 text-sm border border-[var(--atelier-rule)] rounded-lg"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Thứ tự
            </label>
            <input
              type="number"
              min={1}
              value={sortOrder}
              onChange={(e) => onSortOrderChange(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 text-sm border border-[var(--atelier-rule)] rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 border border-[var(--atelier-rule)] rounded-lg"
          >
            Hủy
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] rounded-lg"
          >
            {editingSectionTarget ? 'Lưu chương' : 'Thêm mục'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
