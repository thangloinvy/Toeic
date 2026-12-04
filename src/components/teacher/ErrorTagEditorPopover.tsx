import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Pencil,
  Plus,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  ALL_ERROR_TAG_IDS,
  ERROR_CATEGORY_META,
  ERROR_TAXONOMY,
  ErrorTagCategory,
  getTagColorToken,
  getTagLabel,
  getTagShortLabel,
  getTagsForPart,
  normalizeErrorTagList,
  normalizeLegacyTag,
} from '../../constants/errorTaxonomy';
import { ErrorBankRecord, ErrorTag } from '../../types';
import { Modal } from '../ui/Modal';

interface ErrorTagBadgesAndActionsProps {
  item: ErrorBankRecord;
  compact?: boolean;
  onVerify: (id: string) => Promise<void>;
  onSaveTags: (
    id: string,
    payload: {
      error_tags: ErrorTag[];
      primary_tag?: ErrorTag | null;
      teacher_note?: string;
    }
  ) => Promise<void>;
}

export const ErrorTagBadgesAndActions: React.FC<ErrorTagBadgesAndActionsProps> = ({
  item,
  compact = false,
  onVerify,
  onSaveTags,
}) => {
  const [editorOpen, setEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const normalizedTags = useMemo(
    () => normalizeErrorTagList(item.error_tags ?? [], item.part),
    [item.error_tags, item.part]
  );
  const primaryTag = useMemo(
    () =>
      item.primary_tag
        ? normalizeLegacyTag(item.primary_tag, item.part)
        : (normalizedTags[0] ?? ''),
    [item.primary_tag, item.part, normalizedTags]
  );

  const [draftTags, setDraftTags] = useState<string[]>(normalizedTags);
  const [draftPrimary, setDraftPrimary] = useState<string>(primaryTag);
  const [customInput, setCustomInput] = useState('');

  const openEditor = () => {
    setDraftTags(normalizedTags);
    setDraftPrimary(primaryTag || normalizedTags[0] || '');
    setCustomInput('');
    setEditorOpen(true);
  };

  const toggleDraftTag = (tagId: string) => {
    setDraftTags((prev) => {
      if (prev.includes(tagId)) {
        const next = prev.filter((t) => t !== tagId);
        if (draftPrimary === tagId) {
          setDraftPrimary(next[0] ?? '');
        }
        return next;
      }
      const next = [...prev, tagId];
      if (!draftPrimary) setDraftPrimary(tagId);
      return next;
    });
  };

  const handleAddCustomTag = () => {
    const clean = customInput.trim();
    if (!clean) return;
    if (!draftTags.includes(clean)) {
      setDraftTags((prev) => [...prev, clean]);
      if (!draftPrimary) setDraftPrimary(clean);
    }
    setCustomInput('');
  };

  const handleConfirmSave = async () => {
    setBusy(true);
    try {
      await onSaveTags(item.id, {
        error_tags: draftTags,
        primary_tag: draftPrimary || draftTags[0] || null,
      });
      setEditorOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickVerify = async () => {
    setBusy(true);
    try {
      await onVerify(item.id);
    } finally {
      setBusy(false);
    }
  };

  const isAutoUnverified =
    (item.tag_source ?? 'auto') === 'auto' && !item.tag_verified;
  const conf = Number(item.auto_confidence ?? 0);

  const recommendedForPart = useMemo(() => getTagsForPart(item.part), [item.part]);
  const otherTagsByCategory = useMemo(() => {
    const partSet = new Set(recommendedForPart.map((m) => m.id));
    const grouped = new Map<ErrorTagCategory, typeof recommendedForPart>();
    for (const id of ALL_ERROR_TAG_IDS) {
      if (partSet.has(id)) continue;
      const meta = ERROR_TAXONOMY[id];
      const list = grouped.get(meta.category) ?? [];
      list.push(meta);
      grouped.set(meta.category, list);
    }
    return Array.from(grouped.entries()).sort(
      (a, b) => ERROR_CATEGORY_META[a[0]].order - ERROR_CATEGORY_META[b[0]].order
    );
  }, [recommendedForPart]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Status badge */}
        {item.tag_verified ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" />
            <span>{item.tag_source === 'teacher' ? 'GV đã sửa' : 'Đã duyệt'}</span>
          </span>
        ) : isAutoUnverified && normalizedTags.length > 0 ? (
          conf >= 0.85 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
              <Sparkles className="w-3 h-3" />
              <span>Tự động · Tin cậy cao ({Math.round(conf * 100)}%)</span>
            </span>
          ) : conf >= 0.65 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-violet-50 text-violet-800 border border-violet-200">
              <Sparkles className="w-3 h-3" />
              <span>Tự động · Nên kiểm tra ({Math.round(conf * 100)}%)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
              <AlertTriangle className="w-3 h-3" />
              <span>Tự động · Cần GV kiểm tra</span>
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
            Chưa gắn nhãn
          </span>
        )}

        {/* Active tag chips */}
        {normalizedTags.map((tagId) => {
          const isPrimary = tagId === primaryTag;
          return (
            <span
              key={tagId}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getTagColorToken(
                tagId
              )}`}
              title={getTagLabel(tagId)}
            >
              {isAutoUnverified ? <Sparkles className="w-2.5 h-2.5 opacity-70" /> : null}
              {isPrimary ? <Star className="w-2.5 h-2.5 fill-current" /> : null}
              <span>{compact ? getTagShortLabel(tagId) : getTagLabel(tagId)}</span>
            </span>
          );
        })}

        {/* Quick 1-click Verify & Edit buttons */}
        {!item.tag_verified && normalizedTags.length > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleQuickVerify()}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors"
          >
            <Check className="w-3 h-3" />
            <span>Đúng rồi</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={openEditor}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
        >
          <Pencil className="w-3 h-3" />
          <span>{item.tag_verified ? 'Sửa' : 'Sửa nhãn'}</span>
        </button>
      </div>

      {/* Auto-tag reason hint */}
      {isAutoUnverified && item.auto_tag_reason ? (
        <p className="text-[11px] text-slate-500 leading-relaxed">
          <span className="font-semibold text-slate-600">Lý do máy gắn:</span>{' '}
          {item.auto_tag_reason}
        </p>
      ) : null}

      {/* Tag Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={`Chỉnh sửa nhãn lỗi · Part ${item.part}`}
        subtitle={`Nguồn: ${item.source_label} • Bấm biểu tượng ★ để chọn nhãn gốc rễ chính (primary_tag)`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          {Array.isArray(item.auto_tags) && item.auto_tags.length > 0 ? (
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
              <b>Nhãn máy đề xuất ban đầu:</b>{' '}
              {item.auto_tags.map((t) => getTagShortLabel(t)).join(', ')}
              {item.auto_tag_reason ? ` — ${item.auto_tag_reason}` : ''}
            </div>
          ) : null}

          {/* Selected tags with Primary Star selector */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Nhãn đang chọn ({draftTags.length}) — Bấm ★ để đặt làm Nhãn chính:
            </div>
            {draftTags.length === 0 ? (
              <div className="text-xs text-slate-400">Chưa chọn nhãn nào.</div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {draftTags.map((t) => {
                  const isPrimary = t === draftPrimary;
                  return (
                    <div
                      key={t}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${getTagColorToken(
                        t
                      )}`}
                    >
                      <button
                        type="button"
                        onClick={() => setDraftPrimary(t)}
                        title="Đặt làm nhãn gốc rễ chính"
                        className="hover:scale-110 transition-transform"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            isPrimary ? 'fill-amber-500 text-amber-600' : 'opacity-40'
                          }`}
                        />
                      </button>
                      <span>{getTagLabel(t)}</span>
                      <button
                        type="button"
                        onClick={() => toggleDraftTag(t)}
                        className="ml-0.5 opacity-60 hover:opacity-100 font-bold"
                        title="Bỏ nhãn này"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Priority group: Tags matching this question's Part */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wide text-indigo-700">
              Đề xuất phù hợp nhất cho Part {item.part}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recommendedForPart.map((meta) => {
                const active = draftTags.includes(meta.id);
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => toggleDraftTag(meta.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Remaining categories */}
          <div className="space-y-3 max-h-56 overflow-y-auto pr-1 border-t border-slate-100 pt-3">
            {otherTagsByCategory.map(([cat, list]) => (
              <div key={cat} className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  {ERROR_CATEGORY_META[cat].label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((meta) => {
                    const active = draftTags.includes(meta.id);
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() => toggleDraftTag(meta.id)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {meta.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Custom tag input */}
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomTag();
                }
              }}
              placeholder="Hoặc gõ thêm nhãn tùy chỉnh của giáo viên..."
              className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              onClick={handleAddCustomTag}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm</span>
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{busy ? 'Đang lưu...' : 'Lưu nhãn & Xác nhận'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
