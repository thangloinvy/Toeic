import { getTagLabel, normalizeLegacyTag } from '../constants/errorTaxonomy';
import {
  ErrorBankRecord,
  getChoicesForPart,
  ListeningDiagnosticHypothesis,
  QuestionRecord,
} from '../types';
import {
  isPlaceholderListeningQuestionText,
  isPlaceholderOptionText,
  parsePart1Script,
  parsePart2Script,
  resolveListeningScript,
  splitPipeTeacherNote,
} from './listeningScriptParser';
import {
  buildWorkspaceQuestionLookup,
  resolveQuestionRealAudioAndScript,
} from './questionAudioResolver';

export interface NormalizedErrorBankReportItem {
  id: string;
  part: number;
  partSkillLabel: string;
  sourceLabel: string;
  statusLabel: string;
  stemText: string;
  part34Transcript?: string;
  options: Partial<Record<'A' | 'B' | 'C' | 'D', string>>;
  correctOption: string;
  correctFullText: string;
  selectedOption: string;
  selectedFullText: string;
  wrongCount: number;
  timeSpentSeconds: number;
  primaryTagLabel: string;
  subSkill: string;
  isDoubleTrap: boolean;
  doubleTrapLabel?: string;
  hypotheses: ListeningDiagnosticHypothesis[];
  reasonText: string;
  remediationTip: string;
  teacherNote: string;
  explanation: string;
  evidenceSentence?: string;
}

export interface ErrorBankReportMeta {
  title: string;
  studentName?: string;
  classLabel?: string;
  generatedAtLabel: string;
  filterSummary?: string;
}

function getPartSkillLabel(part: number): string {
  if (part <= 4) return `Listening Part ${part}`;
  return `Reading Part ${part}`;
}

function getStatusLabelVi(status: ErrorBankRecord['status']): string {
  if (status === 'mastered') return 'Đã làm chủ';
  if (status === 'reviewing') return 'Đang ôn tập';
  return 'Mới sai';
}

export function normalizeErrorBankItemsForReport(
  items: readonly ErrorBankRecord[],
  options?: {
    workspaceQuestions?: readonly QuestionRecord[];
    scriptOverrides?: Record<string, string>;
  }
): NormalizedErrorBankReportItem[] {
  const lookup = options?.workspaceQuestions
    ? buildWorkspaceQuestionLookup(options.workspaceQuestions)
    : null;

  return items.map((item) => {
    const rawOverride = options?.scriptOverrides?.[item.id];
    const baseScript =
      rawOverride !== undefined
        ? rawOverride || null
        : item.audio_script ?? null;

    const crossResolved =
      item.part <= 4 && lookup
        ? resolveQuestionRealAudioAndScript(
            {
              id: item.id,
              question_id: item.question_id,
              part: item.part,
              source_label: item.source_label,
              question_text: item.question_text,
              audio_url: item.audio_url,
              audio_script: baseScript,
            },
            lookup
          )
        : null;

    const effectiveScript =
      baseScript?.trim() || crossResolved?.inheritedScript || null;

    const resolved =
      item.part <= 4
        ? resolveListeningScript({
            part: item.part,
            group_id: item.group_id,
            question_text: item.question_text,
            passage_text: item.passage_text,
            audio_script: effectiveScript,
            audio_url: item.audio_url,
            explanation: item.explanation,
            options: item.options,
          })
        : { script: '', source: 'none' as const };

    const cleanScript = (resolved.script || effectiveScript || '').trim();
    const parsedPart2 =
      item.part === 2 && cleanScript ? parsePart2Script(cleanScript) : null;
    const parsedPart1 =
      item.part === 1 && cleanScript ? parsePart1Script(cleanScript) : [];

    // Resolve full question stem
    let stemText = '';
    if (item.part === 2) {
      stemText =
        parsedPart2?.promptText ||
        (!isPlaceholderListeningQuestionText(item.question_text)
          ? splitPipeTeacherNote(item.question_text).englishText
          : '') ||
        '(Chưa có câu hỏi gốc trong Audio Script)';
    } else if (item.part === 1 && isPlaceholderListeningQuestionText(item.question_text)) {
      stemText = 'Mô tả tranh TOEIC Part 1 (Nghe và chọn 1 trong 4 phát biểu A–D)';
    } else {
      stemText = (item.question_text ?? '').trim() || '(Chưa có nội dung câu hỏi)';
    }

    // Resolve all option texts cleanly
    const choices = getChoicesForPart(item.part);
    const p1Map = new Map(parsedPart1.map((s) => [s.option, s.text]));
    const optMap: Partial<Record<'A' | 'B' | 'C' | 'D', string>> = {};

    for (const opt of choices) {
      const rawDb = (item.options?.[opt] ?? '').trim();
      const splitDb = !isPlaceholderOptionText(rawDb)
        ? splitPipeTeacherNote(rawDb).englishText
        : '';

      if (item.part === 2 && opt !== 'D') {
        optMap[opt] = parsedPart2?.responses[opt]?.trim() || splitDb || '(Chưa có text phương án)';
      } else if (item.part === 1) {
        optMap[opt] = p1Map.get(opt) || splitDb || '(Chưa có text phương án)';
      } else {
        optMap[opt] = splitDb || rawDb || '(Chưa có text phương án)';
      }
    }

    const corKey = (item.correct_option ?? '').trim().toUpperCase();
    const selKey = (
      item.last_selected_option ??
      item.selected_option ??
      ''
    )
      .trim()
      .toUpperCase();

    const formatFullOpt = (opt: string): string => {
      if (!opt) return 'Bỏ trống';
      const body = optMap[opt as 'A' | 'B' | 'C' | 'D'];
      if (body && body !== '(Chưa có text phương án)') {
        return `(${opt}) ${body}`;
      }
      return `(${opt})`;
    };

    const primaryTagRaw =
      item.primary_tag ?? item.error_tags?.[0] ?? item.auto_tags?.[0] ?? '';
    const primaryTagLabel = primaryTagRaw
      ? getTagLabel(normalizeLegacyTag(primaryTagRaw, item.part))
      : item.sub_skill || 'Chưa gắn nhãn';

    const hypotheses = item.diagnostic_evidence?.hypotheses ?? [];
    const reasonText =
      (item.auto_tag_reason ?? '').trim() ||
      (hypotheses[0]?.detail_vi ?? '') ||
      (item.explanation ?? '').trim() ||
      'Cần đối chiếu lại bằng chứng và ngữ cảnh câu.';

    return {
      id: item.id,
      part: item.part,
      partSkillLabel: getPartSkillLabel(item.part),
      sourceLabel: item.source_label || `Part ${item.part}`,
      statusLabel: getStatusLabelVi(item.status),
      stemText,
      part34Transcript:
        (item.part === 3 || item.part === 4) && cleanScript ? cleanScript : undefined,
      options: optMap,
      correctOption: corKey,
      correctFullText: formatFullOpt(corKey),
      selectedOption: selKey,
      selectedFullText: formatFullOpt(selKey),
      wrongCount: Math.max(1, item.wrong_count ?? 1),
      timeSpentSeconds:
        item.part <= 4 ? 0 : Math.max(0, Math.round(item.last_time_spent_seconds ?? 0)),
      primaryTagLabel,
      subSkill: item.sub_skill || '',
      isDoubleTrap: Boolean(item.diagnostic_evidence?.is_double_trap),
      doubleTrapLabel: item.diagnostic_evidence?.double_trap_label_vi ?? undefined,
      hypotheses,
      reasonText,
      remediationTip: item.diagnostic_evidence?.remediation_tip_vi ?? '',
      teacherNote: (item.teacher_note ?? '').trim(),
      explanation: (item.explanation ?? '').trim(),
      evidenceSentence: (item.evidence_sentence ?? '').trim() || undefined,
    };
  });
}

/**
 * 1) Báo cáo phân tích chi tiết định dạng Markdown chuẩn (Google Docs / Notion / AI Lesson Plan).
 */
export function buildErrorBankMarkdownReport(
  rows: readonly NormalizedErrorBankReportItem[],
  meta: ErrorBankReportMeta
): string {
  const lines: string[] = [
    `# ${meta.title}`,
    '',
    `- **Học viên / Đối tượng:** ${meta.studentName || 'Tổng hợp theo lớp'}`,
    ...(meta.classLabel ? [`- **Phạm vi / Lớp:** ${meta.classLabel}`] : []),
    ...(meta.filterSummary ? [`- **Bộ lọc áp dụng:** ${meta.filterSummary}`] : []),
    `- **Số lượng câu yếu:** ${rows.length} câu`,
    `- **Ngày xuất báo cáo:** ${meta.generatedAtLabel}`,
    '',
    '---',
    '',
  ];

  rows.forEach((r, idx) => {
    lines.push(`## Câu ${idx + 1} · ${r.sourceLabel} · ${r.partSkillLabel}`);
    lines.push(`- **Trạng thái:** ${r.statusLabel} | **Số lần sai:** ${r.wrongCount} lần${r.part >= 5 && r.timeSpentSeconds > 0 ? ` | **Thời gian làm:** ${r.timeSpentSeconds}s` : ''}`);
    lines.push(`- **Câu hỏi / Nội dung gốc:** ${r.stemText}`);
    if (r.evidenceSentence) {
      lines.push(`- **Câu bằng chứng (Reading):** "${r.evidenceSentence}"`);
    }
    if (r.part34Transcript) {
      lines.push('');
      lines.push('> **Audio Script:**');
      lines.push(`> ${r.part34Transcript.replace(/\n+/g, '\n> ')}`);
      lines.push('');
    }
    const choiceKeys = (['A', 'B', 'C', 'D'] as const).filter(
      (k) => r.options[k] !== undefined
    );
    if (choiceKeys.length > 0) {
      lines.push('- **Các phương án:**');
      for (const k of choiceKeys) {
        lines.push(`  - (${k}) ${r.options[k]}`);
      }
    }
    lines.push(`- **Đáp án đúng:** ${r.correctFullText}`);
    lines.push(`- **Học sinh chọn:** ${r.selectedFullText} — Sai ${r.wrongCount} lần${r.part >= 5 && r.timeSpentSeconds > 0 ? `, ${r.timeSpentSeconds}s` : ''}`);
    lines.push(`- **Phân loại lỗi:** ${r.primaryTagLabel}${r.isDoubleTrap && r.doubleTrapLabel ? ` [${r.doubleTrapLabel}]` : ''}`);

    if (r.hypotheses.length > 0) {
      lines.push('- **Chẩn đoán đa tầng:**');
      for (const h of r.hypotheses) {
        lines.push(`  - **[#${h.rank} · ${h.layer}] ${h.title_vi}:** ${h.detail_vi}`);
      }
    } else {
      lines.push(`- **Vì sao sai / Dính bẫy gì:** ${r.reasonText}`);
    }

    if (r.remediationTip) {
      lines.push(`- **Mẹo khắc phục:** ${r.remediationTip}`);
    }
    if (r.teacherNote) {
      lines.push(`- **Ghi chú Giáo viên:** ${r.teacherNote}`);
    }
    lines.push('');
  });

  return lines.join('\n').trim();
}

/**
 * 2) Tóm tắt ngắn gọn thân thiện điện thoại để copy gửi Zalo cho Học sinh / Phụ huynh.
 */
export function buildErrorBankZaloReport(
  rows: readonly NormalizedErrorBankReportItem[],
  meta: ErrorBankReportMeta
): string {
  const lines: string[] = [
    `BÁO CÁO CÂU YẾU & HƯỚNG DẪN SỬA LỖI`,
    `Học viên: ${meta.studentName || 'Theo lớp'} (${rows.length} câu cần lưu ý)`,
    `Ngày: ${meta.generatedAtLabel}`,
    '',
  ];

  rows.forEach((r, idx) => {
    lines.push(`${idx + 1}. [${r.sourceLabel} · ${r.partSkillLabel}]`);
    lines.push(`- Đề hỏi: ${r.stemText}`);
    lines.push(`- Đáp án chuẩn: ${r.correctFullText}`);
    lines.push(`- Em đã chọn: ${r.selectedFullText} (sai ${r.wrongCount} lần${r.part >= 5 && r.timeSpentSeconds > 0 ? `, ${r.timeSpentSeconds}s` : ''})`);
    const coreDiagnosis =
      r.hypotheses[0]
        ? `${r.hypotheses[0].title_vi} — ${r.hypotheses[0].detail_vi}`
        : r.reasonText;
    lines.push(`- Vì sao sai: ${coreDiagnosis}`);
    if (r.remediationTip || r.teacherNote) {
      lines.push(`- Mẹo sửa: ${r.teacherNote || r.remediationTip}`);
    }
    lines.push('');
  });

  lines.push('Em xem kỹ từng câu trên rồi vào Cổng Học sinh luyện lại 2 lần đúng liên tiếp nhé!');
  return lines.join('\n').trim();
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * 4) Xuất CSV chuẩn UTF-8 BOM để mở Excel / Google Sheets không lỗi font tiếng Việt.
 */
export function buildErrorBankCsv(
  rows: readonly NormalizedErrorBankReportItem[],
  meta: ErrorBankReportMeta
): string {
  const headers = [
    'STT',
    'Học viên',
    'Mã đề / Nguồn',
    'Kỹ năng / Part',
    'Nội dung câu hỏi / Script gốc',
    'Phương án A',
    'Phương án B',
    'Phương án C',
    'Phương án D',
    'Đáp án đúng (Đầy đủ)',
    'Học sinh chọn (Đầy đủ)',
    'Số lần sai',
    'Thời gian (giây)',
    'Nhãn lỗi chính',
    'Chẩn đoán đa tầng / Vì sao sai',
    'Hướng khắc phục & Ghi chú GV',
    'Trạng thái',
  ];

  const lines: string[] = [headers.map(csvCell).join(',')];

  rows.forEach((r, idx) => {
    const diagnosisText =
      r.hypotheses.length > 0
        ? r.hypotheses
            .map((h) => `[#${h.rank} ${h.layer}] ${h.title_vi}: ${h.detail_vi}`)
            .join(' | ')
        : r.reasonText;
    const tipAndNote = [r.remediationTip, r.teacherNote].filter(Boolean).join(' | ');

    lines.push(
      [
        idx + 1,
        meta.studentName || 'Tổng hợp lớp',
        r.sourceLabel,
        r.partSkillLabel,
        r.stemText,
        r.options.A ?? '',
        r.options.B ?? '',
        r.options.C ?? '',
        r.options.D ?? '',
        r.correctFullText,
        r.selectedFullText,
        r.wrongCount,
        r.part >= 5 && r.timeSpentSeconds > 0 ? r.timeSpentSeconds : '',
        r.primaryTagLabel,
        diagnosisText,
        tipAndNote,
        r.statusLabel,
      ]
        .map(csvCell)
        .join(',')
    );
  });

  return '\uFEFF' + lines.join('\n');
}

export function downloadErrorBankCsv(
  rows: readonly NormalizedErrorBankReportItem[],
  meta: ErrorBankReportMeta
): void {
  const csv = buildErrorBankCsv(rows, meta);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (meta.studentName || 'cau-yeu')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');
  a.href = url;
  a.download = `bao-cao-cau-yeu-${safeName || 'toeic'}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
