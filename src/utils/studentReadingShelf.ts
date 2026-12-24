import {
  isReadingFeedbackModule,
  type StorySceneLayers,
  type StudentFeedbackNotificationRecord,
  type StudentReadingBookSummary,
} from '../types';
import { normalizeCoverUrl, normalizeStorySceneLayers } from './readingCoverHelpers';
import { computeAverageReadingWpm } from './readingWpmHelper';

export type ReadingShelfStatus =
  | 'needs_redo'
  | 'unread_feedback'
  | 'in_progress'
  | 'new'
  | 'completed';

export interface StudentReadingShelfItem {
  summary: StudentReadingBookSummary;
  bookId: string;
  title: string;
  author: string | null;
  description: string | null;
  coverUrl: string | null;
  storySceneUrl: string | null;
  storySceneLayers: StorySceneLayers | null;
  nextSectionTitle: string | null;
  level: string | null;
  completedSections: number;
  totalSections: number;
  inProgressSections: number;
  redoSections: number;
  reviewedSections: number;
  pct: number;
  avgWpm: number;
  hasRedo: boolean;
  hasUnreadFeedback: boolean;
  isCompleted: boolean;
  isInProgress: boolean;
  status: ReadingShelfStatus;
  statusBadgeLabel: string;
  subtitle: string;
  ctaLabel: string;
  teacherNote: string | null;
}

export interface StudentReadingShelfModel {
  allBooks: StudentReadingShelfItem[];
  activeBooks: StudentReadingShelfItem[];
  completedBooks: StudentReadingShelfItem[];
  activeCount: number;
  totalCount: number;
  shelfBookIds: Set<string>;
}

const ACTIVE_PRIORITY_RANK: Record<Exclude<ReadingShelfStatus, 'completed'>, number> = {
  needs_redo: 0,
  unread_feedback: 1,
  in_progress: 2,
  new: 3,
};

/**
 * Selects and prioritizes Extensive Reading books (excluding class text worksheets)
 * for the student home shelf and top-level "Đọc sách" navigation entry.
 */
export function selectStudentReadingShelf(
  readingBooks: readonly StudentReadingBookSummary[],
  feedbackNotifications: readonly StudentFeedbackNotificationRecord[] = []
): StudentReadingShelfModel {
  const unreadBookIds = new Set<string>();
  for (const n of feedbackNotifications) {
    if (isReadingFeedbackModule(n.module_type) && !n.seen_at && n.container_id) {
      unreadBookIds.add(n.container_id);
    }
  }

  const eligible = readingBooks.filter(
    (rb) => !rb.book.worksheet_class_id && rb.book.content_kind !== 'worksheet' && rb.total_sections > 0
  );

  const items: Array<{ item: StudentReadingShelfItem; index: number }> = eligible.map(
    (rb, index) => {
      const redoSections = rb.redo_sections ?? 0;
      const hasRedo = redoSections > 0;
      const hasUnreadFeedback = unreadBookIds.has(rb.book.id);
      const isFullyDone = rb.completed_sections >= rb.total_sections;
      const isCompleted = isFullyDone && !hasRedo && !hasUnreadFeedback;
      const isInProgress =
        !isCompleted && (rb.completed_sections > 0 || rb.in_progress_sections > 0);
      const pct = Math.min(
        100,
        Math.round((rb.completed_sections / rb.total_sections) * 100)
      );
      const avgWpm = computeAverageReadingWpm(rb.section_progress ?? []);

      let status: ReadingShelfStatus;
      let statusBadgeLabel: string;
      let subtitle: string;
      let ctaLabel: string;
      let teacherNote: string | null = null;

      if (hasRedo) {
        status = 'needs_redo';
        statusBadgeLabel = 'Cần sửa lại';
        ctaLabel = 'Xem sửa lỗi';
        subtitle =
          (rb.redo_section_titles?.length ?? 0) > 0
            ? `Cần sửa lại: ${rb.redo_section_titles!.join(', ')}`
            : 'Có mục cần chỉnh sửa theo nhận xét của thầy/cô';
        teacherNote = rb.latest_teacher_note?.trim() || null;
      } else if (hasUnreadFeedback) {
        status = 'unread_feedback';
        statusBadgeLabel = 'Nhận xét mới';
        ctaLabel = 'Xem nhận xét';
        subtitle = 'Thầy/cô vừa gửi nhận xét mới cho bài đọc của em';
      } else if (isCompleted) {
        status = 'completed';
        statusBadgeLabel = 'Hoàn thành';
        ctaLabel = 'Xem lại sách';
        subtitle = `Đã hoàn thành ${rb.total_sections}/${rb.total_sections} mục`;
      } else if (isInProgress) {
        status = 'in_progress';
        statusBadgeLabel = 'Đang đọc';
        ctaLabel = rb.next_section_index
          ? `Đọc tiếp Mục ${rb.next_section_index}`
          : 'Đọc tiếp';
        subtitle = rb.next_section_title
          ? `Tiếp theo: Mục ${rb.next_section_index ?? rb.completed_sections + 1} · ${rb.next_section_title}`
          : `Đã hoàn thành ${rb.completed_sections}/${rb.total_sections} mục`;
      } else {
        status = 'new';
        statusBadgeLabel = 'Mới giao';
        ctaLabel = 'Bắt đầu đọc';
        subtitle = rb.next_section_title
          ? `Bắt đầu: Mục 1 · ${rb.next_section_title}`
          : `Sách gồm ${rb.total_sections} mục đọc hiểu`;
      }

      return {
        index,
        item: {
          summary: rb,
          bookId: rb.book.id,
          title: rb.book.title,
          author: rb.book.author?.trim() || null,
          description: rb.book.description?.trim() || null,
          coverUrl: normalizeCoverUrl(rb.book.cover_url),
          storySceneUrl: normalizeCoverUrl(rb.book.story_scene_url),
          storySceneLayers: normalizeStorySceneLayers(rb.book.story_scene_layers),
          nextSectionTitle: rb.next_section_title?.trim() || null,
          level: rb.book.level?.trim() || null,
          completedSections: rb.completed_sections,
          totalSections: rb.total_sections,
          inProgressSections: rb.in_progress_sections,
          redoSections,
          reviewedSections: rb.reviewed_sections,
          pct,
          avgWpm,
          hasRedo,
          hasUnreadFeedback,
          isCompleted,
          isInProgress,
          status,
          statusBadgeLabel,
          subtitle,
          ctaLabel,
          teacherNote,
        },
      };
    }
  );

  const activeEntries = items.filter(
    (entry): entry is { item: StudentReadingShelfItem & { status: Exclude<ReadingShelfStatus, 'completed'> }; index: number } =>
      !entry.item.isCompleted
  );
  activeEntries.sort((a, b) => {
    const rankDiff =
      ACTIVE_PRIORITY_RANK[a.item.status] - ACTIVE_PRIORITY_RANK[b.item.status];
    if (rankDiff !== 0) return rankDiff;
    if (a.item.status === 'in_progress' && b.item.status === 'in_progress') {
      const pctDiff = b.item.pct - a.item.pct;
      if (pctDiff !== 0) return pctDiff;
    }
    return a.index - b.index;
  });

  const activeBooks = activeEntries.map((entry) => entry.item);
  const completedBooks = items
    .filter((entry) => entry.item.isCompleted)
    .map((entry) => entry.item);

  return {
    allBooks: [...activeBooks, ...completedBooks],
    activeBooks,
    completedBooks,
    activeCount: activeBooks.length,
    totalCount: items.length,
    shelfBookIds: new Set(activeBooks.map((book) => book.bookId)),
  };
}
