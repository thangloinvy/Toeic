import {
  TAG_CATEGORY_META,
  TAG_CATEGORY_ORDER,
  type ContentDistributionRecord,
  type ContentSourceKind,
  type LibraryTagCategory,
  type ParsedLibraryTag,
} from '../types/library';
import type {
  AssignmentFolderRecord,
  AssignmentRecord,
  ClassMemberRecord,
  ClassRecord,
  ReadingBookRecord,
  StudentRecord,
  WorkspaceSnapshot,
} from '../types';
import { normalizeVietnameseText } from '../services/audioUrlService';
import { getFolderBreadcrumbTrail } from './assignmentFolderTree';

const KNOWN_TAG_CATEGORIES = new Set<LibraryTagCategory>([
  'topic',
  'level',
  'skill',
  'format',
  'custom',
]);

export function formatStructuredTag(category: LibraryTagCategory, rawValue: string): string {
  const clean = rawValue.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (category === 'custom') return clean;
  return `${category}:${clean}`;
}

export function parseStructuredTag(raw: string): ParsedLibraryTag {
  const trimmed = raw.trim();
  const idx = trimmed.indexOf(':');
  if (idx > 0) {
    const prefix = trimmed.slice(0, idx).toLowerCase() as LibraryTagCategory;
    const value = trimmed.slice(idx + 1).trim();
    if (KNOWN_TAG_CATEGORIES.has(prefix) && value) {
      return {
        raw: formatStructuredTag(prefix, value),
        category: prefix,
        value,
        label: value,
      };
    }
  }
  return {
    raw: trimmed,
    category: 'custom',
    value: trimmed,
    label: trimmed,
  };
}

export function normalizeTagList(rawTags: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawTags) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const parsed = parseStructuredTag(trimmed);
    const dedupeKey = `${parsed.category}:${parsed.value.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(parsed.raw);
  }
  return out;
}

export function toggleStructuredTag(
  tags: readonly string[],
  category: LibraryTagCategory,
  value: string
): string[] {
  const formatted = formatStructuredTag(category, value);
  if (!formatted) return normalizeTagList(tags);
  const targetParsed = parseStructuredTag(formatted);
  const targetKey = `${targetParsed.category}:${targetParsed.value.toLowerCase()}`;
  const current = normalizeTagList(tags);
  const exists = current.some((t) => {
    const p = parseStructuredTag(t);
    return `${p.category}:${p.value.toLowerCase()}` === targetKey;
  });
  if (exists) {
    return current.filter((t) => {
      const p = parseStructuredTag(t);
      return `${p.category}:${p.value.toLowerCase()}` !== targetKey;
    });
  }
  return [...current, targetParsed.raw];
}

export interface LibraryTagFacet {
  category: LibraryTagCategory;
  categoryLabel: string;
  options: Array<{ raw: string; value: string; count: number }>;
}

export interface UnifiedLibraryItem {
  key: string; // `${kind}:${id}`
  id: string;
  kind: ContentSourceKind;
  title: string;
  code?: string;
  status: 'draft' | 'published' | 'archived';
  folder_id: string | null;
  folderPath: string;
  tags: string[];
  parsedTags: ParsedLibraryTag[];
  isTemplate: boolean;
  levelLabel?: string | null;
  metaText: string;
  distributions: ContentDistributionRecord[];
  activeDistributionCount: number;
  searchHaystack: string;
  assignment?: AssignmentRecord;
  readingBook?: ReadingBookRecord;
}

export function groupDistributionsBySource(
  distributions: readonly ContentDistributionRecord[] | null | undefined
): Map<string, ContentDistributionRecord[]> {
  const map = new Map<string, ContentDistributionRecord[]>();
  for (const dist of distributions ?? []) {
    const key = `${dist.source_kind}:${dist.source_id}`;
    const list = map.get(key) ?? [];
    list.push(dist);
    map.set(key, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }
  return map;
}

export function formatFolderPath(
  folders: readonly AssignmentFolderRecord[],
  folderId: string | null | undefined
): string {
  if (!folderId) return 'Chưa phân loại';
  const trail = getFolderBreadcrumbTrail(folders, folderId);
  return trail.length ? trail.map((f) => f.name).join(' / ') : 'Chưa phân loại';
}

export function formatDistributionAudience(
  dist: Pick<ContentDistributionRecord, 'target_class_ids' | 'assigned_student_ids'>,
  classes: readonly ClassRecord[],
  students: readonly StudentRecord[]
): string {
  const parts: string[] = [];
  for (const cid of dist.target_class_ids ?? []) {
    const name = classes.find((c) => c.id === cid)?.name;
    if (name) parts.push(name);
  }
  for (const sid of dist.assigned_student_ids ?? []) {
    const name = students.find((s) => s.id === sid)?.name;
    if (name) parts.push(name);
  }
  return parts.length ? parts.join(', ') : 'Chưa chọn người nhận';
}

/**
 * Computes the union of recipients across all active ('published') distributions
 * for a given master source item so existing student portals stay 100% in sync
 * without duplicating content rows.
 */
export function computeActiveRecipientsFromDistributions(
  distributions: readonly ContentDistributionRecord[],
  sourceKind: ContentSourceKind,
  sourceId: string,
  classMembers: readonly ClassMemberRecord[] = [],
  nowMs: number = Date.now()
): { targetClassIds: string[]; assignedStudentIds: string[]; hasPublishedWave: boolean } {
  const classSet = new Set<string>();
  const studentSet = new Set<string>();
  let hasPublishedWave = false;

  for (const dist of distributions) {
    if (dist.source_kind !== sourceKind || dist.source_id !== sourceId) continue;
    if (dist.status !== 'published') continue;
    if (dist.publish_at && new Date(dist.publish_at).getTime() > nowMs) continue;
    hasPublishedWave = true;
    const excluded = new Set(dist.excluded_student_ids ?? []);
    for (const cid of dist.target_class_ids ?? []) {
      if (cid) classSet.add(cid);
    }
    for (const sid of dist.assigned_student_ids ?? []) {
      if (sid && !excluded.has(sid)) studentSet.add(sid);
    }
    if (sourceKind === 'reading_book' || sourceKind === 'worksheet') {
      for (const member of classMembers) {
        if ((dist.target_class_ids ?? []).includes(member.class_id) && !excluded.has(member.student_id)) {
          studentSet.add(member.student_id);
        }
      }
    }
  }

  return {
    targetClassIds: [...classSet],
    assignedStudentIds: [...studentSet],
    hasPublishedWave,
  };
}

export function buildUnifiedLibraryItems(workspace: WorkspaceSnapshot): UnifiedLibraryItem[] {
  const folders = workspace.folders ?? [];
  const classes = workspace.classes ?? [];
  const students = workspace.students ?? [];
  const distBySource = groupDistributionsBySource(workspace.contentDistributions);
  const questionsByAssign = new Map<string, number>();
  for (const q of workspace.questions ?? []) {
    questionsByAssign.set(q.assignment_id, (questionsByAssign.get(q.assignment_id) ?? 0) + 1);
  }
  const sectionsByBook = new Map<string, number>();
  for (const s of workspace.readingSections ?? []) {
    sectionsByBook.set(s.book_id, (sectionsByBook.get(s.book_id) ?? 0) + 1);
  }

  const items: UnifiedLibraryItem[] = [];

  for (const a of workspace.assignments ?? []) {
    const key = `assignment:${a.id}`;
    const dists = distBySource.get(key) ?? [];
    const activeDists = dists.filter((d) => d.status === 'published');
    const folderId = a.folder_id ?? null;
    const folderPath = formatFolderPath(folders, folderId);
    const tags = normalizeTagList(a.tags);
    const parsedTags = tags.map(parseStructuredTag);
    const qCount = questionsByAssign.get(a.id) ?? 0;
    const distAudience = dists
      .map((d) => `${d.label} ${formatDistributionAudience(d, classes, students)}`)
      .join(' ');
    const legacyAudience = [
      ...(a.target_class_ids ?? []).map((id) => classes.find((c) => c.id === id)?.name ?? ''),
      ...(a.assigned_student_ids ?? []).map((id) => students.find((s) => s.id === id)?.name ?? ''),
    ].join(' ');
    items.push({
      key,
      id: a.id,
      kind: 'assignment',
      title: a.title,
      code: a.code,
      status: a.status ?? 'published',
      folder_id: folderId,
      folderPath,
      tags,
      parsedTags,
      isTemplate: Boolean(a.is_template),
      metaText: `${qCount} câu · ${a.time_limit_minutes} phút · ${a.code}`,
      distributions: dists,
      activeDistributionCount: activeDists.length,
      searchHaystack: normalizeVietnameseText(
        [a.title, a.code, a.track ?? '', a.type ?? '', folderPath, ...parsedTags.map((t) => t.value), ...tags, distAudience, legacyAudience].join(' ')
      ),
      assignment: a,
    });
  }

  for (const b of workspace.readingBooks ?? []) {
    const kind: ContentSourceKind =
      b.worksheet_class_id || b.content_kind === 'worksheet' ? 'worksheet' : 'reading_book';
    const key = `${kind}:${b.id}`;
    const dists = distBySource.get(key) ?? [];
    const activeDists = dists.filter((d) => d.status === 'published');
    const folderId = b.folder_id ?? null;
    const folderPath = formatFolderPath(folders, folderId);
    // Include reading book level automatically as an implicit searchable tag if not already tagged
    const explicitTags = normalizeTagList(b.tags);
    const hasLevelTag = explicitTags.some((t) => parseStructuredTag(t).category === 'level');
    const mergedTags =
      b.level?.trim() && !hasLevelTag
        ? normalizeTagList([...explicitTags, formatStructuredTag('level', b.level)])
        : explicitTags;
    const parsedTags = mergedTags.map(parseStructuredTag);
    const secCount = sectionsByBook.get(b.id) ?? 0;
    const className = b.worksheet_class_id
      ? classes.find((c) => c.id === b.worksheet_class_id)?.name ?? ''
      : '';
    const distAudience = dists
      .map((d) => `${d.label} ${formatDistributionAudience(d, classes, students)}`)
      .join(' ');
    items.push({
      key,
      id: b.id,
      kind,
      title: b.title,
      status: b.status,
      folder_id: folderId,
      folderPath,
      tags: explicitTags,
      parsedTags,
      isTemplate: kind === 'reading_book' || Boolean(dists.length),
      levelLabel: b.level ?? null,
      metaText: [
        className ? className : null,
        `${secCount} ${kind === 'worksheet' ? 'phần' : 'chương'}`,
        b.level?.trim() || null,
      ]
        .filter(Boolean)
        .join(' · '),
      distributions: dists,
      activeDistributionCount: activeDists.length,
      searchHaystack: normalizeVietnameseText(
        [b.title, b.description ?? '', b.author ?? '', b.level ?? '', className, folderPath, ...parsedTags.map((t) => t.value), ...mergedTags, distAudience].join(' ')
      ),
      readingBook: b,
    });
  }

  return items;
}

export function collectLibraryTagFacets(
  items: readonly UnifiedLibraryItem[]
): LibraryTagFacet[] {
  const byCategory = new Map<LibraryTagCategory, Map<string, { raw: string; value: string; count: number }>>();
  for (const item of items) {
    const seenInItem = new Set<string>();
    for (const parsed of item.parsedTags) {
      const dedupeKey = `${parsed.category}:${parsed.value.toLowerCase()}`;
      if (seenInItem.has(dedupeKey)) continue;
      seenInItem.add(dedupeKey);
      let catMap = byCategory.get(parsed.category);
      if (!catMap) {
        catMap = new Map();
        byCategory.set(parsed.category, catMap);
      }
      const existing = catMap.get(parsed.value.toLowerCase());
      if (existing) existing.count += 1;
      else catMap.set(parsed.value.toLowerCase(), { raw: parsed.raw, value: parsed.value, count: 1 });
    }
  }

  return TAG_CATEGORY_ORDER.flatMap((category) => {
    const catMap = byCategory.get(category);
    if (!catMap || catMap.size === 0) return [];
    const options = [...catMap.values()].sort(
      (a, b) => b.count - a.count || a.value.localeCompare(b.value, 'vi')
    );
    return [
      {
        category,
        categoryLabel: TAG_CATEGORY_META[category].shortLabel,
        options,
      },
    ];
  });
}

export interface LibraryFilterCriteria {
  query?: string;
  kind?: 'all' | ContentSourceKind;
  folderKey?: string;
  folderSubtree?: Set<string> | null;
  selectedTags?: readonly string[];
  onlyTemplates?: boolean;
}

export function filterUnifiedLibraryItems(
  items: readonly UnifiedLibraryItem[],
  criteria: LibraryFilterCriteria
): UnifiedLibraryItem[] {
  const tokens = normalizeVietnameseText(criteria.query ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const selectedTagKeys = new Set(
    (criteria.selectedTags ?? []).map((t) => {
      const p = parseStructuredTag(t);
      return `${p.category}:${p.value.toLowerCase()}`;
    })
  );

  return items.filter((item) => {
    if (criteria.kind && criteria.kind !== 'all' && item.kind !== criteria.kind) return false;
    if (criteria.onlyTemplates && !item.isTemplate) return false;

    if (criteria.folderKey === 'unassigned') {
      if (item.folder_id) return false;
    } else if (criteria.folderSubtree) {
      if (!item.folder_id || !criteria.folderSubtree.has(item.folder_id)) return false;
    }

    if (selectedTagKeys.size > 0) {
      const itemTagKeys = new Set(
        item.parsedTags.map((p) => `${p.category}:${p.value.toLowerCase()}`)
      );
      for (const req of selectedTagKeys) {
        if (!itemTagKeys.has(req)) return false;
      }
    }

    if (tokens.length > 0) {
      // Support multi-word AND matching so typing "listening b1 travel" finds exact hits
      for (const tok of tokens) {
        const cleanTok = tok.startsWith('#') ? tok.slice(1) : tok;
        if (cleanTok && !item.searchHaystack.includes(cleanTok)) return false;
      }
    }

    return true;
  });
}
