import type { AssignmentFolderRecord } from '../types';

export interface FlattenedFolderNode {
  folder: AssignmentFolderRecord;
  depth: number;
  hasChildren: boolean;
  directChildrenCount: number;
}

export type FolderDropZone = 'inside' | 'before' | 'after';

export type ComputeFolderMoveResult =
  | {
      ok: true;
      nextParentId: string | null;
      movedFolder: AssignmentFolderRecord;
      /** Danh sách thư mục cần lưu (chỉ gồm các thư mục đổi parent_id hoặc sort_order) */
      updates: AssignmentFolderRecord[];
    }
  | {
      ok: false;
      reason: 'not_found' | 'cycle_or_self' | 'already_in_target';
    };

export function sortAssignmentFolders(
  folders: readonly AssignmentFolderRecord[]
): AssignmentFolderRecord[] {
  return [...folders].sort(
    (a, b) =>
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      a.name.localeCompare(b.name, 'vi')
  );
}

/**
 * Thu thập ID của `rootFolderId` và toàn bộ thư mục con/cháu nhiều cấp (chống vòng lặp).
 */
export function getFolderSubtreeIds(
  folders: readonly AssignmentFolderRecord[],
  rootFolderId: string
): Set<string> {
  const result = new Set<string>([rootFolderId]);
  const byParent = new Map<string, string[]>();
  for (const f of folders) {
    if (!f.parent_id) continue;
    const list = byParent.get(f.parent_id) ?? [];
    list.push(f.id);
    byParent.set(f.parent_id, list);
  }

  const queue: string[] = [rootFolderId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const children = byParent.get(cur) ?? [];
    for (const cid of children) {
      if (!result.has(cid)) {
        result.add(cid);
        queue.push(cid);
      }
    }
  }
  return result;
}

/**
 * Kiểm tra xem có thể chuyển `sourceFolderId` thành con của `targetParentId` không
 * (chặn tự lồng vào chính mình hoặc vào thư mục con/cháu của chính mình).
 */
export function canMoveFolderToParent(
  folders: readonly AssignmentFolderRecord[],
  sourceFolderId: string,
  targetParentId: string | null
): boolean {
  if (!sourceFolderId) return false;
  if (targetParentId === null) return true;
  if (sourceFolderId === targetParentId) return false;
  const subtree = getFolderSubtreeIds(folders, sourceFolderId);
  return !subtree.has(targetParentId);
}

/**
 * Trả về đường dẫn breadcrumb đầy đủ từ thư mục gốc xuống `folderId` (nhiều cấp, chống vòng lặp).
 */
export function getFolderBreadcrumbTrail(
  folders: readonly AssignmentFolderRecord[],
  folderId: string
): AssignmentFolderRecord[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const trail: AssignmentFolderRecord[] = [];
  const visited = new Set<string>();
  let cur: AssignmentFolderRecord | undefined = byId.get(folderId);

  while (cur && !visited.has(cur.id)) {
    visited.add(cur.id);
    trail.unshift(cur);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }

  return trail;
}

/**
 * Làm phẳng cây thư mục đa cấp theo thứ tự hiển thị (chống vòng lặp & tự phục hồi nút mồ côi).
 */
export function flattenFolderTree(
  folders: readonly AssignmentFolderRecord[],
  options?: { collapsedIds?: ReadonlySet<string> }
): {
  visibleNodes: FlattenedFolderNode[];
  allNodes: FlattenedFolderNode[];
} {
  const sorted = sortAssignmentFolders(folders);
  const idSet = new Set(sorted.map((f) => f.id));
  const childrenMap = new Map<string | null, AssignmentFolderRecord[]>();

  for (const folder of sorted) {
    // Nếu parent_id trỏ vào thư mục không tồn tại (dữ liệu cũ/mồ côi), đưa về cấp gốc để không bị ẩn
    const effectiveParent =
      folder.parent_id && idSet.has(folder.parent_id) && folder.parent_id !== folder.id
        ? folder.parent_id
        : null;
    const list = childrenMap.get(effectiveParent) ?? [];
    list.push(folder);
    childrenMap.set(effectiveParent, list);
  }

  const allNodes: FlattenedFolderNode[] = [];
  const visibleNodes: FlattenedFolderNode[] = [];
  const visited = new Set<string>();
  const collapsed = options?.collapsedIds;

  const visit = (
    parentId: string | null,
    depth: number,
    ancestorCollapsed: boolean
  ) => {
    const children = childrenMap.get(parentId) ?? [];
    for (const folder of children) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);

      const directChildren = (childrenMap.get(folder.id) ?? []).filter(
        (c) => !visited.has(c.id)
      );
      const node: FlattenedFolderNode = {
        folder,
        depth,
        hasChildren: directChildren.length > 0,
        directChildrenCount: directChildren.length,
      };
      allNodes.push(node);
      if (!ancestorCollapsed) {
        visibleNodes.push(node);
      }
      const isSelfCollapsed = Boolean(collapsed?.has(folder.id));
      visit(folder.id, depth + 1, ancestorCollapsed || isSelfCollapsed);
    }
  };

  visit(null, 0, false);

  // Phòng hờ nếu có chu trình khép kín hoàn toàn trong dữ liệu DB
  if (visited.size < sorted.length) {
    for (const folder of sorted) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      const node: FlattenedFolderNode = {
        folder,
        depth: 0,
        hasChildren: false,
        directChildrenCount: 0,
      };
      allNodes.push(node);
      visibleNodes.push(node);
    }
  }

  return { visibleNodes, allNodes };
}

/**
 * Tính toán danh sách cập nhật (`parent_id` & `sort_order`) khi kéo thả thư mục.
 */
export function computeFolderMovePatch(params: {
  folders: readonly AssignmentFolderRecord[];
  sourceFolderId: string;
  targetFolderId: string | null;
  zone: FolderDropZone;
}): ComputeFolderMoveResult {
  const { folders, sourceFolderId, targetFolderId, zone } = params;
  const byId = new Map(folders.map((f) => [f.id, f]));
  const source = byId.get(sourceFolderId);
  if (!source) return { ok: false, reason: 'not_found' };

  if (zone === 'inside' || targetFolderId === null) {
    const nextParentId = targetFolderId;
    if (!canMoveFolderToParent(folders, sourceFolderId, nextParentId)) {
      return { ok: false, reason: 'cycle_or_self' };
    }
    if ((source.parent_id ?? null) === nextParentId) {
      return { ok: false, reason: 'already_in_target' };
    }
    const siblings = sortAssignmentFolders(
      folders.filter(
        (f) => f.id !== sourceFolderId && (f.parent_id ?? null) === nextParentId
      )
    );
    const maxOrder = siblings.reduce(
      (max, f) => Math.max(max, Number(f.sort_order ?? 0)),
      0
    );
    const movedFolder: AssignmentFolderRecord = {
      ...source,
      parent_id: nextParentId,
      sort_order: maxOrder + 1,
    };
    return {
      ok: true,
      nextParentId,
      movedFolder,
      updates: [movedFolder],
    };
  }

  const refFolder = byId.get(targetFolderId);
  if (!refFolder) return { ok: false, reason: 'not_found' };
  const nextParentId = refFolder.parent_id ?? null;

  if (!canMoveFolderToParent(folders, sourceFolderId, nextParentId)) {
    return { ok: false, reason: 'cycle_or_self' };
  }
  if (sourceFolderId === targetFolderId) {
    return { ok: false, reason: 'already_in_target' };
  }

  const siblings = sortAssignmentFolders(
    folders.filter(
      (f) => f.id !== sourceFolderId && (f.parent_id ?? null) === nextParentId
    )
  );
  const refIdx = siblings.findIndex((f) => f.id === targetFolderId);
  const insertIdx =
    refIdx < 0 ? siblings.length : zone === 'before' ? refIdx : refIdx + 1;

  const movedBase: AssignmentFolderRecord = {
    ...source,
    parent_id: nextParentId,
  };
  const nextOrderList = [...siblings];
  nextOrderList.splice(insertIdx, 0, movedBase);

  const updates: AssignmentFolderRecord[] = [];
  let movedFolder = movedBase;

  nextOrderList.forEach((f, idx) => {
    const nextSort = idx + 1;
    const prev = byId.get(f.id);
    const changed =
      f.id === sourceFolderId ||
      !prev ||
      (prev.parent_id ?? null) !== (f.parent_id ?? null) ||
      (prev.sort_order ?? 0) !== nextSort;
    const nextRec: AssignmentFolderRecord = { ...f, sort_order: nextSort };
    if (f.id === sourceFolderId) movedFolder = nextRec;
    if (changed) updates.push(nextRec);
  });

  if (
    updates.length === 1 &&
    updates[0].id === sourceFolderId &&
    (source.parent_id ?? null) === nextParentId &&
    (source.sort_order ?? 0) === movedFolder.sort_order
  ) {
    return { ok: false, reason: 'already_in_target' };
  }

  return {
    ok: true,
    nextParentId,
    movedFolder,
    updates,
  };
}
