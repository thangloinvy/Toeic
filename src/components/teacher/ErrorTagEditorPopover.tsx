import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import {
  ALL_ERROR_TAG_IDS,
  ERROR_CATEGORY_META,
  ERROR_TAXONOMY,
  ErrorTagCategory,
  getPartTagGroups,
  getTagColorToken,
  getTagDimension,
  getTagLabel,
  getTagShortLabel,
  isBehaviorSignalTag,
  isLinguisticTag,
  normalizeAndMigrateLegacyTags,
  normalizeLegacyTag,
} from '../../constants/errorTaxonomy';
import { ErrorBankRecord, ErrorTag } from '../../types';
import { autoTagErrorQuestion } from '../../utils/errorAutoTagger';
import { analyzeListeningError } from '../../utils/listeningErrorAnalyzer';
import { parsePart2Script } from '../../utils/listeningScriptParser';
import { Modal } from '../ui/Modal';

export interface QuestionBehaviorTelemetry {
  switchedCorrectToWrong?: boolean;
  initialOption?: string | null;
  selectedOption?: string | null;
  isLuckyGuess?: boolean;
  isUnanswered?: boolean;
  audioReplayCount?: number;
  timeSpentSeconds?: number;
}

interface ErrorTagBadgesAndActionsProps {
  item: ErrorBankRecord;
  compact?: boolean;
  resolvedScript?: string | null;
  telemetry?: QuestionBehaviorTelemetry;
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

interface SmartTagSuggestion {
  tagId: string;
  label: string;
  rationale: string;
  dimension: 'root_cause' | 'distractor_trap' | 'custom';
}

export const ErrorTagBadgesAndActions: React.FC<ErrorTagBadgesAndActionsProps> = ({
  item,
  compact = false,
  resolvedScript,
  telemetry,
  onVerify,
  onSaveTags,
}) => {
  const [editorOpen, setEditorOpen] = useState(false);
  const [showOtherCatalogs, setShowOtherCatalogs] = useState(false);
  const [busy, setBusy] = useState(false);

  const migratedAllTags = useMemo(
    () =>
      normalizeAndMigrateLegacyTags(item.error_tags ?? [], {
        part: item.part,
        questionText: item.question_text,
        explanation: item.explanation,
      }),
    [item.error_tags, item.part, item.question_text, item.explanation]
  );

  // Tách riêng thẻ ngôn ngữ và tín hiệu hành vi
  const linguisticTags = useMemo(
    () => migratedAllTags.filter((t) => isLinguisticTag(t)),
    [migratedAllTags]
  );

  const primaryTag = useMemo(() => {
    const raw = item.primary_tag
      ? normalizeLegacyTag(item.primary_tag, item.part, {
          questionText: item.question_text,
        })
      : '';
    if (raw && isLinguisticTag(raw)) return raw;
    return (
      linguisticTags.find((t) => getTagDimension(t) === 'root_cause') ??
      linguisticTags[0] ??
      ''
    );
  }, [item.primary_tag, item.part, item.question_text, linguisticTags]);

  const [draftTags, setDraftTags] = useState<string[]>(linguisticTags);
  const [draftPrimary, setDraftPrimary] = useState<string>(primaryTag);
  const [customInput, setCustomInput] = useState('');

  const openEditor = () => {
    setDraftTags(linguisticTags);
    setDraftPrimary(
      primaryTag ||
        linguisticTags.find((t) => getTagDimension(t) === 'root_cause') ||
        linguisticTags[0] ||
        ''
    );
    setCustomInput('');
    setShowOtherCatalogs(false);
    setEditorOpen(true);
  };

  const promoteDefaultPrimary = (list: string[], currentPrimary: string) => {
    if (currentPrimary && list.includes(currentPrimary)) return currentPrimary;
    return (
      list.find((t) => getTagDimension(t) === 'root_cause') ?? list[0] ?? ''
    );
  };

  const toggleDraftTag = (tagId: string) => {
    setDraftTags((prev) => {
      if (prev.includes(tagId)) {
        const next = prev.filter((t) => t !== tagId);
        if (draftPrimary === tagId) {
          setDraftPrimary(promoteDefaultPrimary(next, ''));
        }
        return next;
      }
      const next = [...prev, tagId];
      if (!draftPrimary) {
        setDraftPrimary(tagId);
      } else if (
        getTagDimension(tagId) === 'root_cause' &&
        getTagDimension(draftPrimary) !== 'root_cause'
      ) {
        // Tự động ưu tiên Nguyên nhân gốc làm nhãn chính nếu hiện tại đang tạm để Bẫy làm chính
        setDraftPrimary(tagId);
      }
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
      const cleanTags = draftTags.filter((t) => !isBehaviorSignalTag(t));
      const resolvedPrimary =
        draftPrimary && cleanTags.includes(draftPrimary)
          ? draftPrimary
          : promoteDefaultPrimary(cleanTags, '');
      await onSaveTags(item.id, {
        error_tags: cleanTags,
        primary_tag: resolvedPrimary || null,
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

  // Tín hiệu hành vi tự động (Chỉ đọc — tách hoàn toàn khỏi thẻ ngôn ngữ)
  const behaviorSignals = useMemo(() => {
    const pills: Array<{ id: string; label: string; tone: 'rose' | 'amber' | 'sky' }> = [];
    const seen = new Set<string>();
    const addPill = (id: string, label: string, tone: 'rose' | 'amber' | 'sky') => {
      if (seen.has(id)) return;
      seen.add(id);
      pills.push({ id, label, tone });
    };

    const switched =
      telemetry?.switchedCorrectToWrong ||
      migratedAllTags.includes('beh_changed_right_wrong');
    if (switched) {
      const arrow =
        telemetry?.initialOption && telemetry?.selectedOption
          ? ` (${telemetry.initialOption} → ${telemetry.selectedOption})`
          : '';
      addPill('switched', `Đổi đáp án Đúng → Sai${arrow}`, 'rose');
    }

    if (
      telemetry?.isLuckyGuess ||
      item.last_is_lucky_guess ||
      migratedAllTags.includes('beh_lucky_guess')
    ) {
      addPill('lucky', 'HS tích Không chắc / Khoanh đại', 'amber');
    }

    const selOpt = telemetry?.selectedOption ?? item.selected_option;
    if (telemetry?.isUnanswered || !selOpt || migratedAllTags.includes('beh_blank')) {
      addPill('blank', 'Bỏ trống chưa chọn đáp án', 'amber');
    }

    if (item.part <= 4) {
      const replays = telemetry?.audioReplayCount ?? 0;
      if (replays >= 2 || migratedAllTags.includes('beh_multi_replay')) {
        addPill(
          'replay',
          replays >= 2 ? `Nghe lại ${replays} lượt` : 'Nghe lại ≥2 lượt',
          'sky'
        );
      }
    } else {
      // Tốc độ làm bài CHỈ hiển thị cho Reading (Part >= 5)
      const sec = Math.round(
        telemetry?.timeSpentSeconds ?? item.last_time_spent_seconds ?? 0
      );
      if (
        (item.part === 5 && sec > 35) ||
        (item.part === 6 && sec > 50) ||
        (item.part === 7 && sec > 90) ||
        migratedAllTags.includes('beh_slow_processing')
      ) {
        addPill('slow', sec > 0 ? `Xử lý chậm Reading (${sec}s)` : 'Xử lý chậm Reading', 'amber');
      } else if (
        (sec > 0 && sec < (item.part === 5 ? 5 : 4)) ||
        migratedAllTags.includes('beh_rushed_reading')
      ) {
        addPill(
          'rushed',
          sec > 0 ? `Khoanh vội Reading (${sec}s)` : 'Khoanh vội Reading',
          'rose'
        );
      }
    }

    return pills;
  }, [telemetry, migratedAllTags, item.last_is_lucky_guess, item.selected_option, item.part, item.last_time_spent_seconds]);

  // Ngữ cảnh câu hỏi gọn cho Modal (Prompt + Đáp án đúng + HS chọn)
  const questionContext = useMemo(() => {
    const rawScript = (resolvedScript || item.audio_script || '').trim();
    const parsedP2 = item.part === 2 && rawScript ? parsePart2Script(rawScript) : null;
    const stem =
      (parsedP2?.promptText && parsedP2.promptText.trim()) ||
      item.question_text ||
      rawScript ||
      '';
    const mergedOptions: Record<string, string> = {
      ...(item.options ?? {}),
    };
    if (parsedP2) {
      if (parsedP2.responses.A && !mergedOptions.A) mergedOptions.A = parsedP2.responses.A;
      if (parsedP2.responses.B && !mergedOptions.B) mergedOptions.B = parsedP2.responses.B;
      if (parsedP2.responses.C && !mergedOptions.C) mergedOptions.C = parsedP2.responses.C;
    }

    const corKey = (item.correct_option ?? '').toUpperCase();
    const selKey = (item.selected_option ?? '').toUpperCase();
    const corText = corKey && mergedOptions[corKey] ? mergedOptions[corKey] : '';
    const selText = selKey && mergedOptions[selKey] ? mergedOptions[selKey] : '';

    return {
      stem,
      corKey,
      corText,
      selKey,
      selText,
      mergedOptions,
      rawScript,
    };
  }, [item, resolvedScript]);

  // Bộ 2 tầng MECE lọc CỨNG theo đúng Part của câu hỏi
  const partTagGroups = useMemo(() => getPartTagGroups(item.part), [item.part]);

  // Gợi ý thông minh cho riêng câu này (2–4 thẻ sát nhất kèm lý do ngắn)
  const smartSuggestions = useMemo<SmartTagSuggestion[]>(() => {
    if (!editorOpen) return [];
    const results: SmartTagSuggestion[] = [];
    const seen = new Set<string>();
    const addSuggestion = (tagId: string, rationale: string) => {
      if (!tagId || isBehaviorSignalTag(tagId) || seen.has(tagId)) return;
      seen.add(tagId);
      const dim = getTagDimension(tagId);
      results.push({
        tagId,
        label: getTagLabel(tagId),
        rationale,
        dimension: dim === 'root_cause' || dim === 'distractor_trap' ? dim : 'custom',
      });
    };

    if (item.part <= 4) {
      const diag = analyzeListeningError({
        part: item.part,
        group_id: item.group_id,
        audio_script: questionContext.rawScript || item.audio_script,
        passage_text: item.passage_text,
        audio_url: item.audio_url,
        question_text: questionContext.stem,
        options: questionContext.mergedOptions,
        correct_option: item.correct_option,
        selected_option: item.selected_option,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        audio_replay_count: telemetry?.audioReplayCount ?? 0,
      });
      const hyps = diag.diagnostic_evidence?.hypotheses ?? [];
      diag.error_tags.forEach((tagId, idx) => {
        const hyp = hyps[idx];
        const rationale =
          idx === 0
            ? diag.diagnostic_evidence?.matched_trap_pairs?.[0]
              ? `Phát hiện '${diag.diagnostic_evidence.matched_trap_pairs[0].from}' ↔ '${diag.diagnostic_evidence.matched_trap_pairs[0].to}'`
              : hyp?.title_vi || diag.sub_skill
            : hyp?.title_vi || ERROR_TAXONOMY[tagId]?.hint || diag.sub_skill;
        addSuggestion(tagId, rationale);
      });
    } else {
      const diag = autoTagErrorQuestion({
        part: item.part,
        group_id: item.group_id,
        question_text: item.question_text,
        passage_text: item.passage_text,
        options: questionContext.mergedOptions,
        correct_option: item.correct_option,
        explanation: item.explanation,
        evidence_sentence: item.evidence_sentence,
        source_label: item.source_label,
        selected_option: item.selected_option,
        initial_option: telemetry?.initialOption ?? null,
        is_correct: false,
        is_lucky_guess: telemetry?.isLuckyGuess ?? item.last_is_lucky_guess,
        time_spent_seconds:
          telemetry?.timeSpentSeconds ?? item.last_time_spent_seconds ?? 0,
      });
      diag.error_tags.forEach((tagId, idx) => {
        const rationale =
          idx === 0
            ? diag.sub_skill
            : ERROR_TAXONOMY[tagId]?.hint || ERROR_TAXONOMY[tagId]?.shortLabel || '';
        addSuggestion(tagId, rationale);
      });
    }

    return results.slice(0, 4);
  }, [editorOpen, item, questionContext, telemetry]);

  // Danh mục mở rộng (mặc định đóng) — KHÔNG bao giờ chứa behavior_signal
  const otherTagsByCategory = useMemo(() => {
    const currentSet = new Set([
      ...partTagGroups.rootCauses.map((m) => m.id),
      ...partTagGroups.distractorTraps.map((m) => m.id),
    ]);
    const grouped = new Map<
      ErrorTagCategory,
      (typeof partTagGroups.rootCauses)
    >();
    for (const id of ALL_ERROR_TAG_IDS) {
      if (currentSet.has(id)) continue;
      const meta = ERROR_TAXONOMY[id];
      if (meta.dimension === 'behavior_signal') continue;
      const list = grouped.get(meta.category) ?? [];
      list.push(meta);
      grouped.set(meta.category, list);
    }
    return Array.from(grouped.entries()).sort(
      (a, b) => ERROR_CATEGORY_META[a[0]].order - ERROR_CATEGORY_META[b[0]].order
    );
  }, [partTagGroups]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Status badge */}
        {item.tag_verified ? (
          <span
            title={
              item.tag_source === 'teacher'
                ? 'Giáo viên đã chỉnh và chốt nhãn lỗi'
                : 'Giáo viên đã xác nhận chốt nhãn lỗi'
            }
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border border-[var(--fc-study-success)]/25"
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>Đã chốt nhãn</span>
          </span>
        ) : isAutoUnverified && linguisticTags.length > 0 ? (
          conf >= 0.85 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-fc-selected text-fc-pressed border border-fc-selected-border">
              <Sparkles className="w-3 h-3" />
              <span>Máy gợi ý nhãn · Tin cậy cao ({Math.round(conf * 100)}%)</span>
            </span>
          ) : conf >= 0.65 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-fc-selected text-fc-pressed border border-fc-selected-border">
              <Sparkles className="w-3 h-3" />
              <span>Máy gợi ý nhãn · Nên kiểm tra ({Math.round(conf * 100)}%)</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30">
              <AlertTriangle className="w-3 h-3" />
              <span>Máy gợi ý nhãn · Cần GV kiểm tra</span>
            </span>
          )
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-fc-workspace text-fc-muted border border-[var(--fc-ui-divider)]">
            Chưa gắn nhãn
          </span>
        )}

        {/* Active linguistic tag chips */}
        {linguisticTags.map((tagId) => {
          const isPrimary = tagId === primaryTag;
          return (
            <span
              key={tagId}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getTagColorToken(
                tagId
              )}`}
              title={getTagLabel(tagId)}
            >
              {isPrimary ? <Star className="w-2.5 h-2.5 fill-current" /> : null}
              <span>{compact ? getTagShortLabel(tagId) : getTagLabel(tagId)}</span>
            </span>
          );
        })}

        {/* Quick 1-click Verify & Edit buttons */}
        {!item.tag_verified && linguisticTags.length > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleQuickVerify()}
            title="Xác nhận chốt nhãn lỗi này"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] text-white disabled:opacity-50 transition-colors"
          >
            <Check className="w-3 h-3" />
            <span>Đúng rồi</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={openEditor}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold text-fc-text bg-white border border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)] transition-colors"
        >
          <Pencil className="w-3 h-3" />
          <span>{item.tag_verified ? 'Sửa nhãn' : 'Chẩn đoán & Sửa nhãn'}</span>
        </button>
      </div>

      {/* Auto-tag reason hint */}
      {isAutoUnverified && item.auto_tag_reason ? (
        <p className="text-[11px] text-fc-muted leading-relaxed">
          <span className="font-semibold text-fc-muted">Lý do máy gắn:</span>{' '}
          {item.auto_tag_reason}
        </p>
      ) : null}

      {/* Modal Chẩn đoán & Gắn nhãn lỗi 2 tầng MECE */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={`Chẩn đoán & Gắn nhãn lỗi · Part ${item.part}`}
        subtitle={`Nguồn: ${item.source_label} · Chọn 1 ★ Nguyên nhân gốc và tích kèm các 🎯 Bẫy đáp án liên quan`}
        maxWidthClass="max-w-3xl"
        bodyClassName="px-6 py-4 space-y-4"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-fc-muted">
              {draftTags.length > 0 ? (
                <span>
                  Đã chọn <strong className="text-fc-text">{draftTags.length}</strong> nhãn
                  {draftPrimary ? (
                    <>
                      {' · '}Chính:{' '}
                      <strong className="text-[var(--fc-study-primary)]">
                        {getTagShortLabel(draftPrimary)}
                      </strong>
                    </>
                  ) : null}
                </span>
              ) : (
                <span>Hãy chọn ít nhất 1 Nguyên nhân gốc hoặc Bẫy đáp án</span>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-fc-muted bg-white border border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)] rounded-xl transition-colors"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmSave()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] rounded-xl shadow-2xs disabled:opacity-50 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{busy ? 'Đang lưu...' : 'Lưu nhãn & Xác nhận'}</span>
              </button>
            </div>
          </div>
        }
      >
        {/* 1. Compact Context Strip: Câu hỏi + Đúng / HS chọn */}
        <div className="rounded-xl border border-[var(--fc-ui-divider)]/90 bg-[var(--fc-study-workspace)]/80 px-3.5 py-2.5 space-y-2">
          {questionContext.stem ? (
            <div className="text-xs font-semibold text-fc-text leading-relaxed line-clamp-2">
              {questionContext.stem}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)] font-semibold">
              <Check className="w-3 h-3 shrink-0" />
              <span>
                Đúng:{' '}
                <strong>
                  ({questionContext.corKey || '?'})
                </strong>
                {questionContext.corText ? ` ${questionContext.corText}` : ''}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)] font-semibold">
              <span>
                ✕ HS chọn:{' '}
                <strong>
                  {questionContext.selKey ? `(${questionContext.selKey})` : 'Bỏ trống'}
                </strong>
                {questionContext.selText ? ` ${questionContext.selText}` : ''}
              </span>
            </span>
          </div>
        </div>

        {/* 2. Dải Tín hiệu hành vi tự động (CHỈ đọc — chỉ hiện khi có tín hiệu thật) */}
        {behaviorSignals.length > 0 ? (
          <div className="rounded-xl border border-[var(--fc-study-pending)]/25 bg-[var(--fc-study-pending-bg)]/50 px-3.5 py-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-fc-muted mr-1">
              <Activity className="w-3.5 h-3.5 text-[var(--fc-study-pending)]" />
              <span>Tín hiệu hành vi ghi nhận tự động (chỉ đọc):</span>
            </span>
            {behaviorSignals.map((sig) => (
              <span
                key={sig.id}
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  sig.tone === 'rose'
                    ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25'
                    : sig.tone === 'sky'
                    ? 'bg-fc-selected text-fc-pressed border-fc-selected-border'
                    : 'bg-[var(--fc-study-pending-bg)]/80 text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30'
                }`}
              >
                {sig.label}
              </span>
            ))}
          </div>
        ) : null}

        {/* 3. Khu vực Nhãn đang gắn cho câu này (trọn vẹn, không cắt xén) */}
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3.5 space-y-2 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-fc-text">
              Nhãn đang gắn cho câu này ({draftTags.length})
            </span>
            <span className="text-[11px] text-fc-muted">
              Bấm <Star className="w-3 h-3 inline text-fc-pending fill-amber-500 -mt-0.5" /> để đặt làm Nguyên nhân chính
            </span>
          </div>

          {draftTags.length === 0 ? (
            <div className="text-xs text-fc-muted italic py-1">
              Chưa chọn nhãn nào — hãy chọn từ Gợi ý hoặc 2 nhóm bên dưới.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {draftTags.map((t) => {
                const isPrimary = t === draftPrimary;
                const dim = getTagDimension(t);
                return (
                  <div
                    key={t}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                      isPrimary
                        ? 'ring-2 ring-fc-pending/70 ' + getTagColorToken(t)
                        : getTagColorToken(t)
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setDraftPrimary(t)}
                      title="Đặt làm Nguyên nhân chính"
                      className="hover:scale-110 transition-transform"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          isPrimary ? 'fill-amber-500 text-[var(--fc-study-pending)]' : 'opacity-40'
                        }`}
                      />
                    </button>
                    <span className="text-[10px] uppercase tracking-wide opacity-70 font-bold">
                      {dim === 'root_cause'
                        ? 'Gốc'
                        : dim === 'distractor_trap'
                        ? 'Bẫy'
                        : 'GV'}
                    </span>
                    <span>{getTagLabel(t)}</span>
                    <button
                      type="button"
                      onClick={() => toggleDraftTag(t)}
                      className="ml-0.5 opacity-60 hover:opacity-100 font-bold leading-none"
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

        {/* 4. Gợi ý thông minh cho riêng câu này (2–4 thẻ sát nhất + giải thích) */}
        {smartSuggestions.length > 0 ? (
          <div className="rounded-xl border border-[var(--fc-study-selected-border)]/80 bg-[var(--fc-study-selected)]/45 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--fc-ui-text)]">
              <Zap className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
              <span>Gợi ý thông minh cho riêng câu này</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {smartSuggestions.map((sug) => {
                const active = draftTags.includes(sug.tagId);
                return (
                  <button
                    key={sug.tagId}
                    type="button"
                    onClick={() => toggleDraftTag(sug.tagId)}
                    className={`text-left rounded-xl border px-3 py-2 transition-all ${
                      active
                        ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-primary)] text-white shadow-2xs'
                        : 'border-[var(--fc-study-selected-border)]/80 bg-white text-fc-text hover:border-fc-primary hover:bg-[var(--fc-study-selected)]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold leading-snug">
                        {active ? '✓ ' : '+ '}
                        {sug.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                          active
                            ? 'bg-white/20 text-white'
                            : sug.dimension === 'root_cause'
                            ? 'bg-fc-selected text-[var(--fc-study-primary)]'
                            : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                        }`}
                      >
                        {sug.dimension === 'root_cause' ? 'Gốc' : 'Bẫy'}
                      </span>
                    </div>
                    {sug.rationale ? (
                      <div
                        className={`text-[11px] mt-1 line-clamp-1 ${
                          active ? 'text-fc-selected' : 'text-fc-muted'
                        }`}
                      >
                        {sug.rationale}
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* 5. Tầng 1 & Tầng 2 MECE lọc CỨNG đúng Part */}
        <div className="space-y-4">
          {/* Nhóm 1: Nguyên nhân gốc */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--fc-study-primary)]">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-fc-pending" />
              <span>Nguyên nhân gốc ({partTagGroups.rootCauseHeading})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {partTagGroups.rootCauses.map((meta) => {
                const active = draftTags.includes(meta.id);
                const isPrimary = draftPrimary === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => toggleDraftTag(meta.id)}
                    className={`text-left rounded-xl border px-3 py-2.5 transition-all ${
                      active
                        ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-ui-text)] ring-1 ring-fc-primary shadow-2xs'
                        : 'border-[var(--fc-ui-divider)] bg-white text-fc-text hover:border-[var(--fc-study-primary)]/45 hover:bg-[var(--fc-study-workspace)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold leading-snug">
                        {active ? '✓ ' : ''}
                        {meta.label}
                      </span>
                      {isPrimary ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold shrink-0">
                          <Star className="w-2.5 h-2.5 fill-amber-500 text-[var(--fc-study-pending)]" />
                          Chính
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-fc-muted mt-0.5 leading-snug">
                      {meta.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Nhóm 2: Bẫy ở phương án sai */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--fc-study-error)]">
              <Crosshair className="w-3.5 h-3.5 text-[var(--fc-study-error)]" />
              <span>Bẫy ở phương án sai ({partTagGroups.trapHeading})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {partTagGroups.distractorTraps.map((meta) => {
                const active = draftTags.includes(meta.id);
                const isPrimary = draftPrimary === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => toggleDraftTag(meta.id)}
                    className={`text-left rounded-xl border px-3 py-2.5 transition-all ${
                      active
                        ? 'border-fc-error bg-[var(--fc-study-error-bg)]/85 text-[var(--fc-study-error)] ring-1 ring-fc-error shadow-2xs'
                        : 'border-[var(--fc-ui-divider)] bg-white text-fc-text hover:border-[var(--fc-study-error)]/35 hover:bg-[var(--fc-study-workspace)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold leading-snug">
                        {active ? '✓ ' : ''}
                        {meta.label}
                      </span>
                      {isPrimary ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] text-[10px] font-bold shrink-0">
                          <Star className="w-2.5 h-2.5 fill-amber-500 text-[var(--fc-study-pending)]" />
                          Chính
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] text-fc-muted mt-0.5 leading-snug">
                      {meta.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 6. Tạo nhãn tùy chỉnh nhanh + Mở rộng danh mục khác (mặc định ĐÓNG) */}
        <div className="pt-2 border-t border-fc-divider space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (e.nativeEvent.isComposing || e.keyCode === 229) {
                    return;
                  }
                  handleAddCustomTag();
                }
              }}
              placeholder="+ Tạo nhãn tùy chỉnh nhanh cho câu này..."
              className="flex-1 px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]/30 focus:border-fc-primary"
            />
            <button
              type="button"
              onClick={handleAddCustomTag}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-fc-text bg-fc-workspace hover:bg-fc-divider rounded-xl transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm</span>
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowOtherCatalogs((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-muted hover:text-fc-text transition-colors"
            >
              {showOtherCatalogs ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>Mở rộng danh mục khác (IELTS, THPT QG & các Part khác)</span>
            </button>

            {showOtherCatalogs ? (
              <div className="mt-2.5 rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/70 p-3 space-y-3">
                {otherTagsByCategory.map(([cat, list]) => (
                  <div key={cat} className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-fc-muted">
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
                            title={meta.hint}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                              active
                                ? 'bg-fc-rail text-white border-fc-rail'
                                : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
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
            ) : null}
          </div>
        </div>
      </Modal>
    </div>
  );
};
