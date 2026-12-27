import {
  STUDENT_ASSIGNMENT_TYPE_META,
  cleanStudentTaskTitle,
  formatChartAxisLabel,
  formatChartAxisTwoLine,
  isGenericFeedbackPlaceholder,
  parsePedagogicalTaskOrder,
  toStudentActionableTip,
} from '../studentCopyFormatter';
import { isReadingSubmissionCompleted } from '../readingProgressHelper';
import { extractRealReadingFeedbackQuote } from '../../services/modules/feedbackReceiptService';
import { isReadingFeedbackModule } from '../../types/feedbackReceipt';
import type { StudentFeedbackNotificationRecord, StudentReadingBookSummary } from '../../types';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

function main() {
  // 1. cleanStudentTaskTitle strips teacher internal code prefixes & parenthetical metadata
  const exitCleaned = cleanStudentTaskTitle(
    'B2-05-MiniTest-Exit · Mini-Test chốt Buổi 2 (ETS 2022 T1 – 10 câu)',
    'B2-05-MiniTest-Exit'
  );
  assert.equal(exitCleaned.title, 'Mini-Test chốt Buổi 2');
  assert.equal(exitCleaned.sourceTag, 'ETS 2022 T1');

  const part2Cleaned = cleanStudentTaskTitle(
    'B2-03-P2-RealETS · Part 2: Bẫy lặp từ, Cận âm & Gián tiếp (ETS 2022 T1)',
    'B2-03-P2-RealETS'
  );
  assert.equal(part2Cleaned.title, 'Part 2: Bẫy lặp từ, Cận âm & Gián tiếp');
  assert.equal(part2Cleaned.sourceTag, 'ETS 2022 T1');

  // Bare internal code becomes friendly Vietnamese task title
  const bareCleaned = cleanStudentTaskTitle('B1-04-Part7-Micro', 'B1-04-Part7-Micro');
  assert.equal(bareCleaned.title, 'Luyện đọc Part 7 · Buổi 1 (#04)');
  assert.equal(bareCleaned.sourceTag, null);

  // Bracketed code prefix
  const bracketCleaned = cleanStudentTaskTitle('[B2-01] Ngữ pháp khung S-V-O (15 câu)');
  assert.equal(bracketCleaned.title, 'Ngữ pháp khung S-V-O');

  // 2. Clean Vietnamese assignment type badges (SVG iconName, zero OS emoji)
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.weakness_drill.fullLabel, 'Luyện trúng đích');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.weakness_drill.iconName, 'zap');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.mini_test.fullLabel, 'Kiểm tra ngắn');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.full_test.fullLabel, 'Đề thi chuẩn');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.micro_homework.fullLabel, 'Luyện tập nhanh');

  // 3. Pedagogical ordering: Practice/Drills before Exit/MiniTest in the same session
  const drillOrder = parsePedagogicalTaskOrder(
    'B2-03-P2-RealETS · Part 2: Bẫy lặp từ, Cận âm & Gián tiếp',
    'B2-03-P2-RealETS',
    'weakness_drill'
  );
  const exitOrder = parsePedagogicalTaskOrder(
    'B2-05-MiniTest-Exit · Mini-Test chốt Buổi 2',
    'B2-05-MiniTest-Exit',
    'mini_test'
  );
  assert.equal(drillOrder.sessionNum, 2);
  assert.equal(drillOrder.seqNum, 3);
  assert.equal(drillOrder.isExitTest, false);
  assert.equal(exitOrder.sessionNum, 2);
  assert.equal(exitOrder.seqNum, 5);
  assert.equal(exitOrder.isExitTest, true);
  assert.ok(drillOrder.isExitTest === false && exitOrder.isExitTest === true);
  assert.ok(drillOrder.seqNum < exitOrder.seqNum);

  // 4. Generic placeholder detection
  assert.equal(
    isGenericFeedbackPlaceholder('Thầy/Cô đã gửi nhận xét chi tiết cho phần đọc.'),
    true
  );
  assert.equal(isGenericFeedbackPlaceholder('Đã duyệt bài'), true);
  assert.equal(
    isGenericFeedbackPlaceholder('Huy diễn đạt ý khá tốt ở Exercise 2!'),
    false
  );

  // 5. Imperative actionable student tips starting with Trọng tâm:
  const svoTip = toStudentActionableTip('Part 5–6 · Bỏ qua khung S–V–O (nhìn 1 từ trước ô trống)');
  assert.ok(svoTip.startsWith('Trọng tâm: Xác định trọn khung Chủ ngữ – Động từ'));

  const assocTip = toStudentActionableTip('Bẫy từ liên tưởng cùng chủ đề (Part 2)');
  assert.ok(assocTip.startsWith('Trọng tâm: Bắt đúng ý trả lời'));

  const repeatTip = toStudentActionableTip('Bẫy lặp từ / cùng gốc khác nghĩa');
  assert.ok(repeatTip.startsWith('Trọng tâm: Cảnh giác phương án lặp lại'));

  // 6. Clean 2-line chart axis labels (no ... truncation)
  assert.equal(
    formatChartAxisLabel('Mini-Test chốt Buổi 2', 'B2-05-MiniTest-Exit', '2026-12-03T10:00:00Z'),
    '03/12'
  );
  assert.equal(
    formatChartAxisLabel('Luyện đọc Part 7', 'B1-04-P7', null),
    'Part 7'
  );
  const twoLineOlder = formatChartAxisTwoLine(
    'Part 2: Hỏi đáp ngắn',
    'B1-P2',
    '2026-12-05T10:00:00Z',
    false
  );
  assert.equal(twoLineOlder.label, 'Part 2');
  assert.equal(twoLineOlder.subLabel, '05/12');
  const twoLineLatest = formatChartAxisTwoLine(
    'Ôn tổng hợp P5+P3',
    'B2-P5-P3',
    '2026-12-06T10:00:00Z',
    true
  );
  assert.equal(twoLineLatest.label, 'P5+P3');
  assert.equal(twoLineLatest.subLabel, 'Mới');

  // 7. Reading submission completion detection (statuses + non-empty nested answers)
  assert.equal(isReadingSubmissionCompleted({ status: 'graded', answers: {} }), true);
  assert.equal(isReadingSubmissionCompleted({ status: 'completed', answers: {} }), true);
  assert.equal(
    isReadingSubmissionCompleted({
      status: 'in_progress',
      answers: { 'ra-1': { responses: { '1': 'New York Harbor' } } },
    }),
    false
  );
  assert.equal(
    isReadingSubmissionCompleted({ status: 'in_progress', answers: {} }),
    false
  );

  // 8. Real Reading feedback extraction ignoring __* metadata & deduplicating book name
  const dummyNotif: StudentFeedbackNotificationRecord = {
    id: 'n1',
    student_id: 'stu-02',
    module_type: 'reading',
    source_id: 'sub-1',
    container_id: 'book-ellis',
    section_key: 'sec-1',
    title: 'Ellis Island · Ellis Island',
    summary_preview: 'Thầy/cô đã gửi nhận xét chi tiết trong bài Đọc mở rộng của em.',
    requires_redo: false,
    sent_at: '2026-12-04T11:00:00.000Z',
    seen_at: null,
    acknowledged_at: null,
    student_reaction: null,
    student_followup_note: null,
    teacher_seen_followup_at: null,
    created_at: '2026-12-04T11:00:00.000Z',
    updated_at: '2026-12-04T11:00:00.000Z',
  };
  const dummyBooks: StudentReadingBookSummary[] = [
    {
      book: {
        id: 'book-ellis',
        title: 'Ellis Island',
        level: 'A2',
        description: '',
        cover_url: null,
        assigned_student_ids: ['stu-02'],
        status: 'published',
        created_at: '2026-12-01T00:00:00Z',
      },
      total_sections: 14,
      completed_sections: 5,
      reviewed_sections: 1,
      in_progress_sections: 0,
      section_titles_by_id: { 'sec-1': 'Think Ahead' },
      teacher_notes_by_submission_id: {
        'sub-1': {
          section_id: 'sec-1',
          section_title: 'Think Ahead',
          teacher_feedback: null,
          teacher_item_notes: {
            __meta_reviewed: true,
            __reviewed_at: '2026-12-04T11:00:00.000Z',
            'ra-ellis-01-2': 'Huy diễn đạt ý khá tốt ở Exercise 2!',
          },
        },
      },
      section_progress: [],
    },
  ];
  const extracted = extractRealReadingFeedbackQuote(dummyNotif, [], dummyBooks);
  assert.equal(extracted.displayTitle, 'Ellis Island · Think Ahead');
  assert.equal(extracted.quote, 'Huy diễn đạt ý khá tốt ở Exercise 2!');

  // 9. Reading feedback module helper recognizes both reading and extensive_reading
  assert.equal(isReadingFeedbackModule('reading'), true);
  assert.equal(isReadingFeedbackModule('extensive_reading'), true);
  assert.equal(isReadingFeedbackModule('writing'), false);

  console.log('studentCopyFormatter tests: all assertions passed');
}

main();
