---
trigger: always_on
description: Core architecture, routing, Thin Demo Adapter Dual-Mode policy, and verification gates for toeic-1on1-coach.
---

# 01 — Core Architecture & Dual-Mode Rules (`toeic-1on1-coach`)

## 1. Tech Stack & Routing Baseline
- **Frontend:** React 19, TypeScript (`strict: true`, `noUnusedLocals`, `noUnusedParameters`), Vite 8, Tailwind CSS v4, `lucide-react`, `recharts`.
- **Backend:** Supabase (PostgreSQL, Teacher Auth `authenticated`, `SECURITY DEFINER` RPCs, Realtime, Edge Function `resolve-media-url`).
- **Bản đồ mã nguồn nhanh:** Xem [docs/repo-map.md](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/docs/repo-map.md) trước khi tìm file trên repo lớn (~300k dòng); với các file > 3.000 dòng, luôn `grep -n` lấy số dòng rồi đọc đúng lát cắt thay vì đọc toàn bộ file.
- **Routes ([routing.ts](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/src/utils/routing.ts)):**
  - `/`: Cổng Giáo viên (`TeacherShell`, Supabase Auth).
  - `/student`: Cổng Học sinh (`StudentHub`, xác thực PIN + `x-student-token`).
  - `/exam/:code`: Phòng thi CBT (`StudentExamPortal`).
  - `/vocab/:studentId`: Cổng Từ vựng (`StudentVocabPortal`).
- **QA bằng Tài khoản Học sinh Test (`is_test_student`):**
  - Chế độ `?mode=preview` / `isPreviewMode` đã bị **gỡ bỏ hoàn toàn** (Migration `025`).
  - Mọi kiểm thử đề bài / luồng học sinh đều đi qua Tài khoản Học sinh Test (`is_test_student = true` / `isTestStudent = true`), tách biệt khỏi sĩ số và thống kê lớp thật.

---

## 2. Dual-Mode Parity ("Thin Demo Adapter")
- Hàm `isLiveSupabaseMode()` tại `src/services/supabaseClient.ts` là **nguồn sự thật duy nhất** quyết định chạy nhánh Live Supabase hay Demo Sandbox (`src/services/demoStore.ts`).
- **Quy tắc Thin Demo Adapter (Bắt buộc áp dụng cho mọi Sprint từ `027` trở đi):**
  1. **Đồng bộ 100% chữ ký TypeScript:** Mọi tính năng, endpoint hoặc RPC mới trên Live Supabase **BẮT BUỘC** phải có chữ ký hàm tương ứng trong `src/services/dataService.ts` (hoặc `src/services/modules/*`) và trả về kiểu dữ liệu an toàn từ `src/services/demoStore.ts` khi `!isLiveSupabaseMode()` — đảm bảo **không bao giờ lỗi `tsc` hay crash Demo Mode**.
  2. **Mock/In-Memory tối thiểu — KHÔNG nhân bản logic nặng:** Trong `src/services/demoStore.ts`, chỉ trả dữ liệu mock hoặc cập nhật in-memory / `localStorage` gọn nhẹ tối thiểu; **KHÔNG viết lặp lại thuật toán thống kê phức tạp, hàng đợi nặng hay công cụ xử lý chuyên sâu sang `demoStore.ts`**.
  3. **Ưu tiên 100% chất lượng cho Live Supabase:** Dồn toàn bộ độ chính xác nghiệp vụ, xử lý biên, concurrency và tối ưu hiệu năng cho nhánh Live Supabase + PostgreSQL RPC.

---

## 3. Quality & Safety Gates
- **Package Manager (`pnpm@12`):** Dự án dùng `pnpm` (trên máy local cài tại `~/Library/pnpm/bin/pnpm`; khi chạy qua shell cần đảm bảo có trong `PATH`).
  - **Bất biến truyền tham số `pnpm`:** Khác với `npm`, **KHÔNG chèn `--`** giữa tên script và cờ (VD: dùng `pnpm run preview --host 127.0.0.1 --port 4277 --strictPort`, tuyệt đối không dùng `pnpm run preview -- --host ...` vì `pnpm` truyền nguyên `--` cho Vite làm sai cổng).
- Mọi thay đổi mã nguồn phải vượt qua cả 3 lệnh kiểm tra với exit code `0`:
  - `pnpm test` (toàn bộ test suites qua `jiti`)
  - `pnpm run typecheck` (`tsc --noEmit`)
  - `pnpm run build` (`tsc -b && vite build`)
- **Vòng lặp kiểm thử tiết kiệm token:** Trong lúc đang sửa/debug một module, chỉ chạy đúng 1 file test mục tiêu (`npx jiti <path-to-test>`) để phản hồi nhanh (~0.2s); chỉ chạy full `pnpm run verify` **1 lần chốt cuối** trước khi commit/push.
- **Cổng hồi quy Playwright Smoke & Chụp ảnh màn hình (chính sách 3 mức tiết kiệm thời gian & token):**
  - **Mặc định không chạy `smoke.py` local** trừ khi người dùng yêu cầu rõ ràng; để GitHub Actions `ci-verify.yml` tự chạy sau khi push.
  - **Mức 1 (Sửa nhỏ / Logic / DB / Component có sẵn — mặc định):** chỉ chạy `pnpm run design:check && pnpm run typecheck && pnpm test && pnpm run build` (`pnpm run verify`); **không** chạy Playwright smoke local, **không** chạy `test:figma` và **không** chụp ảnh.
  - **Mức 2 (Sửa luồng lõi):** khi thay đổi `StudentHub`, `DailyGuidedSessionHeroCard`, `StudentExamPortal`, `StudentReadingTab` / `ReadingPractice`, `VideoWorksheet`, `UnifiedGradingInbox`, `RecoveryFirefly`, hoặc thêm truy vấn `.from('<table>')` mới chạy lúc mở `StudentHub`: chạy `verify` và chỉ **1–2 Playwright smoke script trúng vùng vừa sửa** trong `scripts/` (kích hoạt skill `ci-playwright-smoke-verify` khi cần — **không** chạy hết cả 7 bài khi không liên quan, **không** cần chạy `test:figma` trừ khi đổi CSS/layout lớn); **không** chụp ảnh.
  - **Mức 3 (Đại tu UI / CSS lớn, layout mới, Story Scene):** chạy 1–2 smoke liên quan như Mức 2 + `pnpm run test:figma` (kiểm computed styles & khung `BP01` trên trình duyệt thật) + chỉ chụp tối đa **1–2 ảnh** (desktop/mobile) ở màn vừa làm (hoặc chỉ chụp khi người dùng yêu cầu).
  - **Đổi nhãn UI trên luồng lõi → rà toàn bộ `scripts/`:** Trước khi commit bất kỳ thay đổi tên nút/nhãn nào trên `TeacherReadingGradingModal`, `TeacherGradingDesk`, `StudentHub`, `StudentExamPortal`, chạy `grep -rn "<nhãn cũ>" scripts/` để không sót smoke test liên miền (đặc biệt `scripts/exam_smoke.py`, vốn dùng chung `TeacherGradingDesk` trong `enter_demo()`).
  - **Chống reset state Drawer/Modal khi parent `reload()`:** Không đưa array/object ref được tạo lại sau `reload()` (VD: `activeClasses`) vào dependency khởi tạo form của modal/drawer; luôn khóa khởi tạo bằng ref theo `(open, entityId)` (VD: `initKeyRef`) để không xóa màn hình xác nhận sau khi submit.
  - **Chống remount khi phiên đăng nhập vừa cập nhật (`App.tsx`):** Không hoán đổi 2 component lazy khác loại cùng route dựa trực tiếp trên `hasActiveStudentSession(studentSession)` (gây unmount/remount khi đăng nhập xong → gọi trùng `login_student_hub` và mất error state); hãy khóa quyết định mount theo từng lần vào route (VD: `directStudentHub`).
  - Giữ ngân sách bundle màn hình đăng nhập học sinh (`Student sign-in JS (configured)`) luôn **`< 250,000` gzip bytes**.
  - Tại `StudentExamPortal` (kết quả bài thi), giữ nhánh `counts` (`đúng · sai · bỏ trống`) làm mặc định cho bài tự chấm hoàn toàn (`!hasManualAnswers`), chỉ dùng `breakdown` (`chờ chấm`) khi có câu tự luận chấm tay.
- Sau khi hoàn thành bất kỳ yêu cầu nào của người dùng có thay đổi file và vượt qua các cổng kiểm tra trên, **tự động `git add`, `git commit` và `git push` lên nhánh hiện tại** (trừ khi người dùng yêu cầu chỉ giữ ở local).

---

## 4. Chính sách Tài nguyên Nặng (3D / Audio / Video)
- **KHÔNG commit file nhị phân lớn** (`.vrm`, `.glb`, `.vrma`, file âm thanh/video thô) vào `public/` của git repo.
- Upload tài nguyên 3D/điệu nhảy/vật phẩm cửa hàng lên GitHub Releases (`thangloinvy/toeic-vocabulary-gif`) và phục vụ qua proxy CORS-safe (`/api/audition-asset`) có allowlist chặt chẽ.

---

## 5. Design System & Single-Source Tokens (Figma v4.4)
- **Nguồn duy nhất:** `tests/design-system/figma-baseline.json` (đồng bộ từ Figma `3p9HuoatyEjQ1GN3MGvqXs` · `Student Web v4.1` & `13 · Page Blueprints v4.4`).
- **BP01 · Hôm nay của học sinh** dùng [Phương án 2 (Explore) · 03 Illustration Library · 1:371](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=1-371). Ưu tiên mẫu này khi đối chiếu với khung cũ ba cột. Xem `docs/design-system.md#bp01-explore` và `frames.BP01` trước khi đổi giao diện.
- **Sinh tự động CSS:** `src/styles/tokens.css` được sinh từ `figma-baseline.json` qua `pnpm run design:sync` (kiểm tra lệch bằng `pnpm run design:check`). **KHÔNG sửa tay** giá trị token trực tiếp trong `tokens.css` khi chưa cập nhật `figma-baseline.json`.
- **Quy ước khi viết code mới:** Chỉ dùng biến `--fc-*` (`--fc-explore-*`, `--fc-study-*`, `--fc-ui-*`, `--fc-space-*`, `--fc-radius-*`, `--fc-tap-min`). **Cấm** thêm lại hệ tên cũ (`--atelier-*`, `--ux-*`, `--folio-*`, `--journey-*`, `--bank-*`, `--portal-*`, `--before-*`) hay mã màu cũ bị chặn.
- **Kiểm thử tự động:** `pnpm run design:check` (tích hợp trong `pnpm run verify`) + `src/utils/__tests__/figmaConformance.test.ts` (chạy tự động trong `pnpm test`) kiểm tra khớp 1:1 giữa `figma-baseline.json` và `tokens.css` trên toàn repo với chi phí rất thấp (~0.2s). Riêng `pnpm run test:figma` (Playwright computed styles) **chỉ chạy khi đại tu CSS/layout lớn (Mức 3)** — không chạy cho sửa nhỏ/logic/DB.
