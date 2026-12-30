import { ExerciseInstruction } from '../shared/ExerciseInstruction';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import {
  SPEAKING_MIC_LEVEL_LABELS,
  audioExtensionForMime,
  classifyMicInputLevel,
  computeWaveformBars,
  formatRecordingClock,
  pickSupportedAudioMimeType,
  type MicInputLevel,
} from '../../utils/speakingWaveform';
import { ConfirmModal } from '../ui/ConfirmModal';
import { shouldReduceMotion } from '../../utils/studentDisplayPrefs';

type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'paused' | 'stopped' | 'error';

const BAR_COUNT = 28;
const IDLE_BARS = Array.from({ length: BAR_COUNT }, () => 0.06);

function slugifyTitle(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'speaking-practice';
}

function mapMicErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: string }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Trình duyệt chưa được cấp quyền Micro. Em hãy bật quyền Micro trong thanh địa chỉ rồi thử lại nhé.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Không tìm thấy Micro trên thiết bị này. Em có thể cắm tai nghe có mic hoặc luyện bằng ứng dụng ghi âm ngoài.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Micro đang được dùng bởi ứng dụng khác. Hãy đóng ứng dụng đó rồi thử thu lại nhé.';
    }
  }
  return 'Trình duyệt không hỗ trợ thu âm trực tiếp. Em vẫn có thể ghi âm ngoài và nộp link bên dưới.';
}

interface SpeakingLiveRecorderProps {
  taskTitle: string;
  onFirstInteraction?: () => void;
}

export const SpeakingLiveRecorder: React.FC<SpeakingLiveRecorderProps> = ({
  taskTitle,
  onFirstInteraction,
}) => {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bars, setBars] = useState<number[]>(IDLE_BARS);
  const [inputLevel, setInputLevel] = useState<MicInputLevel>('silent');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioMime, setAudioMime] = useState<string>('audio/webm');

  const [confirmation, setConfirmation] = useState<'replace' | 'delete' | null>(null);
  const stopRequested = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const sampleIntervalRef = useRef<number | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const clearTimersAndMeter = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sampleIntervalRef.current !== null) {
      window.clearInterval(sampleIntervalRef.current);
      sampleIntervalRef.current = null;
    }
  }, []);

  const releaseMediaResources = useCallback(() => {
    clearTimersAndMeter();
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }
    recorderRef.current = null;
  }, [clearTimersAndMeter]);

  const revokePlaybackUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseMediaResources();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, [releaseMediaResources]);

  const startMeterLoop = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.fftSize);
    const sampleOnce = () => {
      if (!analyserRef.current || !mountedRef.current) return;
      analyserRef.current.getByteTimeDomainData(data);
      const nextBars = computeWaveformBars(data, BAR_COUNT);
      setBars(nextBars);
      setInputLevel(classifyMicInputLevel(nextBars));
    };

    if (shouldReduceMotion()) {
      sampleOnce();
      sampleIntervalRef.current = window.setInterval(sampleOnce, 350);
    } else {
      let lastTs = 0;
      const tick = (ts: number) => {
        if (!analyserRef.current || !mountedRef.current) return;
        if (ts - lastTs >= 60) {
          lastTs = ts;
          sampleOnce();
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    }
  }, []);

  const startDurationTimer = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
  }, []);

  const handleStart = async () => {
    onFirstInteraction?.();
    setErrorMsg(null);
    const previousDuration = elapsedSec;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setStatus('error');
      setErrorMsg(
        'Trình duyệt không hỗ trợ thu âm trực tiếp. Em vẫn có thể ghi âm ngoài và nộp link bên dưới.'
      );
      return;
    }

    setStatus('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      chunksRef.current = [];
      setElapsedSec(0);
      setBars(IDLE_BARS);
      setInputLevel('silent');

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        const ctx = new AudioCtxCtor();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyserRef.current = analyser;
      }

      const preferredMime = pickSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      stopRequested.current = false;
      recorder.onerror = () => {
        if (recorderRef.current !== recorder) return;
        releaseMediaResources();
        setElapsedSec(previousDuration);
        setBars(IDLE_BARS);
        setInputLevel('silent');
        setStatus('error');
        setErrorMsg('Không thể ghi âm. Em hãy kiểm tra micro rồi thử lại.');
      };

      recorder.ondataavailable = (ev) => {
        if (recorderRef.current === recorder && ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (recorderRef.current !== recorder) return;
        const resolvedMime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        chunksRef.current = [];
        releaseMediaResources();
        if (!mountedRef.current) return;
        setBars(IDLE_BARS);
        setInputLevel('silent');
        // A disconnected microphone can also fire stop with a partial recording.
        if (!stopRequested.current || !blob.size) {
          setElapsedSec(previousDuration);
          setStatus('error');
          setErrorMsg('Bản thu bị gián đoạn hoặc chưa có âm thanh. Em hãy thử lại.');
          return;
        }
        const nextUrl = URL.createObjectURL(blob);
        revokePlaybackUrl();
        audioUrlRef.current = nextUrl;
        setAudioMime(resolvedMime);
        setAudioUrl(nextUrl);
        setStatus('stopped');
      };

      recorder.start(250);
      setStatus('recording');
      startDurationTimer();
      startMeterLoop();
    } catch (err) {
      releaseMediaResources();
      if (!mountedRef.current) return;
      setStatus('error');
      setElapsedSec(previousDuration);
      setErrorMsg(mapMicErrorMessage(err));
    }
  };

  const handlePauseToggle = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (status === 'recording' && recorder.state === 'recording') {
      recorder.pause();
      clearTimersAndMeter();
      setBars(IDLE_BARS);
      setInputLevel('silent');
      setStatus('paused');
    } else if (status === 'paused' && recorder.state === 'paused') {
      recorder.resume();
      setStatus('recording');
      startDurationTimer();
      startMeterLoop();
    }
  };

  const handleStop = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      clearTimersAndMeter();
      stopRequested.current = true;
      recorder.stop();
    }
  };

  const handleReset = () => {
    releaseMediaResources();
    revokePlaybackUrl();
    setElapsedSec(0);
    setBars(IDLE_BARS);
    setInputLevel('silent');
    setErrorMsg(null);
    setStatus('idle');
  };

  const meterPercent = Math.round(
    Math.max(0, Math.min(100, (bars.reduce((a, b) => a + b, 0) / bars.length) * 100))
  );
  const ext = audioExtensionForMime(audioMime);
  const downloadFilename = `${slugifyTitle(taskTitle)}.${ext}`;
  const isActive = status === 'recording' || status === 'paused';

  const showPlayback = audioUrl && !isActive && status !== 'requesting';

  return (
    <section
      data-testid="speaking-live-recorder"
      aria-label="Phòng thu luyện tập tại chỗ"
      className="exercise-section rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]">
            <Mic className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">
              Thu âm luyện tập
            </h3>
            <p className="text-xs text-[var(--fc-ui-muted)]">
              <ExerciseInstruction en="This recording is temporary. Download it to keep a copy, then paste a link to your recording below to submit it."
                vi="Bản thu chỉ lưu tạm. Hãy tải xuống để giữ lại, rồi dán liên kết bản thu vào ô bên dưới để nộp." />
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-[var(--fc-explore-canvas)] p-4 text-[var(--fc-explore-text)]">
        <div
          data-testid="speaking-recorder-clock"
          className="text-center font-[family-name:var(--fc-font-display)] text-4xl font-semibold tabular-nums"
        >
          {formatRecordingClock(elapsedSec)}
        </div>
        <div
          role="meter"
          aria-label="Mức âm lượng micro"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={meterPercent}
          aria-valuetext={`${SPEAKING_MIC_LEVEL_LABELS[inputLevel]} (${meterPercent}%)`}
          className="mt-2 space-y-2"
        >
          <div className="flex h-12 items-center justify-between gap-[3px]" aria-hidden="true">
            {bars.map((val, idx) => (
              <span
                key={idx}
                style={{ height: `${Math.round(val * 100)}%` }}
                className={`flex-1 rounded-full motion-safe:transition-[height] motion-safe:duration-75 ${
                  status === 'recording'
                    ? inputLevel === 'loud'
                      ? 'bg-[var(--fc-study-error)]'
                      : inputLevel === 'good'
                        ? 'bg-[var(--fc-explore-gold)]'
                        : 'bg-[var(--fc-study-control)]/60'
                    : 'bg-[var(--fc-explore-divider)]'
                }`}
              />
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 text-[13px] font-medium">
            <span>
              {status === 'recording'
                ? `Trạng thái: Đang thu · ${SPEAKING_MIC_LEVEL_LABELS[inputLevel]}`
                : status === 'paused'
                  ? 'Trạng thái: Đang tạm dừng'
                  : status === 'requesting'
                    ? 'Đang xin quyền truy cập Micro…'
                    : status === 'stopped'
                      ? 'Đã thu xong · Em có thể nghe lại hoặc tải xuống'
                      : status === 'error'
                        ? audioUrl ? 'Bản thu trước vẫn được giữ lại' : 'Chưa lưu được bản thu'
                        : 'Chưa thu · Bấm “Bắt đầu thu luyện tập” để bật Micro'}
            </span>
            <span className="tabular-nums text-[var(--fc-explore-muted)]">
              {status === 'recording' ? `${meterPercent}%` : '—'}
            </span>
          </div>
        </div>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[var(--fc-study-error)]/30 bg-[var(--fc-study-error-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--fc-study-error)]"
        >
          <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {/* Recorder Action Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {!isActive ? (
          <button
            type="button"
            disabled={status === 'requesting'}
            onClick={() => audioUrl ? setConfirmation('replace') : void handleStart()}
            className="fc-press-btn inline-flex min-h-14 min-w-14 justify-center items-center gap-2 rounded-xl bg-[var(--fc-study-primary)] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[var(--fc-study-hover)] disabled:opacity-55"
          >
            <Mic className="size-4" aria-hidden="true" />
            <span>
              {status === 'requesting'
                ? 'Đang mở Micro...'
                : audioUrl
                  ? 'Thu lại bản mới'
                  : status === 'error' ? 'Thử thu lại' : 'Bắt đầu thu luyện tập'}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handlePauseToggle}
              className="fc-press-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
            >
              {status === 'recording' ? (
                <>
                  <Pause className="size-4" aria-hidden="true" />
                  <span>Tạm dừng</span>
                </>
              ) : (
                <>
                  <Play className="size-4" aria-hidden="true" />
                  <span>Tiếp tục thu</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="fc-press-btn inline-flex min-h-14 min-w-14 justify-center items-center gap-1.5 rounded-xl bg-[var(--fc-study-error)] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:opacity-90"
            >
              <Square className="size-3.5 fill-current" aria-hidden="true" />
              <span>Dừng thu</span>
            </button>
          </>
        )}

        {showPlayback ? (
          <button
            type="button"
            onClick={() => setConfirmation('delete')}
            className="fc-press-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3.5 py-2 text-xs font-semibold text-[var(--fc-ui-muted)] hover:text-[var(--fc-ui-text)]"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Xóa bản nháp</span>
          </button>
        ) : null}
      </div>

      {/* Local Playback & Download */}
      {audioUrl && showPlayback ? (
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3 space-y-2.5">
          <audio controls src={audioUrl} className="w-full" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[var(--fc-ui-muted)]">
              Thời lượng: <strong className="tabular-nums text-[var(--fc-ui-text)]">{formatRecordingClock(elapsedSec)}</strong>
            </span>
            <a
              href={audioUrl}
              download={downloadFilename}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3 py-1.5 text-xs font-bold text-[var(--fc-study-primary)] hover:border-[var(--fc-study-primary)]"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>Tải file thu âm (.{ext})</span>
            </a>
          </div>
        </div>
      ) : null}
      <ConfirmModal
        open={confirmation !== null}
        title={confirmation === 'delete' ? 'Xóa bản thu này?' : 'Thu lại bản mới?'}
        message={confirmation === 'delete'
          ? 'Em sẽ không thể nghe lại bản thu này sau khi xóa. Hãy tải xuống nếu muốn giữ lại.'
          : 'Bản mới sẽ thay thế bản hiện tại khi em dừng thu thành công. Em có thể tải bản hiện tại xuống trước.'}
        confirmLabel={confirmation === 'delete' ? 'Xóa bản thu' : 'Bắt đầu thu lại'}
        cancelLabel="Giữ bản thu"
        variant={confirmation === 'delete' ? 'danger' : 'primary'}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          setConfirmation(null);
          if (confirmation === 'delete') handleReset();
          else void handleStart();
        }}
      />
    </section>
  );
};
