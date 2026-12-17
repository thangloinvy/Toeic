import assert from 'node:assert/strict';
import type { ErrorBankRecord, StudentRecord } from '../../types';
import {
  buildStudentRoster,
  buildTrapBreakdown,
  describePickedOption,
  getHotspotSeverity,
  summarizeRoster,
} from '../errorBankInsights';

console.log('Running errorBankInsights.test.ts...');

const baseOptions = { A: 'went', B: 'goes', C: 'going', D: 'gone' };

// 1. "chọn —" cũ nay được mô tả rõ ràng
{
  const blank = describePickedOption({
    last_selected_option: null,
    selected_option: '—',
    options: baseOptions,
    correct_option: 'B',
  });
  assert.equal(blank.kind, 'blank');
  assert.equal(blank.shortLabel, 'Bỏ trống');
  assert.match(blank.longLabel, /không ghi nhận/i);

  const wrong = describePickedOption({
    last_selected_option: 'c',
    selected_option: 'A',
    options: baseOptions,
    correct_option: 'B',
  });
  assert.equal(wrong.kind, 'wrong_choice');
  assert.equal(wrong.option, 'C');
  assert.equal(wrong.shortLabel, 'Chọn (C)');
  assert.equal(wrong.optionText, 'going');

  const typed = describePickedOption({
    last_selected_option: 'had went',
    selected_option: null,
    options: { A: '', B: '', C: '', D: '' },
    correct_option: 'had gone',
  });
  assert.equal(typed.kind, 'text_entry');
  assert.match(typed.shortLabel, /had went/);

  const same = describePickedOption({
    last_selected_option: 'B',
    selected_option: null,
    options: baseOptions,
    correct_option: 'B',
  });
  assert.equal(same.kind, 'matches_key');
  console.log('✓ Test 1 passed: describePickedOption replaces ambiguous "—"');
}

// 2. Phân bố bẫy gộp theo đáp án, có dòng "bỏ trống"
{
  const mk = (id: string, name: string, raw: string | null) => ({
    student: { id, name },
    info: describePickedOption({
      last_selected_option: raw,
      selected_option: null,
      options: baseOptions,
      correct_option: 'B',
    }),
    wrongCount: 1,
  });
  const rows = buildTrapBreakdown([
    mk('1', 'Huy', null),
    mk('2', 'An', 'C'),
    mk('3', 'Binh', 'C'),
    mk('4', 'Chi', 'A'),
  ]);
  assert.equal(rows[0].label, 'Chọn (C)');
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].pct, 50);
  assert.deepEqual(rows[0].studentNames, ['An', 'Binh']);
  const blankRow = rows.find((r) => r.kind === 'blank');
  assert.ok(blankRow);
  assert.equal(blankRow.studentNames[0], 'Huy');
  assert.equal(rows.reduce((n, r) => n + r.count, 0), 4);
  assert.deepEqual(buildTrapBreakdown([]), []);
  console.log('✓ Test 2 passed: trap breakdown groups options & blank picks');
}

// 3. Mức nghiêm trọng điểm nóng
{
  assert.equal(getHotspotSeverity(3, 5).level, 'critical');
  assert.equal(getHotspotSeverity(2, 12).level, 'high');
  assert.equal(getHotspotSeverity(4, 30).level, 'critical');
  const watch = getHotspotSeverity(1, 5);
  assert.equal(watch.level, 'watch');
  assert.equal(watch.coverage, '1/5 học viên (20%)');
  assert.equal(getHotspotSeverity(2, 1).coverage, '2/2 học viên (100%)');
  console.log('✓ Test 3 passed: hotspot severity & coverage label');
}

// 4. Roster ưu tiên: tái phát & chưa giảng lên đầu
{
  const stu = (id: string, name: string) =>
    ({ id, name, teacher_id: 't1' }) as unknown as StudentRecord;
  const err = (
    id: string,
    studentId: string,
    status: ErrorBankRecord['status'],
    extra: Partial<ErrorBankRecord> = {}
  ) =>
    ({
      id,
      student_id: studentId,
      source_label: 'ETS 2022 T1',
      part: 5,
      question_text: 'q',
      options: baseOptions,
      correct_option: 'B',
      selected_option: 'A',
      explanation: '',
      error_tags: [],
      primary_tag: null,
      teacher_note: '',
      status,
      consecutive_correct_count: 0,
      visual_chunks: [],
      created_at: '2026-01-01T00:00:00Z',
      ...extra,
    }) as unknown as ErrorBankRecord;

  const roster = buildStudentRoster({
    students: [stu('a', 'An'), stu('h', 'Huy'), stu('z', 'Zed')],
    errors: [
      err('1', 'a', 'new'),
      err('2', 'a', 'mastered'),
      err('3', 'h', 'relapsed'),
      err('4', 'h', 'new', { selected_option: null, last_selected_option: null }),
      err('5', 'h', 'reviewing'),
    ],
    isTaught: (e) => e.id === '5',
    hotspotCountByStudent: new Map([['h', 1]]),
  });

  assert.equal(roster[0].student.id, 'h');
  assert.equal(roster[0].active, 3);
  assert.equal(roster[0].relapsed, 1);
  assert.equal(roster[0].untaught, 2);
  assert.equal(roster[0].blankCount, 1);
  assert.equal(roster[0].level, 'urgent');
  const an = roster.find((r) => r.student.id === 'a');
  assert.equal(an?.mastered, 1);
  assert.equal(an?.active, 1);
  const zed = roster.find((r) => r.student.id === 'z');
  assert.equal(zed?.level, 'ok');
  assert.equal(zed?.topWeakness, null);

  const totals = summarizeRoster(roster);
  assert.equal(totals.active, 4);
  assert.equal(totals.mastered, 1);
  assert.equal(totals.studentsWithIssues, 2);
  assert.equal(totals.studentCount, 3);
  console.log('✓ Test 4 passed: student roster priority & totals');
}

console.log('ALL errorBankInsights TESTS PASSED!');
