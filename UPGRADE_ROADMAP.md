# UPGRADE ROADMAP — Chiến dịch Nâng cấp Toàn diện `toeic-1on1-coach`

> **Mốc nền tảng hiện tại (Đã hoàn tất):**
> - Bảo mật RLS 3 giai đoạn (`022`–`024`) với token phiên học sinh `x-student-token` + chấm điểm Server-Side.
> - Gỡ bỏ hoàn toàn `?mode=preview` và 7 Preview RPC cũ (`025_drop_teacher_preview_rpcs.sql`).
> - Hoàn thiện luồng Tài khoản Học sinh Test `is_test_student` + Reset an toàn (`026_test_student_management_and_reset.sql`).
> - Quy tắc Dual-Mode mới trong `.agents/rules/01-core-architecture.md`: **Thin Demo Adapter** (giữ đồng bộ chữ ký TypeScript & mock an toàn ở `demoStore.ts`, dồn 100% chất lượng và thuật toán chuyên sâu cho Live Supabase).
> - Các migration mới tiếp tục theo số thứ tự trong [supabase/migrations](supabase/migrations/).

---

## Các giai đoạn nâng cấp

- [x] **Sprint 1 — Chống Brute-Force PIN & Đồng bộ cấu hình lên Supabase Cloud** *(Migration `027`)*
  - [x] Chống Brute-Force dò mã PIN trực tiếp trong PostgreSQL (`public.pin_auth_rate_limits` + `check_and_record_pin_attempt` trong 4 RPC xác thực PIN: 8 lần sai / 5 phút → tạm khóa 3 phút, reset khi đúng, bỏ qua request đã có `x-student-token` hợp lệ).
  - [x] Đưa `errorInterventionStore` (trạng thái can thiệp / ghi chú giảng dạy câu yếu của GV) lên Supabase Cloud (`public.error_interventions` + One-Time Silent Migration từ `localStorage`).
  - [x] Đưa `errorMasteryConfig` (ngưỡng làm chủ câu yếu) lên Supabase Cloud (`public.teacher_pedagogy_settings` + RPC đọc/lưu đồng bộ Giáo viên & Học sinh).
  - [x] Đưa chiều ôn Flashcard SRS (`EN -> VI` / `VI -> EN`) & telemetry đúng/sai 2 chiều lên Supabase Cloud (`vocab_cards` + `vocab_srs_review_logs` + báo cáo chẩn đoán 5 lớp).

- [x] **Sprint 2 — Tối ưu Hiệu năng Bundle, Domain Facade & PWA Mobile**
  - [x] Giảm ~70% kích thước bundle tải ban đầu bằng `React.lazy` + code splitting có chủ đích cho các portal/tab nặng.
  - [x] Tách nhỏ `src/services/dataService.ts` (~5,000 dòng) thành các domain service theo mô hình **Domain Facade** (giữ 100% tương thích ngược, 0 gãy import).
  - [x] Đóng gói chuẩn PWA cho Mobile (manifest, service worker / chiến lược cache an toàn không cache nhầm API động, icons & trải nghiệm cài đặt trên iOS/Android).

- [x] **Sprint 3 — Phòng thi CBT "Bất tử" (Zero-Data-Loss Exam Engine)** *(Migration `028`)*
  - [x] Auto-Save bài làm từng câu vào `IndexedDB` theo thời gian thực khi đang thi (`examDraftStore.ts`, debounced 250ms + flush khi `pagehide`/`visibilitychange`, tự dọn nháp quá 14 ngày).
  - [x] Offline Retry Queue khi mất mạng lúc nộp bài (`pending_sync` + tự nộp khi `online` + tải `.json` dự phòng), có **Idempotency Key** (`client_attempt_id`) chống nộp trùng trên Server RPC.
  - [x] Smart Audio Prefetching (`N+1` / `N+2`, concurrency = 1, hủy khi nhảy Part, tắt khi bật `saveData`) để chuyển câu Listening không bị khựng/chờ tải mạng.

- [x] **Sprint 4 — Tự động hóa Dạy 1-kèm-1 & Transfer Mastery Tầng 3**
  - [x] **"1-Click Lesson Agenda"**: Tự động gom các câu nguy hiểm / ưu tiên #1 (`relapsed`, đổi Đúng→Sai, `is_lucky_guess`, lặp chưa can thiệp, đa dạng tag theo gói 15/30/45 phút) kèm đoạn **A-B Audio Loop** chuẩn bị sẵn cho buổi dạy 1-1.
  - [x] Trợ lý sinh **"Câu hỏi Song sinh" (Twin Questions)** (`TwinQuestionGeneratorModal` + `twinQuestionGenerator.ts`) phục vụ kiểm chứng chuyển giao Tầng 3 (*Transfer Mastery* trên câu *unseen* gắn đúng `skill_tag`).

- [x] **Sprint 5 — Trải nghiệm Học sinh Chống ngộp & Báo cáo Tuần 1-Chạm**
  - [x] Chế độ học sinh chống ngộp: **"Phiên học 15 phút Hôm nay"** dẫn dắt tự động theo độ ưu tiên (`dailySessionPlanner.ts` + `DailyGuidedSessionHeroCard.tsx` + `DailyGuidedSessionModal.tsx`: ≤ 10 thẻ SRS ưu tiên `VI -> EN`, ≤ 5 câu Error Bank qua khóa 24h, ≤ 2 câu Nghe 2 bước / 1 bài Clinic hoặc Đọc nhanh).
  - [x] **Thẻ Báo cáo Tuần** trực quan (Weekly Progress Card) chia sẻ 1 chạm cho Học viên / Phụ huynh (`weeklyShareCardBuilder.ts` + `weeklyShareCardCanvas.ts` Canvas 2D thuần không thư viện ngoài, copy ảnh Clipboard / tải `.PNG` / copy tin nhắn tóm tắt).

- [x] **Sprint 6 — Tính toàn vẹn dữ liệu khi nộp bài** ([migration 039](supabase/migrations/039_exam_error_bank_integrity.sql))
  - [x] Lưu đề, âm thanh và nhóm câu vào Kho Câu yếu. Mỗi câu sai, bỏ trống hoặc khoanh đại chỉ được ghi nhận một lần trong mỗi lượt thi.
  - [x] Kiểm tra gửi lại cùng lượt thi, thi lại với mã mới, giữ nhãn giáo viên và ẩn đáp án khi đề chưa cho xem kết quả.
  - [x] Chạy [kiểm thử SQL](supabase/tests/exam_submission.sql) trên Supabase cục bộ trong CI và trước khi triển khai cơ sở dữ liệu.

## Công việc đề xuất tiếp theo

- [x] Đo hộp thư chấm bài và chuông thông báo với 25, 150 và 500 học viên giả lập trên PostgreSQL riêng. Xem [số liệu và cách chạy lại](docs/teacher-queue-benchmark.md). Chưa đo trên production.
- [x] Kiểm thử từ lỗi nộp bài trên trình duyệt đến tín hiệu trong log của bộ nhận cục bộ. Xem [quy trình xác minh](docs/submission-alerts.md). Tính năng gửi vẫn tắt nếu không được cấu hình.
- [ ] Bật và xác minh bộ nhận trên môi trường thử, rồi cấu hình và xác nhận kênh cảnh báo trực vận hành khi được phê duyệt. Chưa xác minh việc nhận cảnh báo trên production.
- [x] Khôi phục bản sao dữ liệu giả lập sang phiên PostgreSQL độc lập và đối chiếu dữ liệu cùng luồng nộp bài/hộp thư. Xem [tường trình diễn tập](docs/restore-drill.md). Chưa thử khôi phục bản sao lưu Supabase production.

---

## Chiến dịch Nâng cấp 100x — v2.0 Roadmap (4 Sprints)

> **Quyết định thiết kế đã chốt:** Vận hành Solo 1-kèm-1 / nhóm nhỏ (khóa cứng 1 tài khoản Giáo viên chủ sở hữu); dạy đa hệ song song (**TOEIC + IELTS 4 kỹ năng + THPTQG**); giữ link Vocaroo/Drive ngoài cho Speaking; **100% AI phía Giáo viên** (không mở LLM phía học sinh); giữ PIN hiện có của học sinh đang học + bắt buộc PIN 6 số duy nhất & Link 1-chạm cho học sinh mới; Cảnh báo Giữ nhịp trực tiếp trên Cổng Giáo viên + Số liệu tổng hợp 8 kỹ năng để Giáo viên tự viết báo cáo Phụ huynh.

- [x] **Sprint 1 (v2.0) — Bảo mật Zero-Trust, Cắt 285 KiB Bundle Demo & Sửa Cache/Realtime** *(Migration `050`)*
  - [x] Khóa đăng ký Giáo viên công khai (`enable_signup = false`, `approved_teachers`, bỏ tab tự đăng ký ở `TeacherLogin.tsx`).
  - [x] Cô lập Storage `reading-media` theo `${teacher_id}/` + `owner = auth.uid()` và `vocab_library` theo quyền giáo viên được duyệt.
  - [x] Chống trùng PIN (`UNIQUE` không gián đoạn HS cũ), bắt buộc PIN 6 số CSPRNG cho HS mới, vá 2 nhánh vượt Rate-Limit PIN, bỏ lưu PIN thô ở `localStorage`, thêm Link/QR đăng nhập 1-chạm (`student_login_links`), sửa lỗi lộ PIN ở nút Copy Link Cổng Học sinh.
  - [x] Bổ sung HTTP Security Headers (`vercel.json`), vá SSRF/Proxy/`GITHUB_TOKEN` ở 3 Edge Functions và rate-limit IP ở `api/diagnostics.js`.
  - [x] Cắt sạch rò rỉ `285 KiB` `demoStore`/`demo-seeds` khỏi bản Live Supabase, sửa bug hủy cache `inboxOnly` ở `TeacherShell`, bổ sung `video_response_submissions` + sửa Realtime đủ 9 nguồn bài nộp và xóa N+1 đọc sách.
- [x] **Sprint 2 (v2.0) — Điểm TOEIC 10–990, Đa hệ, FSRS-Lite, Cloud Daily Session & Cảnh báo Giữ nhịp** *(Migration `051`)*
  - [x] Quy đổi chuẩn ETS TOEIC `10–990` (L/R `5–495` + dải tin cậy Mini-test), tách bảng IELTS Academic vs General Training, mở rộng `progressEngine.ts` đa hệ (`toeic` / `ielts` / `thptqg`).
  - [x] Nâng cấp `srs.ts` sang FSRS-Lite không trần 30 ngày (`stability_days` / `difficulty_score` / `lapse_count`), sửa bug bậc 5 `'vague'`, nối tín hiệu `VocabArcadeTab`.
  - [x] Đồng bộ Phiên 15 phút & Streak lên Supabase Cloud (`student_daily_sessions`), gộp đủ 8 phân hệ vào `dailySessionPlanner.ts`, ra mắt `<TeacherMomentumAlertsStrip />` cảnh báo giữ nhịp trên Cổng Giáo viên và Bảng Số liệu 8 Kỹ năng cho báo cáo Phụ huynh.
- [x] **Sprint 3 (v2.0) — Tinh gọn 4–5 Không gian Làm việc, URL Deep-Linking, Native `<dialog>` & Đồng bộ Atelier 60–30–10**
  - [x] Gom 10 tab Giáo viên thành 4 không gian làm việc mạch lạc theo luồng dạy (giữ nguyên nhãn CI smoke `'Giao bài & Kho đề'`), gỡ menu tài khoản trùng lặp ở Sidebar và chuẩn hóa `<nav>` + `aria-current="page"`.
  - [x] Đồng bộ URL Deep-Link toàn phần cho Cổng Giáo viên (`?tab=...&class=...`) và Cổng Học sinh (`?tab=...&room=...&bookId=...`), đảm bảo F5 giữ đúng vị trí và vuốt Back trên mobile đóng phòng làm bài an toàn không văng khỏi `/student`.
  - [x] Nâng cấp `Modal.tsx` với `role="dialog"`, `aria-modal`, `aria-labelledby`, focus trap và cơ chế xếp chồng `Escape` an toàn; sửa lỗi tương phản `1.0:1` ở Dark Sidebar & Dark Reader bằng Signal Citrus `#FEDF17`.
- [x] **Sprint 4 (v2.0) — AI Co-Pilot Streaming phía Giáo viên & Tra từ Lemmatizer 0-chi-phí phía Học sinh** *(Migration `052`)*
  - [x] SSE Streaming cho `ai-coach` (`generate_student_report`), bổ sung AI chấm nháp IELTS Writing (`grade_writing_submission`: 4 tiêu chí + nhận xét + gợi ý highlight), Video Worksheets (`grade_video_worksheet`) và nối LLM Streaming thật vào `StudentAiReportModal` (100% Teacher-only).
  - [x] Nâng cấp `ReadingAssistant` và `readingDictionaryLookup` với bộ `englishLemmatizer.ts` 0-chi-phí giúp đối chiếu chính xác thẻ SRS & từ điển cho từ biến hình/cụm từ mà không tốn token API phía học sinh.
