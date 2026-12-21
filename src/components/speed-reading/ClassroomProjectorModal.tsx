import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Maximize2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import {
  SpeedReadingTaskRecord,
  SpeedReadingUnitMode,
} from '../../types';
import {
  computeChunkDurationMs,
  segmentIntoLines,
  segmentIntoSemanticChunks,
  splitIntoSentences,
} from '../../utils/speedReadingEngine';

interface ClassroomProjectorModalProps {
  open: boolean;
  task: SpeedReadingTaskRecord | null;
  onClose: () => void;
}

type ProjectorTab = 'pacer' | 'quiz' | 'scan';
type FontScale = 'lg' | 'xl' | '2xl' | '3xl';

const FONT_SCALE_CLASS: Record<FontScale, string> = {
  lg: 'text-xl leading-relaxed',
  xl: 'text-2xl leading-relaxed',
  '2xl': 'text-3xl leading-relaxed',
  '3xl': 'text-4xl leading-snug',
};

export const ClassroomProjectorModal: React.FC<ClassroomProjectorModalProps> = ({
  open,
  task,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ProjectorTab>('pacer');
  const [darkTheme, setDarkTheme] = useState(true);
  const [fontScale, setFontScale] = useState<FontScale>('2xl');

  // Pacer state
  const [unitMode, setUnitMode] = useState<SpeedReadingUnitMode>('chunk');
  const [wpm, setWpm] = useState(160);
  const [playing, setPlaying] = useState(false);
  const [chunkIndex, setChunkIndex] = useState(0);

  // Quiz answer reveals
  const [revealedQuizIds, setRevealedQuizIds] = useState<Record<string, boolean>>({});

  // Scan state
  const [scanIdx, setScanIdx] = useState(0);
  const [scanRunning, setScanRunning] = useState(false);
  const [scanRemainingSec, setScanRemainingSec] = useState(20);
  const [scanRevealed, setScanRevealed] = useState(false);

  // Reset when task changes
  useEffect(() => {
    if (!open || !task) return;
    setActiveTab('pacer');
    setUnitMode(task.pacer_config?.unit_mode ?? 'chunk');
    setWpm(task.pacer_config?.initial_wpm ?? 160);
    setPlaying(false);
    setChunkIndex(0);
    setRevealedQuizIds({});
    setScanIdx(0);
    setScanRunning(false);
    setScanRemainingSec(task.scan_items[0]?.time_limit_seconds ?? 20);
    setScanRevealed(false);
  }, [open, task]);

  const chunks = useMemo(() => {
    if (!task) return [];
    return unitMode === 'line'
      ? segmentIntoLines(task.passage_text, 10)
      : segmentIntoSemanticChunks(task.passage_text, task.custom_chunks);
  }, [task, unitMode]);

  const sentences = useMemo(
    () => (task ? splitIntoSentences(task.passage_text) : []),
    [task]
  );

  // Advance Guided Pacer timer
  useEffect(() => {
    if (!open || activeTab !== 'pacer' || !playing || chunks.length === 0) return;
    const current = chunks[chunkIndex];
    if (!current) {
      setPlaying(false);
      return;
    }
    const ms = computeChunkDurationMs(current.wordCount, wpm, current.endsSentence);
    const timer = window.setTimeout(() => {
      if (chunkIndex + 1 < chunks.length) {
        setChunkIndex((prev) => prev + 1);
      } else {
        setPlaying(false);
      }
    }, ms);
    return () => window.clearTimeout(timer);
  }, [open, activeTab, playing, chunkIndex, chunks, wpm]);

  // Scan countdown timer
  useEffect(() => {
    if (!open || activeTab !== 'scan' || !scanRunning) return;
    if (scanRemainingSec <= 0) {
      setScanRunning(false);
      setScanRevealed(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setScanRemainingSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [open, activeTab, scanRunning, scanRemainingSec]);

  // Keyboard shortcuts for classroom projector control
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (activeTab === 'pacer') {
        if (e.code === 'Space') {
          e.preventDefault();
          setPlaying((p) => {
            if (!p && chunkIndex >= chunks.length - 1) setChunkIndex(0);
            return !p;
          });
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setWpm((prev) => Math.min(450, prev + 20));
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setWpm((prev) => Math.max(80, prev - 20));
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          setChunkIndex(0);
          setPlaying(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, activeTab, chunks.length, chunkIndex, onClose]);

  if (!open || !task) return null;

  const paragraphChunksMap = new Map<number, typeof chunks>();
  for (const c of chunks) {
    const arr = paragraphChunksMap.get(c.paragraphIndex) ?? [];
    arr.push(c);
    paragraphChunksMap.set(c.paragraphIndex, arr);
  }

  const currentScan = task.scan_items[scanIdx] ?? null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden ${
        darkTheme ? 'bg-fc-rail text-fc-on-primary' : 'bg-white text-fc-text'
      }`}
    >
      {/* Top Projector Control Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-b ${
          darkTheme ? 'border-fc-rail bg-fc-rail' : 'border-fc-divider bg-fc-workspace'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-fc-primary text-white text-xs font-bold">
            <Maximize2 className="w-3.5 h-3.5" />
            Trình chiếu trên lớp
          </span>
          <h2 className="text-base sm:text-lg font-extrabold truncate">
            {task.title}
          </h2>
          <span
            className={`px-2 py-0.5 rounded text-xs font-semibold ${
              darkTheme ? 'bg-fc-rail text-fc-selected-border' : 'bg-fc-divider text-fc-text'
            }`}
          >
            {task.word_count} từ · {task.cefr_level}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Tab switcher */}
          <div
            className={`inline-flex p-1 rounded-xl border ${
              darkTheme ? 'bg-fc-rail border-fc-muted' : 'bg-white border-fc-divider'
            }`}
          >
            {(
              [
                ['pacer', 'Nhịp mắt Pacer'],
                ['quiz', `Câu hỏi ý chính (${task.comprehension_questions.length})`],
                ['scan', `Skim & Scan (${task.scan_items.length})`],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setActiveTab(id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === id
                    ? 'bg-fc-primary text-white'
                    : darkTheme
                    ? 'text-fc-selected-border hover:text-white'
                    : 'text-fc-muted hover:text-fc-text'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Font scale */}
          <div className="inline-flex items-center gap-1">
            {(['lg', 'xl', '2xl', '3xl'] as FontScale[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setFontScale(sz)}
                className={`px-2 py-1 rounded text-xs font-bold border ${
                  fontScale === sz
                    ? 'bg-fc-primary text-white border-fc-primary'
                    : darkTheme
                    ? 'border-fc-muted text-fc-selected-border hover:bg-fc-rail'
                    : 'border-fc-divider text-fc-text hover:bg-fc-workspace'
                }`}
              >
                {sz.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Light / Dark projector toggle */}
          <button
            type="button"
            onClick={() => setDarkTheme((d) => !d)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              darkTheme
                ? 'border-fc-muted bg-fc-rail text-[var(--fc-explore-gold)] hover:bg-fc-rail-hover'
                : 'border-fc-divider bg-white text-fc-text hover:bg-fc-workspace'
            }`}
            title="Chuyển nền Sáng / Tối dịu mắt máy chiếu"
          >
            {darkTheme ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkTheme ? 'Nền Sáng' : 'Nền Tối'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-fc-error text-white hover:bg-fc-error"
          >
            <X className="w-4 h-4" />
            <span>Thoát (Esc)</span>
          </button>
        </div>
      </div>

      {/* Main Projector Canvas */}
      <div className="flex-1 overflow-y-auto clean-scroll px-6 sm:px-12 py-8">
        <div className="max-w-5xl mx-auto">
          {activeTab === 'pacer' && (
            <div className="space-y-6">
              {/* Pacer Controls */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border ${
                  darkTheme
                    ? 'bg-fc-rail border-fc-rail'
                    : 'bg-fc-workspace border-fc-divider'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!playing && chunkIndex >= chunks.length - 1) setChunkIndex(0);
                      setPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-fc-primary hover:bg-fc-hover text-white"
                  >
                    {playing ? (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Tạm dừng (Space)</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4" />
                        <span>Chạy nhịp mắt (Space)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setChunkIndex(0);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border ${
                      darkTheme
                        ? 'border-fc-muted text-fc-disabled hover:bg-fc-rail'
                        : 'border-fc-divider bg-white text-fc-text hover:bg-fc-workspace'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Từ đầu (R)</span>
                  </button>

                  <div className="inline-flex rounded-xl border border-fc-muted/30 overflow-hidden text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setChunkIndex(0);
                        setUnitMode('chunk');
                      }}
                      className={`px-3 py-2 ${
                        unitMode === 'chunk'
                          ? 'bg-fc-primary text-white'
                          : darkTheme
                          ? 'bg-fc-rail text-fc-selected-border'
                          : 'bg-white text-fc-text'
                      }`}
                    >
                      Cụm 3–5 từ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setChunkIndex(0);
                        setUnitMode('line');
                      }}
                      className={`px-3 py-2 ${
                        unitMode === 'line'
                          ? 'bg-fc-primary text-white'
                          : darkTheme
                          ? 'bg-fc-rail text-fc-selected-border'
                          : 'bg-white text-fc-text'
                      }`}
                    >
                      Theo dòng
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs opacity-75">Tốc độ (↑/↓):</span>
                  <button
                    type="button"
                    onClick={() => setWpm((v) => Math.max(80, v - 20))}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-fc-muted text-white hover:bg-fc-muted"
                  >
                    -20
                  </button>
                  <span className="px-3 py-1.5 rounded-lg bg-fc-primary/20 text-fc-selected-border font-mono text-base font-extrabold tabular-nums">
                    {wpm} WPM
                  </span>
                  <button
                    type="button"
                    onClick={() => setWpm((v) => Math.min(450, v + 20))}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-fc-muted text-white hover:bg-fc-muted"
                  >
                    +20
                  </button>
                </div>
              </div>

              {/* Passage Display */}
              <div className={`space-y-6 select-none ${FONT_SCALE_CLASS[fontScale]}`}>
                {Array.from(paragraphChunksMap.entries()).map(([pIdx, pChunks]) => (
                  <p key={pIdx} className="leading-relaxed">
                    {pChunks.map((ch) => {
                      const active = ch.index === chunkIndex;
                      return (
                        <span
                          key={ch.index}
                          onClick={() => setChunkIndex(ch.index)}
                          className={`inline transition-opacity duration-150 cursor-pointer mr-1.5 px-1 rounded ${
                            active
                              ? darkTheme
                                ? 'opacity-100 bg-fc-mark text-fc-text font-bold'
                                : 'opacity-100 bg-fc-primary text-white font-bold'
                              : 'opacity-20 hover:opacity-50'
                          }`}
                        >
                          {ch.text}
                        </span>
                      );
                    })}
                  </p>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'quiz' && (
            <div className="space-y-5">
              {task.comprehension_questions.length === 0 ? (
                <div className="p-10 text-center text-base opacity-60">
                  Bài này chưa có câu hỏi trắc nghiệm ý chính.
                </div>
              ) : (
                task.comprehension_questions.map((q, idx) => {
                  const revealed = Boolean(revealedQuizIds[q.id]);
                  return (
                    <div
                      key={q.id}
                      className={`p-6 rounded-2xl border space-y-4 ${
                        darkTheme
                          ? 'bg-fc-rail border-fc-rail'
                          : 'bg-fc-workspace border-fc-divider'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <h3 className="text-xl sm:text-2xl font-bold">
                          Câu {idx + 1}: {q.question}
                        </h3>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedQuizIds((prev) => ({
                              ...prev,
                              [q.id]: !prev[q.id],
                            }))
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-fc-primary text-white hover:bg-fc-hover shrink-0"
                        >
                          {revealed ? (
                            <>
                              <EyeOff className="w-4 h-4" />
                              <span>Ẩn đáp án</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-4 h-4" />
                              <span>Hiện đáp án</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-base sm:text-lg">
                        {(['A', 'B', 'C', 'D'] as const)
                          .filter((opt) => Boolean(q.options[opt]?.trim()))
                          .map((opt) => {
                          const isCorrect = q.correct_option === opt;
                          return (
                            <div
                              key={opt}
                              className={`p-4 rounded-xl border font-medium flex items-start gap-2.5 ${
                                revealed && isCorrect
                                  ? 'bg-fc-success text-white border-fc-success font-bold'
                                  : darkTheme
                                  ? 'bg-fc-rail border-fc-rail text-fc-disabled'
                                  : 'bg-white border-fc-divider text-fc-text'
                              }`}
                            >
                              <span className="font-extrabold">{opt}.</span>
                              <span>{q.options[opt]}</span>
                            </div>
                          );
                        })}
                      </div>

                      {revealed && q.explanation && (
                        <div className={`p-3.5 rounded-xl bg-fc-success/15 border border-fc-success/40 text-sm ${darkTheme ? 'text-[var(--fc-explore-done)]' : 'text-fc-success-ink'}`}>
                          <b>Giải thích:</b> {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'scan' && (
            <div className="space-y-6">
              {task.scan_items.length === 0 || !currentScan ? (
                <div className="p-10 text-center text-base opacity-60">
                  Bài này chưa có thử thách Skim &amp; Scan.
                </div>
              ) : (
                <>
                  <div
                    className={`p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${
                      darkTheme
                        ? 'bg-fc-rail border-fc-rail'
                        : 'bg-fc-pending-bg border-fc-pending/30'
                    }`}
                  >
                    <div className="space-y-1 flex-1 min-w-[260px]">
                      <div className={`text-xs font-bold uppercase tracking-wide ${darkTheme ? 'text-[var(--fc-explore-gold)]' : 'text-fc-pending'}`}>
                        Thử thách Skim &amp; Scan {scanIdx + 1}/{task.scan_items.length}
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold">
                        {currentScan.prompt}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-mono text-xl font-extrabold tabular-nums ${
                          scanRemainingSec <= 5
                            ? 'bg-fc-error text-white'
                            : 'bg-fc-mark text-fc-text'
                        }`}
                      >
                        <Timer className="w-5 h-5" />
                        {scanRemainingSec}s
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!scanRunning && scanRemainingSec === 0) {
                            setScanRemainingSec(currentScan.time_limit_seconds);
                          }
                          setScanRunning((r) => !r);
                        }}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-fc-primary text-white hover:bg-fc-hover"
                      >
                        {scanRunning ? 'Dừng đồng hồ' : 'Bắt đầu đếm ngược'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setScanRunning(false);
                          setScanRevealed((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-fc-success text-white hover:bg-fc-success-ink"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {scanRevealed ? 'Ẩn câu đáp án' : 'Chiếu câu đáp án'}
                      </button>
                      {task.scan_items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = (scanIdx + 1) % task.scan_items.length;
                            setScanIdx(next);
                            setScanRunning(false);
                            setScanRevealed(false);
                            setScanRemainingSec(task.scan_items[next].time_limit_seconds);
                          }}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-fc-muted text-white hover:bg-fc-muted"
                        >
                          Câu tiếp →
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`space-y-4 ${FONT_SCALE_CLASS[fontScale]}`}>
                    {sentences.map((s) => {
                      const isTarget = s.index === currentScan.target_sentence_index;
                      return (
                        <span
                          key={s.index}
                          className={`inline mr-2 px-1.5 py-0.5 rounded transition-colors ${
                            scanRevealed && isTarget
                              ? 'bg-fc-success text-fc-on-primary font-extrabold'
                              : ''
                          }`}
                        >
                          <sup className="text-xs opacity-50 mr-1 font-mono">
                            [{s.index + 1}]
                          </sup>
                          {s.text}
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        className={`px-6 py-2 text-[11px] flex flex-wrap items-center justify-between border-t ${
          darkTheme
            ? 'border-fc-rail bg-fc-rail text-[var(--fc-explore-muted)]'
            : 'border-fc-divider bg-fc-workspace text-fc-muted'
        }`}
      >
        <span>
          Phím tắt: <b>Space</b> (Chạy/Dừng) · <b>↑ / ↓</b> (±20 WPM) · <b>R</b> (Từ đầu) · <b>Esc</b> (Thoát)
        </span>
        <span>Chế độ Trình chiếu trên lớp — không ghi dữ liệu rác vào học sinh</span>
      </div>
    </div>
  );
};
