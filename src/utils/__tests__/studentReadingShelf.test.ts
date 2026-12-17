import assert from 'node:assert/strict';
import type {
  StudentFeedbackNotificationRecord,
  StudentReadingBookSummary,
} from '../../types';
import { selectStudentReadingShelf } from '../studentReadingShelf';

function makeBookSummary(
  id: string,
  overrides: Partial<StudentReadingBookSummary> & {
    title?: string;
    worksheet_class_id?: string | null;
    cover_url?: string | null;
    level?: string | null;
  } = {}
): StudentReadingBookSummary {
  const {
    title = `Book ${id}`,
    worksheet_class_id = null,
    cover_url = null,
    level = 'Level 2',
    ...rest
  } = overrides;

  return {
    book: {
      id,
      title,
      description: '',
      cover_url,
      level,
      status: 'published',
      assigned_student_ids: ['stu-01'],
      worksheet_class_id,
      created_at: '2026-12-01T00:00:00.000Z',
    },
    total_sections: 4,
    completed_sections: 0,
    reviewed_sections: 0,
    in_progress_sections: 0,
    redo_sections: 0,
    section_progress: [],
    ...rest,
  };
}

function makeUnreadReadingNotif(bookId: string): StudentFeedbackNotificationRecord {
  return {
    id: `notif-${bookId}`,
    student_id: 'stu-01',
    module_type: 'reading',
    source_id: `sub-${bookId}`,
    container_id: bookId,
    section_key: 'sec-1',
    title: 'Nhận xét bài đọc',
    summary_preview: 'Xem lại câu 2 nhé',
    requires_redo: false,
    sent_at: '2026-12-10T00:00:00.000Z',
    seen_at: null,
    acknowledged_at: null,
  };
}

// 1. Empty input yields empty shelf and zero counts
{
  const empty = selectStudentReadingShelf([], []);
  assert.deepEqual(empty.allBooks, []);
  assert.deepEqual(empty.activeBooks, []);
  assert.deepEqual(empty.completedBooks, []);
  assert.equal(empty.activeCount, 0);
  assert.equal(empty.totalCount, 0);
  assert.equal(empty.shelfBookIds.size, 0);
}

// 2. Excludes text worksheets (worksheet_class_id) and zero-section books
{
  const worksheet = makeBookSummary('ws-1', {
    title: 'Worksheet Unit 1',
    worksheet_class_id: 'cls-comm-1',
  });
  const zeroSec = makeBookSummary('zero-1', {
    title: 'Empty Draft Book',
    total_sections: 0,
  });
  const realBook = makeBookSummary('book-real', {
    title: 'Ellis Island',
    next_section_index: 1,
    next_section_title: 'Gateway to America',
  });

  const model = selectStudentReadingShelf([worksheet, zeroSec, realBook], []);
  assert.equal(model.totalCount, 1);
  assert.equal(model.activeCount, 1);
  assert.equal(model.allBooks[0].bookId, 'book-real');
  assert.equal(model.shelfBookIds.has('ws-1'), false);
  assert.equal(model.shelfBookIds.has('zero-1'), false);
  assert.equal(model.shelfBookIds.has('book-real'), true);
}

// 3. Filters out 100%-completed books from activeBooks unless they have redo or unread feedback
{
  const doneClean = makeBookSummary('done-clean', {
    title: 'Finished Book',
    total_sections: 4,
    completed_sections: 4,
  });
  const doneWithRedo = makeBookSummary('done-redo', {
    title: 'Completed With Redo',
    total_sections: 4,
    completed_sections: 4,
    redo_sections: 1,
    redo_section_titles: ['Chapter 3'],
    latest_teacher_note: 'Viết lại câu 2',
  });
  const doneWithUnreadFeedback = makeBookSummary('done-unread', {
    title: 'Completed With Feedback',
    total_sections: 4,
    completed_sections: 4,
  });

  const model = selectStudentReadingShelf(
    [doneClean, doneWithUnreadFeedback, doneWithRedo],
    [makeUnreadReadingNotif('done-unread')]
  );

  assert.equal(model.totalCount, 3);
  assert.equal(model.completedBooks.map((b) => b.bookId).join(','), 'done-clean');
  assert.deepEqual(
    model.activeBooks.map((b) => b.bookId),
    ['done-redo', 'done-unread']
  );
  assert.equal(model.activeBooks[0].status, 'needs_redo');
  assert.equal(model.activeBooks[0].teacherNote, 'Viết lại câu 2');
  assert.equal(model.activeBooks[1].status, 'unread_feedback');
}

// 4. Sorts active books: needs_redo -> unread_feedback -> in_progress (higher % first) -> new
{
  const newBook = makeBookSummary('b-new', {
    title: 'New Book',
    total_sections: 5,
    completed_sections: 0,
    next_section_title: 'Characters',
  });
  const inProgressLow = makeBookSummary('b-prog-25', {
    title: 'Progress 25%',
    total_sections: 4,
    completed_sections: 1,
    next_section_index: 2,
    next_section_title: 'Chapter 2',
  });
  const inProgressHigh = makeBookSummary('b-prog-75', {
    title: 'Progress 75%',
    total_sections: 4,
    completed_sections: 3,
    next_section_index: 4,
    next_section_title: 'Chapter 4',
  });
  const unreadBook = makeBookSummary('b-unread', {
    title: 'Unread Feedback',
    total_sections: 4,
    completed_sections: 1,
  });
  const redoBook = makeBookSummary('b-redo', {
    title: 'Needs Redo',
    total_sections: 4,
    completed_sections: 0,
    in_progress_sections: 1,
    redo_sections: 1,
  });

  const model = selectStudentReadingShelf(
    [newBook, inProgressLow, unreadBook, inProgressHigh, redoBook],
    [makeUnreadReadingNotif('b-unread')]
  );

  assert.deepEqual(
    model.activeBooks.map((b) => b.bookId),
    ['b-redo', 'b-unread', 'b-prog-75', 'b-prog-25', 'b-new']
  );
  assert.equal(model.activeBooks[2].ctaLabel, 'Đọc tiếp Mục 4');
  assert.equal(model.activeBooks[4].ctaLabel, 'Bắt đầu đọc');
  assert.equal(model.activeBooks[4].subtitle, 'Bắt đầu: Mục 1 · Characters');
}

// 5. Seen reading notification does NOT mark book as unread_feedback
{
  const seenNotif: StudentFeedbackNotificationRecord = {
    ...makeUnreadReadingNotif('b-seen'),
    seen_at: '2026-12-11T00:00:00.000Z',
  };
  const doneBook = makeBookSummary('b-seen', {
    total_sections: 3,
    completed_sections: 3,
  });
  const model = selectStudentReadingShelf([doneBook], [seenNotif]);
  assert.equal(model.activeCount, 0);
  assert.equal(model.completedBooks.length, 1);
  assert.equal(model.allBooks.length, 1);
}

console.log('ALL studentReadingShelf TESTS PASSED!');
