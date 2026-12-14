import type {
  SpeakingSubmissionRecord, SpeakingTaskRecord, WritingSubmissionRecord, WritingTaskRecord,
} from '../../types';
import { readAllPages } from '../pagedQuery';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import { resolveAuthenticatedTeacherId } from './teacherAuthGuard';
import { speakingService } from './speakingService';
import { writingService } from './writingService';

type TaskFields = 'id' | 'title' | 'track' | 'assigned_student_ids' | 'target_class_ids' | 'status' | 'due_at' | 'created_at';
type SubmissionFields = 'id' | 'task_id' | 'student_id' | 'updated_at' | 'workflow_status' | 'graded_at';
export type QueueWritingTask = Pick<WritingTaskRecord, TaskFields>;
export type QueueSpeakingTask = Pick<SpeakingTaskRecord, TaskFields>;
export type QueueSpeakingSub = Pick<SpeakingSubmissionRecord, SubmissionFields | 'latest_submitted_at' |
  'rubric_scores' | 'teacher_overall_feedback'> & Partial<Pick<SpeakingSubmissionRecord, 'attempts'>>;
export type QueueWritingSub = Pick<WritingSubmissionRecord, SubmissionFields | 'draft1_submitted_at' |
  'draft2_submitted_at' | 'draft1_word_count' | 'draft2_word_count' | 'criteria_scores'> &
  Partial<Pick<WritingSubmissionRecord, 'draft1_text' | 'draft2_text' | 'draft1_telemetry'>> & { risk?: string };

const taskColumns = 'id,title,track,assigned_student_ids,target_class_ids,status,due_at,created_at';
const submissionColumns = 'id,task_id,student_id,updated_at,workflow_status,graded_at';

// The dedicated grading tabs load drafts, annotations, recordings and rubrics on demand.
async function summaries(teacherId: string, skill: 'speaking' | 'writing') {
  const sb = getSupabaseClient()!;
  const teacher = await resolveAuthenticatedTeacherId(sb, teacherId);
  const tasks = await readAllPages(sb.from(skill + '_tasks').select(taskColumns, { count: 'exact' })
    .eq('teacher_id', teacher).order('created_at', { ascending: false }).order('id'));
  if (tasks.error) throw new Error(tasks.error.message);
  const ids = (tasks.data ?? []).map(t => t.id);
  const columns = skill === 'speaking' ? 'latest_submitted_at,rubric_scores,teacher_overall_feedback'
    : 'draft1_submitted_at,draft2_submitted_at,draft1_word_count,draft2_word_count,criteria_scores,risk:draft1_telemetry->>ai_risk_level';
  const submissions: unknown[] = [];
  // Keep each IN filter below typical URL limits, even with UUID keys.
  for (let i = 0; i < ids.length; i += 100) {
    const batch = await readAllPages(sb.from(skill + '_submissions')
      .select(submissionColumns + ',' + columns, { count: 'exact' })
      .in('task_id', ids.slice(i, i + 100)).order('updated_at', { ascending: false }).order('id'));
    if (batch.error) throw new Error(batch.error.message);
    submissions.push(...(batch.data ?? []));
  }
  return { tasks: tasks.data ?? [], submissions };
}

export async function fetchSpeakingQueue(teacherId: string): Promise<{
  tasks: QueueSpeakingTask[]; submissions: QueueSpeakingSub[];
}> {
  if (!isLiveSupabaseMode()) return speakingService.fetchTeacherSpeakingWorkspace(teacherId);
  const result = await summaries(teacherId, 'speaking');
  return { tasks: result.tasks as QueueSpeakingTask[], submissions: result.submissions as QueueSpeakingSub[] };
}

export async function fetchWritingQueue(teacherId: string): Promise<{
  tasks: QueueWritingTask[]; submissions: QueueWritingSub[];
}> {
  if (!isLiveSupabaseMode()) return writingService.fetchTeacherWritingWorkspace(teacherId);
  const result = await summaries(teacherId, 'writing');
  return { tasks: result.tasks as QueueWritingTask[], submissions: result.submissions as QueueWritingSub[] };
}
