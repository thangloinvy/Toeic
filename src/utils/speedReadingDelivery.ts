import {
  ClassMemberRecord,
  ClassRecord,
  SpeedReadingTaskRecord,
  StudentRecord,
  isTestStudentAccount,
} from '../types';

export type SpeedReadingDeliveryStatus =
  | 'assigned_direct'
  | 'assigned_class'
  | 'self_practice'
  | 'test_preview'
  | 'blocked_draft'
  | 'not_assigned';

export interface SpeedReadingStudentDeliveryRow {
  studentId: string;
  studentName: string;
  isTestOrDemo: boolean;
  status: SpeedReadingDeliveryStatus;
  canSeeInAssigned: boolean;
  canSeeInSelfPractice: boolean;
  reason: string;
  matchedClassNames: string[];
}

export interface SpeedReadingDeliverySummary {
  taskStatus: SpeedReadingTaskRecord['status'];
  targetClassCount: number;
  targetClassNames: string[];
  directStudentCount: number;
  realAssignedCount: number;
  realSelfPracticeOnlyCount: number;
  testPreviewCount: number;
  notReceivingRealCount: number;
  hasZeroRealAssigned: boolean;
  badgeTone: 'emerald' | 'amber' | 'rose' | 'slate';
  badgeLabel: string;
  rows: SpeedReadingStudentDeliveryRow[];
}

export function evaluateSpeedReadingDelivery(
  task: Pick<
    SpeedReadingTaskRecord,
    'status' | 'track' | 'target_class_ids' | 'assigned_student_ids' | 'allow_self_practice'
  >,
  students: readonly StudentRecord[],
  classes: readonly ClassRecord[],
  classMembers: readonly ClassMemberRecord[]
): SpeedReadingDeliverySummary {
  const targetClassSet = new Set(task.target_class_ids ?? []);
  const directStudentSet = new Set(task.assigned_student_ids ?? []);
  const classNameById = new Map(classes.map((c) => [c.id, c.name]));

  const targetClassNames = (task.target_class_ids ?? [])
    .map((id) => classNameById.get(id))
    .filter((name): name is string => Boolean(name));

  const studentClassIdsMap = new Map<string, string[]>();
  for (const m of classMembers) {
    const arr = studentClassIdsMap.get(m.student_id) ?? [];
    arr.push(m.class_id);
    studentClassIdsMap.set(m.student_id, arr);
  }

  const isPublished = task.status === 'published';
  const taskTrack = task.track || 'general';
  const noExplicitTarget = targetClassSet.size === 0 && directStudentSet.size === 0;

  const rows: SpeedReadingStudentDeliveryRow[] = students.map((stu) => {
    const isTestOrDemo = isTestStudentAccount(stu);
    const stuClassIds = studentClassIdsMap.get(stu.id) ?? [];
    const matchedClassNames = stuClassIds
      .filter((cid) => targetClassSet.has(cid))
      .map((cid) => classNameById.get(cid) ?? cid);
    const isDirect = directStudentSet.has(stu.id);

    if (!isPublished) {
      return {
        studentId: stu.id,
        studentName: stu.name,
        isTestOrDemo,
        status: 'blocked_draft',
        canSeeInAssigned: false,
        canSeeInSelfPractice: false,
        reason:
          task.status === 'draft'
            ? 'Bài đang ở Bản nháp — chỉ Giáo viên xem được'
            : 'Bài đã Lưu trữ — học sinh không thấy',
        matchedClassNames,
      };
    }

    if (isDirect) {
      return {
        studentId: stu.id,
        studentName: stu.name,
        isTestOrDemo,
        status: 'assigned_direct',
        canSeeInAssigned: true,
        canSeeInSelfPractice: Boolean(task.allow_self_practice),
        reason: 'Giao trực tiếp cho học sinh',
        matchedClassNames,
      };
    }

    if (matchedClassNames.length > 0) {
      return {
        studentId: stu.id,
        studentName: stu.name,
        isTestOrDemo,
        status: 'assigned_class',
        canSeeInAssigned: true,
        canSeeInSelfPractice: Boolean(task.allow_self_practice),
        reason: `Nhận qua lớp: ${matchedClassNames.join(', ')}`,
        matchedClassNames,
      };
    }

    if (isTestOrDemo) {
      return {
        studentId: stu.id,
        studentName: stu.name,
        isTestOrDemo: true,
        status: 'test_preview',
        canSeeInAssigned: true,
        canSeeInSelfPractice: Boolean(task.allow_self_practice),
        reason: 'Tài khoản TEST/DEMO (xem được mọi bài đã xuất bản)',
        matchedClassNames: [],
      };
    }

    const stuTracks = stu.active_tracks?.length ? stu.active_tracks : ['toeic'];
    const selfPracticeVisible =
      Boolean(task.allow_self_practice) &&
      noExplicitTarget &&
      (taskTrack === 'general' || stuTracks.includes(taskTrack as never));

    if (selfPracticeVisible) {
      return {
        studentId: stu.id,
        studentName: stu.name,
        isTestOrDemo: false,
        status: 'self_practice',
        canSeeInAssigned: false,
        canSeeInSelfPractice: true,
        reason: 'Chưa giao trực tiếp — chỉ thấy trong Khu Tự luyện',
        matchedClassNames: [],
      };
    }

    return {
      studentId: stu.id,
      studentName: stu.name,
      isTestOrDemo: false,
      status: 'not_assigned',
      canSeeInAssigned: false,
      canSeeInSelfPractice: false,
      reason: noExplicitTarget
        ? 'Chưa chọn lớp hay học sinh nào cho bài này'
        : 'Không thuộc lớp được giao và không được giao riêng',
      matchedClassNames: [],
    };
  });

  // Sắp xếp: HS thật đã nhận -> Tự luyện -> TEST/DEMO -> Chưa nhận
  const orderRank: Record<SpeedReadingDeliveryStatus, number> = {
    assigned_direct: 0,
    assigned_class: 1,
    self_practice: 2,
    test_preview: 3,
    blocked_draft: 4,
    not_assigned: 5,
  };
  rows.sort((a, b) => orderRank[a.status] - orderRank[b.status] || a.studentName.localeCompare(b.studentName, 'vi'));

  const realRows = rows.filter((r) => !r.isTestOrDemo);
  const realAssignedCount = realRows.filter((r) => r.canSeeInAssigned).length;
  const realSelfPracticeOnlyCount = realRows.filter((r) => !r.canSeeInAssigned && r.canSeeInSelfPractice).length;
  const testPreviewCount = rows.filter((r) => r.isTestOrDemo && r.canSeeInAssigned).length;
  const notReceivingRealCount = realRows.filter((r) => !r.canSeeInAssigned && !r.canSeeInSelfPractice).length;
  const hasZeroRealAssigned = isPublished && realAssignedCount === 0;

  let badgeTone: SpeedReadingDeliverySummary['badgeTone'] = 'emerald';
  let badgeLabel = '';

  if (task.status === 'draft') {
    badgeTone = 'amber';
    badgeLabel = 'Bản nháp · Chỉ GV thấy';
  } else if (task.status === 'archived') {
    badgeTone = 'slate';
    badgeLabel = 'Lưu trữ · HS không thấy';
  } else if (realAssignedCount === 0 && realSelfPracticeOnlyCount > 0) {
    badgeTone = 'amber';
    badgeLabel = `Chưa giao lớp/HS · ${realSelfPracticeOnlyCount} HS thấy Tự luyện`;
  } else if (realAssignedCount === 0) {
    badgeTone = 'rose';
    badgeLabel = 'Chưa giao lớp/HS · Không HS thật nào thấy';
  } else {
    badgeTone = 'emerald';
    badgeLabel =
      targetClassNames.length > 0
        ? `Đã giao: ${targetClassNames.length} lớp · ${realAssignedCount} HS`
        : `Đã giao riêng: ${realAssignedCount} HS`;
  }

  return {
    taskStatus: task.status,
    targetClassCount: targetClassSet.size,
    targetClassNames,
    directStudentCount: directStudentSet.size,
    realAssignedCount,
    realSelfPracticeOnlyCount,
    testPreviewCount,
    notReceivingRealCount,
    hasZeroRealAssigned,
    badgeTone,
    badgeLabel,
    rows,
  };
}
