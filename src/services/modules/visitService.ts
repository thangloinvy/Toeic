import { getReadingWorkflowMeta } from '../../utils/readingFeedbackCodec';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import { isTestStudentAccount } from '../../types';
import {
  detectVisitDevice,
  type StudentActivityDetail,
  type StudentAssignmentActivity,
  type StudentTimelineEvent,
  type StudentVocabGameActivity,
  type StudentVocabWordActivity,
  type VisitDevice,
  type VisitHeatmapCell,
  type VisitSummaryRow,
} from '../../utils/visitInsights';

export interface VisitRecentItem {
  visited_at: string;
  student_id: string;
  student_name: string;
  tab: string | null;
  detail?: string | null;
  device: VisitDevice | null;
  is_visit_start: boolean;
}

export interface VisitHeatmapResult {
  cells: VisitHeatmapCell[];
  recent: VisitRecentItem[];
}

const DEMO_VISIT_KEY = 'toeic_demo_visit_logs_v1';
const CLIENT_THROTTLE_MS = 10 * 60_000;
const lastSentAt = new Map<string, number>();

interface DemoVisitLog {
  student_id: string;
  visited_at: string;
  tab: string | null;
  detail?: string | null;
  device: VisitDevice | null;
  is_visit_start: boolean;
}

function readDemoLogs(): DemoVisitLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage?.getItem(DEMO_VISIT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as DemoVisitLog[]) : [];
  } catch {
    return [];
  }
}

function writeDemoLogs(logs: DemoVisitLog[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(DEMO_VISIT_KEY, JSON.stringify(logs.slice(-200)));
  } catch {
    // ignore storage quota
  }
}

function currentDevice(): VisitDevice {
  if (typeof window === 'undefined') return 'desktop';
  return detectVisitDevice(window.innerWidth);
}

export const visitService = {
  /**
   * Học sinh mở web / đổi tab / mở bài cụ thể → ghi 1 lượt vào (throttle 10 phút / ngữ cảnh).
   * Không bao giờ throw: theo dõi truy cập không được làm hỏng trải nghiệm học.
   */
  async recordStudentVisit(params: {
    tab: string;
    studentId: string;
    detail?: string | null;
  }): Promise<void> {
    const cleanDetail = params.detail?.trim() || null;
    const key = `${params.studentId}:${params.tab}:${cleanDetail ?? ''}`;
    const now = Date.now();
    const prev = lastSentAt.get(key) ?? 0;
    if (now - prev < CLIENT_THROTTLE_MS) return;
    lastSentAt.set(key, now);
    try {
      if (!isLiveSupabaseMode()) {
        const logs = readDemoLogs();
        const lastForStudent = logs.filter((l) => l.student_id === params.studentId).pop();
        const isStart =
          !lastForStudent || now - Date.parse(lastForStudent.visited_at) > 30 * 60_000;
        logs.push({
          student_id: params.studentId,
          visited_at: new Date(now).toISOString(),
          tab: params.tab,
          detail: cleanDetail,
          device: currentDevice(),
          is_visit_start: isStart,
        });
        writeDemoLogs(logs);
        return;
      }
      const sb = getSupabaseClient();
      if (!sb) return;
      await sb.rpc('record_student_visit', {
        p_tab: params.tab,
        p_device: currentDevice(),
        p_detail: cleanDetail ?? undefined,
      });
    } catch {
      lastSentAt.delete(key);
    }
  },

  async fetchTeacherVisitSummary(days = 14): Promise<VisitSummaryRow[]> {
    if (!isLiveSupabaseMode()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const now = Date.now();
      const since = now - days * 86_400_000;
      const logs = readDemoLogs();
      const members = snap.classMembers ?? [];
      const classes = snap.classes ?? [];
      return snap.students
        .filter((s) => !isTestStudentAccount(s))
        .map((stu, idx) => {
          const own = logs.filter((l) => l.student_id === stu.id);
          const ownRecent = own.filter((l) => Date.parse(l.visited_at) >= since);
          const subs = snap.submissions.filter((s) => s.student_id === stu.id);
          const rSubs = (snap.readingSubmissions ?? []).filter(
            (rs) => rs.student_id === stu.id
          );
          const recentVocabCards = snap.vocabCards.filter(
            (c) =>
              c.student_id === stu.id &&
              c.last_reviewed_at &&
              Date.parse(c.last_reviewed_at) >= since
          );
          const recentGames = (snap.vocabGameSessions ?? []).filter(
            (g) => g.student_id === stu.id && Date.parse(g.played_at) >= since
          );
          const studyTs = [
            ...subs.map((s) => Date.parse(s.submitted_at)),
            ...rSubs.map((r) => Date.parse(r.submitted_at ?? r.updated_at ?? '')),
            ...recentVocabCards.map((c) => Date.parse(c.last_reviewed_at ?? '')),
            ...recentGames.map((g) => Date.parse(g.played_at)),
          ]
            .filter(Number.isFinite)
            .sort((a, b) => b - a);
          const classIds = members.filter((m) => m.student_id === stu.id).map((m) => m.class_id);
          const sample = idx % 3;
          const lastVisit = own.length
            ? own[own.length - 1].visited_at
            : sample === 0
              ? new Date(now - 2 * 3_600_000).toISOString()
              : sample === 1
                ? new Date(now - 4 * 86_400_000).toISOString()
                : null;
          const visitDays = own.length
            ? new Set(ownRecent.map((l) => l.visited_at.slice(0, 10))).size
            : sample === 0
              ? 9
              : sample === 1
                ? 4
                : 0;
          const recentAssignmentCount =
            subs.filter((s) => Date.parse(s.submitted_at) >= since).length +
            rSubs.filter(
              (r) => Date.parse(r.submitted_at ?? r.updated_at ?? '') >= since
            ).length;
          return {
            student_id: stu.id,
            student_name: stu.name,
            class_names: classes.filter((c) => classIds.includes(c.id)).map((c) => c.name),
            class_ids: classIds,
            last_visit_at: lastVisit,
            visit_days: visitDays,
            visit_count: own.length
              ? ownRecent.filter((l) => l.is_visit_start).length
              : visitDays,
            last_device: own.length ? own[own.length - 1].device : sample === 0 ? 'mobile' : null,
            top_tab: own.length ? own[own.length - 1].tab : sample === 0 ? 'assignments' : null,
            last_study_at: studyTs.length ? new Date(studyTs[0]).toISOString() : null,
            study_days: new Set(
              studyTs.filter((t) => t >= since).map((t) => new Date(t).toISOString().slice(0, 10))
            ).size,
            assignments_count: recentAssignmentCount,
            vocab_reviews_count: recentVocabCards.length,
            vocab_games_count: recentGames.length,
          } satisfies VisitSummaryRow;
        });
    }

    const sb = getSupabaseClient();
    if (!sb) return [];
    const { data, error } = await sb.rpc('get_teacher_student_visit_summary', { p_days: days });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as { students?: VisitSummaryRow[] };
    return Array.isArray(res.students) ? res.students : [];
  },

  async fetchTeacherVisitHeatmap(
    studentId: string | null,
    days = 28
  ): Promise<VisitHeatmapResult> {
    if (!isLiveSupabaseMode()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const names = new Map(snap.students.map((s) => [s.id, s.name]));
      const real = new Set(snap.students.filter((s) => !isTestStudentAccount(s)).map((s) => s.id));
      const since = Date.now() - days * 86_400_000;
      const logs = readDemoLogs().filter(
        (l) =>
          Date.parse(l.visited_at) >= since &&
          (studentId ? l.student_id === studentId : real.has(l.student_id))
      );
      const buckets = new Map<string, VisitHeatmapCell>();
      for (const l of logs.filter((x) => x.is_visit_start)) {
        const d = new Date(Date.parse(l.visited_at) + 7 * 3_600_000);
        const dow = d.getUTCDay();
        const hour = d.getUTCHours();
        const k = `${dow}-${hour}`;
        const cell = buckets.get(k) ?? { dow, hour, count: 0 };
        cell.count += 1;
        buckets.set(k, cell);
      }
      if (buckets.size === 0) {
        for (const dow of [1, 2, 3, 4, 5, 6, 0]) {
          for (const hour of [19, 20, 21]) {
            buckets.set(`${dow}-${hour}`, {
              dow,
              hour,
              count: hour === 20 ? 4 + (dow % 3) : 1 + (dow % 2),
            });
          }
        }
      }
      return {
        cells: Array.from(buckets.values()),
        recent: logs
          .slice(-30)
          .reverse()
          .map((l) => ({
            visited_at: l.visited_at,
            student_id: l.student_id,
            student_name: names.get(l.student_id) ?? 'Học viên',
            tab: l.tab,
            detail: l.detail ?? null,
            device: l.device,
            is_visit_start: l.is_visit_start,
          })),
      };
    }

    const sb = getSupabaseClient();
    if (!sb) return { cells: [], recent: [] };
    const { data, error } = await sb.rpc('get_teacher_student_visit_heatmap', {
      p_student_id: studentId,
      p_days: days,
    });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as Partial<VisitHeatmapResult>;
    return {
      cells: Array.isArray(res.cells) ? res.cells : [],
      recent: Array.isArray(res.recent) ? res.recent : [],
    };
  },

  async fetchTeacherStudentActivityDetail(
    studentId: string,
    days = 30
  ): Promise<StudentActivityDetail> {
    if (!isLiveSupabaseMode()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const stu = snap.students.find((s) => s.id === studentId);
      const since = Date.now() - days * 86_400_000;
      const assignmentMap = new Map(snap.assignments.map((a) => [a.id, a]));
      const bookMap = new Map((snap.readingBooks ?? []).map((b) => [b.id, b]));
      const secMap = new Map((snap.readingSections ?? []).map((s) => [s.id, s]));

      const assignments: StudentAssignmentActivity[] = [];
      for (const s of snap.submissions) {
        if (s.student_id !== studentId || Date.parse(s.submitted_at) < since) continue;
        const asg = assignmentMap.get(s.assignment_id);
        assignments.push({
          id: `exam:${s.id}`,
          kind: 'exam',
          title: asg?.title ?? 'Đề thi TOEIC',
          subtitle: asg?.code ?? null,
          status: s.status,
          score_label:
            s.scaled_score && s.scaled_score > 0
              ? `${s.score_correct}/${s.score_total} (${s.scaled_score} đ)`
              : s.score_total > 0
                ? `${s.score_correct}/${s.score_total}`
                : null,
          duration_seconds: s.total_seconds,
          wpm: null,
          activity_at: s.submitted_at,
        });
      }
      for (const rs of snap.readingSubmissions ?? []) {
        if (rs.student_id !== studentId) continue;
        const ts = rs.submitted_at ?? rs.updated_at;
        if (!ts || Date.parse(ts) < since) continue;
        const book = bookMap.get(rs.book_id);
        const sec = secMap.get(rs.section_id);
        assignments.push({
          id: `reading:${rs.id}`,
          kind: book?.worksheet_class_id || book?.content_kind === 'worksheet' ? 'worksheet' : 'reading',
          title: book?.title ?? 'Sách đọc hiểu',
          subtitle: sec?.title ?? null,
          status: getReadingWorkflowMeta(rs.teacher_item_notes)?.redo_required
            ? rs.status === 'submitted' ? 'submitted_pending' : 'needs_redo'
            : rs.status === 'in_progress' && rs.submitted_at ? 'submitted_pending' : rs.status,
          score_label:
            (rs.auto_total ?? 0) > 0
              ? `${rs.auto_score ?? 0}/${rs.auto_total} câu tự động`
              : null,
          duration_seconds: rs.time_spent_seconds ?? null,
          wpm: rs.reading_wpm && rs.reading_wpm > 0 ? rs.reading_wpm : null,
          activity_at: ts,
        });
      }
      assignments.sort((a, b) => Date.parse(b.activity_at) - Date.parse(a.activity_at));

      const words: StudentVocabWordActivity[] = snap.vocabCards
        .filter(
          (c) =>
            c.student_id === studentId &&
            c.last_reviewed_at &&
            Date.parse(c.last_reviewed_at) >= since
        )
        .map((c) => {
          const correct = (c.en_to_vi_correct ?? 0) + (c.vi_to_en_correct ?? 0);
          const wrong = (c.en_to_vi_wrong ?? 0) + (c.vi_to_en_wrong ?? 0);
          return {
            card_id: c.id,
            word: c.word,
            part_of_speech: c.part_of_speech || null,
            toeic_meaning: c.toeic_meaning,
            source_label: c.source_label || null,
            review_count: Math.max(1, correct + wrong),
            correct_count: correct,
            wrong_count: wrong,
            mastery_after: c.mastery_level,
            last_reviewed_at: c.last_reviewed_at!,
            directions: c.last_review_direction ? [c.last_review_direction] : [],
          };
        })
        .sort((a, b) => Date.parse(b.last_reviewed_at) - Date.parse(a.last_reviewed_at));

      const games: StudentVocabGameActivity[] = (snap.vocabGameSessions ?? [])
        .filter((g) => g.student_id === studentId && Date.parse(g.played_at) >= since)
        .map((g) => ({
          id: g.id,
          game_type: g.game_type,
          score: g.score,
          accuracy: g.accuracy,
          duration_seconds: g.duration_seconds,
          played_at: g.played_at,
          missed_words: Array.isArray(g.missed_words) ? g.missed_words : [],
          song_title: g.audition_summary?.track_title ?? null,
        }))
        .sort((a, b) => Date.parse(b.played_at) - Date.parse(a.played_at));

      const timeline: StudentTimelineEvent[] = [
        ...readDemoLogs()
          .filter((l) => l.student_id === studentId && Date.parse(l.visited_at) >= since)
          .map((l, idx) => ({
            id: `visit:${idx}:${l.visited_at}`,
            kind: 'visit' as const,
            category: l.tab ?? 'assignments',
            ts: l.visited_at,
            title: l.is_visit_start ? 'Mở web học' : 'Chuyển mục',
            detail: l.detail ?? null,
            status: null,
            device: l.device,
            words: [],
          })),
        ...assignments.map((a) => ({
          id: a.id,
          kind: 'assignment' as const,
          category: a.kind,
          ts: a.activity_at,
          title: a.title,
          detail: [a.subtitle, a.score_label, a.wpm ? `${a.wpm} WPM` : null]
            .filter(Boolean)
            .join(' · ') || null,
          status: a.status,
          device: null,
          words: [],
        })),
        ...(words.length > 0
          ? [
              {
                id: `srs-demo:${studentId}`,
                kind: 'vocab_srs' as const,
                category: 'srs',
                ts: words[0].last_reviewed_at,
                title: `Ôn ${words.length} từ vựng Flashcard`,
                detail: `${words.reduce((acc, w) => acc + w.correct_count, 0)} lượt nhớ đúng`,
                status: null,
                device: null,
                words: words.slice(0, 12).map((w) => w.word),
              },
            ]
          : []),
        ...games.map((g) => ({
          id: `game:${g.id}`,
          kind: 'vocab_game' as const,
          category: g.game_type,
          ts: g.played_at,
          title: g.song_title || 'Hoàn thành lượt chơi',
          detail: `${g.score} điểm${g.accuracy !== null ? ` · ${Math.round(g.accuracy)}% đúng` : ''}`,
          status: null,
          device: null,
          words: g.missed_words,
        })),
      ].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));

      const totalReviews = words.reduce((acc, w) => acc + w.review_count, 0);
      const totalCorrect = words.reduce((acc, w) => acc + w.correct_count, 0);

      return {
        student: { id: studentId, name: stu?.name ?? 'Học viên' },
        days,
        generated_at: new Date().toISOString(),
        vocab: {
          review_count: totalReviews,
          correct_count: totalCorrect,
          unique_words_count: words.length,
          game_count: games.length,
          words,
          games,
        },
        assignments,
        timeline,
      };
    }

    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Supabase chưa sẵn sàng.');
    }
    const { data, error } = await sb.rpc('get_teacher_student_activity_detail', {
      p_student_id: studentId,
      p_days: days,
    });
    if (error) throw new Error(error.message);
    const raw = (data ?? {}) as Partial<StudentActivityDetail>;
    return {
      student: raw.student ?? { id: studentId, name: 'Học viên' },
      days: raw.days ?? days,
      generated_at: raw.generated_at ?? new Date().toISOString(),
      vocab: {
        review_count: raw.vocab?.review_count ?? 0,
        correct_count: raw.vocab?.correct_count ?? 0,
        unique_words_count: raw.vocab?.unique_words_count ?? 0,
        game_count: raw.vocab?.game_count ?? 0,
        words: Array.isArray(raw.vocab?.words) ? raw.vocab.words : [],
        games: Array.isArray(raw.vocab?.games) ? raw.vocab.games : [],
      },
      assignments: Array.isArray(raw.assignments) ? raw.assignments : [],
      timeline: Array.isArray(raw.timeline) ? raw.timeline : [],
    };
  },
};
