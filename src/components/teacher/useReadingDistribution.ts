import { useEffect, useMemo, useRef, useState } from 'react';
import { dataService } from '../../services/dataService';
import { ReadingBookRecord, WorkspaceSnapshot } from '../../types';
import { sameAssignedStudentIds, sanitizeAssignedStudentIds, toggleAssignedStudentId } from '../../utils/readingProgressHelper';

interface Options {
  workspace: WorkspaceSnapshot;
  books: ReadingBookRecord[];
  onReloadWorkspace: (tables?: readonly string[] | undefined) => Promise<void>;
  onNotify: (msg: string, type?: "success" | "info" | "error" | undefined) => void;
}

export function useReadingDistribution({ workspace, books, onReloadWorkspace, onNotify }: Options) {
  const validStudentIdSet = useMemo(
    () => new Set(workspace.students.map((s) => s.id)),
    [workspace.students]
  );

  // Optimistic override + per-book coalescing queue: tích nhiều học sinh liên tiếp không bao giờ mất tick hay ghi đè chéo.
  const [assignedOverride, setAssignedOverride] = useState<Record<string, string[]>>({});
  const [savingAssignedBookIds, setSavingAssignedBookIds] = useState<Record<string, boolean>>({});
  const latestAssignedRef = useRef<Record<string, string[]>>({});
  const inflightAssignedRef = useRef<Set<string>>(new Set());
  const baselineAssignedRef = useRef<Record<string, string[]>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const getAssignedIds = (book: ReadingBookRecord): string[] =>
    sanitizeAssignedStudentIds(
      assignedOverride[book.id] ?? book.assigned_student_ids,
      validStudentIdSet
    );

  useEffect(() => {
    setAssignedOverride((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      let changed = false;
      const next: Record<string, string[]> = {};
      for (const [bookId, ids] of Object.entries(prev)) {
        if (inflightAssignedRef.current.has(bookId)) {
          next[bookId] = ids;
          continue;
        }
        const serverBook = books.find((b) => b.id === bookId);
        if (
          serverBook &&
          sameAssignedStudentIds(
            sanitizeAssignedStudentIds(serverBook.assigned_student_ids, validStudentIdSet),
            ids
          )
        ) {
          changed = true;
          continue;
        }
        next[bookId] = ids;
      }
      return changed ? next : prev;
    });
  }, [books, savingAssignedBookIds, validStudentIdSet]);  const handleToggleAssignedStudent = async (book: ReadingBookRecord, stuId: string) => {
    const bookId = book.id;
    const rawBook = books.find((b) => b.id === bookId) ?? book;
    const serverIds = sanitizeAssignedStudentIds(
      rawBook.assigned_student_ids,
      validStudentIdSet
    );

    if (!inflightAssignedRef.current.has(bookId)) {
      baselineAssignedRef.current[bookId] = serverIds;
    }

    const currentIds = latestAssignedRef.current[bookId] ?? getAssignedIds(rawBook);
    const nextIds = toggleAssignedStudentId(currentIds, stuId, validStudentIdSet);
    latestAssignedRef.current[bookId] = nextIds;
    setAssignedOverride((prev) => ({ ...prev, [bookId]: nextIds }));

    if (inflightAssignedRef.current.has(bookId)) {
      return;
    }

    inflightAssignedRef.current.add(bookId);
    setSavingAssignedBookIds((prev) => ({ ...prev, [bookId]: true }));
    let lastCommitted: string[] | null = null;

    try {
      while (true) {
        const target = latestAssignedRef.current[bookId];
        if (!target) break;
        const saved = await dataService.updateReadingBookAssignedStudents(bookId, target);
        const committed = sanitizeAssignedStudentIds(
          saved.assigned_student_ids,
          validStudentIdSet
        );
        lastCommitted = committed;
        baselineAssignedRef.current[bookId] = committed;

        if (latestAssignedRef.current[bookId] !== target) {
          continue;
        }

        await onReloadWorkspace(['reading_books']);

        if (latestAssignedRef.current[bookId] !== target) {
          continue;
        }

        delete latestAssignedRef.current[bookId];
        delete baselineAssignedRef.current[bookId];
        if (mountedRef.current) {
          onNotify(
            committed.length === 0
              ? `Đã bỏ giao sách "${book.title}" cho tất cả học sinh.`
              : `Đã cập nhật: giao sách "${book.title}" cho ${committed.length} học sinh.`
          );
        }
        break;
      }
    } catch (err) {
      const fallback = baselineAssignedRef.current[bookId] ?? serverIds;
      delete latestAssignedRef.current[bookId];
      delete baselineAssignedRef.current[bookId];
      if (mountedRef.current) {
        if (lastCommitted !== null) {
          setAssignedOverride((prev) => ({ ...prev, [bookId]: fallback }));
          void onReloadWorkspace(['reading_books']);
        } else {
          setAssignedOverride((prev) => {
            if (!(bookId in prev)) return prev;
            const { [bookId]: _drop, ...rest } = prev;
            return rest;
          });
        }
        onNotify(err instanceof Error ? err.message : 'Lỗi cập nhật học sinh.', 'error');
      }
    } finally {
      inflightAssignedRef.current.delete(bookId);
      if (mountedRef.current) {
        setSavingAssignedBookIds((prev) => {
          if (!(bookId in prev)) return prev;
          const { [bookId]: _drop, ...rest } = prev;
          return rest;
        });
      }
    }
  };

  return { assignedOverride, validStudentIdSet, getAssignedIds, savingAssignedBookIds,
    handleToggleAssignedStudent };
}
