---
trigger: always_on
description: Supabase SQL migration numbering (post-026), idempotency standards, and x-student-token RLS security invariants.
---

# 02 — Supabase Security & SQL Migrations (`toeic-1on1-coach`)

## 1. Migration Baseline, Database-as-Code & Numbering
- **Mốc migration hiện tại:** `000_base_schema.sql` .. `058_audition_teacher_assets.sql` (chứa toàn bộ schema gốc, chuỗi bảo mật RLS `022–024`, dọn Preview RPC ở `025`, test student `026`, cloud pedagogy & rate limit `027`, idempotent exam `028`, Extensive Reading v1.8.0 `029–037`, teacher grading queue & error bank integrity `038–040`, video/text worksheets `041–049`, zero-trust solo-owner hardening & quick login `050`, cloud daily sessions / FSRS / momentum alerts `051`, mở rộng action `ai_usage_logs` cho Teacher AI Co-Pilot v2 `052`, mở rộng `vocab_game_sessions` cho Vocab Audition 3D `053`, sửa `error_redo_tasks`/`reading_books` `054`, đọc assignment qua token `055`, mở khóa Vocab Arcade cho tài khoản demo PIN `5678` `056`, bảng `audition_songs` + bucket `audition-audio` `057`, và bảng `audition_avatars` + `audition_dance_clips` + buckets `audition-models`/`audition-animations` cho phép chỉ giáo viên tải nhân vật/điệu nhảy Audition 3D `058`).
- Mọi file migration mới phải đánh số tuần tự bắt đầu từ **`059_<ten_mo_ta>.sql`**.
- **TUYỆT ĐỐI KHÔNG chạy SQL bằng tay trên trình duyệt (Supabase SQL Editor) cho môi trường production.** Mọi thay đổi schema / RPC bắt buộc thực hiện qua file trong `supabase/migrations/`:
  1. Kiểm thử cục bộ trên Docker Postgres 17 bằng `npm run db:start` / `npm run db:reset` (`supabase start` / `supabase db reset`).
  2. Chạy `npm run db:types` (`supabase gen types typescript --local --schema public > src/types/database.generated.ts`) để cập nhật type cho mọi `.rpc(...)` thông qua `src/types/supabaseDatabase.ts`.
  3. Vượt qua `npm run typecheck && npm test && npm run build` và đẩy lên nhánh `main` để `.github/workflows/db-deploy.yml` chạy `supabase db push --remote` tự động.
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
