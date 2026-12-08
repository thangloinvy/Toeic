---
trigger: always_on
description: Core architecture, routing, Thin Demo Adapter Dual-Mode policy, and verification gates for toeic-1on1-coach.
---

# 01 — Core Architecture & Dual-Mode Rules (`toeic-1on1-coach`)

## 1. Tech Stack & Routing Baseline
- **Frontend:** React 19, TypeScript (`strict: true`, `noUnusedLocals`, `noUnusedParameters`), Vite 8, Tailwind CSS v4, `lucide-react`, `recharts`.
- **Backend:** Supabase (PostgreSQL, Teacher Auth `authenticated`, `SECURITY DEFINER` RPCs, Realtime, Edge Function `resolve-media-url`).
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
- Mọi thay đổi mã nguồn phải vượt qua cả 3 lệnh kiểm tra với exit code `0`:
  - `npm test` (toàn bộ `src/utils/__tests__/*.test.ts` qua `jiti`)
  - `npm run typecheck` (`tsc --noEmit`)
  - `npm run build` (`tsc -b && vite build`)
- Sau khi hoàn thành bất kỳ yêu cầu nào của người dùng có thay đổi file và vượt qua cả 3 cổng kiểm tra (`npm test`, `npm run typecheck`, `npm run build`), **tự động `git add`, `git commit` và `git push` lên nhánh hiện tại** (trừ khi người dùng yêu cầu chỉ giữ ở local).
