import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Crosshair,
  FolderGit2,
  Headphones,
  KeyRound,
  Link2,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
} from 'lucide-react';
import { Modal } from '../../ui/Modal';
import { dataService } from '../../../services/dataService';
import { aiCoachService } from '../../../services/modules/aiCoachService';
import {
  assertNoBase64MediaUrl,
  fetchGitHubRepoAndReleaseAudioPool,
  getSavedGitHubApiToken,
  resolveAudioUrl,
  saveGitHubApiToken,
  type GitHubAudioPoolItem,
} from '../../../services/audioUrlService';
import { getInitialPlayableAudioUrl } from '../../../utils/audioPlaybackHelper';
import type {
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
} from '../../../types/reading';
import {
  type AudioUrlCandidate,
  type ChapterAudioSegment,
  autoMatchAudioUrlsToSections,
  classifySectionAudioRole,
  computeProportionalChapterSegments,
  detectAudioSilenceMidpointsBestEffort,
  formatAudioTimestamp,
  isDefaultStoryAudioSection,
  isListeningReadingActivity,
  parseAudioTimestamp,
  parsePastedChapterTimestamps,
  scopeAudioCandidatesForBook,
  snapSegmentsToNearestSilence,
  updateSegmentBoundaryWithCascade,
} from '../../../utils/readingAudioSegmenter';

interface ReadingAudioManagerModalProps {
  open: boolean;
  onClose: () => void;
  teacherId: string;
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  activities?: ReadingActivityRecord[];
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
      reject(
        new Error(
          'Quá thời gian đọc metadata audio. Bạn có thể tự nhập tổng thời lượng (mm:ss).'
        )
      );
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
      reject(
        new Error(
          'Không thể tải metadata từ URL audio này. Hãy kiểm tra link hoặc tự nhập thời lượng.'
        )
      );
    };

    audio.src = resolveAudioUrl(url) ?? url;
  });
}

export const ReadingAudioManagerModal: React.FC<ReadingAudioManagerModalProps> = ({
  open,
  onClose,
  teacherId,
  book,
  sections,
  activities = [],
  onNotify,
  onSaved,
}) => {
  const sortedSections = useMemo(
    () => [...sections].sort((a, b) => a.sort_order - b.sort_order),
    [sections]
  );

  const activitiesBySectionId = useMemo(() => {
    const map = new Map<string, ReadingActivityRecord[]>();
    for (const act of activities) {
      const list = map.get(act.section_id) ?? [];
      list.push(act);
      map.set(act.section_id, list);
    }
    map.forEach((arr) => arr.sort((a, b) => a.sort_order - b.sort_order));
    return map;
  }, [activities]);

  const [tab, setTab] = useState<AudioManagerTab>('book');
  const [bookAudioUrl, setBookAudioUrl] = useState('');
  const [totalDurationInput, setTotalDurationInput] = useState('');
  const [introOffsetInput, setIntroOffsetInput] = useState('00:00');
  const [outroTrimInput, setOutroTrimInput] = useState('00:00');
  const [cascadeAdjacent, setCascadeAdjacent] = useState(true);
  const [segments, setSegments] = useState<ChapterAudioSegment[]>([]);
  const [timeDrafts, setTimeDrafts] = useState<Record<string, { start: string; end: string }>>(
    {}
  );
  const [perSectionUrls, setPerSectionUrls] = useState<Record<string, string>>({});
  const [perActivityUrls, setPerActivityUrls] = useState<Record<string, string>>({});
  const [audioPool, setAudioPool] = useState<AudioUrlCandidate[]>([]);
  const [audioPoolOpen, setAudioPoolOpen] = useState(true);
  const [showAllActivitiesForAudio, setShowAllActivitiesForAudio] = useState(false);

  // Paste timestamps & bulk per-section URL helpers + Auto/Manual 2-mode linking
  const [linkAttachMode, setLinkAttachMode] = useState<'auto' | 'manual'>('auto');
  const [skipExtraIntroFile, setSkipExtraIntroFile] = useState(true);
  const [aiListeningProgress, setAiListeningProgress] = useState<string | null>(null);
  const [skippedIntroBanner, setSkippedIntroBanner] = useState<{
    name: string;
    url: string;
    reason: string;
  } | null>(null);
  const [timestampPasteOpen, setTimestampPasteOpen] = useState(false);
  const [timestampPasteText, setTimestampPasteText] = useState('');
  const [bulkUrlsPasteOpen, setBulkUrlsPasteOpen] = useState(false);
  const [bulkUrlsPasteText, setBulkUrlsPasteText] = useState('');
  const [matchSummaryNote, setMatchSummaryNote] = useState<string | null>(null);

  // GitHub Repo / Release quick picker (supports multi-book repos with folders & multiple releases)
  const [releaseInput, setReleaseInput] = useState('');
  const [releaseAssets, setReleaseAssets] = useState<GitHubAudioPoolItem[]>([]);
  const [repoGroups, setRepoGroups] = useState<
    Array<{ label: string; count: number; sourceKind: 'repo_tree' | 'release' }>
  >([]);
  const [selectedRepoGroupFilter, setSelectedRepoGroupFilter] = useState<string>('all');
  const [poolSearchQuery, setPoolSearchQuery] = useState('');
  const [loadingRelease, setLoadingRelease] = useState(false);
  const [releaseLoadError, setReleaseLoadError] = useState<string | null>(null);
  const [githubTokenOpen, setGithubTokenOpen] = useState(false);
  const [githubTokenInput, setGithubTokenInput] = useState(() =>
    getSavedGitHubApiToken()
  );

  // Split & Save states
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisNote, setAnalysisNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Studio Scrubber (Tab 1 full book audio playback for Tap-to-Mark)
  const studioAudioRef = useRef<HTMLAudioElement | null>(null);
  const [studioPlaying, setStudioPlaying] = useState(false);
  const [studioCurrentSec, setStudioCurrentSec] = useState(0);
  const [studioDurationSec, setStudioDurationSec] = useState(0);
  const [studioRate, setStudioRate] = useState<number>(1);
  const [studioError, setStudioError] = useState<string>('');

  // Quick 6s snippet preview (both Start/End preview and Per-section preview)
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewStopTimerRef = useRef<number | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const stopPreview = () => {
    if (previewStopTimerRef.current !== null) {
      window.clearTimeout(previewStopTimerRef.current);
      previewStopTimerRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPreviewKey(null);
  };

  const stopStudioAudio = () => {
    if (studioAudioRef.current) {
      studioAudioRef.current.pause();
    }
    setStudioPlaying(false);
  };

  const wasOpenRef = useRef(false);
  const initBookIdRef = useRef<string>('');

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      initBookIdRef.current = '';
      stopPreview();
      stopStudioAudio();
      return;
    }

    // Only reset modal draft & scanned GitHub pool when opening OR switching books.
    // Prevents parent re-renders (e.g. onNotify toast updates or unmemoized array props)
    // from wiping out newly scanned audioPool / releaseAssets!
    if (wasOpenRef.current && initBookIdRef.current === book.id) {
      return;
    }
    wasOpenRef.current = true;
    initBookIdRef.current = book.id;

    setBookAudioUrl(book.audio_url ?? '');
    const urlMap: Record<string, string> = {};
    const draftMap: Record<string, { start: string; end: string }> = {};
    let maxEnd = 0;

    const anySavedSegments = sortedSections.some(
      (sec) =>
        typeof sec.audio_start_sec === 'number' &&
        typeof sec.audio_end_sec === 'number' &&
        sec.audio_end_sec > sec.audio_start_sec
    );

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
      const role = classifySectionAudioRole(sec);
      return {
        sectionId: sec.id,
        title: sec.title,
        wordCount: Math.max(0, Number(sec.word_count ?? 0) || 0),
        startSec,
        endSec,
        role,
        included: anySavedSegments ? hasSaved : role === 'story_chapter',
      };
    });

    setPerSectionUrls(urlMap);
    const actUrlMap: Record<string, string> = {};
    for (const act of activities) {
      actUrlMap[act.id] = String(act.payload?.audio_url ?? '');
    }
    setPerActivityUrls(actUrlMap);

    // Pre-populate Track Pool from already-saved section/activity audio URLs so teachers
    // can immediately see existing assignments, preview them, or move tracks across chapters.
    const existingUrlSet = new Set<string>();
    const initialPool: AudioUrlCandidate[] = [];
    for (const sec of sortedSections) {
      const u = (sec.audio_url ?? '').trim();
      if (u && !existingUrlSet.has(u)) {
        existingUrlSet.add(u);
        initialPool.push(normalizePoolCandidateName({ name: '', url: u }));
      }
    }
    for (const act of activities) {
      const u = String(act.payload?.audio_url ?? '').trim();
      if (u && !existingUrlSet.has(u)) {
        existingUrlSet.add(u);
        initialPool.push(normalizePoolCandidateName({ name: '', url: u }));
      }
    }
    setAudioPool(initialPool);
    setAudioPoolOpen(true);
    setShowAllActivitiesForAudio(false);
    setSegments(initialSegs);
    setTimeDrafts(draftMap);
    setTotalDurationInput(maxEnd > 0 ? formatAudioTimestamp(maxEnd) : '');
    setIntroOffsetInput('00:00');
    setOutroTrimInput('00:00');
    setCascadeAdjacent(true);
    setLinkAttachMode('auto');
    setSkipExtraIntroFile(true);
    setAiListeningProgress(null);
    setSkippedIntroBanner(null);
    setTimestampPasteOpen(false);
    setTimestampPasteText('');
    setBulkUrlsPasteOpen(false);
    setBulkUrlsPasteText('');
    setMatchSummaryNote(null);
    setAnalysisNote(null);
    setRepoGroups([]);
    setSelectedRepoGroupFilter('all');
    setPoolSearchQuery('');
    setReleaseAssets([]);
    setStudioPlaying(false);
    setStudioCurrentSec(0);
    setStudioDurationSec(maxEnd > 0 ? maxEnd : 0);
    setStudioRate(1);
    setStudioError('');

    const hasPerSectionOnly =
      !book.audio_url &&
      (sortedSections.some((s) => Boolean(s.audio_url?.trim())) ||
        activities.some((a) => Boolean(a.payload?.audio_url?.trim())));
    setTab(hasPerSectionOnly ? 'per_section' : 'book');
  }, [open, book, sortedSections, activities]);

  useEffect(() => {
    return () => {
      stopPreview();
      stopStudioAudio();
    };
  }, []);

  const resolvedStudioUrl = useMemo(() => {
    const clean = bookAudioUrl.trim();
    return clean ? resolveAudioUrl(clean) : null;
  }, [bookAudioUrl]);

  const storyChapterCount = useMemo(
    () => sortedSections.filter((s) => isDefaultStoryAudioSection(s)).length,
    [sortedSections]
  );

  const includedCount = useMemo(
    () => segments.filter((s) => s.included).length,
    [segments]
  );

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

  const handleLoadReleaseAssets = async (bypassCache = false) => {
    if (!releaseInput.trim()) {
      onNotify(
        'info',
        'Hãy dán link GitHub Repo hoặc GitHub Release (VD: https://github.com/owner/repo).'
      );
      return;
    }
    setLoadingRelease(true);
    setReleaseLoadError(null);
    try {
      const poolRes = await fetchGitHubRepoAndReleaseAudioPool(
        releaseInput.trim(),
        {
          bypassCache,
          githubToken: githubTokenInput.trim() || undefined,
        }
      );
      setReleaseAssets(poolRes.items);
      setRepoGroups(poolRes.groups);

      const candidates: AudioUrlCandidate[] = poolRes.items.map((a) => ({
        name: a.name,
        url: a.downloadUrl,
        groupLabel: a.groupLabel,
        repoPath: a.repoPath,
      }));

      // Auto-detect which folder/release inside multi-book repo belongs to THIS book (via manual anchors or book title)
      const anchoredUrls = [
        ...Object.values(perSectionUrls).map((u) => u.trim()).filter(Boolean),
        ...Object.values(perActivityUrls).map((u) => u.trim()).filter(Boolean),
      ];
      const scoped = scopeAudioCandidatesForBook(candidates, {
        bookTitle: book.title,
        anchoredUrls,
      });

      const autoPickedGroup =
        poolRes.groups.length > 1 && scoped.wasFiltered && scoped.scopedGroupLabel
          ? poolRes.groups.find((g) => scoped.scopedGroupLabel?.includes(g.label))?.label ??
            'all'
          : 'all';
      setSelectedRepoGroupFilter(autoPickedGroup);
      setPoolSearchQuery('');

      if (candidates.length > 0) {
        setAudioPool((prev) => {
          const seen = new Set(candidates.map((c) => c.url.trim()));
          const keepExisting = prev.filter((p) => !seen.has(p.url.trim()));
          return [...candidates, ...keepExisting];
        });
        setAudioPoolOpen(true);
        if (poolRes.items.length > 1 && tab === 'book' && !bookAudioUrl.trim()) {
          setTab('per_section');
        }
      }

      if (poolRes.items.length === 0) {
        onNotify('info', 'Repo / Release này chưa có file audio (.mp3/.m4a/.ogg/.wav).');
      } else {
        const groupNote =
          poolRes.groups.length > 1
            ? ` (gồm ${poolRes.groups.length} thư mục/bộ sách${
                scoped.wasFiltered && scoped.scopedGroupLabel
                  ? ` · tự nhận diện "${scoped.scopedGroupLabel}": ${scoped.scopedCandidates.length} file`
                  : ''
              })`
            : '';
        onNotify(
          'success',
          `Đã trích xuất ${poolRes.items.length} file audio từ GitHub${groupNote}.`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không đọc được GitHub Repo / Release.';
      setReleaseLoadError(msg);
      if (/403|429|giới hạn|token/i.test(msg)) {
        setGithubTokenOpen(true);
      }
      onNotify('error', msg);
    } finally {
      setLoadingRelease(false);
    }
  };

  const handleSelectStoryChaptersOnly = () => {
    setSegments((prev) =>
      prev.map((seg) => ({
        ...seg,
        included: seg.role === 'story_chapter',
      }))
    );
    onNotify(
      'info',
      `Đã chọn lại đúng ${storyChapterCount} chương truyện chính (bỏ qua phần bài tập & phụ lục).`
    );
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
      if (durationSec <= 0 && studioDurationSec > 0) {
        durationSec = Math.round(studioDurationSec);
        setTotalDurationInput(formatAudioTimestamp(durationSec));
      }
      if (durationSec <= 0) {
        durationSec = await probeAudioDuration(cleanUrl);
        setTotalDurationInput(formatAudioTimestamp(durationSec));
      }

      const activeIds = new Set(
        segments.filter((s) => s.included).map((s) => s.sectionId)
      );
      if (activeIds.size === 0) {
        onNotify('error', 'Hãy tick ít nhất 1 chương truyện để chia mốc audio.');
        return;
      }

      const introOffsetSec = parseAudioTimestamp(introOffsetInput) ?? 0;
      const outroTrimSec = parseAudioTimestamp(outroTrimInput) ?? 0;

      let merged = computeProportionalChapterSegments(sortedSections, durationSec, {
        introOffsetSec,
        outroTrimSec,
        includedIds: activeIds,
      });

      const silenceMidpoints = await detectAudioSilenceMidpointsBestEffort(
        resolveAudioUrl(cleanUrl) ?? cleanUrl
      );
      if (silenceMidpoints.length > 0) {
        merged = snapSegmentsToNearestSilence(merged, silenceMidpoints, 12);
        setAnalysisNote(
          `Đã chia ${activeIds.size} chương trên tổng ${formatAudioTimestamp(durationSec)} (Intro ${formatAudioTimestamp(introOffsetSec)}, Outro ${formatAudioTimestamp(outroTrimSec)}) và khớp ${silenceMidpoints.length} khoảng lặng.`
        );
      } else {
        setAnalysisNote(
          `Đã chia ${activeIds.size} chương trên tổng ${formatAudioTimestamp(durationSec)} (Intro ${formatAudioTimestamp(introOffsetSec)}, Outro ${formatAudioTimestamp(outroTrimSec)}). Hãy nghe trên thanh Scrubber và bấm "Đặt bắt đầu" để chốt chuẩn từng giây.`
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

  const handleApplyPastedTimestamps = () => {
    const parsedDur =
      parseAudioTimestamp(totalDurationInput) ??
      (studioDurationSec > 0 ? Math.round(studioDurationSec) : undefined);
    const res = parsePastedChapterTimestamps(timestampPasteText, segments, parsedDur);
    if (res.matchedCount === 0) {
      onNotify('error', res.warnings[0] ?? 'Không nhận diện được mốc thời gian nào.');
      return;
    }
    setSegments(res.segments);
    syncDraftsFromSegments(res.segments);
    setTimestampPasteOpen(false);
    setAnalysisNote(
      `Đã áp dụng bảng timestamp cho ${res.matchedCount} chương truyện.${
        res.warnings.length > 0 ? ` (${res.warnings[0]})` : ''
      }`
    );
    onNotify('success', `Đã khớp nhanh mốc thời gian cho ${res.matchedCount} chương!`);
  };

  const handleToggleInclude = (sectionId: string, included: boolean) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.sectionId === sectionId ? { ...seg, included } : seg))
    );
  };

  const applySegmentBoundaryChange = (
    sectionId: string,
    field: 'startSec' | 'endSec',
    nextSec: number
  ) => {
    setSegments((prev) => {
      const updated = updateSegmentBoundaryWithCascade(
        prev,
        sectionId,
        field,
        nextSec,
        cascadeAdjacent
      );
      syncDraftsFromSegments(updated);
      return updated;
    });
  };

  const handleTimeDraftBlur = (
    sectionId: string,
    field: 'startSec' | 'endSec',
    rawValue: string
  ) => {
    const parsed = parseAudioTimestamp(rawValue);
    if (parsed === null) {
      syncDraftsFromSegments(segments);
      return;
    }
    applySegmentBoundaryChange(sectionId, field, parsed);
  };

  const handleNudgeTime = (
    sectionId: string,
    field: 'startSec' | 'endSec',
    deltaSec: number
  ) => {
    const cur = segments.find((s) => s.sectionId === sectionId);
    if (!cur) return;
    applySegmentBoundaryChange(sectionId, field, Math.max(0, cur[field] + deltaSec));
  };

  const handleStampFromStudioCursor = (sectionId: string) => {
    const cursorSec = Math.max(0, Math.floor(studioCurrentSec));
    applySegmentBoundaryChange(sectionId, 'startSec', cursorSec);
    const secTitle = segments.find((s) => s.sectionId === sectionId)?.title ?? 'chương';
    onNotify(
      'info',
      `Đã đặt mốc bắt đầu "${secTitle}" tại ${formatAudioTimestamp(cursorSec)}${
        cascadeAdjacent ? ' (tự nối End chương trước)' : ''
      }.`
    );
  };

  const playSnippetPreview = async (
    key: string,
    url: string,
    startSec: number
  ) => {
    if (previewKey === key) {
      stopPreview();
      return;
    }
    const resolved = resolveAudioUrl(url) ?? url;
    if (!resolved) {
      onNotify('info', 'Chưa có link MP3 hợp lệ để nghe thử.');
      return;
    }

    stopStudioAudio();
    stopPreview();
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const audio = previewAudioRef.current;
    try {
      if (audio.src !== resolved) {
        audio.src = resolved;
      }
      audio.currentTime = Math.max(0, startSec);
      await audio.play();
      setPreviewKey(key);
      previewStopTimerRef.current = window.setTimeout(() => {
        stopPreview();
      }, 6000);
    } catch {
      stopPreview();
      onNotify('error', 'Trình duyệt không phát được link MP3 này.');
    }
  };

  // Studio Scrubber controls
  const toggleStudioPlay = async () => {
    const el = studioAudioRef.current;
    if (!el || !resolvedStudioUrl) return;
    stopPreview();
    setStudioError('');
    if (studioPlaying) {
      el.pause();
      setStudioPlaying(false);
      return;
    }
    try {
      el.playbackRate = studioRate;
      await el.play();
      setStudioPlaying(true);
    } catch {
      setStudioError('Không tải được file MP3 từ link này để nghe trực tiếp.');
      setStudioPlaying(false);
    }
  };

  const seekStudioBy = (deltaSec: number) => {
    const el = studioAudioRef.current;
    const maxSec = studioDurationSec > 0 ? studioDurationSec : Number.MAX_SAFE_INTEGER;
    const target = Math.max(0, Math.min(maxSec, studioCurrentSec + deltaSec));
    if (el) {
      try {
        el.currentTime = target;
      } catch {
        // ignore if metadata not ready
      }
    }
    setStudioCurrentSec(target);
  };

  const filteredReleaseAssets = useMemo(
    () =>
      selectedRepoGroupFilter === 'all'
        ? releaseAssets
        : releaseAssets.filter((a) => a.groupLabel === selectedRepoGroupFilter),
    [releaseAssets, selectedRepoGroupFilter]
  );

  const manualAnchorCount = useMemo(
    () =>
      Object.values(perSectionUrls).filter((u) => Boolean(u?.trim())).length +
      Object.values(perActivityUrls).filter((u) => Boolean(u?.trim())).length,
    [perSectionUrls, perActivityUrls]
  );

  const normalizePoolCandidateName = (cand: AudioUrlCandidate): AudioUrlCandidate => {
    if (cand.name.trim()) return cand;
    try {
      const noQuery = cand.url.split('?')[0].split('#')[0];
      const seg = noQuery.split('/').pop() || cand.url;
      return {
        name: decodeURIComponent(seg),
        url: cand.url,
        spokenTranscript: cand.spokenTranscript,
        groupLabel: cand.groupLabel,
        repoPath: cand.repoPath,
      };
    } catch {
      return {
        name: cand.url,
        url: cand.url,
        spokenTranscript: cand.spokenTranscript,
        groupLabel: cand.groupLabel,
        repoPath: cand.repoPath,
      };
    }
  };

  const handleLoadManualCandidates = (candidates: AudioUrlCandidate[]) => {
    const normalizedCandidates = candidates
      .map(normalizePoolCandidateName)
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    setAudioPool(normalizedCandidates);
    setAudioPoolOpen(true);
    setSkippedIntroBanner(null);
    const msg = `Chế độ Thủ công: Đã nạp ${normalizedCandidates.length} link MP3 vào Kho track bên dưới để bạn tự chọn và gắn cho từng chương/bài tập.`;
    setMatchSummaryNote(msg);
    onNotify('info', msg);
  };

  const handleAutoMatchCandidates = (candidates: AudioUrlCandidate[]) => {
    const normalizedCandidates = candidates
      .map(normalizePoolCandidateName)
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    setAudioPool(normalizedCandidates);
    setAudioPoolOpen(true);

    const result = autoMatchAudioUrlsToSections(
      sortedSections,
      normalizedCandidates,
      activities,
      {
        skipExtraLeadingIntroFile: skipExtraIntroFile,
        bookTitle: book.title,
        existingSectionUrls: perSectionUrls,
        existingActivityUrls: perActivityUrls,
      }
    );
    setSkippedIntroBanner(result.skippedIntroCandidate ?? null);

    const anchorsKept = result.preservedAnchorsCount ?? 0;
    const scopeNote = result.scopedGroupLabel
      ? ` • Bộ lọc sách: "${result.scopedGroupLabel}" (${result.scopedCandidateCount ?? normalizedCandidates.length} file)`
      : '';

    if (result.matchedCount === 0) {
      const emptyMsg =
        anchorsKept > 0
          ? `Đã giữ nguyên ${anchorsKept} link gắn thủ công${scopeNote}. Chưa khớp thêm được mục trống mới bằng quy tắc tên file — hãy thử "Nghe 10s đầu AI & Tự gắn" hoặc chọn thêm từ kho bên dưới.`
          : `Đã nạp ${normalizedCandidates.length} file vào kho${scopeNote}. Vì tên file chưa khớp rõ ràng, hãy gắn thử 1–2 link thủ công làm mỏ neo hoặc bấm "Nghe 10s đầu AI & Tự gắn".`;
      onNotify('info', emptyMsg);
      setMatchSummaryNote(emptyMsg);
      return;
    }

    // Only fill empty slots; NEVER overwrite teacher's pre-filled manual links!
    setPerSectionUrls((prev) => {
      const merged = { ...prev };
      for (const [secId, url] of Object.entries(result.urlBySectionId)) {
        if (!merged[secId]?.trim()) {
          merged[secId] = url;
        }
      }
      return merged;
    });
    setPerActivityUrls((prev) => {
      const merged = { ...prev };
      for (const [actId, url] of Object.entries(result.urlByActivityId)) {
        if (!merged[actId]?.trim()) {
          merged[actId] = url;
        }
      }
      return merged;
    });

    const secCount = result.matchedDetails.length;
    const actCount = result.matchedActivityDetails.length;
    const parts: string[] = [];
    if (secCount > 0) parts.push(`${secCount} chương/mục còn trống`);
    if (actCount > 0) parts.push(`${actCount} bài tập nghe`);
    const strategySuffix =
      result.countStrategyUsed === 'anchor_guided_sequence'
        ? ' (Suy từ mỏ neo gắn thủ công)'
        : result.countStrategyUsed === 'intro_skip_plus_one'
          ? ' (Dư 1 file mở đầu → Bỏ qua File 1)'
          : result.countStrategyUsed === 'exact_story_count'
            ? ' (Số file = Số chương → Khớp 1–1)'
            : '';
    const note = `${anchorsKept > 0 ? `🔒 Giữ nguyên ${anchorsKept} link thủ công · ` : ''}Tự gắn ${parts.join(' và ')}${strategySuffix}${scopeNote}${
      result.unmatchedCandidates.length > 0
        ? ` — ${result.unmatchedCandidates.length} file khác giữ trong kho.`
        : '.'
    }`;
    setMatchSummaryNote(note);
    onNotify('success', note);
  };

  const handleAiListen10sAndAutoMatch = async (
    rawCandidates?: AudioUrlCandidate[]
  ) => {
    const sourceList = (rawCandidates ?? audioPool)
      .map(normalizePoolCandidateName)
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    if (sourceList.length === 0) {
      onNotify('info', 'Chưa có file MP3 nào. Hãy dán link MP3 hoặc lấy từ GitHub Repo trước.');
      return;
    }

    setAudioPool(sourceList);
    setAudioPoolOpen(true);

    // 1. Preserve teacher's manually attached links & filter multi-book repo down to this book first!
    const anchoredUrls: string[] = [];
    const claimedSecIds = new Set<string>();
    const claimedActIds = new Set<string>();
    const claimedUrls = new Set<string>();
    const manualAnchorsSummary: string[] = [];

    for (const sec of sortedSections) {
      const u = (perSectionUrls[sec.id] ?? '').trim();
      if (u) {
        claimedSecIds.add(sec.id);
        claimedUrls.add(u);
        anchoredUrls.push(u);
        manualAnchorsSummary.push(
          `Mục "${sec.title}" đã gắn thủ công: ${normalizePoolCandidateName({ name: '', url: u }).name}`
        );
      }
    }
    for (const act of activities) {
      const u = (perActivityUrls[act.id] ?? '').trim();
      if (u) {
        claimedActIds.add(act.id);
        claimedUrls.add(u);
        anchoredUrls.push(u);
        manualAnchorsSummary.push(
          `Bài tập "${act.title || act.instruction.slice(0, 40)}" đã gắn thủ công: ${normalizePoolCandidateName({ name: '', url: u }).name}`
        );
      }
    }

    const scopedRes = scopeAudioCandidatesForBook(sourceList, {
      bookTitle: book.title,
      anchoredUrls,
    });
    const tracksForAi = scopedRes.scopedCandidates.filter(
      (c) => !claimedUrls.has(c.url.trim())
    );

    if (tracksForAi.length === 0) {
      onNotify('info', 'Tất cả mục / file thuộc phạm vi sách này đã được gắn thủ công rồi!');
      return;
    }

    setAiListeningProgress(
      `Đang chuẩn bị nghe 10 giây đầu ${tracksForAi.length} file${
        scopedRes.scopedGroupLabel ? ` (${scopedRes.scopedGroupLabel})` : ''
      }...`
    );

    try {
      const listeningActs = activities.filter(
        (a) =>
          isListeningReadingActivity(a) ||
          Boolean((perActivityUrls[a.id] ?? '').trim())
      );

      const aiRes = await aiCoachService.matchReadingAudioTracks(
        {
          bookTitle: book.title,
          totalTrackCount: tracksForAi.length,
          storyChapterCount,
          skipExtraIntroFile,
          manualAnchorsSummary,
          sections: sortedSections.map((s, idx) => {
            const existingUrl = (perSectionUrls[s.id] ?? '').trim();
            return {
              id: s.id,
              title: s.title,
              sortOrder: s.sort_order || idx + 1,
              isStoryChapter: isDefaultStoryAudioSection(s),
              excerpt: (s.content_markdown ?? '').slice(0, 260),
              alreadyMatchedAudioName: existingUrl
                ? normalizePoolCandidateName({ name: '', url: existingUrl }).name
                : undefined,
            };
          }),
          activities: listeningActs.map((a) => {
            const existingUrl = (perActivityUrls[a.id] ?? '').trim();
            return {
              id: a.id,
              sectionId: a.section_id,
              title: a.title?.trim() || '',
              instruction: a.instruction,
              alreadyMatchedAudioName: existingUrl
                ? normalizePoolCandidateName({ name: '', url: existingUrl }).name
                : undefined,
            };
          }),
          tracks: tracksForAi.map((cand, idx) => ({
            trackIndex: idx,
            name: cand.name,
            url: cand.url,
          })),
        },
        (done, total) =>
          setAiListeningProgress(
            `AI đang nghe 10 giây đầu và trích xuất nội dung (${done}/${total} file)...`
          )
      );

      const matchByUrl = new Map<string, (typeof aiRes.data.matches)[number]>();
      aiRes.data.matches.forEach((m) => {
        const trackCand = tracksForAi[m.trackIndex];
        if (trackCand) {
          matchByUrl.set(trackCand.url, m);
        }
      });

      // Enrich pool candidates with 10s spoken snippets so UI displays what AI heard!
      const enrichedPool: AudioUrlCandidate[] = sourceList.map((cand) => {
        const hit = matchByUrl.get(cand.url);
        return {
          ...cand,
          spokenTranscript: hit?.transcriptSnippet || cand.spokenTranscript,
        };
      });
      setAudioPool(enrichedPool);

      const nextSecUrls: Record<string, string> = { ...perSectionUrls };
      const nextActUrls: Record<string, string> = { ...perActivityUrls };
      let aiMatchedCount = 0;
      let aiSkippedIntro: { name: string; url: string; reason: string } | null = null;

      for (let idx = 0; idx < tracksForAi.length; idx += 1) {
        const cand = tracksForAi[idx];
        const m = matchByUrl.get(cand.url);
        if (!m) continue;

        if (m.targetType === 'intro_skip' && !aiSkippedIntro) {
          aiSkippedIntro = {
            name: cand.name,
            url: cand.url,
            reason:
              m.reason ||
              (m.transcriptSnippet
                ? `Nghe 10s đầu là phần giới thiệu: "${m.transcriptSnippet}"`
                : 'File mở đầu / giới thiệu sách'),
          };
          claimedUrls.add(cand.url);
          continue;
        }

        if (
          m.targetType === 'section' &&
          m.targetId &&
          m.confidence >= 0.55 &&
          !claimedSecIds.has(m.targetId) &&
          sortedSections.some((s) => s.id === m.targetId)
        ) {
          nextSecUrls[m.targetId] = cand.url;
          claimedSecIds.add(m.targetId);
          claimedUrls.add(cand.url);
          aiMatchedCount += 1;
          continue;
        }

        if (
          m.targetType === 'activity' &&
          m.targetId &&
          m.confidence >= 0.55 &&
          !claimedActIds.has(m.targetId) &&
          activities.some((a) => a.id === m.targetId)
        ) {
          nextActUrls[m.targetId] = cand.url;
          claimedActIds.add(m.targetId);
          claimedUrls.add(cand.url);
          aiMatchedCount += 1;
        }
      }

      // Run anchor-guided + deterministic rule fallback on remaining EMPTY sections/activities!
      const remainingPool = enrichedPool.filter((c) => !claimedUrls.has(c.url));
      const ruleFallback = autoMatchAudioUrlsToSections(
        sortedSections,
        remainingPool,
        activities,
        {
          skipExtraLeadingIntroFile: skipExtraIntroFile && !aiSkippedIntro,
          bookTitle: book.title,
          existingSectionUrls: nextSecUrls,
          existingActivityUrls: nextActUrls,
        }
      );

      for (const [secId, url] of Object.entries(ruleFallback.urlBySectionId)) {
        if (!nextSecUrls[secId]?.trim()) nextSecUrls[secId] = url;
      }
      for (const [actId, url] of Object.entries(ruleFallback.urlByActivityId)) {
        if (!nextActUrls[actId]?.trim()) nextActUrls[actId] = url;
      }
      setPerSectionUrls(nextSecUrls);
      setPerActivityUrls(nextActUrls);

      const finalSkippedIntro = aiSkippedIntro ?? ruleFallback.skippedIntroCandidate ?? null;
      setSkippedIntroBanner(finalSkippedIntro);

      const totalMatched = aiMatchedCount + ruleFallback.matchedCount;
      const heardCount = tracksForAi.filter((c) => Boolean(matchByUrl.get(c.url)?.transcriptSnippet)).length;
      const summary = `${anchoredUrls.length > 0 ? `🔒 Giữ ${anchoredUrls.length} link thủ công · ` : ''}🤖 AI (${aiRes.meta.model}) nghe 10s đầu ${heardCount}/${tracksForAi.length} file và điền thêm ${totalMatched} mục còn trống${
        finalSkippedIntro ? ` (bỏ qua File giới thiệu "${finalSkippedIntro.name}")` : ''
      }.`;
      setMatchSummaryNote(summary);
      onNotify(totalMatched > 0 ? 'success' : 'info', summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi AI nghe audio';
      onNotify(
        'info',
        `Không thể nghe 10s qua AI (${msg}) — đã chuyển sang khớp quy tắc + mỏ neo thủ công.`
      );
      handleAutoMatchCandidates(sourceList);
    } finally {
      setAiListeningProgress(null);
    }
  };

  const handleApplyBulkPastedUrls = (
    actionKind: 'ai_10s' | 'rules' | 'manual'
  ) => {
    const lines = bulkUrlsPasteText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => Boolean(l) && /^https?:\/\/|^\//i.test(l));

    if (lines.length === 0) {
      onNotify('error', 'Không tìm thấy URL hợp lệ nào (mỗi dòng 1 link http/https).');
      return;
    }

    const candidates = lines.map((url) => ({
      name: '',
      url,
    }));

    setBulkUrlsPasteOpen(false);
    if (actionKind === 'manual') {
      handleLoadManualCandidates(candidates);
    } else if (actionKind === 'rules') {
      handleAutoMatchCandidates(candidates);
    } else {
      void handleAiListen10sAndAutoMatch(candidates);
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
      const hasAnySegments = segments.some(
        (s) => s.included && s.endSec > s.startSec
      );
      onNotify(
        'success',
        hasAnySegments
          ? `Đã lưu MP3 cả truyện & cập nhật mốc thời gian cho ${updatedCount} mục.`
          : cleanUrl
            ? 'Đã lưu MP3 cả truyện (các chương truyện chính sẽ tự hiện trình phát Audio).'
            : 'Đã gỡ link MP3 cả truyện.'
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
      for (const act of activities) {
        const cleanActUrl = (perActivityUrls[act.id] ?? '').trim();
        assertNoBase64MediaUrl(cleanActUrl);
      }

      let updatedSectionsCount = 0;
      for (const sec of sortedSections) {
        const cleanUrl = (perSectionUrls[sec.id] ?? '').trim();
        const needsClearSegment =
          Boolean(cleanUrl) &&
          (sec.audio_start_sec !== null || sec.audio_end_sec !== null);
        if ((sec.audio_url ?? '') !== cleanUrl || needsClearSegment) {
          await dataService.upsertReadingSection({
            ...sec,
            audio_url: cleanUrl || null,
            audio_start_sec: cleanUrl ? null : sec.audio_start_sec ?? null,
            audio_end_sec: cleanUrl ? null : sec.audio_end_sec ?? null,
          });
          updatedSectionsCount += 1;
        }
      }

      let updatedActsCount = 0;
      for (const act of activities) {
        const cleanActUrl = (perActivityUrls[act.id] ?? '').trim();
        const prevActUrl = String(act.payload?.audio_url ?? '').trim();
        if (cleanActUrl !== prevActUrl) {
          await dataService.upsertReadingActivity({
            ...act,
            payload: {
              ...act.payload,
              audio_url: cleanActUrl || null,
            },
          });
          updatedActsCount += 1;
        }
      }

      await onSaved();
      onNotify(
        'success',
        `Đã lưu MP3 cho ${updatedSectionsCount} chương/mục và ${updatedActsCount} bài tập nghe.`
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
      title="Phòng Căn Chỉnh & Gắn Audio Truyện"
      subtitle={`Sách: ${book.title} · ${storyChapterCount} chương truyện / ${sortedSections.length} mục`}
      maxWidthClass="max-w-5xl"
    >
      <div className="space-y-4">
        {/* Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--fc-ui-divider)] pb-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('book')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                tab === 'book'
                  ? 'bg-[var(--fc-study-primary)] text-white shadow-sm'
                  : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
              }`}
            >
              <Volume2 className="w-4 h-4" />
              <span>1. 1 MP3 cả truyện (Căn mốc chương)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('per_section')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                tab === 'per_section'
                  ? 'bg-[var(--fc-study-primary)] text-white shadow-sm'
                  : 'bg-fc-workspace text-fc-text hover:bg-fc-divider'
              }`}
            >
              <Music className="w-4 h-4" />
              <span>2. Nhiều file MP3 (Chương &amp; Bài nghe)</span>
            </button>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Mặc định chỉ gắn cho chương truyện chính</span>
          </span>
        </div>

        {/* Optional GitHub Repo / Release Quick Picker */}
        <div className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/80 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-fc-text">
              <FolderGit2 className="w-4 h-4 text-[var(--fc-study-primary)]" />
              <span>Lấy nhanh MP3 từ GitHub Repo hoặc Release (hỗ trợ repo chứa nhiều sách)</span>
            </div>
            {tab === 'per_section' && filteredReleaseAssets.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {linkAttachMode === 'auto' ? (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(aiListeningProgress)}
                      onClick={() =>
                        void handleAiListen10sAndAutoMatch(
                          filteredReleaseAssets.map((a) => ({
                            name: a.name,
                            url: a.downloadUrl,
                            groupLabel: a.groupLabel,
                            repoPath: a.repoPath,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-extrabold shadow-2xs disabled:opacity-50"
                    >
                      {aiListeningProgress ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Headphones className="w-3.5 h-3.5" />
                      )}
                      <span>Nghe 10s đầu &amp; Tự gắn ({filteredReleaseAssets.length} file)</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(aiListeningProgress)}
                      onClick={() =>
                        handleAutoMatchCandidates(
                          filteredReleaseAssets.map((a) => ({
                            name: a.name,
                            url: a.downloadUrl,
                            groupLabel: a.groupLabel,
                            repoPath: a.repoPath,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-study-primary)] text-[11px] font-bold"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Khớp quy tắc</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      handleLoadManualCandidates(
                        releaseAssets.map((a) => ({
                          name: a.name,
                          url: a.downloadUrl,
                          groupLabel: a.groupLabel,
                          repoPath: a.repoPath,
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-fc-rail hover:bg-fc-rail-hover text-white text-[11px] font-extrabold shadow-2xs"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Nạp {releaseAssets.length} file vào Kho để tự gắn</span>
                  </button>
                )}
              </div>
            ) : null}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={releaseInput}
              onChange={(e) => setReleaseInput(e.target.value)}
              placeholder="https://github.com/owner/repo (hoặc .../tree/main/thu-muc, hoặc .../releases/tag/v1)"
              className="flex-1 rounded-lg border border-fc-control bg-white px-3 py-1.5 text-xs text-fc-text focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
            />
            <button
              type="button"
              onClick={() => void handleLoadReleaseAssets(false)}
              disabled={loadingRelease}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-fc-control hover:bg-fc-workspace text-xs font-bold text-fc-text disabled:opacity-50"
            >
              {loadingRelease ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>Quét toàn bộ MP3</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setGithubTokenOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 text-fc-muted hover:text-[var(--fc-study-primary)] font-semibold"
            >
              <KeyRound className="w-3 h-3" />
              <span>Cài GitHub Token (nếu gặp lỗi giới hạn 403 / repo riêng)</span>
              {githubTokenInput.trim() ? (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] font-bold text-[10px]">
                  Đã lưu token
                </span>
              ) : null}
              {githubTokenOpen ? (
                <ChevronUp className="w-3 h-3" />
              ) : (
                <ChevronDown className="w-3 h-3" />
              )}
            </button>

            {(releaseAssets.length > 0 || releaseLoadError) && (
              <button
                type="button"
                disabled={loadingRelease}
                onClick={() => void handleLoadReleaseAssets(true)}
                className="inline-flex items-center gap-1 text-fc-muted hover:text-[var(--fc-study-primary)] font-semibold disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Quét lại (bỏ cache)</span>
              </button>
            )}
          </div>

          {githubTokenOpen ? (
            <div className="rounded-lg border border-[var(--fc-ui-divider)] bg-white p-2.5 space-y-1.5">
              <p className="text-[11px] text-fc-muted leading-relaxed">
                Hệ thống tự động quét qua máy chủ dự phòng khi GitHub API giới hạn IP (HTTP 403).
                Nếu bạn chạy chế độ Demo hoặc muốn quét Repo riêng tư, hãy dán GitHub Personal Access
                Token (chỉ lưu trong trình duyệt này).
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  value={githubTokenInput}
                  onChange={(e) => setGithubTokenInput(e.target.value)}
                  placeholder="ghp_... hoặc github_pat_..."
                  autoComplete="off"
                  className="flex-1 rounded-lg border border-fc-control bg-[var(--fc-study-workspace)] px-2.5 py-1 text-xs text-fc-text focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
                <button
                  type="button"
                  disabled={loadingRelease}
                  onClick={() => {
                    saveGitHubApiToken(githubTokenInput);
                    if (releaseInput.trim()) {
                      void handleLoadReleaseAssets(true);
                    } else {
                      onNotify('success', 'Đã lưu GitHub Token vào trình duyệt.');
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                >
                  <Save className="w-3 h-3" />
                  <span>Lưu &amp; Quét lại</span>
                </button>
                {githubTokenInput.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setGithubTokenInput('');
                      saveGitHubApiToken('');
                      onNotify('info', 'Đã xóa GitHub Token khỏi trình duyệt.');
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg border border-fc-control hover:bg-[var(--fc-study-error-bg)] hover:text-[var(--fc-study-error)] text-[11px] font-bold text-fc-muted"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Xóa</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {releaseLoadError ? (
            <div className="rounded-lg border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] px-3 py-2 text-[11px] text-[var(--fc-study-error)] font-medium">
              {releaseLoadError}
            </div>
          ) : null}

          {repoGroups.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-bold text-fc-muted">
                Thư mục / Bộ sách trong repo:
              </span>
              <button
                type="button"
                onClick={() => setSelectedRepoGroupFilter('all')}
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                  selectedRepoGroupFilter === 'all'
                    ? 'bg-fc-rail text-white border-fc-rail'
                    : 'bg-white text-fc-text border-fc-control hover:bg-fc-workspace'
                }`}
              >
                Tất cả ({releaseAssets.length})
              </button>
              {repoGroups.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => setSelectedRepoGroupFilter(g.label)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    selectedRepoGroupFilter === g.label
                      ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                      : 'bg-white text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]'
                  }`}
                >
                  {g.sourceKind === 'release' ? '🏷️' : '📁'} {g.label} ({g.count})
                </button>
              ))}
            </div>
          ) : null}

          {filteredReleaseAssets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1 max-h-28 overflow-y-auto">
              {filteredReleaseAssets.map((asset) => (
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-semibold text-[var(--fc-study-primary)]"
                  title={`${asset.groupLabel ? `[${asset.groupLabel}] ` : ''}${
                    tab === 'book'
                      ? 'Bấm để chọn làm MP3 cả truyện'
                      : 'Bấm để copy link file này'
                  }`}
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
            {releaseAssets.length > 1 && audioPool.length > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3 py-2 text-xs text-[var(--fc-ui-text)]">
                <span>
                  Đã nạp <b>{audioPool.length}</b> file MP3 vào Kho track (Tab 2). Chuyển sang{' '}
                  <b>2. Nhiều file MP3</b> để xem kho &amp; gắn từng chương/bài tập.
                </span>
                <button
                  type="button"
                  onClick={() => setTab('per_section')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold shrink-0"
                >
                  Mở Kho &amp; Gắn từng chương →
                </button>
              </div>
            ) : null}
            {/* Book MP3 URL + Intro/Outro + Auto-split controls */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
              <div className="md:col-span-5 space-y-1">
                <label className="block text-xs font-bold text-fc-text">
                  Link MP3 cả truyện
                </label>
                <input
                  type="url"
                  value={bookAudioUrl}
                  onChange={(e) => setBookAudioUrl(e.target.value)}
                  placeholder="https://github.com/.../releases/download/.../robin-hood.mp3"
                  className="w-full rounded-xl border border-fc-control px-3 py-2 text-xs text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="block text-[11px] font-bold text-fc-text">
                  Tổng dài
                </label>
                <input
                  type="text"
                  value={totalDurationInput}
                  onChange={(e) => setTotalDurationInput(e.target.value)}
                  placeholder="32:10"
                  className="w-full rounded-xl border border-fc-control px-2.5 py-2 text-xs text-[var(--fc-ui-text)] font-mono focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
              </div>

              <div className="md:col-span-1 space-y-1">
                <label
                  className="block text-[11px] font-bold text-fc-text"
                  title="Bỏ qua nhạc dạo hoặc lời giới thiệu đầu sách"
                >
                  Intro
                </label>
                <input
                  type="text"
                  value={introOffsetInput}
                  onChange={(e) => setIntroOffsetInput(e.target.value)}
                  placeholder="00:00"
                  className="w-full rounded-xl border border-fc-control px-2 py-2 text-xs text-[var(--fc-ui-text)] font-mono focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
              </div>

              <div className="md:col-span-1 space-y-1">
                <label
                  className="block text-[11px] font-bold text-fc-text"
                  title="Cắt bớt nhạc kết hoặc lời cảm ơn cuối sách"
                >
                  Outro
                </label>
                <input
                  type="text"
                  value={outroTrimInput}
                  onChange={(e) => setOutroTrimInput(e.target.value)}
                  placeholder="00:00"
                  className="w-full rounded-xl border border-fc-control px-2 py-2 text-xs text-[var(--fc-ui-text)] font-mono focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
              </div>

              <div className="md:col-span-3">
                <button
                  type="button"
                  onClick={() => void handleAutoSplitChapters()}
                  disabled={analyzing || sortedSections.length === 0}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-xs font-bold text-[var(--fc-study-pending)] disabled:opacity-50"
                >
                  {analyzing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wand2 className="w-4 h-4" />
                  )}
                  <span>Tự chia {includedCount} mục</span>
                </button>
              </div>
            </div>

            {/* Live Studio Audio Scrubber Bar (Tap-to-Mark) */}
            {resolvedStudioUrl ? (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/70 p-3 space-y-2">
                <audio
                  ref={studioAudioRef}
                  src={getInitialPlayableAudioUrl(resolvedStudioUrl)}
                  preload="metadata"
                  onLoadedMetadata={(e) => {
                    const dur = Math.round(e.currentTarget.duration || 0);
                    if (dur > 0) {
                      setStudioDurationSec(dur);
                      if (!totalDurationInput.trim()) {
                        setTotalDurationInput(formatAudioTimestamp(dur));
                      }
                    }
                  }}
                  onTimeUpdate={(e) => {
                    setStudioCurrentSec(e.currentTarget.currentTime);
                  }}
                  onEnded={() => setStudioPlaying(false)}
                  onError={() => {
                    setStudioPlaying(false);
                    setStudioError(
                      'Trình duyệt không phát trực tiếp được URL này (kiểm tra CORS/link).'
                    );
                  }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleStudioPlay()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-xs font-extrabold shadow-2xs shrink-0"
                  >
                    {studioPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Tạm dừng</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Nghe dò mốc</span>
                      </>
                    )}
                  </button>

                  <div className="inline-flex items-center gap-1 shrink-0">
                    {[-5, -1, 1, 5].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => seekStudioBy(delta)}
                        className="px-2 py-1 rounded-lg bg-white border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] text-[11px] font-bold text-[var(--fc-study-primary)]"
                      >
                        {delta > 0 ? `+${delta}s` : `${delta}s`}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 flex-1 min-w-[170px]">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, studioDurationSec || 100)}
                      step={1}
                      value={Math.min(
                        Math.floor(studioCurrentSec),
                        Math.max(1, studioDurationSec || 100)
                      )}
                      onChange={(e) => {
                        const target = Number(e.target.value);
                        if (studioAudioRef.current) {
                          studioAudioRef.current.currentTime = target;
                        }
                        setStudioCurrentSec(target);
                      }}
                      aria-label="Thanh dò giây audio cả truyện"
                      className="flex-1 accent-fc-primary cursor-pointer"
                    />
                    <span className="text-xs font-extrabold text-[var(--fc-ui-text)] font-mono tabular-nums shrink-0">
                      {formatAudioTimestamp(studioCurrentSec)}
                      {studioDurationSec > 0
                        ? ` / ${formatAudioTimestamp(studioDurationSec)}`
                        : ''}
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-0.5 bg-white p-0.5 rounded-lg border border-[var(--fc-study-selected-border)] shrink-0">
                    {[1, 1.5, 2].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setStudioRate(r);
                          if (studioAudioRef.current) {
                            studioAudioRef.current.playbackRate = r;
                          }
                        }}
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold tabular-nums ${
                          studioRate === r
                            ? 'bg-[var(--fc-study-primary)] text-white'
                            : 'text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]'
                        }`}
                      >
                        {r}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--fc-ui-text)]/80">
                  <span>
                    Mẹo: Bật tốc độ <strong>1.5x / 2x</strong> để rà tới đầu mỗi chương, rồi bấm{' '}
                    <strong>📍 Đặt bắt đầu</strong> ngay trên dòng chương đó!
                  </span>
                  {studioError ? (
                    <span className="font-semibold text-[var(--fc-study-error)]">{studioError}</span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Toolbar: Filter story-only + Cascade toggle + Paste Timestamp toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[var(--fc-study-workspace)] border border-[var(--fc-ui-divider)] rounded-xl px-3 py-2">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSelectStoryChaptersOnly}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-fc-control hover:border-[var(--fc-study-primary)]/45 text-[11px] font-bold text-fc-text"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                  <span>Chỉ chọn {storyChapterCount} chương truyện</span>
                </button>

                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-fc-text cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cascadeAdjacent}
                    onChange={(e) => setCascadeAdjacent(e.target.checked)}
                    className="rounded border-fc-control text-[var(--fc-study-primary)] focus:ring-[var(--fc-study-primary)]"
                  />
                  <span>Nối liền chương (End trước = Start sau)</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => setTimestampPasteOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                  timestampPasteOpen
                    ? 'bg-[var(--fc-study-primary)] border-[var(--fc-study-primary)] text-white'
                    : 'bg-white border-fc-control hover:border-[var(--fc-study-primary)]/45 text-fc-text'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Dán bảng mốc Timestamp</span>
              </button>
            </div>

            {timestampPasteOpen ? (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-white p-3 space-y-2">
                <div className="text-xs font-bold text-fc-text">
                  Dán danh sách mốc thời gian (mỗi dòng 1 chương — VD: <code className="font-mono bg-fc-workspace px-1 rounded">00:18 Chapter 1</code> hoặc <code className="font-mono bg-fc-workspace px-1 rounded">Chapter 2: 03:45</code>)
                </div>
                <textarea
                  rows={4}
                  value={timestampPasteText}
                  onChange={(e) => setTimestampPasteText(e.target.value)}
                  placeholder={'00:15 Chapter 1\n03:42 Chapter 2\n07:10 Chapter 3'}
                  className="w-full rounded-lg border border-fc-control px-3 py-2 text-xs font-mono text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTimestampPasteOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-fc-control text-xs font-bold text-fc-muted"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyPastedTimestamps}
                    className="px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-xs font-bold text-white"
                  >
                    Áp dụng bảng mốc
                  </button>
                </div>
              </div>
            ) : null}

            {analysisNote && (
              <div className="flex items-start gap-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-3 py-2 text-xs text-[var(--fc-study-success-ink)]">
                <Sparkles className="w-4 h-4 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
                <span>{analysisNote}</span>
              </div>
            )}

            {/* Chapter timestamps table */}
            <div className="overflow-x-auto rounded-xl border border-[var(--fc-ui-divider)] max-h-[380px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[var(--fc-study-workspace)] border-b border-[var(--fc-ui-divider)] text-fc-muted">
                    <th className="px-2.5 py-2.5 font-bold w-10 text-center">Áp dụng</th>
                    <th className="px-3 py-2.5 font-bold">Mục / Vai trò</th>
                    <th className="px-2.5 py-2.5 font-bold">Bắt đầu (mm:ss)</th>
                    <th className="px-2.5 py-2.5 font-bold">Kết thúc (mm:ss)</th>
                    <th className="px-2.5 py-2.5 font-bold text-right">Đặt &amp; Nghe thử</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fc-divider">
                  {segments.map((seg) => {
                    const draft = timeDrafts[seg.sectionId] ?? {
                      start: formatAudioTimestamp(seg.startSec),
                      end: formatAudioTimestamp(seg.endSec),
                    };
                    const isStartPlaying = previewKey === `${seg.sectionId}:start`;
                    const isEndPlaying = previewKey === `${seg.sectionId}:end`;
                    const isStory = seg.role === 'story_chapter';
                    return (
                      <tr
                        key={seg.sectionId}
                        className={seg.included ? 'bg-white' : 'bg-[var(--fc-study-workspace)]/70 opacity-60'}
                      >
                        <td className="px-2.5 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={seg.included}
                            onChange={(e) =>
                              handleToggleInclude(seg.sectionId, e.target.checked)
                            }
                            className="rounded border-fc-control text-[var(--fc-study-primary)] focus:ring-[var(--fc-study-primary)]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-fc-text">{seg.title}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                isStory
                                  ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                                  : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
                              }`}
                            >
                              {isStory ? '📖 Chương truyện' : '📝 Phụ lục / BT'}
                            </span>
                          </div>
                          <div className="text-[11px] text-fc-muted">
                            {seg.wordCount} từ • Thời lượng:{' '}
                            {seg.included && seg.endSec > seg.startSec
                              ? formatAudioTimestamp(seg.endSec - seg.startSec)
                              : seg.included
                                ? 'Chưa gán'
                                : 'Bỏ qua (ẩn audio phía HS)'}
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'startSec', -5)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Lùi 5 giây"
                            >
                              -5s
                            </button>
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'startSec', -1)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Lùi 1 giây"
                            >
                              -1s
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
                              className="w-14 text-center font-mono rounded-lg border border-fc-control px-1 py-1 text-xs"
                            />
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'startSec', 1)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Tiến 1 giây"
                            >
                              +1s
                            </button>
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'startSec', 5)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Tiến 5 giây"
                            >
                              +5s
                            </button>
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'endSec', -5)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Lùi 5 giây"
                            >
                              -5s
                            </button>
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'endSec', -1)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Lùi 1 giây"
                            >
                              -1s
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
                              className="w-14 text-center font-mono rounded-lg border border-fc-control px-1 py-1 text-xs"
                            />
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'endSec', 1)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Tiến 1 giây"
                            >
                              +1s
                            </button>
                            <button
                              type="button"
                              disabled={!seg.included}
                              onClick={() => handleNudgeTime(seg.sectionId, 'endSec', 5)}
                              className="px-1 py-1 rounded bg-fc-workspace hover:bg-fc-divider text-[10px] font-bold text-fc-text disabled:opacity-40"
                              title="Tiến 5 giây"
                            >
                              +5s
                            </button>
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                            {resolvedStudioUrl ? (
                              <button
                                type="button"
                                disabled={!seg.included}
                                onClick={() => handleStampFromStudioCursor(seg.sectionId)}
                                title={`Gán mốc đang nghe (${formatAudioTimestamp(studioCurrentSec)}) làm Bắt đầu`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 text-[10px] font-extrabold text-[var(--fc-study-pending)] disabled:opacity-40"
                              >
                                <Crosshair className="w-3 h-3" />
                                <span>Đặt bắt đầu</span>
                              </button>
                            ) : null}

                            <button
                              type="button"
                              disabled={!seg.included || !bookAudioUrl.trim()}
                              onClick={() =>
                                void playSnippetPreview(
                                  `${seg.sectionId}:start`,
                                  bookAudioUrl.trim(),
                                  seg.startSec
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border disabled:opacity-40 ${
                                isStartPlaying
                                  ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                                  : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]'
                              }`}
                              title="Nghe 6 giây đầu chương"
                            >
                              {isStartPlaying ? (
                                <Square className="w-3 h-3" />
                              ) : (
                                <Play className="w-3 h-3" />
                              )}
                              <span>Đầu</span>
                            </button>

                            <button
                              type="button"
                              disabled={
                                !seg.included ||
                                !bookAudioUrl.trim() ||
                                seg.endSec <= seg.startSec + 2
                              }
                              onClick={() =>
                                void playSnippetPreview(
                                  `${seg.sectionId}:end`,
                                  bookAudioUrl.trim(),
                                  Math.max(seg.startSec, seg.endSec - 6)
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border disabled:opacity-40 ${
                                isEndPlaying
                                  ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                                  : 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
                              }`}
                              title="Nghe 6 giây cuối chương để kiểm tra điểm chuyển giao"
                            >
                              {isEndPlaying ? (
                                <Square className="w-3 h-3" />
                              ) : (
                                <Play className="w-3 h-3" />
                              )}
                              <span>Cuối</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
              <div className="inline-flex items-center gap-1.5 text-[11px] text-fc-muted">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  Chỉ các mục được tick mới hiện Audio cho học sinh; mục bỏ tick sẽ tự động ẩn trình phát.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-fc-control text-xs font-bold text-fc-text hover:bg-[var(--fc-study-workspace)]"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveBookAudio()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-xs font-bold text-white disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Lưu Audio &amp; Mốc chương</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 2-Mode Link Attachment Header (Auto 10s + Count Rules vs Manual) */}
            <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/40 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-[var(--fc-study-selected-border)]">
                  <button
                    type="button"
                    onClick={() => setLinkAttachMode('auto')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all ${
                      linkAttachMode === 'auto'
                        ? 'bg-[var(--fc-study-primary)] text-white shadow-2xs'
                        : 'text-fc-text hover:bg-fc-workspace'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Chế độ 1: Tự động (Nghe 10s đầu &amp; So số chương)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkAttachMode('manual')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all ${
                      linkAttachMode === 'manual'
                        ? 'bg-fc-rail text-white shadow-2xs'
                        : 'text-fc-text hover:bg-fc-workspace'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Chế độ 2: Gắn link thủ công</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-fc-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAllActivitiesForAudio}
                      onChange={(e) => setShowAllActivitiesForAudio(e.target.checked)}
                      className="rounded border-fc-control text-[var(--fc-study-primary)]"
                    />
                    <span>Hiện cả bài tập không ghi Listening</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setBulkUrlsPasteOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                      bulkUrlsPasteOpen
                        ? 'bg-[var(--fc-study-primary)] border-[var(--fc-study-primary)] text-white'
                        : 'bg-white border-fc-control hover:border-[var(--fc-study-primary)]/45 text-fc-text'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Dán hàng loạt link MP3</span>
                  </button>
                </div>
              </div>

              {linkAttachMode === 'auto' ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--fc-ui-text)]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={skipExtraIntroFile}
                        onChange={(e) => setSkipExtraIntroFile(e.target.checked)}
                        className="rounded border-fc-control text-[var(--fc-study-primary)]"
                      />
                      <span>
                        Nếu số file = Số chương truyện + 1 (dư 1 file): tự bỏ qua File 1 (thường là Giới thiệu sách)
                      </span>
                    </label>
                    <span className="text-[11px] font-bold text-[var(--fc-study-primary)]">
                      Sách hiện có {storyChapterCount} chương truyện
                    </span>
                  </div>
                  {manualAnchorCount > 0 ? (
                    <div className="text-[11px] font-semibold text-[var(--fc-study-success-ink)] bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 rounded-lg px-2.5 py-1">
                      🔒 Đang có <b>{manualAnchorCount}</b> link đã gắn thủ công — khi bấm Tự động, các link này được <b>giữ nguyên làm mỏ neo</b> để lọc đúng bộ sách &amp; suy ra các ô còn trống!
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="text-[11px] text-fc-muted font-medium">
                  Chế độ thủ công: Bạn tự chọn track từ Kho hoặc dán trực tiếp URL MP3 vào từng Chương / Bài nghe bên dưới mà không tự động ghi đè.
                </p>
              )}
            </div>

            {aiListeningProgress ? (
              <div className="rounded-xl border border-[var(--fc-study-primary)]/45 bg-[var(--fc-study-selected)] px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-[var(--fc-ui-text)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--fc-study-primary)] shrink-0" />
                <span>{aiListeningProgress}</span>
              </div>
            ) : null}

            {bulkUrlsPasteOpen ? (
              <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-white p-3 space-y-2">
                <div className="text-xs font-bold text-fc-text">
                  Dán danh sách URL MP3 (mỗi dòng 1 link)
                  {linkAttachMode === 'auto'
                    ? ' — Tự động nghe 10 giây đầu + so sánh số chương/tên file:'
                    : ' — Nạp vào Kho để tự gắn thủ công:'}
                </div>
                <textarea
                  rows={4}
                  value={bulkUrlsPasteText}
                  onChange={(e) => setBulkUrlsPasteText(e.target.value)}
                  placeholder={
                    'https://cdn.example.com/robin-hood-01-intro.mp3\nhttps://cdn.example.com/robin-hood-02-ch01.mp3\nhttps://cdn.example.com/robin-hood-03-ch02.mp3'
                  }
                  className="w-full rounded-lg border border-fc-control px-3 py-2 text-xs font-mono text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                />
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setBulkUrlsPasteOpen(false)}
                    className="px-3 py-1.5 rounded-lg border border-fc-control text-xs font-bold text-fc-muted"
                  >
                    Đóng
                  </button>
                  {linkAttachMode === 'auto' ? (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(aiListeningProgress)}
                        onClick={() => handleApplyBulkPastedUrls('rules')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-primary)]/45 text-xs font-bold text-[var(--fc-study-primary)] disabled:opacity-50"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>Khớp nhanh theo Số chương &amp; Tên file</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(aiListeningProgress)}
                        onClick={() => handleApplyBulkPastedUrls('ai_10s')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-xs font-bold text-white disabled:opacity-50"
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        <span>Nghe 10s đầu AI &amp; Tự gắn</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApplyBulkPastedUrls('manual')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-fc-rail hover:bg-fc-rail-hover text-xs font-bold text-white"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Nạp vào Kho track để tự gắn</span>
                    </button>
                  )}
                </div>
              </div>
            ) : null}

            {skippedIntroBanner ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--fc-study-pending-bg)] border border-[var(--fc-study-pending)]/30 px-3 py-2 text-xs text-[var(--fc-study-pending)]">
                <span>
                  <b>ℹ️ Đã bỏ qua File mở đầu:</b> {skippedIntroBanner.reason}
                </span>
                {(() => {
                  const introSec = sortedSections.find((s) =>
                    /^(?:introduction|book\s*brief|prologue)\b/i.test(s.title.trim())
                  );
                  if (!introSec) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setPerSectionUrls((prev) => ({
                          ...prev,
                          [introSec.id]: skippedIntroBanner.url,
                        }));
                        setSkippedIntroBanner(null);
                        onNotify('info', `Đã gắn "${skippedIntroBanner.name}" vào mục "${introSec.title}".`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-pending-bg)] border border-fc-pending text-[11px] font-bold text-[var(--fc-study-pending)] shrink-0"
                    >
                      Gắn vào &ldquo;{introSec.title}&rdquo; nếu muốn
                    </button>
                  );
                })()}
              </div>
            ) : null}

            {matchSummaryNote ? (
              <div className="flex items-start gap-2 rounded-xl bg-[var(--fc-study-success-bg)] border border-[var(--fc-study-success)]/25 px-3 py-2 text-xs text-[var(--fc-study-success-ink)]">
                <Sparkles className="w-4 h-4 text-[var(--fc-study-success)] shrink-0 mt-0.5" />
                <span>{matchSummaryNote}</span>
              </div>
            ) : null}

            {audioPool.length > 0 ? (() => {
              const assignedSet = new Set<string>([
                ...Object.values(perSectionUrls).map((u) => u.trim()).filter(Boolean),
                ...Object.values(perActivityUrls).map((u) => u.trim()).filter(Boolean),
              ]);
              const normalizedSearch = poolSearchQuery.trim().toLowerCase();
              const visiblePool = audioPool.filter((c) => {
                if (
                  selectedRepoGroupFilter !== 'all' &&
                  c.groupLabel &&
                  c.groupLabel !== selectedRepoGroupFilter
                ) {
                  return false;
                }
                if (normalizedSearch) {
                  const hay = `${c.name} ${c.groupLabel ?? ''} ${c.repoPath ?? ''}`.toLowerCase();
                  if (!hay.includes(normalizedSearch)) return false;
                }
                return true;
              });
              const unassignedPoolCount = audioPool.filter(
                (c) => !assignedSet.has(c.url.trim())
              ).length;
              return (
                <div className="rounded-xl border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/40 overflow-hidden">
                  <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[var(--fc-ui-text)]">
                    <button
                      type="button"
                      onClick={() => setAudioPoolOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 hover:text-[var(--fc-study-primary)]"
                    >
                      <Music className="w-3.5 h-3.5 text-[var(--fc-study-primary)]" />
                      <span>
                        Kho track đã nạp ({visiblePool.length}
                        {visiblePool.length !== audioPool.length
                          ? ` / ${audioPool.length}`
                          : ''}{' '}
                        file • {assignedSet.size} đã gắn • {unassignedPoolCount} chưa gắn)
                      </span>
                      {audioPoolOpen ? (
                        <ChevronUp className="w-4 h-4 text-[var(--fc-study-primary)]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--fc-study-primary)]" />
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedRepoGroupFilter !== 'all' ? (
                        <button
                          type="button"
                          onClick={() => setSelectedRepoGroupFilter('all')}
                          className="px-2 py-1 rounded-lg bg-[var(--fc-study-pending-bg)] hover:bg-fc-pending-bg border border-[var(--fc-study-pending)]/30 text-[11px] font-bold text-[var(--fc-study-pending)]"
                          title="Đang lọc theo 1 thư mục/bộ sách — bấm để hiện toàn bộ kho"
                        >
                          Đang lọc: {selectedRepoGroupFilter} (Hiện hết {audioPool.length})
                        </button>
                      ) : null}
                      {linkAttachMode === 'auto' ? (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(aiListeningProgress)}
                            onClick={() => handleAutoMatchCandidates(audioPool)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[11px] font-bold text-[var(--fc-study-primary)] disabled:opacity-50"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>Khớp quy tắc</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(aiListeningProgress)}
                            onClick={() => void handleAiListen10sAndAutoMatch(audioPool)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-white text-[11px] font-bold disabled:opacity-50"
                          >
                            <Headphones className="w-3 h-3" />
                            <span>Nghe 10s đầu AI &amp; Khớp</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                  {audioPoolOpen ? (
                    <div className="px-3 pb-2.5 pt-1.5 border-t border-fc-selected-border space-y-2">
                      {audioPool.length > 8 ? (
                        <input
                          type="text"
                          value={poolSearchQuery}
                          onChange={(e) => setPoolSearchQuery(e.target.value)}
                          placeholder="Tìm nhanh file trong kho theo tên hoặc thư mục..."
                          className="w-full rounded-lg border border-[var(--fc-study-selected-border)] bg-white px-2.5 py-1 text-[11px] text-fc-text focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                        />
                      ) : null}
                      {visiblePool.length === 0 ? (
                        <div className="text-[11px] text-fc-muted py-2 text-center">
                          Không có file nào khớp bộ lọc hiện tại.{' '}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRepoGroupFilter('all');
                              setPoolSearchQuery('');
                            }}
                            className="text-[var(--fc-study-primary)] font-bold underline"
                          >
                            Hiện toàn bộ {audioPool.length} file
                          </button>
                        </div>
                      ) : (
                        <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {visiblePool.map((cand) => {
                            const isUsed = assignedSet.has(cand.url.trim());
                            const poolPlayKey = `pool:${cand.url}`;
                            const isPoolPlaying = previewKey === poolPlayKey;
                            return (
                              <div
                                key={cand.url}
                                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                                  isUsed
                                    ? 'bg-[var(--fc-study-success-bg)]/70 border-[var(--fc-study-success)]/25 text-[var(--fc-study-success-ink)]'
                                    : 'bg-white border-[var(--fc-ui-divider)] text-fc-text'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="truncate font-semibold" title={cand.name}>
                                    {isUsed ? '✓ ' : ''}
                                    {cand.name}
                                  </div>
                                  {cand.groupLabel ? (
                                    <div
                                      className="truncate text-[10px] text-fc-muted"
                                      title={cand.repoPath || cand.groupLabel}
                                    >
                                      📁 {cand.groupLabel}
                                    </div>
                                  ) : null}
                                  {cand.spokenTranscript ? (
                                    <div
                                      className="truncate text-[10px] italic text-[var(--fc-study-primary)]"
                                      title={cand.spokenTranscript}
                                    >
                                      🎙️ &ldquo;{cand.spokenTranscript}&rdquo;
                                    </div>
                                  ) : null}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void playSnippetPreview(poolPlayKey, cand.url, 0)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold shrink-0 ${
                                    isPoolPlaying
                                      ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                                      : 'bg-[var(--fc-study-selected)] hover:bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                                  }`}
                                >
                                  {isPoolPlaying ? (
                                    <>
                                      <Square className="w-2.5 h-2.5" />
                                      <span>Dừng</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="w-2.5 h-2.5" />
                                      <span>Nghe</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })() : null}

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {sortedSections.map((sec, idx) => {
                const isStory = isDefaultStoryAudioSection(sec);
                const secActs = activitiesBySectionId.get(sec.id) ?? [];
                const visibleActs = showAllActivitiesForAudio
                  ? secActs
                  : secActs.filter(
                      (a) =>
                        isListeningReadingActivity(a) ||
                        Boolean((perActivityUrls[a.id] ?? '').trim())
                    );
                const curUrl = perSectionUrls[sec.id] ?? '';
                const isPlaying = previewKey === `sec:${sec.id}`;
                return (
                  <div
                    key={sec.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      isStory
                        ? 'border-[var(--fc-ui-divider)] bg-white'
                        : 'border-[var(--fc-ui-divider)]/80 bg-[var(--fc-study-workspace)]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-bold text-fc-text truncate">
                          #{idx + 1} • {sec.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                            isStory
                              ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)]'
                              : visibleActs.length > 0
                                ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25'
                                : 'bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
                          }`}
                        >
                          {isStory
                            ? '📖 Chương truyện'
                            : visibleActs.length > 0
                              ? `🎧 Có ${visibleActs.length} bài nghe`
                              : '📝 Phụ lục / BT'}
                        </span>
                      </div>
                      <span className="text-[11px] text-fc-muted">
                        {sec.word_count ?? 0} từ
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {audioPool.length > 0 ? (
                        <select
                          value={
                            audioPool.some((c) => c.url === curUrl.trim()) ? curUrl.trim() : ''
                          }
                          onChange={(e) =>
                            setPerSectionUrls((prev) => ({
                              ...prev,
                              [sec.id]: e.target.value,
                            }))
                          }
                          className="max-w-[200px] rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)]/60 px-2 py-1.5 text-[11px] font-semibold text-[var(--fc-ui-text)]"
                          title="Chọn nhanh từ kho track đã nạp"
                        >
                          <option value="">-- Chọn từ kho track --</option>
                          {audioPool.map((c) => (
                            <option key={c.url} value={c.url}>
                              {repoGroups.length > 1 && c.groupLabel
                                ? `[${c.groupLabel}] ${c.name}`
                                : c.name}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <input
                        type="url"
                        value={curUrl}
                        onChange={(e) =>
                          setPerSectionUrls((prev) => ({
                            ...prev,
                            [sec.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          isStory
                            ? 'https://.../chapter-1.mp3'
                            : 'Để trống nếu mục này không có audio riêng'
                        }
                        className="flex-1 min-w-[180px] rounded-lg border border-fc-control bg-white px-3 py-1.5 text-xs text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fc-study-primary)]"
                      />
                      {curUrl.trim() ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void playSnippetPreview(`sec:${sec.id}`, curUrl.trim(), 0)
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border shrink-0 ${
                              isPlaying
                                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                                : 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]'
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
                                <span>Nghe</span>
                              </>
                            )}
                          </button>
                          <select
                            value=""
                            onChange={(e) => {
                              const destSecId = e.target.value;
                              if (!destSecId || destSecId === sec.id) return;
                              const movingUrl = curUrl.trim();
                              const destSec = sortedSections.find((s) => s.id === destSecId);
                              setPerSectionUrls((prev) => ({
                                ...prev,
                                [sec.id]: '',
                                [destSecId]: movingUrl,
                              }));
                              onNotify(
                                'info',
                                `Đã chuyển audio từ "${sec.title}" sang "${destSec?.title ?? 'mục khác'}". Nhớ bấm Lưu bên dưới.`
                              );
                            }}
                            className="max-w-[140px] rounded-lg border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)] px-2 py-1.5 text-[11px] font-semibold text-fc-text shrink-0"
                            title="Di chuyển link audio này sang chương/mục khác"
                          >
                            <option value="">Chuyển sang mục...</option>
                            {sortedSections
                              .filter((s) => s.id !== sec.id)
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  → {s.title}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setPerSectionUrls((prev) => ({
                                ...prev,
                                [sec.id]: '',
                              }))
                            }
                            title="Gỡ audio khỏi mục này"
                            className="p-1.5 rounded-lg border border-[var(--fc-study-error)]/25 bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      ) : null}
                    </div>

                    {visibleActs.length > 0 ? (
                      <div className="pl-3 ml-1 border-l-2 border-[var(--fc-study-pending)]/30 space-y-2 pt-1">
                        {visibleActs.map((act) => {
                          const actUrl = perActivityUrls[act.id] ?? '';
                          const isActPlaying = previewKey === `act:${act.id}`;
                          return (
                            <div
                              key={act.id}
                              className="rounded-lg bg-[var(--fc-study-pending-bg)]/50 border border-[var(--fc-study-pending)]/25 p-2 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[var(--fc-study-pending)]">
                                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                                  <Headphones className="w-3.5 h-3.5 text-[var(--fc-study-pending)] shrink-0" />
                                  <span className="truncate">
                                    Bài tập: {act.title?.trim() || act.instruction.slice(0, 60)}
                                  </span>
                                </span>
                                <span className="text-[10px] font-semibold text-[var(--fc-study-pending)] shrink-0">
                                  {act.activity_type}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {audioPool.length > 0 ? (
                                  <select
                                    value={
                                      audioPool.some((c) => c.url === actUrl.trim())
                                        ? actUrl.trim()
                                        : ''
                                    }
                                    onChange={(e) =>
                                      setPerActivityUrls((prev) => ({
                                        ...prev,
                                        [act.id]: e.target.value,
                                      }))
                                    }
                                    className="max-w-[190px] rounded-lg border border-[var(--fc-study-pending)]/30 bg-white px-2 py-1 text-[11px] font-semibold text-[var(--fc-study-pending)]"
                                  >
                                    <option value="">-- Chọn track bài nghe --</option>
                                    {audioPool.map((c) => (
                                      <option key={c.url} value={c.url}>
                                        {repoGroups.length > 1 && c.groupLabel
                                          ? `[${c.groupLabel}] ${c.name}`
                                          : c.name}
                                      </option>
                                    ))}
                                  </select>
                                ) : null}
                                <input
                                  type="url"
                                  value={actUrl}
                                  onChange={(e) =>
                                    setPerActivityUrls((prev) => ({
                                      ...prev,
                                      [act.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="https://.../listening-exercise.mp3"
                                  className="flex-1 min-w-[160px] rounded-lg border border-[var(--fc-study-pending)]/30 bg-white px-2.5 py-1 text-[11px] text-[var(--fc-ui-text)] focus:outline-none focus:ring-2 focus:ring-fc-pending"
                                />
                                {actUrl.trim() ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void playSnippetPreview(`act:${act.id}`, actUrl.trim(), 0)
                                      }
                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border shrink-0 ${
                                        isActPlaying
                                          ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35'
                                          : 'bg-white text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30 hover:bg-[var(--fc-study-pending-bg)]'
                                      }`}
                                    >
                                      {isActPlaying ? (
                                        <>
                                          <Square className="w-2.5 h-2.5" />
                                          <span>Dừng</span>
                                        </>
                                      ) : (
                                        <>
                                          <Play className="w-2.5 h-2.5" />
                                          <span>Nghe</span>
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPerActivityUrls((prev) => ({
                                          ...prev,
                                          [act.id]: '',
                                        }))
                                      }
                                      title="Gỡ audio khỏi bài tập này"
                                      className="p-1 rounded-lg border border-[var(--fc-study-error)]/25 bg-white text-[var(--fc-study-error)] hover:bg-[var(--fc-study-error-bg)] shrink-0"
                                    >
                                      <Trash2 className="w-2.5 h-2.5" />
                                    </button>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--fc-ui-divider)]">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-fc-control text-xs font-bold text-fc-text hover:bg-[var(--fc-study-workspace)]"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => void handleSavePerSectionAudio()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] text-xs font-bold text-white disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Lưu MP3 chương &amp; bài nghe</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
