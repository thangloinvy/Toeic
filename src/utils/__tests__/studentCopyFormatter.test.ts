import {
  STUDENT_ASSIGNMENT_TYPE_META,
  cleanStudentTaskTitle,
  formatChartAxisLabel,
  isGenericFeedbackPlaceholder,
  parsePedagogicalTaskOrder,
  toStudentActionableTip,
} from '../studentCopyFormatter';
import { isReadingFeedbackModule } from '../../types/feedbackReceipt';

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

  // 2. Vietnamese assignment type badges
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.weakness_drill.fullLabel, '⚡ Luyện trúng đích');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.mini_test.fullLabel, '🎯 Kiểm tra ngắn');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.full_test.fullLabel, '🏆 Đề thi chuẩn');
  assert.equal(STUDENT_ASSIGNMENT_TYPE_META.micro_homework.fullLabel, '📝 Luyện tập nhanh');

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

  // 5. Positive, actionable student tip without jargon truncation
  const svoTip = toStudentActionableTip('Part 5–6 · Bỏ qua khung S–V–O (nhìn 1 từ trước ô trống)');
  assert.ok(svoTip.includes('Nhìn trọn khung Chủ ngữ – Động từ'));

  const trapTip = toStudentActionableTip('Part 2 · Bẫy cận âm & lặp từ');
  assert.ok(trapTip.includes('Cảnh giác bẫy từ phát âm giống'));

  // 6. Clean chart axis labels
  assert.equal(
    formatChartAxisLabel('Mini-Test chốt Buổi 2', 'B2-05-MiniTest-Exit', '2026-12-03T10:00:00Z'),
    '03/12'
  );
  assert.equal(
    formatChartAxisLabel('Luyện đọc Part 7', 'B1-04-P7', null),
    'Part 7'
  );

  // 7. Reading feedback module helper recognizes both reading and extensive_reading
  assert.equal(isReadingFeedbackModule('reading'), true);
  assert.equal(isReadingFeedbackModule('extensive_reading'), true);
  assert.equal(isReadingFeedbackModule('writing'), false);

  console.log('studentCopyFormatter tests: all assertions passed');
}

main();
