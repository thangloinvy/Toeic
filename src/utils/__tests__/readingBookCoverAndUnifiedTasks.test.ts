import assert from 'node:assert/strict';
import {
  extractBookCoverCandidatesFromSections,
  normalizeCoverUrl,
  pickBookCoverFallbackPalette,
} from '../readingCoverHelpers';
import { buildUnifiedStudentTasks } from '../studentUnifiedTasks';
import type { StudentReadingBookSummary } from '../../types';

// 1. normalizeCoverUrl rejects blank / unsafe strings and accepts http(s)/root-relative/data:image
assert.equal(normalizeCoverUrl(null), null);
assert.equal(normalizeCoverUrl('   '), null);
assert.equal(normalizeCoverUrl('javascript:alert(1)'), null);
assert.equal(normalizeCoverUrl('relative/path.png'), null);
assert.equal(
  normalizeCoverUrl('  https://cdn.example.com/robin-hood.webp  '),
  'https://cdn.example.com/robin-hood.webp'
);
assert.equal(
  normalizeCoverUrl('data:image/webp;base64,UklGRh4='),
  'data:image/webp;base64,UklGRh4='
);

// 2. pickBookCoverFallbackPalette is deterministic and always returns gradient/accent classes
const p1 = pickBookCoverFallbackPalette('Robin Hood');
const p2 = pickBookCoverFallbackPalette('  robin hood  ');
assert.deepEqual(p1, p2);
assert.ok(p1.gradientClass.startsWith('from-'));
assert.ok(p1.accentBarClass.startsWith('bg-'));

// 3. extractBookCoverCandidatesFromSections extracts unique valid images ordered by sort_order
const candidates = extractBookCoverCandidatesFromSections([
  {
    sort_order: 2,
    title: 'Chapter 1',
    content_markdown:
      'Text ![Forest](https://cdn.example.com/ch1.webp) and duplicate ![Cover](https://cdn.example.com/cover.webp)',
  },
  {
    sort_order: 1,
    title: 'Book brief',
    content_markdown:
      '![Cover](https://cdn.example.com/cover.webp)\n<img src="https://cdn.example.com/cast.webp" alt="Cast" />\n![Broken](images/local.png)',
  },
]);
assert.equal(candidates.length, 3);
assert.deepEqual(
  candidates.map((c) => c.url),
  [
    'https://cdn.example.com/cover.webp',
    'https://cdn.example.com/cast.webp',
    'https://cdn.example.com/ch1.webp',
  ]
);
assert.equal(candidates[0].sectionTitle, 'Book brief');

// 4. buildUnifiedStudentTasks forwards coverUrl, level, description and computes avgWpm cleanly
const readingBooks: StudentReadingBookSummary[] = [
  {
    book: {
      id: 'book-robin',
      title: 'Robin Hood',
      level: 'Stage 2 • A2',
      description: 'Classic tale of Sherwood Forest',
      cover_url: 'https://cdn.example.com/robin-cover.webp',
      status: 'published',
      show_answers_after_submit: true,
      assigned_student_ids: ['stu-1'],
      created_at: '2026-12-01T00:00:00Z',
    },
    total_sections: 8,
    completed_sections: 3,
    reviewed_sections: 1,
    in_progress_sections: 0,
    next_section_index: 4,
    next_section_title: 'Chapter 3',
    section_progress: [
      {
        section_id: 'sec-1',
        status: 'reviewed',
        auto_score: 5,
        auto_total: 5,
        time_spent_seconds: 180,
        reading_duration_seconds: 120,
        reading_wpm: 145,
        submitted_at: '2026-12-02T00:00:00Z',
        reviewed_at: '2026-12-02T01:00:00Z',
      },
      {
        section_id: 'sec-2',
        status: 'submitted',
        auto_score: 4,
        auto_total: 5,
        time_spent_seconds: 150,
        reading_duration_seconds: 100,
        reading_wpm: 165,
        submitted_at: '2026-12-03T00:00:00Z',
        reviewed_at: null,
      },
    ],
  },
  {
    book: {
      id: 'book-ellis',
      title: 'Ellis Island',
      level: null,
      description: null,
      cover_url: null,
      status: 'published',
      show_answers_after_submit: true,
      assigned_student_ids: ['stu-1'],
      created_at: '2026-12-02T00:00:00Z',
    },
    total_sections: 6,
    completed_sections: 0,
    reviewed_sections: 0,
    in_progress_sections: 0,
    next_section_index: 1,
    next_section_title: 'Beyond the Story',
    section_progress: [],
  },
];

const summary = buildUnifiedStudentTasks({
  assignments: [],
  writingTasks: [],
  structureClinics: [],
  speakingTasks: [],
  speedTasks: [],
  speedAttempts: [],
  readingBooks,
});

assert.equal(summary.tasks.length, 2);
const robinTask = summary.tasks.find((t) => t.targetId === 'book-robin');
assert.ok(robinTask?.readingProgress);
assert.equal(robinTask.readingProgress.coverUrl, 'https://cdn.example.com/robin-cover.webp');
assert.equal(robinTask.readingProgress.level, 'Stage 2 • A2');
assert.equal(robinTask.readingProgress.description, 'Classic tale of Sherwood Forest');
assert.equal(robinTask.readingProgress.avgWpm, 155);

const ellisTask = summary.tasks.find((t) => t.targetId === 'book-ellis');
assert.ok(ellisTask?.readingProgress);
assert.equal(ellisTask.readingProgress.coverUrl, null);
assert.equal(ellisTask.readingProgress.level, null);
assert.equal(ellisTask.readingProgress.avgWpm, 0);

console.log(
  '✓ readingBookCoverAndUnifiedTasks.test.ts: All book cover, fallback palette, section candidate extraction & unified task cover propagation assertions passed!'
);
