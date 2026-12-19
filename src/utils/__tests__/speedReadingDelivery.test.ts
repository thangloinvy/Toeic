import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { ClassMemberRecord, ClassRecord, StudentRecord } from '../../types';
import { evaluateSpeedReadingDelivery } from '../speedReadingDelivery';

const CLASSES: ClassRecord[] = [
  {
    id: 'cls-a',
    teacher_id: 't1',
    name: 'IELTS A',
    color: 'indigo',
    description: '',
    primary_track: 'ielts',
    supported_tracks: ['ielts', 'toeic'],
    is_archived: false,
    created_at: '2026-01-01T00:00:00Z',
  },
];

const STUDENTS: StudentRecord[] = [
  {
    id: 'stu-1',
    name: 'An',
    pin_code: '1111',
    target_score: 650,
    current_listening: 250,
    current_reading: 250,
    active_tracks: ['toeic'],
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'stu-2',
    name: 'Bình',
    pin_code: '2222',
    target_score: 650,
    current_listening: 250,
    current_reading: 250,
    active_tracks: ['toeic'],
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'stu-demo',
    name: 'Demo QA',
    pin_code: '5678',
    target_score: 650,
    current_listening: 250,
    current_reading: 250,
    active_tracks: ['toeic'],
    is_test_student: true,
    created_at: '2026-01-01T00:00:00Z',
  },
];

const MEMBERS: ClassMemberRecord[] = [
  { id: 'm1', class_id: 'cls-a', student_id: 'stu-1', joined_at: '2026-01-01T00:00:00Z' },
  { id: 'm2', class_id: 'cls-a', student_id: 'stu-demo', joined_at: '2026-01-01T00:00:00Z' },
];

// 1. Published task assigned to class A -> An receives via class, Demo receives via class, Bình does not
{
  const res = evaluateSpeedReadingDelivery(
    {
      status: 'published',
      track: 'general',
      target_class_ids: ['cls-a'],
      assigned_student_ids: [],
      allow_self_practice: true,
    },
    STUDENTS,
    CLASSES,
    MEMBERS
  );
  assert.equal(res.realAssignedCount, 1);
  assert.equal(res.notReceivingRealCount, 1);
  assert.equal(res.hasZeroRealAssigned, false);
  assert.equal(res.badgeTone, 'emerald');
  assert.equal(res.rows.find((r) => r.studentId === 'stu-1')?.status, 'assigned_class');
  assert.equal(res.rows.find((r) => r.studentId === 'stu-2')?.status, 'not_assigned');
  assert.equal(res.rows.find((r) => r.studentId === 'stu-demo')?.isTestOrDemo, true);
}

// 2. Published task with zero targets and track='general' -> visible in Self-Practice for real students
{
  const res = evaluateSpeedReadingDelivery(
    {
      status: 'published',
      track: 'general',
      target_class_ids: [],
      assigned_student_ids: [],
      allow_self_practice: true,
    },
    STUDENTS,
    CLASSES,
    MEMBERS
  );
  assert.equal(res.realAssignedCount, 0);
  assert.equal(res.realSelfPracticeOnlyCount, 2);
  assert.equal(res.testPreviewCount, 1);
  assert.equal(res.hasZeroRealAssigned, true);
  assert.equal(res.badgeTone, 'amber');
}

// 3. Published task with zero targets & self-practice OFF -> rose warning, only Test/Demo previews
{
  const res = evaluateSpeedReadingDelivery(
    {
      status: 'published',
      track: 'general',
      target_class_ids: [],
      assigned_student_ids: [],
      allow_self_practice: false,
    },
    STUDENTS,
    CLASSES,
    MEMBERS
  );
  assert.equal(res.realAssignedCount, 0);
  assert.equal(res.realSelfPracticeOnlyCount, 0);
  assert.equal(res.testPreviewCount, 1);
  assert.equal(res.badgeTone, 'rose');
}

// 4. Draft task hides from everyone including Test/Demo
{
  const res = evaluateSpeedReadingDelivery(
    {
      status: 'draft',
      track: 'ielts',
      target_class_ids: ['cls-a'],
      assigned_student_ids: ['stu-2'],
      allow_self_practice: true,
    },
    STUDENTS,
    CLASSES,
    MEMBERS
  );
  assert.equal(res.realAssignedCount, 0);
  assert.equal(res.testPreviewCount, 0);
  assert.equal(res.badgeTone, 'amber');
  assert.ok(res.rows.every((r) => r.status === 'blocked_draft'));
}

// 5. Migration 072 invariants
{
  const migSrc = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/072_fix_speed_reading_hub_delivery.sql'),
    'utf8'
  );
  assert.ok(migSrc.includes('get_student_speed_reading_hub'));
  assert.ok(migSrc.toLowerCase().includes('volatile'));
  assert.ok(migSrc.includes('is_demo_account'));
  assert.ok(migSrc.includes("= 'general'"));
  assert.ok(migSrc.includes("- 'correct_option' - 'explanation'"));
  assert.ok(migSrc.toLowerCase().includes('revoke all on function'));
  assert.ok(migSrc.toLowerCase().includes('notify pgrst'));
}

console.log('✓ speedReadingDelivery.test.ts: All Speed Reading delivery diagnostic tests passed!');
