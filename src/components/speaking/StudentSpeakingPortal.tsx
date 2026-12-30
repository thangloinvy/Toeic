import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  PROGRESS_STATUS_META,
  SPEAKING_SOURCE_TYPE_LABELS,
  SPEAKING_TASK_MODE_LABELS,
  StudentFeedbackNotificationRecord,
  StudentSpeakingHubPayload,
  StudentSpeakingHubTaskItem,
  SpeakingSubmissionRecord,
} from '../../types';
import { speakingService } from '../../services/modules/speakingService';
import { FeedbackReadTracker } from '../student/FeedbackReadTracker';
import {
  BASE64_SPEAKING_BLOCK_MESSAGE,
  detectSpeakingSourceType,
  formatSecondsToMmSs,
  isBlockedSpeakingUrl,
} from '../../utils/speakingMediaResolver';
import { SpeakingPractice } from './SpeakingPractice';
import { SpeakingLiveRecorder } from './SpeakingLiveRecorder';
import { usePlayableAudioSrc } from '../../hooks/usePlayableAudioSrc';
import { FluencyMascot } from '../reading/FluencyMascot';
import { FcQuestionFeedbackButton, FcSentenceFocus } from '../ui/patterns';
import {
  fluency432Machine,
  speakingPart2Machine,
  useMachine,
} from '../../machines';

interface StudentSpeakingPortalProps {
  student: { id: string; name: string };
  pin: string;
  initialTaskId?: string | null;
  focusFeedbackToken?: number;
  feedbackNotifications?: StudentFeedbackNotificationRecord[];
  onFeedbackReceiptUpdated?: (record: StudentFeedbackNotificationRecord) => void;
  onInitialTaskConsumed?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const FLUENCY_432_ROUNDS = [240, 180, 120] as const;

export const StudentSpeakingPortal: React.FC<StudentSpeakingPortalProps> = ({
  student,
  pin,
  initialTaskId = null,
  focusFeedbackToken = 0,
  feedbackNotifications = [],
  onFeedbackReceiptUpdated,
  onInitialTaskConsumed,
  onNotify,
}) => {
  const [hub, setHub] = useState<StudentSpeakingHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTask, setActiveTask] =
    useState<StudentSpeakingHubTaskItem | null>(null);

  // Part 2 two-phase & Fluency 4/3/2 chained timer state machines (StrictMode-safe atomic transitions)
  const [p2State, sendP2] = useMachine(speakingPart2Machine);
  const p2Phase = p2State.status;
  const p2SecondsLeft = p2State.secondsLeft;
  const p2Running = p2State.running;
  const [scratchpad, setScratchpad] = useState('');

  const [f432State, sendF432] = useMachine(fluency432Machine);
  const f432RoundIdx = f432State.roundIdx;
  const f432SecondsLeft = f432State.secondsLeft;
  const f432Running = f432State.running;

  // Model audio player state
  const modelAudioRef = useRef<HTMLAudioElement | null>(null);
  const [modelSpeed, setModelSpeed] = useState<number>(1);
  const [loopModel, setLoopModel] = useState<boolean>(false);

  // Link submission form
  const [recordingUrl, setRecordingUrl] = useState('');
  const [speakingGuideDismissed, setSpeakingGuideDismissed] = useState(false);
  const [externalScore, setExternalScore] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedAttemptNum, setSelectedAttemptNum] = useState<number>(1);

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await speakingService.getStudentSpeakingHub(pin, {
        studentId: student.id,
      });
      setHub(payload);
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách bài Speaking & Shadowing.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [pin, student.id, onNotify]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  // Keep unsubmitted form fields in this tab, isolated by learner and task.
  const draftKey = (id: string) => 'speaking-form:' + student.id + ':' + id;
  useEffect(() => {
    if (!activeTask) return;
    try {
      if (recordingUrl || externalScore || screenshotUrl || studentNote) {
        sessionStorage.setItem(draftKey(activeTask.id), JSON.stringify({ recordingUrl, externalScore, screenshotUrl, studentNote }));
      } else sessionStorage.removeItem(draftKey(activeTask.id));
    } catch {
      onNotify?.('Trình duyệt chưa lưu được nháp. Em hãy sao chép liên kết trước khi rời bài.', 'error');
    }
  }, [activeTask, recordingUrl, externalScore, screenshotUrl, studentNote, student.id]);

  const openTaskWorkspace = useCallback((task: StudentSpeakingHubTaskItem) => {
    setActiveTask(task);
    setSpeakingGuideDismissed(false);
    sendP2({
      type: 'LOAD_TASK',
      prepSeconds: task.prep_seconds || 60,
      speakingSeconds: task.speaking_seconds || 120,
    });
    setScratchpad('');
    sendF432({ type: 'RESET_ALL', rounds: FLUENCY_432_ROUNDS });
    let draft: Record<string, string> = {};
    try { draft = JSON.parse(sessionStorage.getItem(draftKey(task.id)) || '{}') || {}; }
    catch { /* Storage unavailable */ }
    setRecordingUrl(draft.recordingUrl || '');
    setExternalScore(draft.externalScore || '');
    setScreenshotUrl(draft.screenshotUrl || '');
    setStudentNote(draft.studentNote || '');
    const attempts = task.submission?.attempts ?? [];
    setSelectedAttemptNum(
      attempts.length > 0 ? attempts[attempts.length - 1].attempt_number : 1
    );
  }, [sendP2, sendF432, student.id]);

  useEffect(() => {
    if (!initialTaskId || !hub?.tasks || hub.tasks.length === 0) return;
    const found =
      hub.tasks.find(
        (t) => t.id === initialTaskId || t.submission?.id === initialTaskId
      ) ?? null;
    if (found) {
      openTaskWorkspace(found);
      onInitialTaskConsumed?.();
    }
  }, [initialTaskId, focusFeedbackToken, hub?.tasks, openTaskWorkspace, onInitialTaskConsumed]);

  // Part 2 atomic countdown effect
  useEffect(() => {
    if (!activeTask || !p2Running) return;
    const id = window.setInterval(() => {
      sendP2({ type: 'TICK' });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTask, p2Running, sendP2]);

  // Fluency 4/3/2 atomic chained timer
  useEffect(() => {
    if (!f432Running) return;
    const id = window.setInterval(() => {
      sendF432({ type: 'TICK' });
    }, 1000);
    return () => window.clearInterval(id);
  }, [f432Running, sendF432]);

  const { activeSrc: modelAudioSrc, advanceOnError: advanceModelAudio } =
    usePlayableAudioSrc(activeTask?.model_audio_url ?? '');

  useEffect(() => {
    if (modelAudioRef.current) {
      modelAudioRef.current.playbackRate = modelSpeed;
    }
  }, [modelSpeed, activeTask?.id, modelAudioSrc]);

  const handleSubmitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    if (
      isBlockedSpeakingUrl(recordingUrl) ||
      isBlockedSpeakingUrl(screenshotUrl)
    ) {
      onNotify?.(BASE64_SPEAKING_BLOCK_MESSAGE, 'error');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await speakingService.submitStudentSpeakingLink({
        pinCode: pin,
        taskId: activeTask.id,
        studentId: student.id,
        recordingUrl: recordingUrl.trim(),
        sourceType: detectSpeakingSourceType(recordingUrl),
        externalScorePct: externalScore.trim()
          ? Number(externalScore)
          : null,
        resultScreenshotUrl: screenshotUrl.trim() || null,
        studentNote: studentNote.trim() || null,
      });
      setHub((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === updated.task_id ? { ...t, submission: updated } : t
              ),
            }
          : prev
      );
      setActiveTask((prev) =>
        prev && prev.id === updated.task_id
          ? { ...prev, submission: updated }
          : prev
      );
      setSelectedAttemptNum(
        updated.attempts[updated.attempts.length - 1]?.attempt_number ?? 1
      );
      setExternalScore('');
      setScreenshotUrl('');
      setRecordingUrl('');
      setStudentNote('');
      onNotify?.(
        'Đã nộp bài Speaking thành công! Giáo viên sẽ nghe và gắn nhận xét theo từng giây.',
        'success'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'Không thể nộp link Speaking.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (activeTask) {
    const sub: SpeakingSubmissionRecord | null = activeTask.submission;
    const attempts = sub?.attempts ?? [];
    const currentAttempt =
      attempts.find((a) => a.attempt_number === selectedAttemptNum) ??
      attempts[attempts.length - 1] ??
      null;
    const canViewScript =
      activeTask.show_script_before_submit || attempts.length > 0;
    const redoNeeded = sub?.workflow_status === 'needs_redo';
    const showSpeakingGuide = !sub && !speakingGuideDismissed && !submitting &&
      !recordingUrl.trim() && p2Phase !== 'speak' && p2Phase !== 'done' &&
      f432State.status === 'idle';

    return (
      <div className="exercise-sheet space-y-4">
        <div className="exercise-mast flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTask(null)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--fc-ui-divider)] bg-white inline-flex items-center gap-1.5 text-xs font-bold text-fc-text hover:text-[var(--fc-ui-text)] shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Quay lại danh sách Speaking</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
              {SPEAKING_TASK_MODE_LABELS[activeTask.task_mode]}
            </span>
          </div>
        </div>

        {/* Task Prompt + Mode-Specific Practice Timers */}
        <div className="grid grid-cols-1 lg:grid-cols-12 exercise-spread items-start">
          <div className="lg:col-span-6 exercise-prompt space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--fc-ui-text)]">
                {activeTask.title}
              </h2>
              <FcQuestionFeedbackButton
                moduleType="speaking"
                containerId={activeTask.id}
                containerTitle={activeTask.title}
                itemId={activeTask.id}
                itemLabel={`Speaking · ${activeTask.title}`}
                studentId={student.id}
                studentName={student.name}
                compact
                contextSnapshot={{
                  question_text:
                    activeTask.prompts?.topic ||
                    activeTask.prompts?.questions?.join(' | ') ||
                    activeTask.title,
                }}
              />
            </div>

            {showSpeakingGuide && (
              <div className="fluency-mascot-heading" data-testid="speaking-prep-mascot">
                <FluencyMascot variant="welcome" />
                <p className="fluency-mascot-hint">
                  <ExerciseInstruction key={activeTask.id}
                    en={activeTask.model_audio_url ? 'Listen to the example, then practise speaking aloud.'
                      : 'Read the task, then practise speaking aloud.'}
                    vi={activeTask.model_audio_url ? 'Nghe bài mẫu, rồi nói thử thành tiếng.'
                      : 'Đọc yêu cầu của bài, rồi nói thử thành tiếng.'} />
                </p>
              </div>
            )}

            {activeTask.prompts?.topic ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] space-y-2">
                <div className="text-xs font-bold text-fc-pressed">
                  Chủ đề / Cue Card:
                </div>
                <p className="text-sm font-medium text-[var(--fc-ui-text)]">
                  {activeTask.prompts.topic}
                </p>
                {activeTask.prompts.cue_points &&
                activeTask.prompts.cue_points.length > 0 ? (
                  <ul className="list-disc pl-5 text-xs text-fc-text space-y-1">
                    {activeTask.prompts.cue_points.map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {activeTask.prompts?.questions &&
            activeTask.prompts.questions.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-fc-text">
                  Câu hỏi gợi ý:
                </div>
                <ul className="space-y-1.5">
                  {activeTask.prompts.questions.map((q, idx) => (
                    <li
                      key={idx}
                      className="p-2.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] text-xs text-fc-text"
                    >
                      {q}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Target Vocab Phrases */}
            {activeTask.target_vocab_phrases.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-fc-text">
                  Cụm từ / Idioms khuyến khích dùng:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeTask.target_vocab_phrases.map((phrase, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-full bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-fc-success-ink text-xs font-semibold"
                    >
                      {phrase}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Model Audio + External Practice Link */}
            {activeTask.model_audio_url ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-fc-text">
                  <span className="inline-flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    Audio mẫu để nghe & Shadowing
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {[0.75, 0.8, 1, 1.25].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setModelSpeed(sp)}
                        className={`min-h-[34px] px-2.5 py-1 rounded text-[11px] font-bold border ${
                          modelSpeed === sp
                            ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                            : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLoopModel((v) => !v)}
                      className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold border ${
                        loopModel
                          ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                          : 'bg-white text-fc-muted border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      <Repeat className="w-3 h-3" /> Lặp
                    </button>
                  </div>
                </div>
                {/* CRITICAL: KHÔNG gắn crossOrigin="anonymous" */}
                <audio
                  key={modelAudioSrc}
                  ref={modelAudioRef}
                  controls
                  loop={loopModel}
                  preload="metadata"
                  src={modelAudioSrc || undefined}
                  onError={() => {
                    advanceModelAudio();
                  }}
                  className="w-full"
                />
              </div>
            ) : null}

            {activeTask.external_practice_tool_url ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-bold text-[var(--fc-ui-text)]">
                    Trang luyện Shadowing / Chấm phát âm miễn phí
                  </div>
                  <div className="text-[var(--fc-study-primary)]">
                    <ExerciseInstruction en="Open the practice page, then paste your results link or score percentage into the submission box."
                      vi="Bấm mở trang luyện tập, sau đó dán link kết quả / % điểm vào ô nộp bên cạnh." />
                  </div>
                </div>
                <a
                  href={activeTask.external_practice_tool_url}
                  onClick={() => setSpeakingGuideDismissed(true)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-primary)] text-white text-xs font-bold hover:bg-[var(--fc-study-hover)]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở công cụ luyện</span>
                </a>
              </div>
            ) : null}

            {/* Reference Script */}
            {activeTask.reference_script ? (
              <div className="p-3.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 space-y-1.5">
                <div className="text-xs font-bold text-[var(--fc-study-pending)]">
                  Reference Script (Lời thoại mẫu):
                </div>
                {canViewScript ? (
                  <FcSentenceFocus
                    text={activeTask.reference_script}
                    compactHeader
                  />
                ) : (
                  <p className="text-xs italic text-[var(--fc-study-pending)]">
                    Script mẫu sẽ tự mở khóa ngay sau khi em nộp Lần 1.
                  </p>
                )}
              </div>
            ) : null}
          </div>

          {/* Right: Practice Timer (Part 2 / Fluency 4-3-2) + Submission Box */}
          <div className="lg:col-span-6 exercise-response space-y-4">
            {/* IELTS Part 2 Two-Phase Timer */}
            {activeTask.task_mode === 'ielts_part2' ? (
              <div className="exercise-section space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[var(--fc-ui-text)] flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[var(--fc-study-primary)]" />
                    <span>
                      Đồng hồ IELTS Part 2 ({activeTask.prep_seconds}s chuẩn bị →{' '}
                      {activeTask.speaking_seconds}s nói)
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      p2Phase === 'prep'
                        ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                        : p2Phase === 'speak'
                          ? 'bg-fc-error-bg text-[var(--fc-study-error)]'
                          : p2Phase === 'done'
                            ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                            : 'bg-fc-workspace text-fc-text'
                    }`}
                  >
                    {p2Phase === 'prep'
                      ? 'ĐANG CHUẨN BỊ'
                      : p2Phase === 'speak'
                        ? 'ĐANG NÓI (GHI ÂM)'
                        : p2Phase === 'done'
                          ? 'HOÀN TẤT'
                          : 'SẴN SÀNG'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-fc-rail text-white">
                  <div className="text-2xl font-mono font-extrabold tabular-nums">
                    {formatSecondsToMmSs(p2SecondsLeft)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sendP2({ type: 'START_OR_TOGGLE' })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] text-white text-xs font-bold hover:bg-fc-primary"
                    >
                      {p2Running ? (
                        <>
                          <Pause className="w-3.5 h-3.5" /> Tạm dừng
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" /> Bắt đầu 1p + 2p
                        </>
                      )}
                    </button>
                    {p2Phase === 'prep' ? (
                      <button
                        type="button"
                        onClick={() => sendP2({ type: 'SKIP_TO_SPEAK' })}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--fc-study-error)] text-white text-xs font-bold"
                      >
                        Nói luôn
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => sendP2({ type: 'RESET' })}
                      className="p-1.5 rounded-lg bg-fc-rail text-fc-selected-border hover:text-white"
                      title="Đặt lại đồng hồ"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-fc-muted mb-1">
                    Giấy nháp từ khóa 1 phút (Scratchpad)
                  </label>
                  <textarea
                    rows={3}
                    value={scratchpad}
                    onChange={(e) => setScratchpad(e.target.value)}
                    placeholder="Gạch nhanh 3-4 từ khóa trước khi bắt đầu nói..."
                    className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                  />
                </div>
              </div>
            ) : null}

            {/* Fluency 4/3/2 Chained Timer */}
            {activeTask.task_mode === 'fluency_432' ? (
              <div className="exercise-section space-y-3">
                <div className="text-xs font-bold text-[var(--fc-ui-text)] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[var(--fc-study-pending)]" />
                  <span>Luyện phản xạ nói nhanh 3 vòng liên hoàn: 4 phút → 3 phút → 2 phút</span>
                </div>
                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  {FLUENCY_432_ROUNDS.map((sec, idx) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => sendF432({ type: 'SELECT_ROUND', roundIdx: idx })}
                      className={`flex-1 min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap ${
                        f432RoundIdx === idx
                          ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                          : 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      Vòng {idx + 1} · {sec / 60} phút
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-fc-rail text-white">
                  <div className="text-2xl font-mono font-extrabold tabular-nums">
                    {formatSecondsToMmSs(f432SecondsLeft)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sendF432({ type: 'TOGGLE' })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--fc-study-pending)] text-white text-xs font-bold hover:opacity-90"
                    >
                      {f432Running ? (
                        <>
                          <Pause className="w-3.5 h-3.5" /> Tạm dừng
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" /> Chạy vòng {f432RoundIdx + 1}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendF432({ type: 'RESET_ROUND' })}
                      className="p-1.5 rounded-lg bg-fc-rail text-fc-selected-border hover:text-white"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* BP06 Live Speaking Studio Recorder & Web Audio Waveform */}
            <SpeakingLiveRecorder
              key={activeTask.id}
              taskTitle={activeTask.title}
              onFirstInteraction={() => setSpeakingGuideDismissed(true)}
            />

            {/* Submission Form */}
            <form
              onSubmit={handleSubmitLink}
              className={`exercise-section space-y-3 ${
                redoNeeded ? 'border-[var(--fc-study-pending)]/30 ring-1 ring-fc-pending/30' : 'border-[var(--fc-ui-divider)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                  {attempts.length === 0
                    ? 'Nộp bản thu hoặc kết quả Shadowing'
                    : redoNeeded
                      ? `Nộp lại bản thu (lần ${attempts.length + 1})`
                      : `Nộp bổ sung lần ${attempts.length + 1}`}
                </h3>
                {sub ? (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      PROGRESS_STATUS_META[sub.workflow_status].badgeClass
                    }`}
                  >
                    {PROGRESS_STATUS_META[sub.workflow_status].label}
                  </span>
                ) : null}
              </div>

              {redoNeeded ? (
                <div className="p-2.5 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/25 text-xs text-[var(--fc-study-pending)] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-[var(--fc-study-pending)] shrink-0 mt-0.5" />
                  <span>
                    <ExerciseInstruction en="Listen to each part your teacher marked. Practise your pronunciation, then paste a link to your new recording here."
                      vi="Hãy bấm nghe từng mốc thời gian giáo viên đánh dấu bên dưới, sửa phát âm rồi dán link bản thu mới tại đây." />
                  </span>
                </div>
              ) : null}

              <div>
                <label htmlFor="speaking-recording" className="exercise-label">
                  Liên kết bản thu *
                </label>
                <input
                  id="speaking-recording" type="url"
                  required
                  value={recordingUrl}
                  onChange={(e) => setRecordingUrl(e.target.value)}
                  onFocus={() => setSpeakingGuideDismissed(true)}
                  placeholder="https://voca.ro/... hoặc https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                />
                {recordingUrl.trim() && !isBlockedSpeakingUrl(recordingUrl) ? (
                  <div className="text-[11px] text-[var(--fc-study-primary)] mt-1 font-semibold">
                    Nguồn nhận diện:{' '}
                    {
                      SPEAKING_SOURCE_TYPE_LABELS[
                        detectSpeakingSourceType(recordingUrl)
                      ]
                    }
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="externalScore" className="block text-xs font-bold text-fc-text mb-1">
                    % Khớp web ngoài (nếu có)
                  </label>
                  <input id="externalScore"
                    type="number"
                    min={0}
                    max={100}
                    value={externalScore}
                    onChange={(e) => setExternalScore(e.target.value)}
                    placeholder="VD: 86"
                    className="w-full min-h-11 px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="screenshotUrl" className="block text-xs font-bold text-fc-text mb-1">
                    Link ảnh kết quả (tùy chọn)
                  </label>
                  <input id="screenshotUrl"
                    type="url"
                    value={screenshotUrl}
                    onChange={(e) => setScreenshotUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-11 px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="speaking-note" className="exercise-label">
                  Tự đánh giá (không bắt buộc)
                </label>
                <input
                  id="speaking-note" type="text"
                  value={studentNote}
                  onChange={(e) => setStudentNote(e.target.value)}
                  placeholder="VD: Em còn hơi vấp chỗ nói về quá khứ ở đoạn cuối..."
                  className="w-full min-h-11 px-3 py-1.5 text-xs border border-[var(--fc-ui-divider)] rounded-xl"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="exercise-action disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Đang nộp...' : 'Gửi bài Speaking'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Teacher Feedback & Timestamped Notes */}
        {sub ? (
          <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fc-divider pb-3">
              <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
                Bài đã nộp & Nhận xét theo mốc giây (Bấm vào giờ [mm:ss] để tua nghe ngay)
              </h3>
              {attempts.length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  {attempts.map((att) => (
                    <button
                      key={att.attempt_number}
                      type="button"
                      onClick={() => setSelectedAttemptNum(att.attempt_number)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                        selectedAttemptNum === att.attempt_number
                          ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                          : 'bg-white text-fc-text border-[var(--fc-ui-divider)]'
                      }`}
                    >
                      Lần {att.attempt_number}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {currentAttempt ? (
              <SpeakingPractice selected={currentAttempt} submission={sub}
                phrase={activeTask.target_vocab_phrases[0] ?? activeTask.reference_script?.split(/[.!?]/)[0]} />
            ) : null}

            {/* Rubric Scores Display */}
            {(typeof sub.rubric_scores?.overall_band === 'number' ||
              typeof sub.rubric_scores?.clarity === 'number' ||
              sub.teacher_overall_feedback ||
              sub.model_answer_upgrade) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-fc-divider">
                <div className="p-3.5 rounded-xl bg-[var(--fc-study-success-bg)]/70 border border-[var(--fc-study-success)]/25 space-y-2">
                  <div className="text-xs font-bold text-fc-success-ink">
                    Đánh giá tổng quan & Điểm từ Giáo viên
                  </div>
                  {typeof sub.rubric_scores?.overall_band === 'number' ? (
                    <div className="text-sm font-extrabold text-[var(--fc-study-primary)]">
                      IELTS Overall Band: {sub.rubric_scores.overall_band.toFixed(1)}
                      <span className="block text-[11px] font-semibold text-fc-muted mt-0.5">
                        Fluency {sub.rubric_scores.fluency_coherence ?? '-'} · Lexical{' '}
                        {sub.rubric_scores.lexical_resource ?? '-'} · Grammar{' '}
                        {sub.rubric_scores.grammar_accuracy ?? '-'} · Pronun{' '}
                        {sub.rubric_scores.pronunciation ?? '-'}
                      </span>
                    </div>
                  ) : null}
                  {sub.teacher_overall_feedback ? (
                    <p className="text-xs text-fc-text whitespace-pre-wrap">
                      {sub.teacher_overall_feedback}
                    </p>
                  ) : null}
                </div>

                {sub.model_answer_upgrade ? (
                  <div className="p-3.5 rounded-xl bg-[var(--fc-study-selected)]/70 border border-[var(--fc-study-selected-border)] space-y-1.5">
                    <div className="text-xs font-bold text-fc-pressed">
                      Gợi ý câu trả lời tự nhiên (Model Answer Upgrade)
                    </div>
                    <p className="text-xs text-fc-text whitespace-pre-wrap">
                      {sub.model_answer_upgrade}
                    </p>
                  </div>
                ) : null}
                <div className="md:col-span-2">
                  <FeedbackReadTracker
                    studentId={student.id}
                    moduleType="speaking"
                    sourceId={sub.id}
                    notification={
                      feedbackNotifications.find(
                        (n) =>
                          n.module_type === 'speaking' &&
                          (n.source_id === sub.id ||
                            n.container_id === activeTask.id)
                      ) ?? null
                    }
                    onUpdated={onFeedbackReceiptUpdated}
                    onNotify={onNotify}
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-4 sm:p-6 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[var(--fc-study-error)] text-white flex items-center justify-center shrink-0">
            <Mic className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-base sm:text-xl font-semibold text-[var(--fc-ui-text)] leading-snug"
              style={{ fontFamily: 'var(--fc-font-display)' }}
            >
              Trung tâm Luyện Nói &amp; Shadowing (Speaking Hub)
            </h2>
            <p className="text-xs sm:text-sm text-[var(--fc-ui-muted)] mt-1 leading-relaxed">
              Luyện IELTS Part 1–3 (đồng hồ 1p + 2p), phản xạ 4/3/2, nghe audio mẫu và bấm trực tiếp mốc giây giáo viên sửa lỗi.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center text-sm text-fc-muted">
          Đang tải danh sách bài Speaking...
        </div>
      ) : !hub || hub.tasks.length === 0 ? (
        <div className="bg-white border border-[var(--fc-ui-divider)] rounded-2xl p-10 text-center space-y-2">
          <Mic className="w-8 h-8 text-fc-selected-border mx-auto" />
          <div className="text-sm font-bold text-fc-text">
            Chưa có bài Speaking / Shadowing nào được giao
          </div>
          <p className="text-xs text-fc-muted">
            Giáo viên sẽ giao Cue Card IELTS Speaking hoặc bài Shadowing tại đây.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hub.tasks.map((task) => {
            const sub = task.submission;
            const status = sub?.workflow_status ?? 'not_started';
            const meta = PROGRESS_STATUS_META[status];
            const band = sub?.rubric_scores?.overall_band;
            const redoNeeded = status === 'needs_redo';

            return (
              <div
                key={task.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4 ${
                  redoNeeded
                    ? 'border-[var(--fc-study-pending)]/30 ring-1 ring-fc-pending/30'
                    : 'border-[var(--fc-ui-divider)]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)]">
                      {SPEAKING_TASK_MODE_LABELS[task.task_mode]}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-[var(--fc-ui-text)]">
                    {task.title}
                  </h3>
                  {task.prompts?.topic ? (
                    <p className="text-xs text-fc-muted line-clamp-2">
                      {task.prompts.topic}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 text-xs text-fc-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {task.prep_seconds}s chuẩn bị ·{' '}
                      {task.speaking_seconds}s nói
                    </span>
                    {sub ? (
                      <span>· {sub.timestamp_notes.length} mốc nhận xét</span>
                    ) : null}
                  </div>

                  {typeof band === 'number' ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 text-xs font-bold text-[var(--fc-study-success-ink)]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Band đánh giá: {band.toFixed(1)}</span>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-end pt-2 border-t border-fc-divider">
                  <button
                    type="button"
                    onClick={() => openTaskWorkspace(task)}
                    className={`w-full sm:w-auto justify-center min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold ${
                      redoNeeded
                        ? 'bg-[var(--fc-study-pending)] text-white hover:opacity-90'
                        : 'bg-[var(--fc-study-primary)] text-white hover:bg-[var(--fc-study-hover)]'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span>
                      {!sub
                        ? 'Luyện tập & Nộp bài'
                        : redoNeeded
                          ? 'Nghe lỗi & Thu âm lại'
                          : 'Xem nhận xét mốc giây'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
