import React, { useCallback, useEffect, useRef, useState } from 'react';
import { dataService } from '../../services/dataService';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import { writingService } from '../../services/modules/writingService';
import { structureClinicService } from '../../services/modules/structureClinicService';
import { speakingService } from '../../services/modules/speakingService';
import { speedReadingService } from '../../services/modules/speedReadingService';
import { issueReportService } from '../../services/modules/issueReportService';
import { listeningRedoService } from '../../services/modules/listeningRedoService';
import { errorRedoService } from '../../services/modules/errorRedoService';
import { videoWorksheetService } from '../../services/modules/videoWorksheetService';
import { journeyRailsService } from '../../services/modules/journeyRailsService';
import type { StudentVideoWorksheetSummary } from '../../types/videoWorksheet';
import { feedbackReceiptService } from '../../services/modules/feedbackReceiptService';
import { ErrorRedoTaskRecord, ListeningRedoWithSubmission, ProgressCalculationResult, QuestionIssueReportRecord, SpeedReadingAttemptRecord, SpeedReadingTaskRecord, StudentFeedbackNotificationRecord, StudentHubPayload, StudentJourneyRailRecord, StudentReadingBookSummary, StudentSpeakingHubTaskItem, StudentStructureClinicItem, StudentWeaknessProfilePayload, StudentWritingHubTaskItem } from '../../types';
import { withTimeout } from './studentHubHelpers';

interface Options {
  readingBooksRequest: React.RefObject<number>;
  setReadingBooksState: React.Dispatch<React.SetStateAction<"error" | "loading" | "ready" | "idle">>;
  setReadingBooks: React.Dispatch<React.SetStateAction<StudentReadingBookSummary[]>>;
  feedbackRequest: React.RefObject<number>;
  knownNotifKeysRef: React.RefObject<Set<string>>;
  setFeedbackNotifications: React.Dispatch<React.SetStateAction<StudentFeedbackNotificationRecord[]>>;
  setLiveFeedbackToast: React.Dispatch<React.SetStateAction<StudentFeedbackNotificationRecord | null>>;
  extrasRequest: React.RefObject<number>;
  setExtrasState: React.Dispatch<React.SetStateAction<"loading" | "ready" | "partial">>;
  setVideoWorksheetError: React.Dispatch<React.SetStateAction<string | null>>;
  setJourneyRails: React.Dispatch<React.SetStateAction<StudentJourneyRailRecord[]>>;
  setErrorRedos: React.Dispatch<React.SetStateAction<ErrorRedoTaskRecord[]>>;
  hubData: StudentHubPayload | null;
  setLoadingWeakness: React.Dispatch<React.SetStateAction<boolean>>;
  setWeaknessProfile: React.Dispatch<React.SetStateAction<StudentWeaknessProfilePayload | null>>;
  setProgressResult: React.Dispatch<React.SetStateAction<ProgressCalculationResult | null>>;
}

export function useStudentHubData({ readingBooksRequest, setReadingBooksState, setReadingBooks, feedbackRequest, knownNotifKeysRef,
  setFeedbackNotifications, setLiveFeedbackToast, extrasRequest, setExtrasState,
  setVideoWorksheetError, setJourneyRails, setErrorRedos, hubData, setLoadingWeakness,
  setWeaknessProfile, setProgressResult }: Options) {
  const [studentIssueReports, setStudentIssueReports] = useState<QuestionIssueReportRecord[]>([]);
  const [listeningRedos, setListeningRedos] = useState<ListeningRedoWithSubmission[]>([]);
  const [videoWorksheets, setVideoWorksheets] = useState<{ studentId: string; items: StudentVideoWorksheetSummary[] } | null>(null);
  const [videoLoading, setVideoLoading] = useState(true);
  const [hasSpeedPractice, setHasSpeedPractice] = useState(false);
  // Unified 6-module payloads
  const [writingTasks, setWritingTasks] = useState<StudentWritingHubTaskItem[]>([]);
  const [structureClinics, setStructureClinics] = useState<StudentStructureClinicItem[]>([]);
  const [speakingTasks, setSpeakingTasks] = useState<StudentSpeakingHubTaskItem[]>([]);
  const [speedTasks, setSpeedTasks] = useState<SpeedReadingTaskRecord[]>([]);
  const [speedAttempts, setSpeedAttempts] = useState<SpeedReadingAttemptRecord[]>([]);
  // A live session intentionally does not retain the student's PIN.
  const canLoadStudentData = useCallback((pin: string, studentId?: string | null) => {
    const session = getSavedStudentSessionSync();
    if (session && studentId && session.studentId !== studentId) return false;
    return Boolean(pin.trim() || (studentId && session?.sessionToken));
  }, []);

  // Books and StoryScene artwork can render independently of the other tasks.
  const loadReadingBooks = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const request = ++readingBooksRequest.current;
      setReadingBooksState('loading');
      try {
        const books = await dataService.getStudentReadingBooks(pinToUse, {
          onSummary: (summaries) => {
            if (request !== readingBooksRequest.current) return;
            setReadingBooks(Array.isArray(summaries) ? summaries : []);
          },
        });
        if (request !== readingBooksRequest.current) return;
        setReadingBooks(Array.isArray(books) ? books : []);
        setReadingBooksState('ready');
      } catch (err) {
        if (request !== readingBooksRequest.current) return;
        console.warn('[StudentHub] Reading books fallback:', err);
        setReadingBooks([]);
        setReadingBooksState('error');
      }
    },
    [canLoadStudentData]
  );

  const loadFeedback = useCallback(async (studentId: string, announceNew = false) => {
    const request = ++feedbackRequest.current;
    try {
      const rows = await feedbackReceiptService.fetchStudentFeedbackNotifications(studentId);
      if (request !== feedbackRequest.current) return;
      const known = knownNotifKeysRef.current;
      const unseen = announceNew && rows.find(row => !row.seen_at && !known.has(`${row.id}:${row.sent_at}`));
      rows.forEach(row => known.add(`${row.id}:${row.sent_at}`));
      setFeedbackNotifications(rows);
      if (unseen) setLiveFeedbackToast(unseen);
    } catch (error) {
      if (request === feedbackRequest.current) console.warn('[StudentHub] Feedback unavailable:', error);
    }
  }, []);

  const loadUnifiedExtras = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const request = ++extrasRequest.current;
      setExtrasState('loading');
      if (stuId) {
        // Reports and feedback populate the bell, not the assignment list.
        void loadFeedback(stuId);
        void issueReportService.listStudentReports(stuId)
          .then(rows => {
            if (request === extrasRequest.current) setStudentIssueReports(rows);
          })
          .catch(() => {
            if (request === extrasRequest.current) setStudentIssueReports([]);
          });
        setVideoWorksheetError(null);
        setVideoLoading(true);
        void withTimeout(videoWorksheetService.listStudent(stuId), 8_000, 'Không tải được phiếu video.')
          .then((items) => {
            if (request === extrasRequest.current) setVideoWorksheets({ studentId: stuId, items });
          })
          .catch(() => {
            if (request === extrasRequest.current) setVideoWorksheetError(stuId);
          }).finally(() => {
            if (request === extrasRequest.current) setVideoLoading(false);
          });
        void journeyRailsService
          .fetchStudentRails(stuId)
          .then((rows) => {
            if (request === extrasRequest.current) setJourneyRails(rows);
          })
          .catch(() => {
            if (request === extrasRequest.current) setJourneyRails([]);
          });
      }
      const results = await Promise.allSettled([
        writingService.getStudentWritingHub(pinToUse, {
          studentId: stuId,
        }),
        structureClinicService.getStudentStructureClinics(pinToUse, {
          studentId: stuId ?? undefined,
        }),
        speakingService.getStudentSpeakingHub(pinToUse, {
          studentId: stuId,
        }),
        speedReadingService.getStudentSpeedReadingHub(pinToUse, {
          studentId: stuId,
        }),
        stuId ? listeningRedoService.fetchStudentRedos(stuId) : Promise.resolve([]),
        stuId ? errorRedoService.fetchStudentTasks(stuId) : Promise.resolve([]),
      ]);

      if (request !== extrasRequest.current) return;
      setExtrasState(results.some(r => r.status === 'rejected') ? 'partial' : 'ready');
      const [writingRes, clinicRes, speakingRes, speedRes, lrRes, erRes] = results;

      if (writingRes.status === 'fulfilled' && writingRes.value) {
        setWritingTasks(Array.isArray(writingRes.value.tasks) ? writingRes.value.tasks : []);
      } else {
        if (writingRes.status === 'rejected') {
          console.warn('[StudentHub] Writing hub fallback:', writingRes.reason);
        }
        setWritingTasks([]);
      }

      if (clinicRes.status === 'fulfilled' && clinicRes.value) {
        setStructureClinics(
          Array.isArray(clinicRes.value.clinics) ? clinicRes.value.clinics : []
        );
      } else {
        if (clinicRes.status === 'rejected') {
          console.warn('[StudentHub] Structure clinic fallback:', clinicRes.reason);
        }
        setStructureClinics([]);
      }

      if (speakingRes.status === 'fulfilled' && speakingRes.value) {
        setSpeakingTasks(
          Array.isArray(speakingRes.value.tasks) ? speakingRes.value.tasks : []
        );
      } else {
        if (speakingRes.status === 'rejected') {
          console.warn('[StudentHub] Speaking hub fallback:', speakingRes.reason);
        }
        setSpeakingTasks([]);
      }

      setHasSpeedPractice(speedRes.status === 'fulfilled' && Boolean(speedRes.value?.self_practice_tasks?.length));
      if (speedRes.status === 'fulfilled' && speedRes.value) {
        setSpeedTasks(
          Array.isArray(speedRes.value.assigned_tasks) ? speedRes.value.assigned_tasks : []
        );
        setSpeedAttempts(
          Array.isArray(speedRes.value.attempts) ? speedRes.value.attempts : []
        );
      } else {
        if (speedRes.status === 'rejected') {
          console.warn('[StudentHub] Speed reading fallback:', speedRes.reason);
        }
        setSpeedTasks([]);
        setSpeedAttempts([]);
      }

      if (lrRes.status === 'fulfilled' && Array.isArray(lrRes.value)) {
        setListeningRedos(lrRes.value);
      } else {
        setListeningRedos([]);
      }

      if (erRes.status === 'fulfilled' && Array.isArray(erRes.value)) {
        setErrorRedos(erRes.value);
      } else {
        setErrorRedos([]);
      }
    },
    [canLoadStudentData, loadFeedback]
  );

  // Realtime listener for 2-way Teacher Feedback notifications & Read Receipts
  useEffect(() => {
    const stuId = hubData?.student.id;
    if (!stuId) return;
    const unsub = feedbackReceiptService.subscribeStudentNotifications(
      stuId,
      (payload) => {
        void loadFeedback(stuId, !payload?.row && payload?.eventType === 'BROADCAST');
        const row = payload?.row;
        if (row && !row.seen_at) {
          knownNotifKeysRef.current.add(`${row.id}:${row.sent_at}`);
          setLiveFeedbackToast(row);
        }
      }
    );
    return unsub;
  }, [hubData?.student.id, loadFeedback]);

  const weaknessRequest = useRef(0);
  const milestoneRequest = useRef(0);
  const loadWeaknessProfile = useCallback(
    async (pinToUse: string, stuId?: string | null) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const request = ++weaknessRequest.current;
      setLoadingWeakness(true);
      try {
        const profile = await dataService.getStudentWeaknessProfile(pinToUse, {
          studentId: stuId,
        });
        if (request === weaknessRequest.current) setWeaknessProfile(profile);
      } catch (err) {
        console.warn('[StudentHub] Weakness profile fallback:', err);
      } finally {
        if (request === weaknessRequest.current) setLoadingWeakness(false);
      }
    },
    [canLoadStudentData]
  );

  // Reuse a pending progress read when returning to Today. Explicit refreshes
  // after a completed task still request new data, even during a slow response.
  const progressInFlight = useRef<{ student: string; request: number; done: Promise<void> } | null>(null);
  const loadMilestoneProgress = useCallback(
    async (pinToUse: string, stuId?: string | null, reusePending = false) => {
      if (!canLoadStudentData(pinToUse, stuId)) return;
      const current = progressInFlight.current;
      if (reusePending && stuId && current?.student === stuId && current.request === milestoneRequest.current) {
        return current.done;
      }
      const request = ++milestoneRequest.current;
      const done = dataService.getStudentProgressByPin(pinToUse, { studentId: stuId })
        .then(result => {
          if (request === milestoneRequest.current) setProgressResult(result);
        })
        .catch(err => console.warn('[StudentHub] Milestone progress fallback:', err))
        .finally(() => {
          if (progressInFlight.current?.request === request) progressInFlight.current = null;
        });
      if (stuId) progressInFlight.current = { student: stuId, request, done };
      return done;
    },
    [canLoadStudentData, setProgressResult]
  );

  const resetStudentData = useCallback(() => {
    extrasRequest.current++;
    feedbackRequest.current++;
    readingBooksRequest.current++;
    weaknessRequest.current++;
    milestoneRequest.current++;
    progressInFlight.current = null;
    knownNotifKeysRef.current.clear();
    setFeedbackNotifications([]);
    setLiveFeedbackToast(null);
    setStudentIssueReports([]);
    setReadingBooks([]);
    setReadingBooksState('idle');
    setVideoWorksheets(null);
    setVideoWorksheetError(null);
    setWritingTasks([]);
    setStructureClinics([]);
    setSpeakingTasks([]);
    setSpeedTasks([]);
    setSpeedAttempts([]);
    setListeningRedos([]);
    setErrorRedos([]);
    setJourneyRails([]);
    setWeaknessProfile(null);
    setProgressResult(null);
    setHasSpeedPractice(false);
    setLoadingWeakness(false);
  }, [extrasRequest, feedbackRequest, readingBooksRequest, knownNotifKeysRef,
    setFeedbackNotifications, setLiveFeedbackToast, setReadingBooks, setReadingBooksState,
    setVideoWorksheetError, setErrorRedos, setJourneyRails, setWeaknessProfile, setProgressResult]);

  return { videoWorksheets, loadReadingBooks, loadWeaknessProfile, loadUnifiedExtras, loadMilestoneProgress,
    resetStudentData, setVideoWorksheets, setStructureClinics, setSpeedAttempts, setListeningRedos,
    canLoadStudentData, writingTasks, speakingTasks, studentIssueReports, structureClinics,
    speedTasks, speedAttempts, listeningRedos, hasSpeedPractice, videoLoading };
}
