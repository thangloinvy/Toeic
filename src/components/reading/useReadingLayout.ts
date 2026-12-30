import type { ReadingPreview } from './useReadingBookPreview';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SplitLayoutChoice } from './ReadingChapterStoryPanel';
import { loadStudentDisplayPrefs, saveStudentDisplayPrefs, subscribeStudentDisplayPrefs } from '../../utils/studentDisplayPrefs';

interface Options {
  preview: ReadingPreview | undefined;
}

export function useReadingLayout({ preview }: Options) {
  const toolsDialog = useRef<HTMLDialogElement>(null);
  const [splitLayoutChoice, setSplitLayoutChoice] =
    useState<SplitLayoutChoice>('balanced');
  const [splitRatioPct, setSplitRatioPct] = useState<number>(
    () => loadStudentDisplayPrefs().splitRatioPct
  );
  const [hideIllustrations, setHideIllustrations] = useState<boolean>(
    () => loadStudentDisplayPrefs().hideIllustrations
  );
  const [teacherFeedbackOpen, setTeacherFeedbackOpen] = useState<boolean>(true);
  const [reviewConfirmedBySection, setReviewConfirmedBySection] = useState<Record<string, boolean>>({});
  const [isReadingFullscreen, setIsReadingFullscreen] = useState<boolean>(false);
  const readingRootRef = useRef<HTMLDivElement | null>(null);
  const spreadGridRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setIsReadingFullscreen(Boolean(fsEl && readingRootRef.current && fsEl === readingRootRef.current));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isReadingFullscreen && !toolsDialog.current?.open) {
        const doc = document as Document & { webkitFullscreenElement?: Element | null };
        if (!(doc.fullscreenElement ?? doc.webkitFullscreenElement)) {
          setIsReadingFullscreen(false);
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isReadingFullscreen]);

  const toggleReadingFullscreen = useCallback(() => {
    const el = readingRootRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const fsEl = doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
    if (isReadingFullscreen) {
      if (fsEl) {
        try {
          const res = doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
          if (res && typeof (res as Promise<void>).catch === 'function') {
            (res as Promise<void>).catch(() => {});
          }
        } catch {
          // ignore exit errors
        }
      }
      setIsReadingFullscreen(false);
    } else {
      setIsReadingFullscreen(true);
      try {
        const req = el?.requestFullscreen?.() ?? el?.webkitRequestFullscreen?.();
        if (req && typeof (req as Promise<void>).catch === 'function') {
          (req as Promise<void>).catch(() => {});
        }
      } catch {
        // CSS fullscreen fallback remains active
      }
    }
  }, [isReadingFullscreen]);

  useEffect(() => {
    return subscribeStudentDisplayPrefs((next) => {
      setHideIllustrations(next.hideIllustrations);
      setSplitRatioPct(next.splitRatioPct);
    });
  }, []);

  const updateSplitRatioPct = useCallback((nextRaw: number) => {
    if (preview) return setSplitRatioPct(nextRaw);
    const saved = saveStudentDisplayPrefs({ splitRatioPct: nextRaw });
    setSplitRatioPct(saved.splitRatioPct);
  }, [preview]);

  const toggleHideIllustrations = useCallback(() => {
    setHideIllustrations((prev) => {
      if (preview) return !prev;
      const saved = saveStudentDisplayPrefs({ hideIllustrations: !prev });
      return saved.hideIllustrations;
    });
  }, [preview]);

  const handleChangeSplitLayoutChoice = useCallback(
    (next: SplitLayoutChoice) => {
      setSplitLayoutChoice(next);
      if (next === 'balanced') updateSplitRatioPct(54);
      else if (next === 'story_wide') updateSplitRatioPct(65);
    },
    [updateSplitRatioPct]
  );

  const [tabletSplitTopPct, setTabletSplitTopPct] = useState<number>(46);
  const isTabletSplit = () =>
    typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1024;

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      draggingSplitRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = isTabletSplit() ? 'row-resize' : 'col-resize';
    },
    []
  );

  const handleSplitPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingSplitRef.current || !spreadGridRef.current) return;
      const rect = spreadGridRef.current.getBoundingClientRect();
      if (isTabletSplit()) {
        if (rect.height <= 0) return;
        const pct = Math.min(74, Math.max(26, ((e.clientY - rect.top) / rect.height) * 100));
        setTabletSplitTopPct(Math.round(pct));
        return;
      }
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      updateSplitRatioPct(pct);
    },
    [updateSplitRatioPct]
  );

  const handleSplitPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return;
    draggingSplitRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };
  }, []);

  return { setTeacherFeedbackOpen, toolsDialog, splitLayoutChoice, setSplitLayoutChoice, readingRootRef,
    isReadingFullscreen, toggleReadingFullscreen, teacherFeedbackOpen, reviewConfirmedBySection,
    setReviewConfirmedBySection, hideIllustrations, toggleHideIllustrations,
    handleChangeSplitLayoutChoice, spreadGridRef, splitRatioPct, tabletSplitTopPct,
    handleSplitPointerDown, handleSplitPointerMove, handleSplitPointerUp, updateSplitRatioPct };
}
