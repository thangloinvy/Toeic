# TOEIC 1-1 CBT Coach (`toeic-1on1-coach` — v1.8.0)

Nền tảng huấn luyện và khảo thí ngôn ngữ 1-kèm-1 / nhóm nhỏ (**TOEIC Listening & Reading Part 1–7**, **IELTS**, **THPTQG**) tích hợp telemetry hành vi làm bài theo từng câu, Kho Câu yếu 3 tầng chống học vẹt (*Transfer-Verified Mastery*), Giáo án dạy 1:1 & Câu hỏi Song sinh, Phiên học dẫn dắt 15 phút chống ngộp, **Extensive Reading v1.8.0** (nhập sách MinerU `.zip`/`.md` + `.webp`, cài đáp án hàng loạt Auto/Tự luận, làm lại sửa lỗi & tìm bằng chứng, đo tốc độ đọc WPM), Speed Reading Lab, Writing Studio, Phòng khám Cấu trúc câu, Speaking & Shadowing Hub, và Từ vựng SRS 2 chiều.

---

## 1. AI Agent Quickstart & Quy ước Bắt buộc (Read First)

Trước khi sửa bất kỳ file nào trong repository, đọc kỹ 2 rule kiến trúc gốc:
- `.agents/rules/01-core-architecture.md`
- `.agents/rules/02-supabase-security-and-migrations.md`

### 5 Bất biến Kỹ thuật Không được Phá vỡ
1. **Dual-Mode ("Thin Demo Adapter"):** `isLiveSupabaseMode()` tại `src/services/supabaseClient.ts` là nguồn sự thật duy nhất quyết định nhánh **Live Supabase** hay **Demo Sandbox**. Mọi hàm service mới trong `src/services/domains/*` hoặc `src/services/modules/*` bắt buộc phải có chữ ký TypeScript đồng bộ 100% và fallback trả về dữ liệu mock/in-memory tối thiểu tại `src/services/demoStore.ts` (không nhân bản thuật toán phức tạp sang `demoStore.ts`).
2. **QA bằng Tài khoản Học sinh Test (`is_test_student`):** Chế độ `?mode=preview` / `isPreviewMode` và các Preview RPC cũ đã bị gỡ bỏ hoàn toàn ở Migration `025`. Mọi kiểm thử luồng học sinh từ phía giáo viên phải chạy qua tài khoản `is_test_student = true` (reset sạch dữ liệu qua RPC `reset_test_student_data` mà giữ nguyên PIN và session).
3. **SQL và triển khai cơ sở dữ liệu.** Đánh số migration mới theo tệp cuối trong `supabase/migrations/`. Kiểm tra trên Supabase Docker, chạy `npm run db:types` và để GitHub Actions triển khai. Không chạy SQL thủ công trên production. Khi đổi chữ ký RPC, kiểm tra `pg_proc` để gỡ phiên bản cũ và tránh lỗi `PGRST203`. Cuối mỗi migration cần có `NOTIFY pgrst, 'reload schema';`.
4. **TypeScript Nghiêm ngặt & Strict RPC Typing:** Dự án bật `strict: true`, `noUnusedLocals`, `noUnusedParameters` (`typescript` 7.x). `src/services/supabaseClient.ts` gắn generic `TypedSupabaseDatabase` (`src/types/supabaseDatabase.ts`) sinh từ `src/types/database.generated.ts`, kiểm tra chặt 100% tên hàm, tham số đầu vào và kiểu trả về của mọi lệnh `.rpc(...)` ngay lúc code.
5. **Cổng Kiểm tra Bắt buộc (Exit Code `0`):** Mọi thay đổi mã nguồn phải vượt qua cả 3 lệnh: `npm test`, `npm run typecheck`, và `npm run build` (sau đó commit & push lên nhánh hiện tại trừ khi được yêu cầu giữ local).

---

## 2. Tech Stack, Hosting & Biến Môi trường

- **Frontend:** React `19.3.x`, TypeScript (`strict`), Vite `8.4.x` (code-splitting `React.lazy` + `lazyWithRetry` + Mobile PWA), Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `recharts`, HTML5 Canvas 2D.
- **Backend & Database:** Supabase (`@supabase/supabase-js` v2, PostgreSQL, Teacher Auth `authenticated`, `SECURITY DEFINER` RPCs với `x-student-token`, Realtime Broadcast, Storage bucket `reading-media`, Edge Functions `resolve-media-url` & `ai-coach`).
- **Offline / Fallback:** Thin Demo Adapter (`src/services/demoStore.ts` + `localStorage`), tự kích hoạt khi thiếu cấu hình Supabase hoặc bật `localStorage.getItem('toeic_cbt_force_demo') === 'true'`.
- **Hosting & Media:** Vercel SPA (`vercel.json`) và kho âm thanh ngoài qua GitHub Releases CDN (`VITE_AUDIO_BASE_URL`).

### Biến môi trường (`.env.example`)
- `VITE_SUPABASE_URL` — URL dự án Supabase (để trống để chạy ngay Demo Mode cục bộ).
- `VITE_SUPABASE_ANON_KEY` — Anon public key của Supabase (để trống để chạy Demo Mode).
- `VITE_AUDIO_BASE_URL` *(tùy chọn)* — Base URL CDN chứa file audio MP3.

### PWA & Service Worker (`public/sw.js`)
Ứng dụng hỗ trợ cài đặt PWA trên iOS/Android. `public/sw.js` tuân thủ chính sách an toàn tại `src/utils/pwaSwPolicy.ts`: luôn **BYPASS** 100% các request tới `/rest/v1/`, `/auth/v1/`, `/functions/v1/`, `/storage/v1/`, `/realtime/`, request có header `x-student-token`, `Range` audio/video, cross-origin và non-GET.

---

## 3. Kiến trúc Hệ thống, Định tuyến & Bản đồ Thư mục (`src/`)

```mermaid
flowchart LR
  subgraph Portals["4 Cổng Định tuyến (src/utils/routing.ts)"]
    P1["/ -> TeacherShell (Cổng Giáo viên)"]
    P2["/student -> StudentHub (Cổng Học sinh)"]
    P3["/exam/:code -> StudentExamPortal (Phòng thi CBT)"]
    P4["/vocab/:studentId -> StudentVocabPortal (Từ vựng SRS)"]
  end

  subgraph Facade["Tầng Dịch vụ & Dual-Mode"]
    DS["src/services/dataService.ts\n(domains/* + modules/*)"]
    GATE{"isLiveSupabaseMode()\ns(supabaseClient.ts)"}
  end

  subgraph Backends["Backend / Adapter"]
    SB["Live Supabase\nPostgreSQL + SECURITY DEFINER RPCs\nRLS (auth.uid / x-student-token)\nRealtime + Storage (reading-media)\nEdge Function (resolve-media-url)"]
    DEMO["Thin Demo Adapter\n(src/services/demoStore.ts + localStorage)"]
  end

  P1 & P2 & P3 & P4 --> DS --> GATE
  GATE -- "Live" --> SB
  GATE -- "Demo / Force Demo" --> DEMO
```

### Quy tắc Định tuyến (`src/utils/routing.ts`)
- Hỗ trợ cả History API (`window.location.pathname`) và hash/query fallback cho môi trường `file://` (`#/student`, `#/vocab/:studentId`, `#/exam/:code`, `?exam=...`, `?portal=student_hub`, `?studentId=...&bookId=...`).
- `/` mặc định vào `TeacherShell`; `/student` vào `StudentHub`; `/exam/:code` vào `StudentExamPortal`; `/vocab/:studentId` vào `StudentVocabPortal`.

### Bản đồ Thư mục Chính (`src/`)
- **`src/components/`**:
  - `teacher/`: Dashboard giáo viên (`TeacherShell.tsx`, `AssignmentsTab.tsx`, `AssignmentBuilderModal.tsx`, `TeacherErrorBankTab.tsx`, `LiveErrorTeachingModal.tsx`, `TwinQuestionGeneratorModal.tsx`, `TeacherAnalyticsTab.tsx`, `StudentDiagnosticReportModal.tsx`, `WeeklyProgressSharePanel.tsx`, `TeacherVocabTab.tsx`, `TeacherReadingTab.tsx`), thư mục con `teacher/inbox/` (`UnifiedGradingInbox.tsx`, `TeacherIssueReportsPanel.tsx`), `teacher/reading/` (`ReadingActivityEditorModal.tsx`, `ReadingBulkAnswerKeyModal.tsx`, `TeacherReadingGradingModal.tsx`), `teacher/classes/`, `teacher/layout/`, `teacher/listening-redo/`.
  - `student/`: Cổng học sinh (`StudentHub.tsx`, `StudentExamPortal.tsx`, `StudentVocabPortal.tsx`, `DailyGuidedSessionHeroCard.tsx`, `DailyGuidedSessionModal.tsx`, `StudentFeedbackBell.tsx`, `FeedbackReadTracker.tsx`, `CompactJourneyBar.tsx`, `StudentCockpitSidebar.tsx`, `error-redo/`, `listening-redo/`).
  - `reading/`: Giao diện đọc & bài tập Extensive Reading (`StudentReadingTab.tsx`, `ReadingChapterStoryPanel.tsx`, `ReadingActivityRenderer.tsx`, `MultiSelectRemediationPanel.tsx`, `AutoGrowFeedbackBox.tsx`, `WordDiffComparison.tsx`).
  - Các phân hệ UI chuyên biệt khác: `exam/`, `vocab/`, `writing/`, `speaking/`, `speed-reading/`, `practice/`, `ui/`, cùng các component dùng chung ở gốc `src/components/`: `SmartBulkImportModal.tsx`, `SelfPracticeDrill.tsx`, `AnnotatedScriptViewer.tsx`, `MilestoneRoadmapCard.tsx`, `UpdateMilestoneModal.tsx`.
- **`src/services/`**:
  - `supabaseClient.ts`: Nguồn sự thật cho `isLiveSupabaseMode()` và cấu hình client (header `x-student-token` **chỉ** được gắn cho request tới `/rest/v1/`, tuyệt đối không gửi sang `/functions/v1/` hoặc origin ngoài).
  - `dataService.ts`: Facade tương thích ngược re-export 10 domain modules trong `src/services/domains/`: `sharedRpcHelpers.ts`, `studentAuthDomain.ts`, `examDomain.ts`, `questionMaintenanceDomain.ts`, `errorBankDomain.ts`, `vocabSrsDomain.ts`, `vocabLibraryDomain.ts`, `readingDomain.ts`, `readingImportHelper.ts`, `analyticsDomain.ts`.
  - `src/services/modules/`: 11 module chuyên biệt (`classTrackService.ts`, `errorRedoService.ts`, `feedbackReceiptService.ts`, `inboxReviewService.ts`, `issueReportService.ts`, `listeningRedoService.ts`, `speakingService.ts`, `speedReadingService.ts`, `structureClinicService.ts`, `teacherAuthGuard.ts`, `writingService.ts`).
  - `audioUrlService.ts` (giải quyết media/audio URL), `demoStore.ts` (Thin Demo Adapter).
- **`src/types/`**: Định nghĩa kiểu dữ liệu miền (`index.ts`, `reading.ts`, `classTrack.ts`, `examFormats.ts`, `errorRedo.ts`, `listeningRedo.ts`, `feedbackReceipt.ts`, `issueReport.ts`, `speaking.ts`, `speedReading.ts`, `structureClinic.ts`, `writing.ts`) và kiểu Schema/RPC sinh tự động từ Postgres (`database.generated.ts`, `supabaseDatabase.ts`).
- **`src/utils/`**: Chứa các engine/parser thuần (nhiều module được kiểm thử trực tiếp trong `src/utils/__tests__/`), nổi bật: `examDraftStore.ts`, `examScoringEngine.ts`, `audioPrefetchQueue.ts`, `transferMasteryEngine.ts`, `lessonAgendaBuilder.ts`, `twinQuestionGenerator.ts`, `dailySessionPlanner.ts`, `studentDiagnosticReportBuilder.ts`, `weeklyShareCardBuilder.ts`, `weeklyShareCardCanvas.ts`, `readingMinerUImporter.ts`, `readingBulkParser.ts`, `readingBulkAnswerKeyParser.ts`, `multiSelectRemediationEngine.ts`, `readingWpmHelper.ts`, `zipReader.ts`, `pwaSwPolicy.ts`.

---

## 4. Các Phân hệ Cốt lõi & Luồng Nghiệp vụ Chính

### 4.1. Phòng thi CBT Zero-Data-Loss & Kho Câu yếu 3 Tầng (*Transfer-Verified Mastery*)
1. **Phòng thi CBT (`StudentExamPortal` → `submit_student_exam`):** Auto-save từng câu vào `IndexedDB` (`examDraftStore.ts`, `250ms` debounce + flush khi `pagehide`/`visibilitychange`, dọn nháp quá `14` ngày), chống nộp trùng bằng `client_attempt_id`, tự đồng bộ lại khi có mạng (`pending_sync`), kèm Smart Audio Prefetching (`audioPrefetchQueue.ts`: tải trước `N+1`/`N+2`, hủy khi chuyển Part, tắt khi `saveData`).
2. **Đồng bộ Kho Câu yếu (`error_bank`, `student_tag_attempts`, `student_tag_mastery`):** Câu sai hoặc đoán mò (`is_lucky_guess`) tự động đồng bộ vào `error_bank` qua RPC/Trigger `trg_sync_submission_answers_to_error_bank`.
3. **Làm chủ chuyển giao 3 tầng (*Transfer-Verified Mastery* — `transferMasteryEngine.ts`):**
   - **Tầng 1 — `resolved`:** Mở khóa ôn câu cũ sau tối thiểu 24 giờ (`unlock_review_at`), tự động xáo trộn thứ tự A–D (`optionShuffler.ts`) và bắt buộc xác nhận quy tắc.
   - **Tầng 2 — `mastered`:** Đánh giá theo nhãn kỹ năng (`error_tag`) trên các câu **mới chưa từng gặp** (*unseen*), phân tán qua nhiều ngày và trộn dạng (*interleaved*).
   - **Tầng 3 — `relapsed`:** Tự động hạ bậc cảnh báo ưu tiên #1 nếu học sinh sai lặp lại nhãn kỹ năng đã `mastered`.
4. **Dẫn dắt 1-kèm-1 & Học viên hàng ngày:**
   - **Giáo viên:** *1-Click Lesson Agenda* (`lessonAgendaBuilder.ts`) + `LiveErrorTeachingModal` + A-B Audio Loop + *Twin Question Generator* (`twinQuestionGenerator.ts`) + Báo cáo Chẩn đoán 5 Lớp (`studentDiagnosticReportBuilder.ts`) + Thẻ Tổng kết Tuần Canvas 2D (`weeklyShareCardBuilder.ts`, `weeklyShareCardCanvas.ts`).
   - **Học sinh:** *Phiên học 15 phút Hôm nay* (`dailySessionPlanner.ts`, `DailyGuidedSessionModal.tsx`), Hành trình 4 trụ cột (`progressEngine.ts`), và Ôn lỗi 2 bước (`SelfPracticeDrill`, `StudentTargetedRedoPlayer`, `StudentListeningRedoPlayer`).

### 4.2. Extensive Reading (Đọc mở rộng — Nâng cấp v1.8.0)
1. **Nhập sách trọn gói từ MinerU (`SmartBulkImportModal.tsx`, `readingMinerUImporter.ts`, `zipReader.ts`, `readingImportHelper.ts`):**
   - Hỗ trợ 2 chế độ đích: tạo đầu sách mới hoặc nhập vào sách đã có sẵn (bao gồm sách Draft) với tùy chọn **Thêm nối tiếp (Append)** hoặc **Thay thế toàn bộ (Replace)**.
   - Hỗ trợ tải lên file `.md` + thư mục ảnh hoặc file `.zip` xuất từ MinerU. Bộ phân tích **Deterministic Two-Pass Parser** (`Cấu trúc sách chuẩn` mặc định vs `Tách theo cấp tiêu đề # / ##` dự phòng) tự gộp mục vụn `< 50` từ, gom thông tin bìa/bản quyền, xóa dòng tiêu đề lặp ở thân bài, phân loại đúng mục (`Story`/`Activity`/`Intro`/`Glossary`), tính sẵn `word_count` (bỏ qua cú pháp Markdown & thẻ ảnh), tự nén ảnh minh họa sang `.webp` (chiều rộng tối đa ~800px) và upload lên Storage bucket `reading-media`, cho phép lọc ảnh rác trước khi lưu.
2. **Cài Đáp Án Hàng Loạt & Chấm Điểm Kép (`readingBulkAnswerKeyParser.ts`, `ReadingBulkAnswerKeyModal.tsx`, `TeacherReadingGradingModal.tsx`):**
   - Parse chuẩn Markdown Answer Key cho Graded Readers: True/False kèm giải thích trong ngoặc `(…)`, Prose Multi-Select (`The four correct sentences are 2, 3, 4, and 6.`), Ordering vs Matching (`a–f`), Gap-fill/Word choice, và mục tự luận `Students' own answers` kèm `Possible answers` / ghi chú gợi ý cho giáo viên.
   - Hỗ trợ cả cập nhật vào activity sẵn có lẫn tự sinh khung trả lời (*Auto-Scaffold*). Ghi atomic qua `teacher_bulk_apply_reading_answer_key`.
   - Câu tự động chấm Server-Side trong `save_student_reading_section`; câu `grading_mode = 'manual'` chuyển trạng thái `pending_review` (không chấm 0 điểm và không đẩy vào `error_bank`), ẩn `possible_answers`/`teacher_reference` cho tới khi giáo viên chấm xong qua `teacher_grade_reading_submission` + `feedbackReceiptService`.
3. **Chế độ Làm lại "Sửa thông tin sai & Tìm bằng chứng" (`multiSelectRemediationEngine.ts`, `MultiSelectRemediationPanel.tsx`, `ReadingChapterStoryPanel.tsx`):**
   - Áp dụng cho bài chọn nhiều đáp án sau khi nộp có câu chọn sai (`Thừa`) hoặc bỏ sót (`Đáp án đúng`): khóa (`disabled`) toàn bộ checkbox gốc và mở thẻ sửa lỗi.
   - Yêu cầu học sinh nhập phần **Sửa lại thông tin cho đúng** + **Bằng chứng trong bài đọc** (`15–250` ký tự để chống nộp đối phó hoặc copy đoạn dài), hỗ trợ bôi đen trực tiếp trên bài đọc để điền trích dẫn, kiểm tra chuẩn hóa câu trích dẫn có tồn tại trong bài đọc hay không, và ẩn `correction`/`evidence`/`keywords` phía server trước khi nộp (`Migration 030`).
4. **Đo Tốc độ Đọc WPM (`readingWpmHelper.ts`, `StudentReadingTab.tsx`):**
   - Bấm giờ đọc từng chương dựa trên `word_count` để tính và lưu `reading_duration_seconds` + `reading_wpm` qua `save_student_reading_section` (`Migration 032`), hiển thị trong Ma trận Tiến độ & Chấm bài của giáo viên.

### 4.3. Các Phân hệ Kỹ năng Bổ trợ & Hộp thư Hợp nhất
- **Vocab SRS 2 chiều (`EN→VI` / `VI→EN`) & Arcade Games (`vocabGames.ts`, `vocabStudy.ts`)**: Học từ theo ngữ cảnh, Flashcard cloze, 3 trò chơi từ vựng.
- **Speed Reading Lab (`speedReadingService.ts`, `speedReadingEngine.ts`)**: Luyện đọc tốc độ và đo hiểu bài.
- **Writing Studio (`writingService.ts`, `writingAntiCheat.ts`, `writingDiffEngine.ts`)**: Soạn thảo viết luận, phát hiện bất thường dán/chép, so sánh diff bài sửa.
- **Structure Clinic (`structureClinicService.ts`, `sentenceTrapValidator.ts`)**: Sửa cấu trúc câu và nhận diện bẫy ngữ pháp.
- **Speaking & Shadowing Hub (`speakingService.ts`, `speakingMediaResolver.ts`)**: Thu âm, shadowing và giáo viên chấm phản hồi.
- **Hộp thư Chấm bài Hợp nhất** dùng `teacher_grading_queue` để lọc và phân trang 8 nguồn bài nộp trên Supabase. Dữ liệu chi tiết bài thi và lịch sử của từng học sinh được tải khi mở báo cáo. Chế độ demo dùng dữ liệu cục bộ.

---

## 5. Bất biến Bảo mật Supabase (RLS, Auth & RPC)

Chi tiết xem tại `.agents/rules/02-supabase-security-and-migrations.md`; tóm tắt các chốt chặn đang hiệu lực từ `022`–`032`:
1. **`x-student-token` cô lập:** `src/services/supabaseClient.ts` chỉ gắn `x-student-token` cho request tới `/rest/v1/`, không bao giờ gửi ra `/functions/v1/` hoặc origin ngoài.
2. **`public.current_student_id()` thuần `STABLE`:** Tuyệt đối không đặt `INSERT`/`UPDATE` bên trong `current_student_id()` để tối ưu PostgreSQL InitPlan. Gia hạn trượt session 90 ngày chỉ chạy trong RPC `VOLATILE` lúc đăng nhập/khởi tạo phiên; đổi `students.pin_code` tự revoke session qua trigger; chống brute-force PIN bằng `public.pin_auth_rate_limits`.
3. **`pgcrypto` & `search_path`:** Mọi hàm `SECURITY DEFINER` dùng `gen_random_bytes` / `digest` phải khai báo `SET search_path = public, extensions` (hoặc gọi tường minh schema `extensions`).
4. **Chặn `PUBLIC` pseudo-role cho RPC Giáo viên:** Mọi RPC quản trị đều chạy `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` trước `GRANT EXECUTE ... TO authenticated;` và kiểm tra `teacher_id = auth.uid()`.
5. **Ẩn PIN & Đáp án gốc khỏi `anon`:** Role `anon` không có quyền `SELECT` trực tiếp `students.pin_code`, đáp án gốc (`questions`, `reading_activities`, `speed_reading_tasks`), hay ghi trực tiếp vào `submissions` / `submission_answers`; toàn bộ chấm điểm học sinh thực hiện server-side qua `SECURITY DEFINER` RPC.
6. **Chốt bảo vệ `reset_test_student_data`:** Chỉ cho phép xóa dữ liệu khi `s.teacher_id = auth.uid()` và `s.is_test_student = true`, giữ nguyên bản ghi `students`, `pin_code`, và `student_sessions`.

---

## 6. Quy trình Database-as-Code, CI/CD & SQL Migrations (`supabase/`, `.github/workflows/`)

**Nguyên tắc cốt lõi:** Không chạy SQL bằng tay trên trình duyệt (Supabase SQL Editor) cho môi trường production. Toàn bộ vòng đời CSDL đi qua Supabase CLI + Docker cục bộ + GitHub Actions:

1. **Phát triển & Sinh Type cục bộ (`supabase/config.toml` + Docker):**
   - `npm run db:start` chạy `supabase start` (Postgres 17), tự động nạp các migration trong `supabase/migrations/` theo thứ tự.
   - `npm run db:reset` chạy lại toàn bộ migration từ đầu để kiểm tra tính idempotent.
   - `npm run db:types` chạy `supabase gen types typescript --local --schema public > src/types/database.generated.ts` (qua `scripts/gen-db-types.mjs`), từ đó `src/types/supabaseDatabase.ts` ép kiểu chặt cho `getSupabaseClient()`. Mọi `.rpc(...)` sai tên hàm, sai/thiếu tham số hoặc sai kiểu trả về sẽ báo lỗi ngay ở `npm run typecheck`.
2. **GitHub Actions CI/CD (`.github/workflows/`):**
   - [ci-verify.yml](.github/workflows/ci-verify.yml): Tự động chạy trên PR & `push` lên `main` — bật Docker `supabase start`, chạy `npm run db:types` kiểm tra schema drift, sau đó chạy `npm run typecheck`, `npm test` và `npm run build`.
   - [db-deploy.yml](.github/workflows/db-deploy.yml): Khi có thay đổi ở `supabase/migrations/**` được merge vào `main`, workflow kiểm tra khởi tạo sạch trên Docker cục bộ trước, rồi tự động chạy `supabase db push --remote="$SUPABASE_PROJECT_REF" --password="$SUPABASE_DB_PASSWORD" --yes`. Hỗ trợ kích hoạt tay với `dry_run` hoặc `repair_baseline` (dùng 1 lần đầu để đánh dấu lịch sử `000..032` trên DB production đã tạo trước đó).
   - [functions-deploy.yml](.github/workflows/functions-deploy.yml): Tự động deploy Edge Functions (`ai-coach`, `resolve-media-url`) khi có thay đổi trong `supabase/functions/**`.
   - **GitHub Secrets bắt buộc** (*Settings → Secrets and variables → Actions*): `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` (ví dụ `lfldozgfbjmkzpejhhdx`), `SUPABASE_DB_PASSWORD`.
   - **Supabase Edge Function Secrets cho `ai-coach`** (*Supabase Dashboard → Edge Functions → Secrets*):
     - `GEMINI_API_KEY` *(hoặc `OPENAI_API_KEY` / `OPENROUTER_API_KEY`)*
     - `AI_PROVIDER` *(tùy chọn: `gemini` mặc định, `openai`, `openrouter`)*
     - `AI_MODEL` *(tùy chọn, VD `gemini-2.5-flash` hoặc `gpt-4o-mini`)*
     - `AI_DAILY_LIMIT` *(tùy chọn, mặc định `100` lượt/ngày/giáo viên)*

### Danh mục SQL Migrations (`supabase/migrations/`)
- `000_base_schema.sql`: Bản đóng gói nguyên trạng từ `supabase/schema.sql` để `supabase start` / `db reset` dựng được toàn bộ CSDL từ con số 0.
- `001` ➔ `021`: Multi-class/multi-track, Speed Reading Lab, IELTS/THPTQG engine, Writing Studio, Speaking Hub, Structure Clinic, cô lập Error Bank, Issue Reports, Listening Redo, Inbox tracking, Answer Key regrade, Milestone tracker, Targeted Error Redo, Feedback Receipts, Closed-loop Error Sync, Transfer Mastery (`021`).
- `022` ➔ `024`: Bảo mật RLS 3 giai đoạn (`student_sessions` + `x-student-token`, khóa bảng theo `current_student_id()`, ẩn PIN & đáp án gốc khỏi `anon`, chấm điểm server-side).
- `025_drop_teacher_preview_rpcs.sql`: Gỡ bỏ hoàn toàn 7 Preview RPC và chế độ `?mode=preview`.
- `026_test_student_management_and_reset.sql`: Hoàn thiện quản lý & reset an toàn Tài khoản Học sinh Test (`is_test_student`).
- `027_pin_rate_limit_and_cloud_pedagogy_sync.sql`: Chống Brute-Force PIN (`public.pin_auth_rate_limits`), đồng bộ Cloud `public.error_interventions`, `public.teacher_pedagogy_settings`, và telemetry SRS 2 chiều (`EN→VI` / `VI→EN`).
- `028_idempotent_exam_submission.sql`: Bổ sung `submissions.client_attempt_id` + partial unique index + RPC `submit_student_exam` idempotent chống nộp trùng bài.
- `029_reading_bulk_answer_key_and_manual_grading.sql`: Luồng chấm điểm kép Extensive Reading (auto + `manual` tự luận `pending_review`), ẩn `possible_answers`/`teacher_reference` trong `get_reading_book_detail`, bổ sung RPC `teacher_bulk_apply_reading_answer_key` và `teacher_grade_reading_submission`.
- `030_reading_multiselect_remediation_masking.sql`: Ẩn server-side các trường remediation (`correction`, `evidence`, `keywords`) của câu chọn nhiều đáp án trong `get_reading_book_detail` trước khi nộp.
- `031_reading_mineru_content_wpm_and_storage.sql`: Bổ sung `content_markdown` & `word_count` cho `reading_sections`, cột WPM cho `reading_submissions`, cấu hình Storage bucket `reading-media` + RLS policy, và cập nhật `get_reading_book_detail`.
- `032_reading_wpm_submit_rpc.sql`: Mở rộng `save_student_reading_section` để nhận và lưu `reading_duration_seconds` + `reading_wpm`.
- `033_ai_coach_usage_logs.sql`: Bảng `public.ai_usage_logs` (RLS theo giáo viên + index đếm quota theo ngày) và RPC `get_teacher_ai_usage_summary` phục vụ Edge Function `ai-coach`.
- `034`–`037` bổ sung âm thanh theo chương, chấm điền từ linh hoạt, trích xuất bài đọc bằng AI và dạng câu hỏi chọn một đáp án.
- `038_teacher_grading_queue.sql` tổng hợp 8 nguồn bài nộp, đếm theo học sinh, lọc và phân trang trong Supabase.
- `039_exam_error_bank_integrity.sql` bổ sung liên kết đề, âm thanh và nhóm câu cho Kho Câu yếu. Trigger ghi nhận số lần sai cho cả nộp bài, nhập dữ liệu và chấm lại. `submit_student_exam` chỉ bổ sung nhãn phân tích và thời gian trả lời, không cộng số lần sai lần thứ hai.

### Kiểm thử dữ liệu bài thi

Cả CI và bước kiểm tra trước khi triển khai đều chạy [kiểm thử hộp thư](supabase/tests/teacher_queue.sql) và [kiểm thử nộp bài](supabase/tests/exam_submission.sql) trên Supabase cục bộ. Mỗi tệp tạo dữ liệu mẫu trong một giao dịch rồi hoàn tác. Sau khi chạy `npm run db:start`, có thể kiểm tra bằng lệnh sau tại thư mục gốc dự án.

```bash
docker exec -i supabase_db_toeic-1on1-coach psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/teacher_queue.sql
docker exec -i supabase_db_toeic-1on1-coach psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/exam_submission.sql
```

Khi thêm migration, dùng số thứ tự tiếp theo sau tệp mới nhất. Chạy `npm run db:reset`, `npm run db:types` và `npm run verify` trước khi đẩy thay đổi.

---

## 7. Cài đặt, Kiểm thử & Quy trình Xác minh

```bash
# 1. Cài đặt dependencies
npm install

# 2. (Tùy chọn) Tạo .env từ mẫu để kết nối Supabase & kho Audio CDN
#    Bỏ qua hoặc để trống nếu chỉ chạy Demo Mode cục bộ
cp .env.example .env

# 3. (Cần Docker Desktop / OrbStack) Khởi động Supabase cục bộ & sinh types
npm run db:start
npm run db:types

# 4. Chạy dev server
npm run dev

# 5. Chạy toàn bộ Unit Tests (src/utils/__tests__/*.test.ts qua jiti)
npm test

# 6. Kiểm tra TypeScript (bao gồm strict .rpc()) & build production
npm run typecheck
npm run build
```
