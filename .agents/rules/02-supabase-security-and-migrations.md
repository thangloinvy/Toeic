---
trigger: always_on
description: Supabase SQL migration numbering (post-026), idempotency standards, and x-student-token RLS security invariants.
---

# 02 — Supabase Security & SQL Migrations (`toeic-1on1-coach`)

## 1. Migration Baseline & Numbering
- **Mốc migration hiện tại:** `026_test_student_management_and_reset.sql` (đã hoàn tất chuỗi RLS `022–024`, dọn Preview RPC ở `025`, và chuẩn hóa reset/login Học sinh Test ở `026`).
- Mọi file migration mới từ **Sprint 1** trở đi phải đánh số tuần tự bắt đầu từ **`027_<ten_mo_ta>.sql`**.
- Không sửa ngược các file migration lịch sử đã chạy trên Supabase Cloud trừ khi người dùng yêu cầu rõ ràng.

---

## 2. Chuẩn SQL Idempotent 100%
Mọi file migration trong `supabase/migrations/` phải chạy lại an toàn nhiều lần trên mọi trạng thái DB:
- Dùng `CREATE EXTENSION IF NOT EXISTS ... WITH SCHEMA extensions;`, `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP POLICY IF EXISTS ...`, `CREATE OR REPLACE FUNCTION ...`.
- Trước khi thay đổi chữ ký tham số của RPC đã tồn tại, chạy block `DO $$ ... $$` quét `pg_proc` + `pg_namespace` (`nspname = 'public'`) để drop mọi overload cũ — phòng lỗi nạp chồng PostgREST (`PGRST203`).
- Luôn kết thúc file migration bằng `NOTIFY pgrst, 'reload schema';`.

---

## 3. Các Bất Biến Bảo Mật RLS & `x-student-token` (`022–026`)
1. **`pgcrypto` & `search_path`:** Mọi hàm `SECURITY DEFINER` dùng `gen_random_bytes` / `digest` phải đặt `SET search_path = public, extensions` (hoặc gọi tường minh `extensions.gen_random_bytes` / `extensions.digest`).
2. **`public.current_student_id()` thuần `STABLE`:** Tuyệt đối không đặt `UPDATE` / `INSERT` bên trong `current_student_id()` để tối ưu PostgreSQL InitPlan. Việc gia hạn trượt session 90 ngày chỉ thực hiện trong các RPC `VOLATILE` lúc đăng nhập/khởi tạo phiên; đổi `students.pin_code` tự revoke session qua trigger.
3. **Cô lập `x-student-token`:** `supabaseClient.ts` chỉ gắn header `x-student-token` cho request tới `/rest/v1/`, không bao giờ gửi ra `/functions/v1/` hoặc origin ngoài.
4. **Chặn `PUBLIC` pseudo-role cho RPC Giáo viên:** Mọi RPC quản trị của Giáo viên phải chạy `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` trước `GRANT EXECUTE ON FUNCTION ... TO authenticated;` và kiểm tra `auth.uid()`.
5. **Ẩn PIN & Đáp án khỏi `anon`:** Role `anon` không có quyền `SELECT` trực tiếp lên `students` (`pin_code`) hoặc đáp án gốc (`questions`, `reading_activities`, `speed_reading_tasks`), và không tự ghi trực tiếp vào `submissions` / `submission_answers`; mọi luồng chấm điểm học sinh thực hiện server-side qua `SECURITY DEFINER` RPC.
6. **Chốt bảo vệ `reset_test_student_data`:** Chỉ cho phép xóa dữ liệu khi `s.teacher_id = auth.uid()` và `s.is_test_student = true`; từ chối tuyệt đối với học sinh thật và luôn giữ nguyên bản ghi `students`, `pin_code`, `student_sessions`.
