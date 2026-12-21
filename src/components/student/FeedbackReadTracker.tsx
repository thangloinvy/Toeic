import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  HelpCircle,
  MessageCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  FeedbackNotificationModuleType,
  StudentFeedbackNotificationRecord,
} from '../../types';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';

interface FeedbackReadTrackerProps {
  studentId: string;
  moduleType: FeedbackNotificationModuleType;
  sourceId: string;
  notification?: StudentFeedbackNotificationRecord | null;
  onUpdated?: (record: StudentFeedbackNotificationRecord) => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const FeedbackReadTracker: React.FC<FeedbackReadTrackerProps> = ({
  studentId,
  moduleType,
  sourceId,
  notification,
  onUpdated,
  onNotify,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const markedKeyRef = useRef<string | null>(null);

  const [localRecord, setLocalRecord] =
    useState<StudentFeedbackNotificationRecord | null>(notification ?? null);
  const [questionOpen, setQuestionOpen] = useState(false);
  const [questionDraft, setQuestionDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (notification) {
      setLocalRecord(notification);
    }
  }, [notification]);

  // Reset marked flag if source changes
  const trackingKey = `${studentId}::${moduleType}::${sourceId}`;
  useEffect(() => {
    if (markedKeyRef.current && markedKeyRef.current !== trackingKey) {
      markedKeyRef.current = null;
    }
  }, [trackingKey]);

  // Anti-ghost read tracking: ONLY fire after being visible on screen inside detail view for 1.5s
  useEffect(() => {
    if (!studentId || !sourceId) return;
    if (localRecord?.seen_at) return;
    if (markedKeyRef.current === trackingKey) return;

    const el = rootRef.current;
    if (!el) return;

    const scheduleMarkSeen = () => {
      if (timerRef.current !== null || markedKeyRef.current === trackingKey) {
        return;
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (markedKeyRef.current === trackingKey) return;
        markedKeyRef.current = trackingKey;
        void feedbackReceiptService
          .markFeedbackAsSeen(studentId, moduleType, sourceId)
          .then((updated) => {
            if (updated) {
              setLocalRecord(updated);
              onUpdated?.(updated);
            }
          })
          .catch(() => {
            // non-blocking
          });
      }, 1500);
    };

    const clearPendingTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    if (typeof IntersectionObserver === 'undefined') {
      scheduleMarkSeen();
      return clearPendingTimer;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some(
          (entry) => entry.isIntersecting && entry.intersectionRatio > 0
        );
        if (visible) {
          scheduleMarkSeen();
        } else {
          clearPendingTimer();
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      clearPendingTimer();
    };
  }, [
    studentId,
    moduleType,
    sourceId,
    trackingKey,
    localRecord?.seen_at,
    onUpdated,
  ]);

  const handleUnderstood = async () => {
    if (!studentId || !sourceId || busy) return;
    setBusy(true);
    try {
      const updated = await feedbackReceiptService.acknowledgeFeedback(
        studentId,
        moduleType,
        sourceId,
        'understood'
      );
      if (updated) {
        setLocalRecord(updated);
        onUpdated?.(updated);
      } else {
        setLocalRecord((prev) =>
          prev
            ? {
                ...prev,
                seen_at: prev.seen_at ?? new Date().toISOString(),
                acknowledged_at: new Date().toISOString(),
                student_reaction: 'understood',
              }
            : null
        );
      }
      setQuestionOpen(false);
      onNotify?.('✓ Đã gửi xác nhận hiểu bài tới Thầy/Cô!', 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể gửi phản hồi.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = questionDraft.trim();
    if (!clean) return;
    if (!studentId || !sourceId || busy) return;
    setBusy(true);
    try {
      const updated = await feedbackReceiptService.acknowledgeFeedback(
        studentId,
        moduleType,
        sourceId,
        'has_question',
        clean
      );
      if (updated) {
        setLocalRecord(updated);
        onUpdated?.(updated);
      } else {
        setLocalRecord((prev) =>
          prev
            ? {
                ...prev,
                seen_at: prev.seen_at ?? new Date().toISOString(),
                acknowledged_at: new Date().toISOString(),
                student_reaction: 'has_question',
                student_followup_note: clean,
              }
            : null
        );
      }
      setQuestionDraft('');
      setQuestionOpen(false);
      onNotify?.('❓ Đã gửi câu hỏi thắc mắc tới Thầy/Cô!', 'success');
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể gửi câu hỏi.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const isUnderstood = localRecord?.student_reaction === 'understood';
  const isHasQuestion = localRecord?.student_reaction === 'has_question';
  const seenAtStr = localRecord?.seen_at
    ? new Date(localRecord.seen_at).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    : null;

  return (
    <div
      ref={rootRef}
      data-testid="feedback-read-tracker"
      className="mt-3 pt-3 border-t border-fc-divider/80 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isUnderstood ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/35 text-[var(--fc-study-success)] text-xs font-extrabold shadow-2xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>✓ Đã xác nhận hiểu bài — Cảm ơn thầy/cô!</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUnderstood()}
              data-testid="feedback-understood-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success)] disabled:opacity-50 text-white text-xs font-extrabold shadow-2xs transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>✓ Em đã đọc &amp; hiểu lời sửa</span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => setQuestionOpen((v) => !v)}
            data-testid="feedback-ask-btn"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
              questionOpen || isHasQuestion
                ? 'bg-fc-selected border-fc-selected-border text-fc-pressed'
                : 'bg-white border-fc-divider hover:border-fc-selected-border hover:bg-fc-selected/50 text-fc-text'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0 text-fc-primary" />
            <span>❓ Em muốn hỏi thêm chỗ này</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-fc-muted">
          {seenAtStr ? (
            <span className="inline-flex items-center gap-1 text-fc-hover">
              <Eye className="w-3.5 h-3.5" />
              <span>Đã ghi nhận em đã xem · {seenAtStr}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-fc-primary">
              <Sparkles className="w-3 h-3" />
              <span>Đang ghi nhận đã đọc...</span>
            </span>
          )}
        </div>
      </div>

      {isHasQuestion && localRecord?.student_followup_note ? (
        <div className="rounded-xl bg-fc-selected border border-fc-selected-border px-3 py-2 text-xs text-fc-pressed flex items-start gap-2">
          <MessageCircle className="w-4 h-4 text-fc-primary shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-extrabold">Câu hỏi em vừa gửi Thầy/Cô: </span>
            <span>“{localRecord.student_followup_note}”</span>
          </div>
        </div>
      ) : null}

      {questionOpen ? (
        <form
          onSubmit={(e) => void handleSendQuestion(e)}
          className="rounded-xl bg-white border border-fc-selected-border p-3 space-y-2 shadow-2xs"
        >
          <label className="block text-xs font-bold text-fc-text">
            Nhập câu hỏi ngắn gửi trực tiếp tới Thầy/Cô về lời phê này:
          </label>
          <textarea
            rows={2}
            value={questionDraft}
            onChange={(e) => setQuestionDraft(e.target.value)}
            placeholder="Ví dụ: Thầy/cô ơi cho em hỏi sao câu 2 lại dùng quá khứ đơn ạ?"
            className="w-full px-3 py-2 text-xs border border-fc-divider rounded-xl focus:outline-none focus:ring-2 focus:ring-fc-primary/30"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuestionOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-fc-muted hover:bg-fc-workspace"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={!questionDraft.trim() || busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-fc-primary hover:bg-fc-hover disabled:opacity-45 text-white text-xs font-bold"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Gửi câu hỏi cho Thầy/Cô</span>
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
};
