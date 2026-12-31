# Fluency Coach (`toeic-1on1-coach`) — Repo Map

*Bản đồ định vị nhanh giúp agent nhảy thẳng đúng file ngay lượt đầu, hạn chế `grep` nhiều vòng trên repo ~300k dòng.*

## 1. Entry Points & Routing
- Router & deep links: `src/utils/routing.ts`, `src/utils/studentAssignmentLinks.ts`, `src/App.tsx`
- Cổng Học sinh: `src/components/student/StudentEntry.tsx` (PIN) → `src/components/student/StudentHub.tsx`
- Phòng thi CBT: `src/components/student/StudentExamPortal.tsx` (`/exam/:code`)
- Cổng Từ vựng: `src/components/student/StudentVocabPortal.tsx` (`/vocab/:studentId`)
- Cổng Giáo viên: `src/components/teacher/TeacherShell.tsx` (`/`, Supabase Auth)

## 2. Page Blueprints (`BP01–BP12`) Quick Lookup

| BP | Màn hình | Component chính | CSS / Model | Test chính |
|---|---|---|---|---|
| **BP01** | Hôm nay · [Phương án 2 (Explore) · 1:371](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=1-371) · [Quy tắc](design-system.md#bp01-explore) | `src/components/student/DailyGuidedSessionHeroCard.tsx`, `StoryScene.tsx`, `StudentHub.tsx` | `src/components/student/studentToday.css`, `art/explore-harbor.jpg` | `scripts/figma_conformance_smoke.py`, `scripts/student_today_editorial_smoke.py` |
| **BP02** | Tủ sách Đọc mở rộng | `src/components/reading/StudentReadingTab.tsx`, `ReadingBookCover.tsx` | `src/components/reading/readingPractice.css` | `src/utils/__tests__/studentReadingShelf.test.ts` |
| **BP03** | Đọc mở rộng (Split 54/46) | `StudentReadingTab.tsx`, `ReadingQuestionNavigator.tsx`, `ReadingActivityRenderer.tsx` | `readingPractice.css`, `readingQuestionNavigator.css` | `src/components/reading/readingQuestionNavigator.test.ts` |
| **BP04** | Bài tập 1 cột & Listening | `ReadingActivityRenderer.tsx`, `src/components/exam/ExerciseChoice.tsx`, `AudioPlayer.tsx` | `src/styles/exercise.css` | `src/utils/listeningReviewTimeline.test.ts` |
| **BP05** | Phòng viết & Clinic | `src/components/writing/StudentWritingRoom.tsx`, `WritingRewriteAndDiffView.tsx` | `src/styles/exercise.css` | `src/utils/__tests__/designSystemV32Sync.test.ts` |
| **BP06** | Phòng nói (Speaking) | `src/components/speaking/StudentSpeakingPortal.tsx`, `SpeakingLiveRecorder.tsx` | `src/utils/speakingWaveform.ts` | `src/utils/speakingWaveform.test.ts` |
| **BP07** | Chữa bài (Reflect) | `ReadingJudgmentReview.tsx`, `PassageSplitReviewBlock.tsx`, `ExamReviewChoices.tsx` | `readingQuestionNavigator.css` | `src/utils/__tests__/readingReflectionMatrix.test.ts` |
| **BP08** | Phòng thi (Assessment) | `StudentExamPortal.tsx`, `src/components/exam/ExamIndex.tsx`, `ExamSubmitDialog.tsx` | `src/styles/exercise.css`, `examIndexModel.ts` | `src/utils/__tests__/examIndexModel.test.ts` |
| **BP09** | Phân tích tiến bộ | `src/components/student/StudentUnifiedProgressPanel.tsx`, `StudentProgressPeriods.tsx` | `studentProgressPeriods.css` | `src/utils/__tests__/unifiedStudentProgress.test.ts` |
| **BP10** | Game Vocab Audition 3D | `src/components/vocab/arcade/VocabAuditionGame.tsx`, `Audition3DStage.tsx`, `AuditionPostDanceReport.tsx` | `src/styles/audition-stage.css`, `vocabAuditionEngine.ts` | `src/utils/__tests__/auditionThemeSystem.test.ts` |
| **BP11** | Không gian Giáo viên | `src/components/teacher/AssignmentsTab.tsx`, `AssignmentBuilderModal.tsx`, `AssignmentPreviewPane.tsx`, `inbox/UnifiedGradingInbox.tsx` | `teacher/assignments/assignmentBank.css` | `src/utils/__tests__/assignmentBank.test.ts` |
| **BP12** | Cá nhân & Cài đặt | `src/components/student/StudentSettingsModal.tsx`, `StudentFontScaleControl.tsx` | `src/utils/studentDisplayPrefs.ts` | `src/utils/studentDisplayPrefs.test.ts` |

## 3. Design System Single Sources & Shared Primitives
- **Baseline & Token generator:** `tests/design-system/figma-baseline.json` → `scripts/sync-design-tokens.mjs` → `src/styles/tokens.css` (`pnpm run design:sync` / `design:check`)
- **Core stylesheets:** `src/index.css`, `src/styles/surfaces.css`, `src/styles/patterns.css`, `src/styles/exercise.css`, `src/styles/question-map.css`, `src/styles/motion-v4.css`, `src/styles/audition-stage.css`
- **Shared UI primitives:**
  - `src/components/ui/button.tsx` (mọi biến thể `≥ 44×44px`)
  - `src/components/ui/FcErrorAlert.tsx` (mẫu báo lỗi + nút phục hồi dùng chung)
  - `src/components/ui/QuestionMap.tsx` (bản đồ câu hỏi dùng chung `practice | review | exam`)
  - `src/components/ui/Modal.tsx`, `ConfirmModal.tsx`, `Toast.tsx`, `patterns/FcAccountMenu.tsx`
- **Conformance tests:** `src/utils/__tests__/figmaConformance.test.ts`, `src/utils/__tests__/designSystemCrossCutting.test.ts`, `src/utils/__tests__/designSystemV32Sync.test.ts`

## 4. Data Layer, Dual-Mode & Migrations
- Chế độ Live/Demo dùng chung `isLiveSupabaseMode()` trong `src/services/supabaseConfig.ts`, được xuất lại từ `src/services/supabaseClient.ts`. Màn hình nhập PIN chỉ cần đọc cấu hình.
- Đăng nhập giáo viên dùng `src/services/domains/teacherAuthDomain.ts` để tránh tải các dịch vụ của lớp học trước khi đăng nhập.
- Facade: `src/services/dataService.ts`
- Domain modules (`src/services/modules/`): `aiCoachService`, `classTrackService`, `errorRedoService`, `feedbackReceiptService`, `githubReleaseMediaService`, `inboxReviewService`, `issueReportService`, `journeyRailsService`, `listeningRedoService`, `momentumService`, `speakingService`, `speedReadingService`, `structureClinicService`, `teacherGradingQueue`, `videoWorksheetService`, `visitService`, `writingService`.
- `src/services/demoStore.ts` giữ API demo dùng chung. Các mô-đun trong `src/services/demo/` chia theo nghiệp vụ. Dùng `loadDemoStore()` từ `domains/sharedRpcHelpers.ts` để tải khi cần.
- Migrations và kiểu dữ liệu nằm trong `supabase/migrations/`, `src/types/database.generated.ts` và `src/types/supabaseDatabase.ts`. Migration `093_scoped_reading_dialogue_checks.sql` dùng chung kiểm tra quyền đọc sách và giới hạn truy vấn hội thoại theo mục. Trước khi thêm migration, chạy `ls supabase/migrations | sort | tail -1` và tăng số cuối thêm 1 (sau `093` là `094`).

## 5. Lưu ý tiết kiệm token khi đọc & kiểm thử
- `StudentReadingTab.tsx` điều phối phần đọc. Trong `src/components/reading/`, xem `StudentReadingShelf`, `useReadingNavigation`, `useReadingDraft`, `useReadingSubmission`, `useReadingRemediation` và nhóm `buildReading*` theo thao tác.
- `StudentHub.tsx` ghép các màn hình `Student*View`. Trong `src/components/student/`, dữ liệu, phiên, thông báo và tiến độ nằm ở `useStudentHubData`, `useStudentSession`, `useStudentNotifications` và `useStudentProgress`.
- `TeacherReadingTab.tsx` kết nối `TeacherChapterEditor`, `TeacherExerciseEditor` và `TeacherReadingTracker`. Trong `src/components/teacher/`, xem `useReadingDistribution`, `useChapterAudio`, `useChapterMedia` và `useReadingGrading`.
- `TeacherErrorBankTab.tsx` dùng `src/components/teacher/error-bank/` cho bộ lọc, phân tích theo lớp, sửa đáp án, giao bài và báo cáo.
- `VocabAuditionGame.tsx` ghép các thành phần trong `src/components/vocab/arcade/audition/`. Xem `useAuditionRound` cho trạng thái, `useAuditionClock` cho nhịp, `useAuditionTyping` cho bàn phím và `useAuditionPreferences` cho tùy chọn theo PIN.
- Với tệp trên 3.000 dòng như `StudentExamPortal.tsx` và `SmartBulkImportModal.tsx`, dùng `rg -n` để xác định đoạn cần đọc trước.
- **Vòng lặp kiểm thử nhanh:**
  - Lúc đang sửa/debug: `npx jiti src/utils/__tests__/<file>.test.ts` (~0.2s)
  - Chốt cuối trước khi commit/push: `pnpm run verify` (`design:check && typecheck && test && build`)
