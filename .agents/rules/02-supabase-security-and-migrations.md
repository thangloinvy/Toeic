---
trigger: always_on
description: Supabase SQL migration numbering (post-026), idempotency standards, and x-student-token RLS security invariants.
---

# 02 — Supabase Security & SQL Migrations (`toeic-1on1-coach`)

## 1. Migration Baseline, Database-as-Code & Numbering
- **Mốc migration hiện tại** từ `000_base_schema.sql` đến `093_scoped_reading_dialogue_checks.sql`. Migration `091` bổ sung khóa template Reading, `092` bảo vệ đáp án hội thoại và `093` giới hạn kiểm tra hội thoại theo mục.
- Trước khi tạo migration, chạy `ls supabase/migrations | sort | tail -1` và dùng số kế tiếp với ba chữ số. Sau `093` là **`094_<ten_mo_ta>.sql`**. Nếu tài liệu lệch với thư mục migration, lấy số theo thư mục và cập nhật tài liệu.
- **TUYỆT ĐỐI KHÔNG chạy SQL bằng tay trên trình duyệt (Supabase SQL Editor) cho môi trường production.** Mọi thay đổi schema / RPC bắt buộc thực hiện qua file trong `supabase/migrations/`:
  1. Kiểm thử cục bộ trên Docker Postgres 17 bằng `pnpm run db:start` / `pnpm run db:reset` (`supabase start` / `supabase db reset`).
  2. Chạy `pnpm run db:types` để cập nhật `src/types/database.generated.ts` cho mọi `.rpc(...)` thông qua `src/types/supabaseDatabase.ts`.
  3. Vượt qua `pnpm run typecheck && pnpm test && pnpm run build` và đẩy lên nhánh `main` để `.github/workflows/db-deploy.yml` chạy `supabase db push --remote` tự động.
- Không sửa ngược các file migration lịch sử đã chạy trên Supabase Cloud trừ khi người dùng yêu cầu rõ ràng.

---

## 2. Chuẩn SQL Idempotent 100% & Đồng bộ Typegen
Mọi file migration trong `supabase/migrations/` phải chạy lại an toàn nhiều lần trên mọi trạng thái DB:
- Dùng `CREATE EXTENSION IF NOT EXISTS ... WITH SCHEMA extensions;`, `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP POLICY IF EXISTS ...`, `CREATE OR REPLACE FUNCTION ...`.
- Trước khi thay đổi chữ ký tham số của RPC đã tồn tại, chạy block `DO $$ ... $$` quét `pg_proc` + `pg_namespace` (`nspname = 'public'`) để drop mọi overload cũ — phòng lỗi nạp chồng PostgREST (`PGRST203`).
- Luôn kết thúc file migration bằng `NOTIFY pgrst, 'reload schema';`.
- **Bất biến `supabase gen types` với tham số RPC (chống lỗi `TS2322` trên CI):**
  - Trong `supabase gen types typescript --local` (chạy thật trên CI với Postgres 17), mọi tham số SQL **không có `DEFAULT`** (VD: `p_accuracy numeric`) được sinh kiểu bắt buộc & **không-nullable** (`number`, KHÔNG có `| null`). Chỉ tham số **có `DEFAULT`** (VD: `p_pin text default null`) mới trở thành optional và được `NormalizeRpcArgs` trong `src/types/supabaseDatabase.ts` cho phép `| null`.
  - Khi cập nhật tay file bootstrap `src/types/database.generated.ts` lúc local chưa chạy Docker: **TUYỆT ĐỐI KHÔNG** tự thêm `| null` vào tham số không có `DEFAULT`. Nếu client cần gửi `null`, hãy thêm `default null` trong SQL; nếu không, ép giá trị mặc định hợp lệ ở phía TypeScript trước khi gọi `.rpc(...)`.

---

## 3. Các Bất Biến Bảo Mật RLS & `x-student-token` (`022–026`)
1. **`pgcrypto` & `search_path`:** Mọi hàm `SECURITY DEFINER` dùng `gen_random_bytes` / `digest` phải đặt `SET search_path = public, extensions` (hoặc gọi tường minh `extensions.gen_random_bytes` / `extensions.digest`).
2. **`public.current_student_id()` thuần `STABLE`:** Tuyệt đối không đặt `UPDATE` / `INSERT` bên trong `current_student_id()` để tối ưu PostgreSQL InitPlan. Việc gia hạn trượt session 90 ngày chỉ thực hiện trong các RPC `VOLATILE` lúc đăng nhập/khởi tạo phiên; đổi `students.pin_code` tự revoke session qua trigger.
3. **Cô lập `x-student-token`:** `supabaseClient.ts` chỉ gắn header `x-student-token` cho request tới `/rest/v1/`, không bao giờ gửi ra `/functions/v1/` hoặc origin ngoài.
4. **Chặn `PUBLIC` pseudo-role cho RPC Giáo viên:** Mọi RPC quản trị của Giáo viên phải chạy `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` trước `GRANT EXECUTE ON FUNCTION ... TO authenticated;` và kiểm tra `auth.uid()`.
5. **Ẩn PIN & Đáp án khỏi `anon`:** Role `anon` không có quyền `SELECT` trực tiếp lên `students` (`pin_code`) hoặc đáp án gốc (`questions`, `reading_activities`, `speed_reading_tasks`), và không tự ghi trực tiếp vào `submissions` / `submission_answers`; mọi luồng chấm điểm học sinh thực hiện server-side qua `SECURITY DEFINER` RPC.
6. **Chốt bảo vệ `reset_test_student_data`:** Chỉ cho phép xóa dữ liệu khi `s.teacher_id = auth.uid()` và `s.is_test_student = true`; từ chối tuyệt đối với học sinh thật và luôn giữ nguyên bản ghi `students`, `pin_code`, `student_sessions`.
7. **Nối helper quyền truy cập vào mọi RPC đọc/ghi liên quan trong cùng migration:** Khi thêm helper kiểm quyền mới (VD: `is_student_assigned_via_distribution(...)`), bắt buộc cập nhật toàn bộ RPC học sinh bị ảnh hưởng (list, detail, save/submit) trong **cùng file migration** và trả/lọc tường minh `content_kind` để tránh lọt phiếu bài tập vào kệ Đọc mở rộng.
8. **Không nuốt lỗi ghi Supabase & lấy `teacher_id` từ `auth.getUser()`:** Các service ghi/đồng bộ chịu RLS (`assignments`, `reading_books`, `content_distributions`) phải giải quyết `teacher_id` từ `sb.auth.getUser()` (chỉ fallback tham số khi không có session user) và ném lỗi khi `{ error }` khác null thay vì nuốt lỗi im lặng.
