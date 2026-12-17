import { getTagLabel } from '../constants/errorTaxonomy';
import type { ErrorBankRecord, StudentRecord } from '../types';

/* -------------------------------------------------------------------------- */
/* 1. Mô tả rõ ràng "học sinh đã chọn gì" (thay cho ký hiệu mơ hồ "chọn —")    */
/* -------------------------------------------------------------------------- */

export type PickedOptionKind = 'wrong_choice' | 'blank' | 'text_entry' | 'matches_key';

export interface PickedOptionInfo {
  kind: PickedOptionKind;
  /** Chữ cái đáp án (A/B/C/D) nếu là câu trắc nghiệm, ngược lại null */
  option: string | null;
  /** Nội dung đáp án (rút gọn) nếu có */
  optionText: string | null;
  /** Nhãn ngắn dùng trong chip: "Chọn (C)", "Bỏ trống", "Gõ: “went”" */
  shortLabel: string;
  /** Giải thích đầy đủ dùng cho tooltip */
  longLabel: string;
}

type PickedSource = Pick<
  ErrorBankRecord,
  'last_selected_option' | 'selected_option' | 'options' | 'correct_option'
>;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export function describePickedOption(item: PickedSource): PickedOptionInfo {
  const raw = String(item.last_selected_option ?? item.selected_option ?? '').trim();
  if (!raw || raw === '—' || raw === '-') {
    return {
      kind: 'blank',
      option: null,
      optionText: null,
      shortLabel: 'Bỏ trống',
      longLabel:
        'Hệ thống không ghi nhận đáp án đã chọn: học sinh bỏ trống, hết giờ hoặc dữ liệu cũ chưa lưu lựa chọn.',
    };
  }

  const options = item.options ?? {};
  const upper = raw.length === 1 ? raw.toUpperCase() : raw;
  const optionText = options[upper] ?? options[raw] ?? null;
  const hasOptions = Object.values(options).some((v) => String(v ?? '').trim());

  if (!hasOptions || (raw.length > 2 && optionText === null)) {
    return {
      kind: 'text_entry',
      option: null,
      optionText: null,
      shortLabel: `Gõ: “${clip(raw, 24)}”`,
      longLabel: `Học sinh nhập câu trả lời: “${clip(raw, 120)}”.`,
    };
  }

  const correct = String(item.correct_option ?? '').trim().toUpperCase();
  const snippet = optionText ? clip(String(optionText), 56) : null;
  if (correct && upper.toUpperCase() === correct) {
    return {
      kind: 'matches_key',
      option: upper,
      optionText: snippet,
      shortLabel: `Chọn (${upper}) · đúng`,
      longLabel: `Lần gần nhất học sinh đã chọn đúng (${upper}) nhưng câu vẫn nằm trong danh sách ôn.`,
    };
  }

  return {
    kind: 'wrong_choice',
    option: upper,
    optionText: snippet,
    shortLabel: `Chọn (${upper})`,
    longLabel: snippet
      ? `Học sinh chọn (${upper}): “${snippet}”.`
      : `Học sinh chọn đáp án (${upper}).`,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Phân bố bẫy trong một "điểm nóng" của lớp                                */
/* -------------------------------------------------------------------------- */

export interface TrapBreakdownRow {
  key: string;
  kind: PickedOptionKind;
  option: string | null;
  label: string;
  text: string | null;
  count: number;
  pct: number;
  studentNames: string[];
}

export interface HotspotStudentPick {
  student: Pick<StudentRecord, 'id' | 'name'>;
  info: PickedOptionInfo;
  wrongCount: number;
}

export function buildTrapBreakdown(picks: readonly HotspotStudentPick[]): TrapBreakdownRow[] {
  if (picks.length === 0) return [];
  const byKey = new Map<string, TrapBreakdownRow>();
  for (const pick of picks) {
    const key =
      pick.info.kind === 'blank'
        ? 'blank'
        : pick.info.kind === 'text_entry'
          ? 'text_entry'
          : `opt:${pick.info.option}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      existing.studentNames.push(pick.student.name);
      continue;
    }
    byKey.set(key, {
      key,
      kind: pick.info.kind,
      option: pick.info.option,
      label:
        pick.info.kind === 'blank'
          ? 'Bỏ trống / chưa ghi nhận'
          : pick.info.kind === 'text_entry'
            ? 'Tự gõ đáp án'
            : `Chọn (${pick.info.option})`,
      text: pick.info.optionText,
      count: 1,
      pct: 0,
      studentNames: [pick.student.name],
    });
  }
  const rows = Array.from(byKey.values());
  for (const r of rows) r.pct = Math.round((r.count / picks.length) * 100);
  return rows.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    const aBlank = a.kind === 'blank' ? 1 : 0;
    const bBlank = b.kind === 'blank' ? 1 : 0;
    return aBlank - bBlank || a.label.localeCompare(b.label, 'vi');
  });
}

/* -------------------------------------------------------------------------- */
/* 3. Mức độ nghiêm trọng của điểm nóng                                        */
/* -------------------------------------------------------------------------- */

export type HotspotSeverity = 'critical' | 'high' | 'watch';

export interface HotspotSeverityInfo {
  level: HotspotSeverity;
  label: string;
  ratioPct: number;
  /** "3/5 học viên (60%)" */
  coverage: string;
}

export function getHotspotSeverity(
  affectedStudents: number,
  classSize: number
): HotspotSeverityInfo {
  const safeSize = Math.max(classSize, affectedStudents, 1);
  const ratio = affectedStudents / safeSize;
  const ratioPct = Math.round(ratio * 100);
  const coverage = `${affectedStudents}/${safeSize} học viên (${ratioPct}%)`;
  if (affectedStudents >= 2 && (ratio >= 0.5 || affectedStudents >= 4)) {
    return { level: 'critical', label: 'Điểm nóng nghiêm trọng', ratioPct, coverage };
  }
  if (affectedStudents >= 2) {
    return { level: 'high', label: 'Nhiều bạn cùng sai', ratioPct, coverage };
  }
  return { level: 'watch', label: 'Mới 1 bạn sai', ratioPct, coverage };
}

/* -------------------------------------------------------------------------- */
/* 4. Hồ sơ nhanh từng học viên (roster) + tổng quan phạm vi lọc               */
/* -------------------------------------------------------------------------- */

export type StudentPriorityLevel = 'urgent' | 'attention' | 'ok';

export interface StudentRosterRow {
  student: StudentRecord;
  active: number;
  newest: number;
  reviewing: number;
  relapsed: number;
  resolved: number;
  mastered: number;
  untaught: number;
  blankCount: number;
  hotspotCount: number;
  topWeakness: { label: string; part: number; count: number } | null;
  priorityScore: number;
  level: StudentPriorityLevel;
}

export interface BuildRosterParams {
  students: readonly StudentRecord[];
  errors: readonly ErrorBankRecord[];
  isTaught: (item: ErrorBankRecord) => boolean;
  /** studentId -> số điểm nóng (câu ≥ 2 bạn cùng sai) mà bạn đó có mặt */
  hotspotCountByStudent?: ReadonlyMap<string, number>;
}

export function buildStudentRoster(params: BuildRosterParams): StudentRosterRow[] {
  const rows = new Map<string, StudentRosterRow>();
  const tagFreq = new Map<string, Map<string, { label: string; part: number; count: number }>>();

  for (const student of params.students) {
    rows.set(student.id, {
      student,
      active: 0,
      newest: 0,
      reviewing: 0,
      relapsed: 0,
      resolved: 0,
      mastered: 0,
      untaught: 0,
      blankCount: 0,
      hotspotCount: params.hotspotCountByStudent?.get(student.id) ?? 0,
      topWeakness: null,
      priorityScore: 0,
      level: 'ok',
    });
  }

  for (const eb of params.errors) {
    const row = rows.get(eb.student_id);
    if (!row) continue;
    if (eb.status === 'mastered') {
      row.mastered += 1;
      continue;
    }
    if (eb.status === 'resolved') {
      row.resolved += 1;
      continue;
    }
    row.active += 1;
    if (eb.status === 'relapsed') row.relapsed += 1;
    else if (eb.status === 'reviewing') row.reviewing += 1;
    else row.newest += 1;
    if (!params.isTaught(eb)) row.untaught += 1;
    if (describePickedOption(eb).kind === 'blank') row.blankCount += 1;

    const tag = eb.primary_tag ?? eb.error_tags?.[0] ?? null;
    const label = tag ? getTagLabel(tag) : `Part ${eb.part} · chưa gắn nhãn lỗi`;
    const key = `${eb.part}::${tag ?? 'none'}`;
    const perStu = tagFreq.get(eb.student_id) ?? new Map();
    const cur = perStu.get(key) ?? { label, part: eb.part, count: 0 };
    cur.count += 1;
    perStu.set(key, cur);
    tagFreq.set(eb.student_id, perStu);
  }

  for (const row of rows.values()) {
    const perStu = tagFreq.get(row.student.id);
    if (perStu) {
      row.topWeakness =
        Array.from(perStu.values()).sort((a, b) => b.count - a.count || a.part - b.part)[0] ??
        null;
    }
    row.priorityScore =
      row.relapsed * 4 + row.untaught * 1.5 + row.active + row.hotspotCount * 2;
    row.level =
      row.relapsed > 0 || row.active >= 10
        ? 'urgent'
        : row.active >= 4 || row.hotspotCount > 0
          ? 'attention'
          : 'ok';
  }

  return Array.from(rows.values()).sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      b.active - a.active ||
      a.student.name.localeCompare(b.student.name, 'vi')
  );
}

export interface ErrorBankOverviewTotals {
  active: number;
  mastered: number;
  relapsed: number;
  untaught: number;
  studentsWithIssues: number;
  studentCount: number;
}

export function summarizeRoster(rows: readonly StudentRosterRow[]): ErrorBankOverviewTotals {
  const totals: ErrorBankOverviewTotals = {
    active: 0,
    mastered: 0,
    relapsed: 0,
    untaught: 0,
    studentsWithIssues: 0,
    studentCount: rows.length,
  };
  for (const r of rows) {
    totals.active += r.active;
    totals.mastered += r.mastered;
    totals.relapsed += r.relapsed;
    totals.untaught += r.untaught;
    if (r.active > 0) totals.studentsWithIssues += 1;
  }
  return totals;
}
