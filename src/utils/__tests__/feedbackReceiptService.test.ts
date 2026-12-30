import fs from 'node:fs';
import path from 'node:path';
import {
  STUDENT_FEEDBACK_PING_EVENT,
  extractReadingFeedbackPreview,
  feedbackReceiptService,
} from '../../services/modules/feedbackReceiptService';
import {
  clearSupabaseConfig,
  getSupabaseClient,
  hasSupabaseEnvConfig,
  saveSupabaseConfig,
  setSupabaseBaseFetchForTests,
} from '../../services/supabaseClient';
import {
  clearStudentSessionSync,
  saveStudentSessionSync,
} from '../../utils/studentSessionStorage';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };
}

function setupMockDomForRealtime() {
  const winListeners = new Map<string, Set<(ev: unknown) => void>>();
  const docListeners = new Map<string, Set<(ev: unknown) => void>>();
  const localStore = createMemoryStorage();

  const g = globalThis as unknown as {
    window?: unknown;
    document?: unknown;
    localStorage?: Storage;
    CustomEvent?: unknown;
  };
  const hadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
  const prevWindow = g.window;
  const hadDoc = Object.prototype.hasOwnProperty.call(g, 'document');
  const prevDoc = g.document;
  const hadLocal = Object.prototype.hasOwnProperty.call(g, 'localStorage');
  const prevLocal = g.localStorage;
  const hadCustom = Object.prototype.hasOwnProperty.call(g, 'CustomEvent');
  const prevCustom = g.CustomEvent;

  const mockWin = {
    localStorage: localStore,
    location: { search: '', hash: '' },
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: { type?: string }) {
      for (const fn of winListeners.get(ev?.type ?? '') ?? []) fn(ev);
      return true;
    },
  };

  const mockDoc = {
    visibilityState: 'visible',
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev: { type?: string }) {
      for (const fn of docListeners.get(ev?.type ?? '') ?? []) fn(ev);
      return true;
    },
  };

  g.window = mockWin;
  g.document = mockDoc;
  Object.defineProperty(g, 'localStorage', {
    value: localStore,
    configurable: true,
    writable: true,
  });
  g.CustomEvent = class {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  setSupabaseBaseFetchForTests(
    async () =>
      new Response('{}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
  );

  const restore = () => {
    setSupabaseBaseFetchForTests(null);
    clearSupabaseConfig();
    if (hadWindow) g.window = prevWindow;
    else delete g.window;
    if (hadDoc) g.document = prevDoc;
    else delete g.document;
    if (hadLocal) {
      Object.defineProperty(g, 'localStorage', {
        value: prevLocal,
        configurable: true,
        writable: true,
      });
    } else {
      delete g.localStorage;
    }
    if (hadCustom) g.CustomEvent = prevCustom;
    else delete g.CustomEvent;
  };

  return { mockWin, mockDoc, winListeners, docListeners, restore };
}

async function main() {
  // 1. extractReadingFeedbackPreview: prioritizes overall feedback, then plain item notes, then JSON item notes, ignores __meta
  assert.equal(
    extractReadingFeedbackPreview(
      'Tuyệt vời! Con chú ý thêm thì quá khứ đơn ở câu 2.',
      { 'ra-1': 'Note phụ' }
    ),
    'Tuyệt vời!'
  );

  assert.equal(
    extractReadingFeedbackPreview(null, {
      __meta_workflow: { redo_required: false },
      __reading_section_reviewed_at: '2026-12-04T11:00:00.000Z',
      'ra-ellis-01-2': 'Huy diễn đạt ý khá tốt ở Exercise 2!',
    }),
    'Huy diễn đạt ý khá tốt ở Exercise 2!'
  );

  assert.equal(
    extractReadingFeedbackPreview('', {
      __q__ra1__1: JSON.stringify({
        comment: 'Cẩn thận chia động từ số nhiều.',
        corrected_sentence: 'They were excited.',
      }),
    }),
    'Cẩn thận chia động từ số nhiều.'
  );

  // 2. Notification upsert, reset on re-grade, mark seen, and 2-way acknowledgement
  feedbackReceiptService.clearDemoStoreForTests();

  const created = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
    studentId: 'stu-02',
    moduleType: 'reading',
    sourceId: 'rsub-demo-huy-01',
    containerId: 'rb-ellis-island',
    sectionKey: 'rs-ellis-01',
    title: 'Ellis Island · Think Ahead',
    summaryPreview: 'Huy diễn đạt ý khá tốt ở Exercise 2!',
    requiresRedo: false,
  });

  assert.ok(created && created.seen_at === null, 'Initial notification must be unseen');
  assert.equal(created?.title, 'Ellis Island · Think Ahead');

  const list1 = await feedbackReceiptService.fetchStudentFeedbackNotifications('stu-02');
  assert.equal(list1.length, 1);
  assert.equal(list1[0].seen_at ?? null, null);

  // Mark as seen
  const seen = await feedbackReceiptService.markFeedbackAsSeen(
    'stu-02',
    'reading',
    'rsub-demo-huy-01'
  );
  assert.ok(seen && typeof seen.seen_at === 'string', 'markFeedbackAsSeen must stamp seen_at');
  const firstSeenAt = seen!.seen_at;

  // Acknowledge: understood
  const understood = await feedbackReceiptService.acknowledgeFeedback(
    'stu-02',
    'reading',
    'rsub-demo-huy-01',
    'understood'
  );
  assert.equal(understood?.student_reaction, 'understood');
  assert.equal(understood?.seen_at, firstSeenAt, 'Original seen_at should be preserved');

  // Acknowledge: has_question with followup note
  const asked = await feedbackReceiptService.acknowledgeFeedback(
    'stu-02',
    'reading',
    'rsub-demo-huy-01',
    'has_question',
    'Thầy ơi câu 3 dùng quá khứ hay hiện tại ạ?'
  );
  assert.equal(asked?.student_reaction, 'has_question');
  assert.equal(asked?.student_followup_note, 'Thầy ơi câu 3 dùng quá khứ hay hiện tại ạ?');
  assert.equal(asked?.teacher_seen_followup_at ?? null, null);

  // Teacher marks follow-up seen
  const teacherAck = await feedbackReceiptService.markTeacherSeenFollowup(asked!.id);
  assert.ok(Boolean(teacherAck?.teacher_seen_followup_at));

  // Re-grading MUST reset seen_at, reaction, and followup note to notify student again!
  const regraded = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
    studentId: 'stu-02',
    moduleType: 'reading',
    sourceId: 'rsub-demo-huy-01',
    containerId: 'rb-ellis-island',
    sectionKey: 'rs-ellis-01',
    title: 'Ellis Island · Think Ahead',
    summaryPreview: 'Thầy đã sửa bổ sung Exercise 3 cho em rồi nhé!',
    requiresRedo: true,
  });
  assert.equal(regraded?.seen_at ?? null, null, 'Re-grading must reset seen_at to null');
  assert.equal(regraded?.student_reaction ?? null, null, 'Re-grading must reset student_reaction');
  assert.equal(regraded?.requires_redo, true);

  // 3. Zero-leak Realtime Broadcast ({} payload) + visibilitychange -> RPC get_student_feedback_notifications (x-student-token)
  if (!hasSupabaseEnvConfig()) {
    const { mockDoc, winListeners, docListeners, restore } = setupMockDomForRealtime();
    try {
      saveSupabaseConfig('https://mock-project.supabase.co', 'mock-anon-key');
      saveStudentSessionSync({
        studentId: '11111111-1111-4111-8111-111111111111',
        pin: '4601',
        name: 'Minh Khôi',
        sessionToken: 'feedback-test-token-123456',
        sessionExpiresAt: '2099-01-01T00:00:00Z',
      });

      const seenRpcHeaders: Array<{ url: string; token: string | null }> = [];
      setSupabaseBaseFetchForTests(async (input, init) => {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const headers = new Headers(
          init?.headers ??
            (typeof input === 'object' && !(input instanceof URL) && 'headers' in input
              ? input.headers
              : undefined)
        );
        if (url.includes('/rest/v1/rpc/upsert_student_feedback_notification')) {
          return new Response(
            JSON.stringify({
              id: 'notif-live-1',
              student_id: '11111111-1111-4111-8111-111111111111',
              module_type: 'reading',
              source_id: 'rsub-1',
              title: 'Ellis Island',
              summary_preview: 'Nhận xét thử',
              requires_redo: false,
              sent_at: '2026-12-08T01:00:00Z',
              updated_at: '2026-12-08T01:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes('/rest/v1/rpc/get_student_feedback_notifications')) {
          seenRpcHeaders.push({
            url,
            token: headers.get('x-student-token'),
          });
          return new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response('{}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const sb = getSupabaseClient()!;
      const origChannel = sb.channel.bind(sb);
      const origRemoveChannel = sb.removeChannel.bind(sb);

      const broadcastHandlers = new Map<string, (payload?: unknown) => void>();
      const sentBroadcasts: Array<{ event: string; payload: unknown }> = [];
      let removedChannelCount = 0;

      const fakeChannel = {
        on(type: string, filter: { event?: string }, cb: (payload?: unknown) => void) {
          if (type === 'broadcast' && filter?.event) {
            broadcastHandlers.set(filter.event, cb);
          }
          return fakeChannel;
        },
        async httpSend(event: string, payload: unknown) {
          sentBroadcasts.push({ event, payload });
          return { success: true };
        },
        async send(arg: { event: string; payload: unknown }) {
          sentBroadcasts.push({ event: arg.event, payload: arg.payload });
          return 'ok';
        },
        subscribe() {
          return fakeChannel;
        },
      };

      (sb as unknown as { channel: (name: string) => unknown }).channel = () =>
        fakeChannel;
      (sb as unknown as { removeChannel: (ch: unknown) => Promise<string> }).removeChannel =
        async () => {
          removedChannelCount += 1;
          return 'ok';
        };

      // Teacher saves notification -> empty {} broadcast payload sent on feedback_ping
      await feedbackReceiptService.notifyStudentOfTeacherFeedback({
        studentId: '11111111-1111-4111-8111-111111111111',
        moduleType: 'reading',
        sourceId: 'rsub-1',
        title: 'Ellis Island',
        summaryPreview: 'Nhận xét thử',
      });
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(sentBroadcasts.length, 1);
      assert.equal(sentBroadcasts[0].event, STUDENT_FEEDBACK_PING_EVENT);
      assert.equal(
        Object.keys((sentBroadcasts[0].payload ?? {}) as Record<string, unknown>).length,
        0,
        'Broadcast feedback_ping must carry strictly empty {} payload'
      );

      const receivedEvents: Array<string | undefined> = [];
      const unsub = feedbackReceiptService.subscribeStudentNotifications(
        '11111111-1111-4111-8111-111111111111',
        (payload) => {
          receivedEvents.push(payload?.eventType);
          void feedbackReceiptService.fetchStudentFeedbackNotifications(
            '11111111-1111-4111-8111-111111111111'
          );
        }
      );

      assert.ok(
        broadcastHandlers.has(STUDENT_FEEDBACK_PING_EVENT),
        'Live subscription must register broadcast listener for feedback_ping'
      );

      // Broadcast event triggers RPC refresh carrying x-student-token
      broadcastHandlers.get(STUDENT_FEEDBACK_PING_EVENT)?.({ payload: {} });
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(receivedEvents.length, 1);
      assert.equal(receivedEvents[0], 'BROADCAST');
      assert.equal(seenRpcHeaders.length, 1);
      assert.equal(seenRpcHeaders[0].token, 'feedback-test-token-123456');

      // Hidden tab must NOT trigger sync; visible tab triggers VISIBILITY_SYNC -> RPC
      mockDoc.visibilityState = 'hidden';
      mockDoc.dispatchEvent({ type: 'visibilitychange' });
      assert.equal(receivedEvents.length, 1);

      mockDoc.visibilityState = 'visible';
      mockDoc.dispatchEvent({ type: 'visibilitychange' });
      await new Promise((r) => setTimeout(r, 10));
      assert.equal(receivedEvents.length, 2);
      assert.equal(receivedEvents[1], 'VISIBILITY_SYNC');
      assert.equal(seenRpcHeaders.length, 2);
      assert.equal(seenRpcHeaders[1].token, 'feedback-test-token-123456');

      // Cleanup unregisters DOM listeners and removes channel
      unsub();
      assert.equal(docListeners.get('visibilitychange')?.size ?? 0, 0);
      assert.equal(winListeners.get('focus')?.size ?? 0, 0);
      assert.ok(removedChannelCount >= 2);

      (sb as unknown as { channel: unknown }).channel = origChannel;
      (sb as unknown as { removeChannel: unknown }).removeChannel = origRemoveChannel;
      clearStudentSessionSync();
    } finally {
      restore();
    }
  }

  // 4. Multi-module teacher comment access verification (exam, issue_report, reading, writing, speaking)
  {
    feedbackReceiptService.clearDemoStoreForTests();
    const issueNotif = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
      studentId: 'stu-03',
      moduleType: 'issue_report',
      sourceId: 'rep-1',
      containerId: 'asg-1',
      sectionKey: 'exam',
      title: 'Phản hồi báo lỗi · Part 5 Drill',
      summaryPreview: 'Cô đã sửa lại đáp án câu 12 thành (B) rồi em nhé.',
      requiresRedo: false,
    });
    const diagNotif = await feedbackReceiptService.notifyStudentOfTeacherFeedback({
      studentId: 'stu-03',
      moduleType: 'exam',
      sourceId: 'diag5-stu-03-2026-12-13',
      title: 'Báo cáo dữ liệu 5 lớp · Minh An',
      summaryPreview: 'Điểm đọc hiểu tăng 15% tuần này, tập trung Part 7 đoạn đôi.',
      requiresRedo: false,
    });
    const stu3List = await feedbackReceiptService.fetchStudentFeedbackNotifications('stu-03');
    assert.equal(stu3List.length, 2);
    assert.equal(issueNotif?.module_type, 'issue_report');
    assert.equal(diagNotif?.source_id, 'diag5-stu-03-2026-12-13');

    const rootDir = process.cwd();
    const hubSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/student/StudentHub.tsx'),
      'utf8'
    );
    const examSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/student/StudentExamPortal.tsx'),
      'utf8'
    );
    const readingSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/reading/useReadingBookDetail.ts'),
      'utf8'
    );
    assert.ok(hubSrc.includes('StudentFeedbackDetailModal'));
    const notifications = fs.readFileSync(path.join(rootDir, 'src/components/student/useStudentNotifications.ts'), 'utf8');
    assert.ok(notifications.includes("if (notif.module_type === 'issue_report')"));
    assert.ok(examSrc.includes('exam-teacher-feedback-box'));
    assert.ok(readingSrc.includes('firstUnreadFeedbackSec'));
    assert.ok(readingSrc.includes("splitLayoutChoice === 'story_full'"));
  }

  console.log('✅ All feedbackReceiptService unit tests passed!');
}

main().catch((err) => {
  console.error(err);
  throw err;
});
