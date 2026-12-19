import assert from 'node:assert/strict';
import {
  buildHeatmapGrid,
  classifyVisitEngagement,
  detectVisitDevice,
  formatLastSeen,
  formatPeakWindow,
  formatStudyDuration,
  formatTimestampVi,
  labelAssignmentKind,
  labelVocabGameType,
  summarizeStudentWorkLabel,
  summarizeVisitOverview,
  type VisitSummaryRow,
} from '../visitInsights';

console.log('Running visitInsights.test.ts...');

const NOW = Date.parse('2026-12-17T12:00:00Z'); // 19:00 VN
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const H = 3_600_000;
const D = 86_400_000;

function row(partial: Partial<VisitSummaryRow>): VisitSummaryRow {
  return {
    student_id: 's',
    student_name: 'HS',
    class_names: [],
    class_ids: [],
    last_visit_at: null,
    visit_days: 0,
    visit_count: 0,
    last_device: null,
    top_tab: null,
    last_study_at: null,
    study_days: 0,
    ...partial,
  };
}

// 1. Phân loại engagement
{
  assert.equal(classifyVisitEngagement(row({}), NOW), 'never_visited');
  assert.equal(classifyVisitEngagement(row({ last_visit_at: iso(4 * D), visit_days: 5, study_days: 5 }), NOW), 'absent');
  // Vào 6 ngày, chỉ học 1 ngày → vào nhưng ít học
  assert.equal(
    classifyVisitEngagement(
      row({ last_visit_at: iso(2 * H), visit_days: 6, study_days: 1, last_study_at: iso(1 * D) }),
      NOW
    ),
    'visit_only'
  );
  // Vào nhiều nhưng lần học cuối đã quá cũ so với lần vào gần nhất
  assert.equal(
    classifyVisitEngagement(
      row({ last_visit_at: iso(1 * H), visit_days: 4, study_days: 3, last_study_at: iso(8 * D) }),
      NOW
    ),
    'visit_only'
  );
  assert.equal(
    classifyVisitEngagement(
      row({ last_visit_at: iso(3 * H), visit_days: 8, study_days: 7, last_study_at: iso(2 * H) }),
      NOW
    ),
    'engaged'
  );
  assert.equal(
    classifyVisitEngagement(
      row({ last_visit_at: iso(1 * D), visit_days: 2, study_days: 1, last_study_at: iso(1 * D) }),
      NOW
    ),
    'ok'
  );
}

// 2. Nhãn "lần vào gần nhất"
{
  assert.equal(formatLastSeen(null, NOW), 'Chưa vào lần nào');
  assert.equal(formatLastSeen(iso(2 * 60_000), NOW), 'Vừa xong');
  assert.equal(formatLastSeen(iso(30 * 60_000), NOW), '30 phút trước');
  assert.equal(formatLastSeen(iso(5 * H), NOW), '5 giờ trước');
  assert.equal(formatLastSeen(iso(30 * H), NOW), 'Hôm qua');
  assert.equal(formatLastSeen(iso(4 * D), NOW), '4 ngày trước');
}

// 3. Heatmap: sắp xếp T2→CN, tìm giờ cao điểm
{
  const res = buildHeatmapGrid([
    { dow: 1, hour: 20, count: 3 }, // T2
    { dow: 0, hour: 9, count: 5 }, // CN (hàng cuối)
    { dow: 1, hour: 20, count: 1 }, // cộng dồn
    { dow: 3, hour: 25, count: 9 }, // giờ không hợp lệ → bỏ
  ]);
  assert.equal(res.total, 9);
  assert.equal(res.grid[0][20], 4);
  assert.equal(res.grid[6][9], 5);
  assert.equal(res.max, 5);
  assert.deepEqual(res.peak, { dow: 0, hour: 9, count: 5 });
  assert.equal(formatPeakWindow(res.peak), 'CN 09:00–10:00');
  assert.equal(formatPeakWindow(null), 'Chưa có dữ liệu');
  assert.equal(buildHeatmapGrid([]).peak, null);
}

// 4. Tổng quan lớp
{
  const overview = summarizeVisitOverview(
    [
      row({ student_id: 'a', last_visit_at: iso(1 * H), visit_days: 8, study_days: 7, last_study_at: iso(1 * H) }),
      row({ student_id: 'b', last_visit_at: iso(5 * D), visit_days: 2, study_days: 2 }),
      row({ student_id: 'c' }),
      row({ student_id: 'd', last_visit_at: iso(2 * H), visit_days: 6, study_days: 1, last_study_at: iso(2 * D) }),
    ],
    NOW
  );
  assert.deepEqual(overview, {
    total: 4,
    visitedToday: 2,
    absent: 1,
    neverVisited: 1,
    visitOnly: 1,
    engaged: 1,
  });
}

// 5. Thiết bị
{
  assert.equal(detectVisitDevice(390), 'mobile');
  assert.equal(detectVisitDevice(820), 'tablet');
  assert.equal(detectVisitDevice(1440), 'desktop');
}

// 6. Tóm tắt bài làm & từ vựng, nhãn loại bài / game / thời lượng
{
  assert.equal(
    summarizeStudentWorkLabel({ assignments_count: 3, vocab_reviews_count: 14, vocab_games_count: 2 }),
    '3 bài · 14 lượt từ · 2 game'
  );
  assert.equal(
    summarizeStudentWorkLabel({ assignments_count: 0, vocab_reviews_count: 0, vocab_games_count: 0 }),
    'Chưa có bài lưu'
  );
  assert.equal(labelAssignmentKind('structure_clinic'), 'Phòng khám Cấu trúc');
  assert.equal(labelVocabGameType('audition'), 'Audition 3D');
  assert.equal(labelVocabGameType('word_scramble'), 'Xếp chữ (Word Scramble)');
  assert.equal(formatStudyDuration(45), '45 giây');
  assert.equal(formatStudyDuration(125), '2p 5s');
  assert.equal(formatStudyDuration(0), null);
  assert.equal(formatTimestampVi(null), '—');
  assert.notEqual(formatTimestampVi(NOW ? new Date(NOW).toISOString() : null), '—');
}

console.log('ALL visitInsights TESTS PASSED!');
