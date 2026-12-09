import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  FolderGit2,
  Loader2,
  Music,
  Play,
  Save,
  Sparkles,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import {
  assertNoBase64MediaUrl,
  fetchGitHubReleaseAudioAssets,
  type GitHubReleaseAsset,
} from '../../../services/audioUrlService';
import type { ReadingBookRecord, ReadingSectionRecord } from '../../../types/reading';
import {
  type ChapterAudioSegment,
  computeProportionalChapterSegments,
  detectAudioSilenceMidpointsBestEffort,
  formatAudioTimestamp,
  parseAudioTimestamp,
  snapSegmentsToNearestSilence,
} from '../../../utils/readingAudioSegmenter';

interface ReadingAudioManagerModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  onNotify: (kind: 'success' | 'error' | 'info', msg: string) => void;
  onSaved: () => Promise<void>;
}

type AudioManagerTab = 'book' | 'per_section';

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    let settled = false;

    const cleanup = () => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = '';
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Quá thời gian đọc metadata audio. Bạn có thể tự nhập tổng thời lượng (mm:ss).'));
    }, 10000);

    audio.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
      cleanup();
      if (dur > 0) resolve(dur);
      else reject(new Error('File audio không trả về thời lượng hợp lệ.'));
    };

    audio.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Không thể tải metadata từ URL audio này. Hãy kiểm tra link hoặc tự nhập thời lượng.'));
    };

    audio.src = url;
  });
}

export const ReadingAudioManagerModal: React.FC<ReadingAudioManagerModalProps> = ({
  open,
  onClose,
  teacherId,
  book,
  sections,
  onNotify,
  onSaved,
}) => {
  const sortedSections = useMemo(
    () => [...sections].sort((a, b) => a.sort_order - b.sort_order),
    [sections]
  );

  const [tab, setTab] = useState<AudioManagerTab>('book');
  const [bookAudioUrl, setBookAudioUrl] = useState('');
  const [totalDurationInput, setTotalDurationInput] = useState('');
  const [segments, setSegments] = useState<ChapterAudioSegment[]>([]);
  const [timeDrafts, setTimeDrafts] = useState<Record<string, { start: string; end: string }>>({});
  const [perSectionUrls, setPerSectionUrls] = useState<Record<string, string>>({});

  // GitHub Release quick picker
  const [releaseInput, setReleaseInput] = useState('');
  const [releaseAssets, setReleaseAssets] = useState<GitHubReleaseAsset[]>([]);
  const [loadingRelease, setLoadingRelease] = useState(false);

  // Split & Save states
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Preview audio
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewStopTimerRef = useRef<number | null>(null);
  const [previewSectionId, setPreviewSectionId] = useState<string | null>(null);

  const stopPreview = () => {
    if (previewStopTimerRef.current !== null) {
      window.clearTimeout(previewStopTimerRef.current);
      previewStopTimerRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPreviewSectionId(null);
  };

  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }

    setBookAudioUrl(book.audio_url ?? '');
    const urlMap: Record<string, string> = {};
    const draftMap: Record<string, { start: string; end: string }> = {};
    let maxEnd = 0;

    const initialSegs: ChapterAudioSegment[] = sortedSections.map((sec) => {
      urlMap[sec.id] = sec.audio_url ?? '';
      const hasSaved =
        typeof sec.audio_start_sec === 'number' &&
        typeof sec.audio_end_sec === 'number' &&
        sec.audio_end_sec > sec.audio_start_sec;
      const startSec = hasSaved ? Number(sec.audio_start_sec) : 0;
      const endSec = hasSaved ? Number(sec.audio_end_sec) : 0;
      if (endSec > maxEnd) maxEnd = endSec;
      draftMap[sec.id] = {
        start: hasSaved ? formatAudioTimestamp(startSec) : '00:00',
        end: hasSaved ? formatAudioTimestamp(endSec) : '00:00',
      };
      return {
        sectionId: sec.id,
        title: sec.title,
        wordCount: Math.max(0, Number(sec.word_count ?? 0) || 0),
        startSec,
        endSec,
        included:
          hasSaved ||
          sec.category === 'pre_reading' ||
          sec.category === 'chapter_check' ||
          sec.category === 'vocabulary' ||
          Boolean(sec.content_markdown?.trim()),
      };
    });

    setPerSectionUrls(urlMap);
    setSegments(initialSegs);
    setTimeDrafts(draftMap);
    setTotalDurationInput(maxEnd > 0 ? formatAudioTimestamp(maxEnd) : '');
    setAnalysisNote(null);

    const hasPerSectionOnly =
      !book.audio_url && sortedSections.some((s) => Boolean(s.audio_url?.trim()));
    setTab(hasPerSectionOnly ? 'per_section' : 'book');
  }, [open, book, sortedSections]);

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const syncDraftsFromSegments = (nextSegs: ChapterAudioSegment[]) => {
    const nextDrafts: Record<string, { start: string; end: string }> = {};
    for (const seg of nextSegs) {
      nextDrafts[seg.sectionId] = {
        start: formatAudioTimestamp(seg.startSec),
        end: formatAudioTimestamp(seg.endSec),
      };
    }
    setTimeDrafts(nextDrafts);
  };

  const handleLoadReleaseAssets = async () => {
    if (!releaseInput.trim()) {
      onNotify('info', 'Hãy dán link GitHub Release (hoặc owner/repo).');
      return;
    }
    setLoadingRelease(true);
    try {
      const summary = await fetchGitHubReleaseAudioAssets(releaseInput.trim());
      setReleaseAssets(summary.assets);
      if (summary.assets.length === 0) {
        onNotify('info', 'Release này chưa có file audio (.mp3/.m4a/.ogg/.wav).');
      } else {
        onNotify('success', `Tìm thấy ${summary.assets.length} file audio từ Release.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không đọc được GitHub Release.');
    } finally {
      setLoadingRelease(false);
    }
  };

  const handleAutoSplitChapters = async () => {
    const cleanUrl = bookAudioUrl.trim();
    if (!cleanUrl) {
      onNotify('error', 'Vui lòng dán link MP3 cả truyện trước khi tự ngắt chương.');
      return;
    }
    try {
      assertNoBase64MediaUrl(cleanUrl);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Link audio không hợp lệ.');
      return;
    }

    setAnalyzing(true);
    setAnalysisNote(null);
    try {
      let durationSec = parseAudioTimestamp(totalDurationInput) ?? 0;
      if (durationSec <= 0) {
        durationSec = await probeAudioDuration(cleanUrl);
        setTotalDurationInput(formatAudioTimestamp(durationSec));
      }

      const activeInputSections = sortedSections.filter((sec) => {
        const cur = segments.find((s) => s.sectionId === sec.id);
        return cur ? cur.included : true;
      });

      const proportional = computeProportionalChapterSegments(
        activeInputSections,
        durationSec
      );
      const propMap = new Map(proportional.map((p) => [p.sectionId, p]));

      let merged: ChapterAudioSegment[] = sortedSections.map((sec) => {
        const hit = propMap.get(sec.id);
        const cur = segments.find((s) => s.sectionId === sec.id);
        return (
          hit ?? {
            sectionId: sec.id,
            title: sec.title,
            wordCount: Math.max(0, Number(sec.word_count ?? 0) || 0),
            startSec: 0,
            endSec: 0,
            included: cur?.included ?? false,
          }
        );
      });

      // Best-effort RMS silence snapping (falls back seamlessly if host lacks CORS)
      const silenceMidpoints = await detectAudioSilenceMidpointsBestEffort(cleanUrl);
      if (silenceMidpoints.length > 0) {
        merged = snapSegmentsToNearestSilence(merged, silenceMidpoints, 12);
        setAnalysisNote(
          `Đã đọc thời lượng ${formatAudioTimestamp(durationSec)}, chia theo số từ và tự khớp ${silenceMidpoints.length} khoảng lặng trên waveform.`
        );
      } else {
        setAnalysisNote(
          `Đã đọc thời lượng ${formatAudioTimestamp(durationSec)} và chia tỷ lệ theo word_count từng chương. Hãy bấm ▶ Nghe 6s để tinh chỉnh ±5s nếu cần.`
        );
      }

      setSegments(merged);
      syncDraftsFromSegments(merged);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Không thể phân tích thời lượng file audio.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleToggleInclude = (sectionId: string, included: boolean) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.sectionId === sectionId ? { ...seg, included } : seg))
    );
  };

  const handleTimeDraftBlur = (
    sectionId: string,
    field: 'startSec' | 'endSec',
    rawValue: string
  ) => {
    const parsed = parseAudioTimestamp(rawValue);
    if (parsed === null) {
      const existing = segments.find((s) => s.sectionId === sectionId);
      setTimeDrafts((prev) => ({
        ...prev,
        [sectionId]: {
          start: formatAudioTimestamp(existing?.startSec ?? 0),
          end: formatAudioTimestamp(existing?.endSec ?? 0),
        },
      }));
      return;
    }

    setSegments((prev) =>
      prev.map((seg) => {
        if (seg.sectionId !== sectionId) return seg;
        const next = { ...seg, [field]: parsed };
        if (next.endSec < next.startSec) {
          if (field === 'startSec') next.endSec = next.startSec;
          else next.startSec = next.endSec;
        }
        setTimeDrafts((dPrev) => ({
          ...dPrev,
          [sectionId]: {
            start: formatAudioTimestamp(next.startSec),
            end: formatAudioTimestamp(next.endSec),
          },
        }));
        return next;
      })
    );
  };

  const handleNudgeTime = (
    sectionId: string,
    field: 'startSec' | 'endSec',
    deltaSec: number
  ) => {
    setSegments((prev) =>
      prev.map((seg) => {
        if (seg.sectionId !== sectionId) return seg;
        const nextVal = Math.max(0, seg[field] + deltaSec);
        const next = { ...seg, [field]: nextVal };
        if (next.endSec < next.startSec) {
          if (field === 'startSec') next.endSec = next.startSec;
          else next.startSec = next.endSec;
        }
        setTimeDrafts((dPrev) => ({
          ...dPrev,
          [sectionId]: {
            start: formatAudioTimestamp(next.startSec),
            end: formatAudioTimestamp(next.endSec),
          },
        }));
        return next;
      })
    );
  };

  const handleTogglePreview = async (seg: ChapterAudioSegment) => {
    if (previewSectionId === seg.sectionId) {
      stopPreview();
      return;
    }
    const cleanUrl = bookAudioUrl.trim();
    if (!cleanUrl) {
      onNotify('info', 'Hãy nhập link MP3 cả truyện trước khi nghe thử.');
      return;
    }

    stopPreview();
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const audio = previewAudioRef.current;
    try {
      if (audio.src !== cleanUrl) {
        audio.src = cleanUrl;
      }
      audio.currentTime = Math.max(0, seg.startSec);
      await audio.play();
      setPreviewSectionId(seg.sectionId);
      previewStopTimerRef.current = window.setTimeout(() => {
        stopPreview();
      }, 6000);
    } catch {
      stopPreview();
      onNotify('error', 'Trình duyệt không phát được link MP3 này.');
    }
  };

  const handleSaveBookAudio = async () => {
    const cleanUrl = bookAudioUrl.trim();
    try {
      assertNoBase64MediaUrl(cleanUrl);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Link audio không hợp lệ.');
      return;
    }

    for (const seg of segments) {
      if (seg.included && seg.endSec > 0 && seg.endSec <= seg.startSec) {
        onNotify(
          'error',
          `Chương "${seg.title}": thời gian kết thúc phải lớn hơn thời gian bắt đầu.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      if ((book.audio_url ?? '') !== cleanUrl) {
        await dataService.upsertReadingBook(teacherId, {
          ...book,
          audio_url: cleanUrl || null,
        });
      }

      let updatedCount = 0;
      for (const sec of sortedSections) {
        const seg = segments.find((s) => s.sectionId === sec.id);
        if (!seg) continue;
        const nextStart = seg.included && seg.endSec > seg.startSec ? seg.startSec : null;
        const nextEnd = seg.included && seg.endSec > seg.startSec ? seg.endSec : null;
        if (
          (sec.audio_start_sec ?? null) !== nextStart ||
          (sec.audio_end_sec ?? null) !== nextEnd
        ) {
          await dataService.upsertReadingSection({
            ...sec,
            audio_start_sec: nextStart,
            audio_end_sec: nextEnd,
          });
          updatedCount += 1;
        }
      }

      await onSaved();
      onNotify(
        'success',
        `Đã lưu MP3 sách & cập nhật mốc thời gian cho ${updatedCount} chương.`
      );
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi lưu cấu hình Audio.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePerSectionAudio = async () => {
    setSaving(true);
    try {
      for (const sec of sortedSections) {
        const cleanUrl = (perSectionUrls[sec.id] ?? '').trim();
        assertNoBase64MediaUrl(cleanUrl);
      }

      let updatedCount = 0;
      for (const sec of sortedSections) {
        const cleanUrl = (perSectionUrls[sec.id] ?? '').trim();
        if ((sec.audio_url ?? '') !== cleanUrl) {
          await dataService.upsertReadingSection({
            ...sec,
            audio_url: cleanUrl || null,
          });
          updatedCount += 1;
        }
      }

      await onSaved();
      onNotify(
        'success',
        `Đã cập nhật MP3 riêng cho ${updatedCount} chương.`
      );
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi lưu MP3 từng chương.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Quản lý Audio MP3 & Chia mốc chương"
      subtitle={`Sách: ${book.title} (${sortedSections.length} mục)`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setTab('book')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              tab === 'book'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>1. 1 MP3 cả truyện (Tự ngắt chương)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('per_section')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              tab === 'per_section'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Music className="w-4 h-4" />
            <span>2. MP3 riêng từng chương</span>
          </button>
        </div>

        {/* Optional GitHub Release Quick Picker */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <FolderGit2 className="w-4 h-4 text-indigo-600" />
            <span>Lấy nhanh link MP3 từ GitHub Release (tuỳ chọn)</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={releaseInput}
              onChange={(e) => setReleaseInput(e.target.value)}
              placeholder="https://github.com/owner/repo/releases/tag/robin-hood-audio"
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={() => void handleLoadReleaseAssets()}
              disabled={loadingRelease}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-slate-700 disabled:opacity-50"
            >
              {loadingRelease ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>Lấy danh sách MP3</span>
            </button>
          </div>
          {releaseAssets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {releaseAssets.map((asset) => (
                <button
                  key={asset.downloadUrl}
                  type="button"
                  onClick={() => {
                    if (tab === 'book') {
                      setBookAudioUrl(asset.downloadUrl);
                      onNotify('info', `Đã gán ${asset.name} làm MP3 cả truyện.`);
                    } else {
                      void navigator.clipboard?.writeText(asset.downloadUrl);
                      onNotify('info', `Đã copy URL: ${asset.name}`);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-[11px] font-semibold text-indigo-700"
                  title={
                    tab === 'book'
                      ? 'Bấm để chọn làm MP3 cả truyện'
                      : 'Bấm để copy link file này'
                  }
                >
                  <Music className="w-3 h-3" />
                  <span>{asset.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {tab === 'book' ? (
          <div className="space-y-4">
            {/* Book MP3 URL + Auto-split controls */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-6 space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Link MP3 cả truyện (ưu tiên mp3 chuẩn, học sinh nghe toàn bộ theo mốc)
                </label>
                <input
                  type="url"
                  value={bookAudioUrl}
                  onChange={(e) => setBookAudioUrl(e.target.value)}
                  placeholder="https://github.com/.../releases/download/.../robin-hood.mp3"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  Tổng dài (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={totalDurationInput}
                  onChange={(e) => setTotalDurationInput(e.target.value)}
                  placeholder="32:10"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="md:col-span-4">
                <button
                  type="button"
                  onClick={() => void handleAutoSplitChapters()}
                  disabled={analyzing || sortedSections.length === 0}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-xs font-bold text-amber-900 disabled:opacity-50"
                >
                  {analyzing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wand2 className="w-4 h-4" />
                  )}
                  <span>Đọc thời lượng & Tự ngắt chương</span>
                </button>
              </div>
            </div>

            {analysisNote && (
              <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{analysisNote}</span>
              </div>
            )}

            {/* Chapter timestamps table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="px-3 py-2.5 font-bold w-10 text-center">Áp dụng</th>
                    <th className="px-3 py-2.5 font-bold">Chương / Mục</th>
                    <th className="px-3 py-2.5 font-bold">Bắt đầu (mm:ss)</th>
                    <th className="px-3 py-2.5 font-bold">Kết thúc (mm:ss)</th>
                    <th className="px-3 py-2.5 font-bold text-right">Nghe thử</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {segments.map((seg) => {
                    const draft = timeDrafts[seg.sectionId] ?? {
                      start: formatAudioTimestamp(seg.startSec),
                      end: formatAudioTimestamp(seg.endSec),
                    };
                    const isPlaying = previewSectionId === seg.sectionId;
                    return (
                      <tr
                        key={seg.sectionId}
                        className={seg.included ? 'bg-white' : 'bg-slate-50/70 opacity-60'}
                      >
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={seg.included}
                            onChange={(e) =>
                              handleToggleInclude(seg.sectionId, e.target.checked)
                            }
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-800">{seg.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {seg.wordCount} từ • Thời lượng đoạn:{' '}
                            {seg.included && seg.endSec > seg.startSec
                              ? formatAudioTimestamp(seg.endSec - seg.startSec)
                              : 'Chưa gán'}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'startSec', -5)}
                              className="px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 disabled:opacity-40"
                              title="Lùi 5 giây"
                            >
                              -5s
                            </button>
                            <input
                              type="text"
                              disabled={!seg.included}
                              value={draft.start}
                              onChange={(e) =>
                                setTimeDrafts((prev) => ({
                                  ...prev,
                                  [seg.sectionId]: {
                                    ...draft,
                                    start: e.target.value,
                                  },
                                }))
                              }
                              onBlur={(e) =>
                                handleTimeDraftBlur(seg.sectionId, 'startSec', e.target.value)
                              }
                              className="w-16 text-center font-mono rounded-lg border border-slate-300 px-1.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'startSec', 5)}
                              className="px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 disabled:opacity-40"
                              title="Tiến 5 giây"
                            >
                              +5s
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'endSec', -5)}
                              className="px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 disabled:opacity-40"
                              title="Lùi 5 giây"
                            >
                              -5s
                            </button>
                            <input
                              type="text"
                              disabled={!seg.included}
                              value={draft.end}
                              onChange={(e) =>
                                setTimeDrafts((prev) => ({
                                  ...prev,
                                  [seg.sectionId]: {
                                    ...draft,
                                    end: e.target.value,
                                  },
                                }))
                              }
                              onBlur={(e) =>
                                handleTimeDraftBlur(seg.sectionId, 'endSec', e.target.value)
                              }
                              className="w-16 text-center font-mono rounded-lg border border-slate-300 px-1.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'endSec', 5)}
                              className="px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 disabled:opacity-40"
                              title="Tiến 5 giây"
                            >
                              +5s
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            disabled={!seg.included || !bookAudioUrl.trim()}
                            onClick={() => void handleTogglePreview(seg)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border disabled:opacity-40 ${
                              isPlaying
                                ? 'bg-rose-50 text-rose-700 border-rose-300'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                            }`}
                          >
                            {isPlaying ? (
                              <>
                                <Square className="w-3 h-3" />
                                <span>Dừng</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3" />
                                <span>Nghe 6s</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  Học sinh mở chương nào sẽ tự động tua đúng `startSec` và dừng ở `endSec`.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveBookAudio()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Lưu Audio & Mốc chương</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-xs text-slate-600">
              Nếu mỗi chương có 1 file MP3 riêng, hãy dán link tương ứng bên dưới (ưu tiên hơn link cả truyện nếu cả hai cùng tồn tại).
            </div>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {sortedSections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      #{idx + 1} • {sec.title}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {sec.word_count ?? 0} từ
                    </span>
                  </div>
                  <input
                    type="url"
                    value={perSectionUrls[sec.id] ?? ''}
                    onChange={(e) =>
                      setPerSectionUrls((prev) => ({
                        ...prev,
                        [sec.id]: e.target.value,
                      }))
                    }
                    placeholder="https://.../chapter-1.mp3"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => void handleSavePerSectionAudio()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Lưu MP3 từng chương</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
