// Public demo API. Keep consumers on this lazy-loaded entry point.
export {
  type QuestionOutcomeSyncItem,
  type SyncQuestionOutcomesResult,
  demoSyncStudentQuestionOutcomes,
} from './demo/outcomes';
export {
  DEMO_STORE_KEY,
  makeId,
  upsertDemoLibraryEntryInSnap,
  loadDemoSnapshot,
  saveDemoSnapshot,
  resetDemoSnapshot,
  exportDemoSnapshotJson,
  importDemoSnapshotJson,
} from './demo/storage';
export {
  getDemoTeacherSession,
  loginDemoTeacher,
  logoutDemoTeacher,
} from './demo/auth';
export {
  demoGetAssignmentPublicInfo,
  demoStartStudentExam,
  demoResetAssignmentData,
  demoDeleteSingleSubmission,
  demoSubmitStudentExam,
} from './demo/exam';
export {
  demoLoginStudentHub,
} from './demo/studentHub';
export {
  demoSaveVocabGameSession,
  demoSaveAuditionSessionAnalytics,
  demoGetStudentAuditionHistory,
  demoGetTeacherStudentAuditionAnalytics,
} from './demo/audition';
export {
  demoListTeacherAuditionSongs,
  demoUpsertAuditionSong,
  demoDeleteAuditionSong,
  demoListStudentAuditionSongs,
  demoListTeacherAuditionAvatars,
  demoUpsertAuditionAvatar,
  demoDeleteAuditionAvatar,
  demoListTeacherAuditionDanceClips,
  demoUpsertAuditionDanceClip,
  demoDeleteAuditionDanceClip,
  demoGetStudentAuditionAssets,
} from './demo/auditionAssets';
export {
  demoGetStudentAuditionShopState,
  demoPurchaseAuditionShopItem,
  demoEquipAuditionShopItems,
  demoAwardAuditionMatchCoins,
  demoAwardVocabSrsStars,
  demoAwardVocabGameStars,
} from './demo/shop';
export {
  demoGetStudentVocabDeck,
  demoGradeVocabCardAsTeacher,
  demoGradeStudentVocabCard,
  demoFetchTeacherPedagogySettings,
  demoSaveTeacherPedagogySettings,
  demoFetchStudentPedagogySettings,
  demoSaveStudentVocabStudyDirection,
} from './demo/study';
export {
  demoGetStudentReadingBooks,
  demoGetReadingBookDetail,
  demoCheckReadingDialogue,
  demoSaveStudentReadingSection,
} from './demo/studentReading';
export {
  demoStudentRequestVocabCard,
  demoStudentAddSharedVocabWord,
  demoAddStudentVocabByPin,
  demoApprovePendingVocabCard,
  demoBulkApproveMatchedPendingCards,
  demoRejectPendingVocabCard,
  demoUpsertVocabLibraryItem,
  demoDeleteVocabLibraryItem,
  demoAssignLibraryItemsToStudents,
} from './demo/vocabulary';
export {
  demoSeedEllisIslandBook,
  demoImportReadingBookBulk,
  demoUpsertReadingBook,
  demoUpdateReadingBookAssignedStudents,
  demoDeleteReadingBook,
  demoUpsertReadingSection,
  demoDeleteReadingSection,
  demoDeleteAllBookSections,
  demoReorderReadingSections,
  demoSafeDeleteReadingSections,
  demoSafeMoveReadingSectionsToNewBook,
  demoUpsertReadingActivity,
  demoDeleteReadingActivity,
  demoUpdateReadingActivityAnswerKey,
  demoBulkApplyReadingAnswerKeys,
  demoReviewReadingSubmission,
  demoResetReadingSubmission,
} from './demo/teacherReading';
export {
  demoVerifyErrorBankItem,
  demoUpdateErrorBankTags,
  demoBulkVerifyErrorBankItems,
  demoBackfillAutoTagsForStudent,
  demoReanalyzeListeningErrorsFromScript,
  demoGetStudentWeaknessProfile,
  demoRecordErrorReviewAttempt,
  demoUnlockErrorReviewEarly,
  demoRecordSelfPracticeAttempt,
} from './demo/errorBank';
export {
  demoGetTeacherStudentProgress,
  demoGetStudentProgressByPin,
  demoUpdateStudentRoadmapConfig,
  demoAddScoreCheckpoint,
  demoDeleteScoreCheckpoint,
} from './demo/progress';
export {
  DEMO_SPEED_READING_TASKS,
  type SubmitSpeedReadingAttemptParams,
  gradeSpeedReadingLocally,
  demoGetStudentSpeedReadingHub,
  demoSubmitSpeedReadingAttempt,
} from './demo/speedReading';
export {
  DEMO_ERROR_REDO_KEY,
  normalizeDemoErrorRedoTaskRow,
  loadDemoErrorRedoTasks,
  saveDemoErrorRedoTasks,
  gradeTargetedRedoItemsLocally,
  demoFetchStudentErrorRedoTasks,
  demoSubmitStudentErrorRedoTask,
} from './demo/redo';
export {
  generateUniqueSixDigitPin,
  demoCreateQuickTestStudent,
  demoResetTestStudentData,
} from './demo/students';
export type { AssignmentRecord, QuestionRecord } from '../types';
