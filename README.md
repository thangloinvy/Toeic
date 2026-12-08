# TOEIC 1-1 CBT Coach (`toeic-1on1-coach`)

Nền tảng huấn luyện và khảo thí ngôn ngữ 1-kèm-1 / nhóm nhỏ (**TOEIC Listening & Reading Part 1–7**, **IELTS**, **THPTQG**) tích hợp telemetry hành vi làm bài theo từng câu, Kho Câu yếu 3 tầng chống học vẹt (*Transfer-Verified Mastery*), Giáo án dạy 1:1 & Câu hỏi Song sinh, Phiên học dẫn dắt 15 phút chống ngộp, Từ vựng SRS 2 chiều, Phòng khám Cấu trúc câu, Writing Studio, Speaking & Shadowing Hub, Extensive Reading và Speed Reading Lab.

---

## 1. Tech Stack

- **Frontend:** React 19, TypeScript (`strict: true`, `noUnusedLocals`, `noUnusedParameters`), Vite 8 (code-splitting `React.lazy` + `lazyWithRetry` + Mobile PWA), Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `recharts`, HTML5 Canvas 2D
- **Backend & Database:** Supabase (PostgreSQL, Teacher Auth `authenticated`, `SECURITY DEFINER` RPCs với xác thực `x-student-token`, Realtime, Edge Function `resolve-media-url`)
- **Offline / Fallback:** Thin Demo Adapter (`src/services/demoStore.ts` + `localStorage`) tự động hoạt động khi chưa cấu hình Supabase hoặc bật `toeic_cbt_force_demo`
- **Hosting & Media:** Vercel SPA (`vercel.json` rewrite tới `/index.html` + header bảo vệ `sw.js`); kho âm thanh ngoài qua GitHub Releases CDN (`VITE_AUDIO_BASE_URL` trong `.env.example`)

---

## 2. Sơ đồ Kiến trúc & Định tuyến

```text
src/main.tsx (PWA Service Worker registration) -> src/App.tsx -> src/utils/routing.ts
  ├── /                       -> Cổng Giáo viên (TeacherShell) — Supabase Auth / Demo Teacher
  │     ├── Quản lý Lớp & Học viên Test (is_test_student + reset_test_student_data)
  │     ├── UnifiedGradingInbox & Báo lỗi đề (issueReportService)
  │     ├── AssignmentsTab & AssignmentBuilderModal
  │     ├── TeacherErrorBankTab + 1-Click Lesson Agenda (lessonAgendaBuilder.ts)
  │     │     + LiveErrorTeachingModal + SmartAnswerLoopAudioPlayer (A-B Audio Loop)
  │     │     + TwinQuestionGeneratorModal (twinQuestionGenerator.ts — Transfer Tầng 3)
  │     ├── TeacherAnalyticsTab + StudentDiagnosticReportModal
  │     │     ├── Báo cáo Chẩn đoán 5 Lớp thuần túy (studentDiagnosticReportBuilder.ts)
  │     │     └── Thẻ Tổng kết Tuần Canvas 2D 1 chạm (weeklyShareCardBuilder.ts + weeklyShareCardCanvas.ts)
  │     └── Extensive Reading, Speed Reading, Writing Studio, Structure Clinic, Speaking Hub, Vocab SRS
  │
  ├── /student                -> Cổng Học sinh (StudentHub) — Phiên PIN + x-student-token
  │     ├── Hero "Phiên học 15 phút Hôm nay" (dailySessionPlanner.ts + DailyGuidedSessionModal.tsx)
  │     ├── Hành trình 4 Trụ cột (progressEngine.ts) & Nhiệm vụ hợp nhất (studentUnifiedTasks.ts)
  │     ├── Ôn câu yếu 3 tầng (SelfPracticeDrill, StudentTargetedRedoPlayer, StudentListeningRedoPlayer)
  │     └── Flashcard SRS 2 chiều (EN→VI / VI→EN) + 3 Arcade Games, Extensive/Speed Reading, Writing, Speaking
  │
  └── /exam/:code | /vocab/:studentId
        ├── Phòng Thi CBT "Bất tử" (StudentExamPortal): Auto-save IndexedDB 250ms (examDraftStore.ts),
        │     Offline Submission Shield (pending_sync + Idempotent client_attempt_id),
        │     Smart Audio Prefetching N+1/N+2 (audioPrefetchQueue.ts)
        └── Cổng Từ vựng độc lập (StudentVocabPortal)
```

### Tầng Dịch vụ Dữ liệu (`src/services/`) — Kiến trúc Domain Facade
- `src/services/supabaseClient.ts`: Nguồn sự thật duy nhất cho cấu hình Supabase, chế độ Dual-Mode (`isLiveSupabaseMode()`), và cơ chế gắn header `x-student-token` cô lập riêng cho `/rest/v1/`.
- `src/services/dataService.ts`: Facade tương thích ngược gom từ 9 domain module trong `src/services/domains/`:
  - `sharedRpcHelpers.ts`, `studentAuthDomain.ts`, `examDomain.ts`, `questionMaintenanceDomain.ts`, `errorBankDomain.ts`, `vocabSrsDomain.ts`, `vocabLibraryDomain.ts`, `readingDomain.ts`, `analyticsDomain.ts`.
- `src/services/modules/`: 10 service module chuyên biệt (`classTrackService`, `errorRedoService`, `feedbackReceiptService`, `inboxReviewService`, `issueReportService`, `listeningRedoService`, `speakingService`, `speedReadingService`, `structureClinicService`, `writingService`) + `teacherAuthGuard`.

---

## 3. Cơ chế Dual-Mode ("Thin Demo Adapter")

Mọi service trong `src/services/domains/*` và `src/services/modules/*` đều kiểm tra trạng thái vận hành qua `isLiveSupabaseMode()` tại `src/services/supabaseClient.ts`:
1. Nếu `localStorage.getItem('toeic_cbt_force_demo') === 'true'` (`isForceDemoEnabled()`) ➔ ép chạy **Demo Sandbox** (`src/services/demoStore.ts`).
2. Nhánh Demo giữ đồng bộ 100% chữ ký TypeScript và trả về dữ liệu mock / in-memory an toàn tối thiểu; toàn bộ nghiệp vụ, chống race condition, concurrency và RPC chấm điểm server-side được ưu tiên tối đa trên **Live Supabase + PostgreSQL**.
3. Mọi kiểm thử đề bài từ Cổng Giáo viên đều thực hiện trực tiếp qua **Tài khoản Học sinh Test** (`is_test_student = true`, tách biệt khỏi thống kê lớp thật và cho phép reset sạch dữ liệu test mà vẫn giữ nguyên PIN/phiên đăng nhập). Chế độ `?mode=preview` đã được gỡ bỏ hoàn toàn.

---

## 4. Luồng Học tập Khép kín, Error Bank 3 Tầng & Dẫn dắt 1-1

1. **Phòng thi CBT Zero-Data-Loss (`StudentExamPortal` ➔ `submit_student_exam`):** Auto-save từng câu vào `IndexedDB` (`250ms` debounce + flush khi `pagehide`/`visibilitychange`, tự dọn nháp quá `14` ngày), chống nộp trùng bằng `client_attempt_id` (`uuid`), tự đồng bộ lại khi có mạng (`pending_sync`), kèm Smart Audio Prefetching (`N+1`/`N+2`, hủy khi chuyển Part, tắt khi `saveData`).
2. **Đồng bộ Kho Câu yếu (`error_bank` + `student_tag_attempts` + `student_tag_mastery`):** Câu sai hoặc đoán mò (`is_lucky_guess`) tự động vào `error_bank` qua RPC/Trigger `trg_sync_submission_answers_to_error_bank`.
3. **Làm chủ chuyển giao 3 tầng (*Transfer-Verified Mastery*):**
   - **Tầng 1 — `resolved` (Tối đa 5% ở Trụ cột 3):** Mở khóa ôn câu cũ sau tối thiểu 24 giờ (`unlock_review_at`), tự động xáo trộn thứ tự A–D và bắt buộc xác nhận quy tắc.
   - **Tầng 2 — `mastered` (Tối đa 15% ở Trụ cột 3):** Đánh giá theo nhãn kỹ năng (`error_tag`) trên các câu **MỚI chưa từng gặp** (*unseen*), phân tán qua nhiều ngày khác nhau và có trộn lẫn dạng câu (*interleaved*).
   - **Tầng 3 — `relapsed`:** Tự động hạ bậc cảnh báo ưu tiên #1 nếu học sinh sai lặp lại nhãn kỹ năng đã `mastered`.
4. **Dẫn dắt 1-kèm-1 & Học viên hàng ngày:**
   - **Giáo viên:** *1-Click Lesson Agenda* (gom câu `relapsed` / đổi Đúng→Sai / khoanh bừa + chuẩn bị A-B Audio Loop) & *Twin Question Generator* tạo câu hỏi song sinh *unseen* kiểm chứng Tầng 3.
   - **Học sinh:** *Phiên học 15 phút Hôm nay* (`≤ 10` thẻ SRS ưu tiên `VI→EN` → `≤ 5` câu lỗi đã qua khóa 24h → `≤ 2` câu Nghe 2 bước / 1 bài phản xạ ngắn).

---

## 5. Cài đặt & Các lệnh phát triển

```bash
# 1. Cài đặt dependencies
npm install

# 2. (Tùy chọn) Tạo .env từ mẫu để kết nối Supabase & kho Audio CDN
cp .env.example .env

# 3. Chạy dev server
npm run dev

# 4. Chạy toàn bộ Unit Tests (src/utils/__tests__/*.test.ts qua jiti)
npm test

# 5. Kiểm tra TypeScript & build production
npm run typecheck
npm run build
```

### PWA & Service Worker (`public/sw.js`)
Ứng dụng hỗ trợ cài đặt PWA trên iOS/Android (`manifest.webmanifest`, `apple-touch-icon`). `public/sw.js` tuân thủ chính sách cache an toàn (`src/utils/pwaSwPolicy.ts`): luôn **BYPASS** 100% request tới `/rest/v1/`, `/auth/v1/`, `/functions/v1/`, `/storage/v1/`, `/realtime/`, request có header `x-student-token`, `Range` audio/video, cross-origin và non-GET.

---

## 6. Thứ tự chạy SQL Migrations (`supabase/`)

Khi khởi tạo hoặc đồng bộ CSDL mới trên Supabase SQL Editor, chạy tuần tự:
1. `supabase/schema.sql` (schema nền tảng + bảng & RPC cơ sở)
2. Toàn bộ các migration trong `supabase/migrations/` theo đúng số thứ tự:
   - `001_multi_class_multi_track.sql` ➔ `021_transfer_mastery.sql`
   - `022` ➔ `024`: Bảo mật RLS 3 giai đoạn (`x-student-token` trong `student_sessions`, khóa 15+ bảng theo `current_student_id()`, ẩn PIN & đáp án gốc khỏi `anon`, chấm điểm server-side).
   - `025_drop_teacher_preview_rpcs.sql`: Gỡ bỏ hoàn toàn 7 Preview RPC và chế độ `?mode=preview`.
   - `026_test_student_management_and_reset.sql`: Hoàn thiện quản lý & reset an toàn Tài khoản Học sinh Test (`is_test_student`).
   - `027_pin_rate_limit_and_cloud_pedagogy_sync.sql`: Chống Brute-Force dò mã PIN trong PostgreSQL (`public.pin_auth_rate_limits`), đồng bộ Cloud `public.error_interventions`, `public.teacher_pedagogy_settings`, và telemetry 2 chiều SRS (`EN→VI` / `VI→EN`).
   - `028_idempotent_exam_submission.sql`: Bổ sung `submissions.client_attempt_id` + partial unique index + RPC `submit_student_exam` idempotent chống nộp trùng bài khi mất/chập chờn mạng.
