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
