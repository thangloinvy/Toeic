import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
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
import { TimestampedAudioReviewer } from './TimestampedAudioReviewer';
import { LucianQuestionFeedbackButton, LucianSentenceFocus } from '../ui/lucian';

interface StudentSpeakingPortalProps {
  student: { id: string; name: string };
  pin: string;
  isPreviewMode?: boolean;
  onNotify?: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

const FLUENCY_432_ROUNDS = [240, 180, 120] as const;

export const StudentSpeakingPortal: React.FC<StudentSpeakingPortalProps> = ({
  student,
  pin,
  isPreviewMode = false,
  onNotify,
}) => {
  const [hub, setHub] = useState<StudentSpeakingHubPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTask, setActiveTask] =
    useState<StudentSpeakingHubTaskItem | null>(null);

  // Part 2 two-phase timer state (prep -> speak)
  const [p2Phase, setP2Phase] = useState<'idle' | 'prep' | 'speak' | 'done'>(
    'idle'
  );
  const [p2SecondsLeft, setP2SecondsLeft] = useState(60);
  const [p2Running, setP2Running] = useState(false);
  const [scratchpad, setScratchpad] = useState('');

  // Fluency 4/3/2 timer state
  const [f432RoundIdx, setF432RoundIdx] = useState(0);
  const [f432SecondsLeft, setF432SecondsLeft] = useState<number>(240);
  const [f432Running, setF432Running] = useState(false);

  // Model audio player state
  const modelAudioRef = useRef<HTMLAudioElement | null>(null);
  const [modelSpeed, setModelSpeed] = useState<number>(1);
  const [loopModel, setLoopModel] = useState<boolean>(false);

  // Link submission form
  const [recordingUrl, setRecordingUrl] = useState('');
  const [externalScore, setExternalScore] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedAttemptNum, setSelectedAttemptNum] = useState<number>(1);

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await speakingService.getStudentSpeakingHub(pin, {
        isPreview: isPreviewMode,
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
  }, [pin, isPreviewMode, student.id, onNotify]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const openTaskWorkspace = (task: StudentSpeakingHubTaskItem) => {
    setActiveTask(task);
    setP2Phase('idle');
    setP2SecondsLeft(task.prep_seconds || 60);
    setP2Running(false);
    setScratchpad('');
    setF432RoundIdx(0);
    setF432SecondsLeft(FLUENCY_432_ROUNDS[0]);
    setF432Running(false);
    setRecordingUrl('');
    setExternalScore('');
    setScreenshotUrl('');
    setStudentNote('');
    const attempts = task.submission?.attempts ?? [];
    setSelectedAttemptNum(
      attempts.length > 0 ? attempts[attempts.length - 1].attempt_number : 1
    );
  };

  // Part 2 countdown effect
  useEffect(() => {
    if (!activeTask || !p2Running) return;
    const id = window.setInterval(() => {
      setP2SecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (p2Phase === 'prep') {
          setP2Phase('speak');
          return activeTask.speaking_seconds || 120;
        }
        setP2Phase('done');
        setP2Running(false);
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeTask, p2Running, p2Phase]);

  // Fluency 4/3/2 chained timer
  useEffect(() => {
    if (!f432Running) return;
    const id = window.setInterval(() => {
      setF432SecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (f432RoundIdx < FLUENCY_432_ROUNDS.length - 1) {
          const nextIdx = f432RoundIdx + 1;
          setF432RoundIdx(nextIdx);
          return FLUENCY_432_ROUNDS[nextIdx];
        }
        setF432Running(false);
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [f432Running, f432RoundIdx]);

  useEffect(() => {
    if (modelAudioRef.current) {
      modelAudioRef.current.playbackRate = modelSpeed;
    }
  }, [modelSpeed, activeTask?.id]);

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
      const updated = await speakingService.submitStudentSpeakingLink(
        {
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
        },
        { isPreview: isPreviewMode }
      );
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
      setRecordingUrl('');
      setStudentNote('');
      onNotify?.(
        isPreviewMode
          ? 'Chế độ Xem thử: Đã mô phỏng nộp link Speaking (không lưu vào CSDL).'
          : 'Đã nộp bài Speaking thành công! Giáo viên sẽ nghe và gắn nhận xét theo từng giây.',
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

    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTask(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại danh sách Speaking</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
              {SPEAKING_TASK_MODE_LABELS[activeTask.task_mode]}
            </span>
            {isPreviewMode ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                <Eye className="w-3 h-3" /> Xem thử (Không lưu CSDL)
              </span>
            ) : null}
          </div>
        </div>

        {/* Task Prompt + Mode-Specific Practice Timers */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {activeTask.title}
              </h2>
              <LucianQuestionFeedbackButton
                moduleType="speaking"
                containerId={activeTask.id}
                containerTitle={activeTask.title}
                itemId={activeTask.id}
                itemLabel={`Speaking · ${activeTask.title}`}
                studentId={student.id}
                studentName={student.name}
                isPreviewMode={isPreviewMode}
                compact
                contextSnapshot={{
                  question_text:
                    activeTask.prompts?.topic ||
                    activeTask.prompts?.questions?.join(' | ') ||
                    activeTask.title,
                }}
              />
            </div>

            {activeTask.prompts?.topic ? (
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                <div className="text-xs font-bold text-indigo-900">
                  Chủ đề / Cue Card:
                </div>
                <p className="text-sm font-medium text-slate-900">
                  {activeTask.prompts.topic}
                </p>
                {activeTask.prompts.cue_points &&
                activeTask.prompts.cue_points.length > 0 ? (
                  <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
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
                <div className="text-xs font-bold text-slate-700">
                  Câu hỏi gợi ý:
                </div>
                <ul className="space-y-1.5">
                  {activeTask.prompts.questions.map((q, idx) => (
                    <li
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800"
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
                <div className="text-xs font-bold text-slate-700">
                  Cụm từ / Idioms khuyến khích dùng:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeTask.target_vocab_phrases.map((phrase, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold"
                    >
                      {phrase}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Model Audio + External Practice Link */}
            {activeTask.model_audio_url ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800">
                  <span className="inline-flex items-center gap-1.5">
                    <Volume2 className="w-4 h-4 text-indigo-600" />
                    Audio mẫu để nghe & Shadowing
                  </span>
                  <div className="flex items-center gap-1">
                    {[0.75, 0.8, 1, 1.25].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setModelSpeed(sp)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                          modelSpeed === sp
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setLoopModel((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold border ${
                        loopModel
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      <Repeat className="w-3 h-3" /> Lặp
                    </button>
                  </div>
                </div>
                {/* CRITICAL: KHÔNG gắn crossOrigin="anonymous" */}
                <audio
                  ref={modelAudioRef}
                  controls
                  loop={loopModel}
                  preload="metadata"
                  src={activeTask.model_audio_url}
                  className="w-full"
                />
              </div>
            ) : null}

            {activeTask.external_practice_tool_url ? (
              <div className="p-3.5 rounded-xl bg-violet-50 border border-violet-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-bold text-violet-950">
                    Trang luyện Shadowing / Chấm phát âm miễn phí
                  </div>
                  <div className="text-violet-700">
                    Bấm mở trang luyện tập, sau đó dán link kết quả / % điểm vào ô nộp bên cạnh.
                  </div>
                </div>
                <a
                  href={activeTask.external_practice_tool_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở công cụ luyện</span>
                </a>
              </div>
            ) : null}

            {/* Reference Script */}
            {activeTask.reference_script ? (
              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-1.5">
                <div className="text-xs font-bold text-amber-950">
                  Reference Script (Lời thoại mẫu):
                </div>
                {canViewScript ? (
                  <LucianSentenceFocus
                    text={activeTask.reference_script}
                    compactHeader
                  />
                ) : (
                  <p className="text-xs italic text-amber-800">
                    Script mẫu sẽ tự mở khóa ngay sau khi em nộp Lần 1.
                  </p>
                )}
              </div>
            ) : null}
          </div>

          {/* Right: Practice Timer (Part 2 / Fluency 4-3-2) + Submission Box */}
          <div className="lg:col-span-6 space-y-4">
            {/* IELTS Part 2 Two-Phase Timer */}
            {activeTask.task_mode === 'ielts_part2' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-indigo-600" />
                    <span>
                      Đồng hồ IELTS Part 2 ({activeTask.prep_seconds}s chuẩn bị →{' '}
                      {activeTask.speaking_seconds}s nói)
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                      p2Phase === 'prep'
                        ? 'bg-amber-100 text-amber-900'
                        : p2Phase === 'speak'
                          ? 'bg-rose-100 text-rose-800'
                          : p2Phase === 'done'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-700'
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

                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-900 text-white">
                  <div className="text-2xl font-mono font-extrabold tabular-nums">
                    {formatSecondsToMmSs(p2SecondsLeft)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (p2Phase === 'idle' || p2Phase === 'done') {
                          setP2Phase('prep');
                          setP2SecondsLeft(activeTask.prep_seconds || 60);
                          setP2Running(true);
                        } else {
                          setP2Running((r) => !r);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500 text-white text-xs font-bold hover:bg-indigo-400"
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
                        onClick={() => {
                          setP2Phase('speak');
                          setP2SecondsLeft(activeTask.speaking_seconds || 120);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold"
                      >
                        Nói luôn
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setP2Running(false);
                        setP2Phase('idle');
                        setP2SecondsLeft(activeTask.prep_seconds || 60);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                      title="Đặt lại đồng hồ"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Giấy nháp từ khóa 1 phút (Scratchpad)
                  </label>
                  <textarea
                    rows={3}
                    value={scratchpad}
                    onChange={(e) => setScratchpad(e.target.value)}
                    placeholder="Gạch nhanh 3-4 từ khóa trước khi bắt đầu nói..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
            ) : null}

            {/* Fluency 4/3/2 Chained Timer */}
            {activeTask.task_mode === 'fluency_432' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Luyện phản xạ nói nhanh 3 vòng liên hoàn: 4 phút → 3 phút → 2 phút</span>
                </div>
                <div className="flex gap-2">
                  {FLUENCY_432_ROUNDS.map((sec, idx) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setF432Running(false);
                        setF432RoundIdx(idx);
                        setF432SecondsLeft(sec);
                      }}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-bold border ${
                        f432RoundIdx === idx
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      Vòng {idx + 1} · {sec / 60} phút
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900 text-white">
                  <div className="text-2xl font-mono font-extrabold tabular-nums">
                    {formatSecondsToMmSs(f432SecondsLeft)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setF432Running((r) => !r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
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
                      onClick={() => {
                        setF432Running(false);
                        setF432SecondsLeft(FLUENCY_432_ROUNDS[f432RoundIdx]);
                      }}
                      className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Submission Form */}
            <form
              onSubmit={handleSubmitLink}
              className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-sm space-y-3 ${
                redoNeeded ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {attempts.length === 0
                    ? 'Nộp Link Ghi Âm / Kết Quả Shadowing (Lần 1)'
                    : redoNeeded
                      ? `Nộp Bản Thu Âm Lại (Lần ${attempts.length + 1})`
                      : `Nộp Bổ Sung Lần ${attempts.length + 1}`}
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
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Hãy bấm nghe từng mốc thời gian giáo viên đánh dấu bên dưới, sửa phát âm rồi dán link bản thu mới tại đây.
                  </span>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Link Vocaroo / Google Drive / Web Shadowing *
                </label>
                <input
                  type="url"
                  required
                  value={recordingUrl}
                  onChange={(e) => setRecordingUrl(e.target.value)}
                  placeholder="https://voca.ro/... hoặc https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
                {recordingUrl.trim() && !isBlockedSpeakingUrl(recordingUrl) ? (
                  <div className="text-[11px] text-indigo-700 mt-1 font-semibold">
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
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    % Khớp web ngoài (nếu có)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={externalScore}
                    onChange={(e) => setExternalScore(e.target.value)}
                    placeholder="VD: 86"
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Link ảnh kết quả (tùy chọn)
                  </label>
                  <input
                    type="url"
                    value={screenshotUrl}
                    onChange={(e) => setScreenshotUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Ghi chú tự đánh giá của em (tùy chọn)
                </label>
                <input
                  type="text"
                  value={studentNote}
                  onChange={(e) => setStudentNote(e.target.value)}
                  placeholder="VD: Em còn hơi vấp chỗ nói về quá khứ ở đoạn cuối..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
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
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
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
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Lần {att.attempt_number}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {currentAttempt ? (
              <TimestampedAudioReviewer
                recordingUrl={currentAttempt.recording_url}
                sourceType={currentAttempt.source_type}
                externalScorePct={currentAttempt.external_score_pct}
                resultScreenshotUrl={currentAttempt.result_screenshot_url}
                attemptNumber={currentAttempt.attempt_number}
                timestampNotes={sub.timestamp_notes ?? []}
                viewerRole="student"
              />
            ) : null}

            {/* Rubric Scores Display */}
            {(typeof sub.rubric_scores?.overall_band === 'number' ||
              typeof sub.rubric_scores?.clarity === 'number' ||
              sub.teacher_overall_feedback ||
              sub.model_answer_upgrade) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                  <div className="text-xs font-bold text-emerald-900">
                    Đánh giá tổng quan & Điểm từ Giáo viên
                  </div>
                  {typeof sub.rubric_scores?.overall_band === 'number' ? (
                    <div className="text-sm font-extrabold text-indigo-800">
                      IELTS Overall Band: {sub.rubric_scores.overall_band.toFixed(1)}
                      <span className="block text-[11px] font-semibold text-slate-600 mt-0.5">
                        Fluency {sub.rubric_scores.fluency_coherence ?? '-'} · Lexical{' '}
                        {sub.rubric_scores.lexical_resource ?? '-'} · Grammar{' '}
                        {sub.rubric_scores.grammar_accuracy ?? '-'} · Pronun{' '}
                        {sub.rubric_scores.pronunciation ?? '-'}
                      </span>
                    </div>
                  ) : null}
                  {sub.teacher_overall_feedback ? (
                    <p className="text-xs text-slate-800 whitespace-pre-wrap">
                      {sub.teacher_overall_feedback}
                    </p>
                  ) : null}
                </div>

                {sub.model_answer_upgrade ? (
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                    <div className="text-xs font-bold text-indigo-900">
                      Gợi ý câu trả lời tự nhiên (Model Answer Upgrade)
                    </div>
                    <p className="text-xs text-slate-800 whitespace-pre-wrap">
                      {sub.model_answer_upgrade}
                    </p>
                  </div>
                ) : null}
                <div className="md:col-span-2">
                  <FeedbackReadTracker
                    studentId={student.id}
                    moduleType="speaking"
                    sourceId={sub.id}
                    isPreviewMode={isPreviewMode}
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
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center">
            <Mic className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Trung tâm Luyện Nói & Shadowing (Speaking Hub)
            </h2>
            <p className="text-xs text-slate-500">
              Luyện IELTS Part 1–3 (đồng hồ 1p + 2p), phản xạ 4/3/2, nghe audio mẫu và bấm trực tiếp mốc giây giáo viên sửa lỗi.
            </p>
          </div>
        </div>
        {isPreviewMode ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
            <Eye className="w-3.5 h-3.5" /> Chế độ Xem thử (Không lưu CSDL)
          </span>
        ) : null}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          Đang tải danh sách bài Speaking...
        </div>
      ) : !hub || hub.tasks.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Mic className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            Chưa có bài Speaking / Shadowing nào được giao
          </div>
          <p className="text-xs text-slate-500">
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
                    ? 'border-amber-300 ring-1 ring-amber-200'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      {SPEAKING_TASK_MODE_LABELS[task.task_mode]}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900">
                    {task.title}
                  </h3>
                  {task.prompts?.topic ? (
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {task.prompts.topic}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {task.prep_seconds}s chuẩn bị ·{' '}
                      {task.speaking_seconds}s nói
                    </span>
                    {sub ? (
                      <span>· {sub.timestamp_notes.length} mốc nhận xét</span>
                    ) : null}
                  </div>

                  {typeof band === 'number' ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Band đánh giá: {band.toFixed(1)}</span>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openTaskWorkspace(task)}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold ${
                      redoNeeded
                        ? 'bg-amber-600 text-white hover:bg-amber-700'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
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
