import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookMarked,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  SPEAKING_NOTE_CATEGORY_META,
  SPEAKING_SOURCE_TYPE_LABELS,
  SpeakingNoteCategory,
  SpeakingSourceType,
  SpeakingTimestampNote,
} from '../../types';
import {
  formatSecondsToMmSs,
  parseMmSsToSeconds,
  resolveSpeakingMedia,
} from '../../utils/speakingMediaResolver';
import { usePlayableAudioSrc } from '../../hooks/usePlayableAudioSrc';

interface TimestampedAudioReviewerProps {
  recordingUrl: string;
  sourceType?: SpeakingSourceType;
  externalScorePct?: number | null;
  resultScreenshotUrl?: string | null;
  attemptNumber: number;
  timestampNotes: SpeakingTimestampNote[];
  viewerRole: 'teacher' | 'student';
  onChangeNotes?: (nextNotes: SpeakingTimestampNote[]) => void;
  onPushNoteToVocab?: (note: SpeakingTimestampNote) => Promise<void> | void;
  pushingNoteId?: string | null;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;

export const TimestampedAudioReviewer: React.FC<TimestampedAudioReviewerProps> = ({
  recordingUrl,
  sourceType,
  externalScorePct,
  resultScreenshotUrl,
  attemptNumber,
  timestampNotes,
  viewerRole,
  onChangeNotes,
  onPushNoteToVocab,
  pushingNoteId,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [currentSec, setCurrentSec] = useState<number>(0);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Teacher composer state
  const [autoPauseOnType, setAutoPauseOnType] = useState(true);
  const [manualMmSs, setManualMmSs] = useState('00:00');
  const [noteCategory, setNoteCategory] =
    useState<SpeakingNoteCategory>('pronunciation');
  const [errorWord, setErrorWord] = useState('');
  const [phoneticFix, setPhoneticFix] = useState('');
  const [commentText, setCommentText] = useState('');
  const composerMemory=useRef(new Map<string,{stamp:string,category:SpeakingNoteCategory,word:string,fix:string,comment:string}>());
  const composerKey=`${attemptNumber}:${recordingUrl}`;
  const hydratedComposer=useRef<string|null>(null);
  useEffect(()=>{if(hydratedComposer.current===composerKey)composerMemory.current.set(composerKey,{stamp:manualMmSs,category:noteCategory,word:errorWord,fix:phoneticFix,comment:commentText});},[composerKey,manualMmSs,noteCategory,errorWord,phoneticFix,commentText]);
  useEffect(()=>{hydratedComposer.current=composerKey;const cached=composerMemory.current.get(composerKey);audioRef.current?.pause();setCurrentSec(0);setDurationSec(0);setIsPlaying(false);setManualMmSs(cached?.stamp??'00:00');setNoteCategory(cached?.category??'pronunciation');setErrorWord(cached?.word??'');setPhoneticFix(cached?.fix??'');setCommentText(cached?.comment??'');},[composerKey]);

  const media = useMemo(
    () => resolveSpeakingMedia(recordingUrl),
    [recordingUrl]
  );
  const {
    activeSrc: activeNativeAudioSrc,
    advanceOnError: advanceNativeAudio,
  } = usePlayableAudioSrc(
    media.playableKind === 'native_audio' ? media.directUrl : ''
  );

  const effectiveSource = sourceType ?? media.sourceType;

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, recordingUrl]);

  const captureTimestampNow = () => {
    const sec = Math.max(0, Math.floor(audioRef.current?.currentTime ?? currentSec));
    setManualMmSs(formatSecondsToMmSs(sec));
    if (autoPauseOnType && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  };

  useEffect(() => {
    if (viewerRole !== 'teacher') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        captureTimestampNow();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerRole, autoPauseOnType, currentSec]);

  const seekAudioTo = (targetSecond: number) => {
    if (!audioRef.current || !media.supportsTimestampSync) return;
    if (!Number.isFinite(targetSecond)) return;
    const duration=audioRef.current.duration;
    const clamped = Math.max(0,Number.isFinite(duration)&&duration>0?Math.min(targetSecond,duration):targetSecond);
    audioRef.current.currentTime = clamped;
    setCurrentSec(clamped);
    void audioRef.current.play().catch(() => undefined);
  };

  const handleJumpToNote = (note: SpeakingTimestampNote) => {
    if (!media.supportsTimestampSync || note.attempt_number!==attemptNumber) return;
    // Lùi 2 giây để học sinh nghe rõ ngữ cảnh trước lỗi
    seekAudioTo(Math.max(0, note.second_mark - 2));
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangeNotes) return;
    const parsedSec = parseMmSsToSeconds(manualMmSs);
    const rawSec = parsedSec ?? Math.max(0, Math.floor(currentSec));
    const sec=media.supportsTimestampSync && durationSec>0?Math.min(rawSec,Math.floor(durationSec)):rawSec;
    if (!commentText.trim() && !errorWord.trim()) return;

    const newNote: SpeakingTimestampNote = {
      id: `spk-note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      attempt_number: attemptNumber,
      second_mark: sec,
      formatted_time: formatSecondsToMmSs(sec),
      category: noteCategory,
      error_word_or_phrase: errorWord.trim() || null,
      phonetic_or_fix: phoneticFix.trim() || null,
      comment: commentText.trim() || `${errorWord.trim()} → ${phoneticFix.trim()}`,
      pushed_to_vocab: false,
    };

    const next = [...timestampNotes, newNote].sort(
      (a, b) => a.second_mark - b.second_mark
    );
    onChangeNotes(next);
    setErrorWord('');
    setPhoneticFix('');
    setCommentText('');
  };

  const sortedNotes = useMemo(
    () => timestampNotes.filter(note=>note.attempt_number===attemptNumber).toSorted((a, b) => a.second_mark - b.second_mark),
    [timestampNotes,attemptNumber]
  );

  return (
    <div className="space-y-4">
      {/* Media Player Box */}
      <div className="border border-fc-divider rounded-2xl bg-fc-workspace p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-fc-selected text-fc-pressed">
              Lượt nộp #{attemptNumber}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-fc-divider text-fc-text">
              {SPEAKING_SOURCE_TYPE_LABELS[effectiveSource]}
            </span>
            {typeof externalScorePct === 'number' ? (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-fc-success-bg text-fc-success-ink tabular-nums">
                Web chấm: {externalScorePct}%
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {resultScreenshotUrl ? (
              <a
                href={resultScreenshotUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-divider text-[11px] font-semibold text-fc-text hover:bg-fc-workspace"
              >
                <ImageIcon className="w-3.5 h-3.5 text-fc-primary" />
                <span>Xem ảnh kết quả</span>
              </a>
            ) : null}
            <a
              href={media.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-fc-divider text-[11px] font-semibold text-fc-hover hover:bg-fc-selected"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Mở tab gốc</span>
            </a>
          </div>
        </div>

        {media.playableKind === 'native_audio' ? (
          <div className="space-y-2.5">
            {/* CRITICAL: TUYỆT ĐỐI KHÔNG gắn crossOrigin="anonymous" lên thẻ <audio> để Safari/Chrome/iOS theo 302 GitHub Releases */}
            <audio
              key={`${composerKey}:${activeNativeAudioSrc}`}
              ref={audioRef}
              controls
              preload="metadata"
              src={activeNativeAudioSrc || undefined}
              onError={() => {
                advanceNativeAudio();
              }}
              onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) =>
                setDurationSec(e.currentTarget.duration || 0)
              }
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              className="w-full"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!audioRef.current) return;
                    if (audioRef.current.paused) {
                      void audioRef.current.play().catch(() => undefined);
                    } else {
                      audioRef.current.pause();
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-primary text-white font-bold hover:bg-fc-hover"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Tạm dừng
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" /> Nghe
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => seekAudioTo(currentSec - 5)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-fc-divider font-semibold text-fc-text hover:bg-fc-workspace"
                >
                  <RotateCcw className="w-3 h-3" /> -5s
                </button>
                <button
                  type="button"
                  onClick={() => seekAudioTo(currentSec + 5)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-fc-divider font-semibold text-fc-text hover:bg-fc-workspace"
                >
                  <RotateCw className="w-3 h-3" /> +5s
                </button>
                <span className="ml-1 px-2 py-1 rounded bg-fc-rail text-white font-mono text-[11px] font-bold tabular-nums">
                  {formatSecondsToMmSs(currentSec)}
                  {durationSec > 0 ? ` / ${formatSecondsToMmSs(durationSec)}` : ''}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <span className="text-[11px] font-semibold text-fc-muted mr-1">
                  Tốc độ:
                </span>
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setPlaybackRate(sp)}
                    className={`px-2 py-0.5 rounded text-[11px] font-bold border ${
                      playbackRate === sp
                        ? 'bg-fc-primary text-white border-fc-primary'
                        : 'bg-white text-fc-muted border-fc-divider'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : media.playableKind === 'vocaroo_embed' && media.embedUrl ? (
          <div className="space-y-2">
            <iframe
              title="Vocaroo Audio Embed"
              src={media.embedUrl}
              className="w-full h-24 rounded-xl border border-fc-divider bg-white"
            />
            <p className="text-[11px] text-fc-muted">
              Nguồn Vocaroo: bấm nghe ở khung trên và gõ tay mốc thời gian `mm:ss` bên dưới nếu cần đánh dấu giây.
            </p>
          </div>
        ) : media.playableKind === 'gdrive_embed' && media.embedUrl ? (
          <div className="space-y-2">
            <iframe
              title="Google Drive Audio Preview"
              src={media.embedUrl}
              allow="autoplay"
              className="w-full h-36 rounded-xl border border-fc-divider bg-white"
            />
            <p className="text-[11px] text-fc-muted">
              Google Drive Preview: nếu file chưa mở quyền, học sinh cần bật "Anyone with the link" (Viewer).
            </p>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-white border border-fc-divider flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <div className="font-bold text-fc-text">
                Link kết quả từ Web luyện Shadowing ngoài
              </div>
              <div className="text-fc-muted truncate max-w-md">{media.originalUrl}</div>
            </div>
            <a
              href={media.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fc-primary text-white font-bold hover:bg-fc-hover"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Mở trang kết quả</span>
            </a>
          </div>
        )}
      </div>

      {/* Teacher Timestamp Note Composer */}
      {viewerRole === 'teacher' && onChangeNotes ? (
        <form
          onSubmit={handleAddNote}
          className="border-2 border-fc-selected-border bg-fc-selected/50 rounded-2xl p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-fc-pressed flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-fc-primary" />
              <span>Gắn nhận xét theo mốc giây (Phím tắt: Alt + T bắt mốc ngay)</span>
            </div>
            {media.supportsTimestampSync ? (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-fc-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPauseOnType}
                  onChange={(e) => setAutoPauseOnType(e.target.checked)}
                />
                <span>Tự tạm dừng audio khi gõ nhận xét</span>
              </label>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(SPEAKING_NOTE_CATEGORY_META) as SpeakingNoteCategory[]).map(
              (cat) => {
                const meta = SPEAKING_NOTE_CATEGORY_META[cat];
                const active = noteCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNoteCategory(cat)}
                    style={{
                      backgroundColor: active ? meta.colorHex : '#fff',
                      color: active ? '#fff' : meta.colorHex,
                      borderColor: meta.colorHex,
                    }}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all"
                  >
                    {meta.label}
                  </button>
                );
              }
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-3 flex items-center gap-1">
              <input
                type="text"
                value={manualMmSs}
                onChange={(e) => setManualMmSs(e.target.value)}
                placeholder="00:42"
                className="w-20 px-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-fc-divider rounded-lg text-center"
              />
              {media.supportsTimestampSync ? (
                <button
                  type="button"
                  onClick={captureTimestampNow}
                  className="px-2 py-1.5 rounded-lg bg-fc-rail text-white text-[11px] font-bold hover:bg-fc-rail whitespace-nowrap"
                >
                  Bắt mốc
                </button>
              ) : null}
            </div>

            <input
              type="text"
              value={errorWord}
              onFocus={media.supportsTimestampSync ? captureTimestampNow : undefined}
              onChange={(e) => setErrorWord(e.target.value)}
              placeholder="Từ / cụm sai (VD: schedule)"
              className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-fc-divider rounded-lg"
            />

            <input
              type="text"
              value={phoneticFix}
              onChange={(e) => setPhoneticFix(e.target.value)}
              placeholder="Cách đọc chuẩn / IPA (VD: /ˈʃedjuːl/)"
              className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-fc-divider rounded-lg"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={commentText}
              onFocus={media.supportsTimestampSync ? captureTimestampNow : undefined}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Nhận xét chi tiết tại giây này..."
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-fc-divider rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-fc-primary text-white text-xs font-bold hover:bg-fc-hover"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm mốc nhận xét</span>
            </button>
          </div>
        </form>
      ) : null}

      {/* Timeline Notes List */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-fc-text">
          Danh sách nhận xét theo mốc giây ({sortedNotes.length})
        </div>
        {sortedNotes.length === 0 ? (
          <div className="text-xs text-fc-muted bg-white border border-fc-divider rounded-xl p-4 text-center">
            Chưa có nhận xét theo mốc giây nào.
          </div>
        ) : (
          <div className="space-y-2">
            {sortedNotes.map((note) => {
              const meta = SPEAKING_NOTE_CATEGORY_META[note.category];
              return (
                <div
                  key={note.id}
                  className="bg-white border border-fc-divider rounded-xl p-3 flex flex-wrap items-start justify-between gap-2.5 shadow-sm"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleJumpToNote(note)}
                        disabled={!media.supportsTimestampSync}
                        title={
                          media.supportsTimestampSync
                            ? 'Bấm để nhảy audio tới trước lỗi 2 giây'
                            : 'Nguồn ngoài không hỗ trợ tua tự động'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-xs font-extrabold ${
                          media.supportsTimestampSync
                            ? 'bg-fc-rail text-white hover:bg-fc-primary cursor-pointer'
                            : 'bg-fc-workspace text-fc-text'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        <span>{note.formatted_time}</span>
                      </button>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>

                      {note.error_word_or_phrase ? (
                        <span className="px-2 py-0.5 rounded bg-fc-error-bg text-fc-error text-xs font-bold">
                          "{note.error_word_or_phrase}"
                        </span>
                      ) : null}

                      {note.phonetic_or_fix ? (
                        <span className="text-xs font-semibold text-fc-success-ink">
                          → {note.phonetic_or_fix}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-fc-text leading-relaxed">
                      {note.comment}
                    </p>
                  </div>

                  {viewerRole === 'teacher' ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {note.error_word_or_phrase && onPushNoteToVocab ? (
                        note.pushed_to_vocab ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-fc-success-bg text-fc-success-ink text-[11px] font-bold">
                            <BookmarkCheck className="w-3.5 h-3.5" />
                            <span>Đã đẩy SRS</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={pushingNoteId === note.id}
                            onClick={() => void onPushNoteToVocab(note)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-pending-bg border border-fc-pending/30 text-fc-pending text-[11px] font-bold hover:bg-fc-pending-bg disabled:opacity-50"
                          >
                            <BookMarked className="w-3.5 h-3.5" />
                            <span>
                              {pushingNoteId === note.id
                                ? 'Đang đẩy...'
                                : 'Đẩy vào Flashcard SRS'}
                            </span>
                          </button>
                        )
                      ) : null}

                      {onChangeNotes ? (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeNotes(
                              timestampNotes.filter((n) => n.id !== note.id)
                            )
                          }
                          className="p-1.5 rounded-lg text-fc-muted hover:text-fc-error hover:bg-fc-error-bg"
                          title="Xóa mốc nhận xét"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
