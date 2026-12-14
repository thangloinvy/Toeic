# Kiểm tra khôi phục dữ liệu TOEIC

## Bài kiểm tra đã chạy

Chạy từ thư mục gốc với Node.js 22+ và PGlite 0.3.15. Nếu chưa có thư viện, cài riêng bên ngoài dự án; không cần Docker, tệp `.env` hay tài khoản Supabase.

```bash
deps="$(mktemp -d)" &&
  npm install --prefix "$deps" --ignore-scripts --no-save --no-audit --no-fund @electric-sql/pglite@0.3.15 &&
  node scripts/restore-drill.mjs "$deps"
```

Tham số duy nhất là thư mục chứa `node_modules`, không phải đường dẫn dữ liệu. Khi thư viện đã được cài cục bộ trong dự án, chạy `node scripts/restore-drill.mjs`. Không có tham số chọn máy chủ hay cơ sở dữ liệu. Chương trình không đưa bản sao lưu lên mạng và không lưu tệp dữ liệu. Thư mục cài thư viện tạm có thể xoá sau khi dùng.

1. Tạo PostgreSQL trong bộ nhớ. Dùng `scripts/restore-bootstrap.sql` mô phỏng các vai trò, bảng và hàm xác thực tối thiểu, rồi áp dụng các migration theo thứ tự. Chỉ trong bộ nhớ, thay lệnh rollback cuối của hai bộ kiểm thử `teacher_queue.sql` và `exam_submission.sql` bằng commit để giữ dữ liệu giả lập.
2. Ghi nhận số dòng và SHA-256 của các dòng đã chuẩn hoá, sắp xếp theo từng bảng trong `public`, `auth`, `teacher_queue`. Nén ảnh vật lý thư mục dữ liệu bằng gzip. Đổi tên một học sinh giả sau khi chụp, xác minh dữ liệu nguồn đã khác và đóng nguồn.
3. Nạp ảnh đã kiểm tra checksum vào phiên PostgreSQL mới, **không chạy lại migration hay tạo lại dữ liệu**. So sánh tất cả bảng với ảnh trước khi sửa.
4. Gọi lại hàm nộp bài với mã lượt thi đã lưu dưới vai trò `anon`: phải trả về đúng bài cũ, không tăng số bài và không hiện đáp án bị ẩn. Hộp thư của hai giáo viên mô phỏng phải trả về lần lượt 24 và 0 mục. Chèn trùng khoá chính phải bị từ chối. Kiểm tra lại toàn bộ dấu vân tay sau các phép thử.

**Điều kiện đạt**: mã thoát 0 và `result: "PASS"`. Số liệu mong đợi trong script gắn với bộ dữ liệu kiểm thử hiện tại. Nếu thay đổi bộ mẫu, cần xác nhận lại các điều kiện nghiệp vụ trước khi cập nhật số liệu.

### Kết quả ngày 14/12/2026

- PostgreSQL 17.5 trên PGlite, đủ 40 migration (000–039). Khớp 42 bảng với 102 dòng, trong đó có 6 bài nộp, 20 câu trả lời và 6 dòng trong Kho Câu yếu. Các kiểm tra sau khôi phục đều đạt.
- Một lần chạy: ảnh gzip 4.235.515 byte, chụp 628 ms; từ lúc tạo phiên đích đến khi truy vấn đầu tiên thành công là 760 ms. Không tính thời gian tạo bộ mẫu hay kiểm tra sau khôi phục. Kích thước và checksum sẽ thay đổi do UUID và thời gian được tạo mới.
- Đây là diễn tập với dữ liệu tổng hợp, **không phải chứng nhận bản sao lưu Supabase production**. Không đo SLA/RPO/RTO, không kiểm tra phục hồi theo thời điểm, danh tính đăng nhập thực, tệp Storage/audio, OAuth/MFA hay hoạt động của nhà cung cấp.

## Kiểm tra bổ sung với PostgreSQL 17 gốc (chưa chạy trên Mac này)

Trên máy thử có PostgreSQL 17 và pgcrypto, tạo **cluster tạm mới hoàn toàn** chỉ mở socket riêng, không dùng môi trường liên kết production. Ví dụ sau dùng Bash, chạy từ gốc repo dưới tài khoản thường. Tạo hai database độc lập trong cùng cluster tạm; chỉ khôi phục vào đích trắng. Các vai trò cấp cluster được dùng chung, không nằm trong bản sao lưu logic.

```bash
(
  set -euo pipefail
  umask 077
  dir="$(mktemp -d /tmp/toeic-drill.XXXXXXXX)"
  pg() { env -i PATH="$PATH" LC_ALL=C PGHOST="$dir" PGUSER=drill "$@"; }
  pg initdb -D "$dir/cluster" -U drill --encoding=UTF8 --auth-local=trust --auth-host=reject
  pg pg_ctl -D "$dir/cluster" -l "$dir/server.log" -o "-c listen_addresses='' -k $dir -c wal_level=logical" -w start
  trap 'pg pg_ctl -D "$dir/cluster" -m fast -w stop' EXIT
  pg createdb drill_src
  pg createdb drill_copy
  files=(-f scripts/restore-bootstrap.sql)
  for f in supabase/migrations/*.sql; do files+=(-f "$f"); done
  pg psql -X -v ON_ERROR_STOP=1 -d drill_src "${files[@]}"
  for suite in teacher_queue exam_submission; do
    sed 's/^rollback;$/commit;/' "supabase/tests/$suite.sql" | pg psql -X -v ON_ERROR_STOP=1 -d drill_src
  done
  pg pg_dump -Fc -d drill_src -f "$dir/source.dump"
  pg pg_restore --single-transaction --exit-on-error -d drill_copy "$dir/source.dump"
  for db in drill_src drill_copy; do
    pg psql -XAt -v ON_ERROR_STOP=1 -d "$db" -c 'select count(*) = 6 from public.error_bank' | grep -qx t
    for table in students submissions submission_answers error_bank; do
      pg psql -XAt -v ON_ERROR_STOP=1 -d "$db" -c "select to_jsonb(t)::text from public.$table t order by 1" > "$dir/$db.$table"
      if [[ "$db" == drill_copy ]]; then cmp "$dir/drill_src.$table" "$dir/drill_copy.$table"; fi
    done
  done
  printf 'PASS: pg_dump + pg_restore, 4 tables matched. Temporary files: %s\n' "$dir"
)
```

Chỉ xoá thư mục tạm vừa tạo sau khi đã xác nhận cluster thử dừng. Không chuyển các câu lệnh khởi tạo, nạp dữ liệu hay khôi phục sang production. Trước khi diễn tập với một bản sao lưu Supabase thực, cần được cấp phép riêng, chọn đích staging cô lập, tắt tích hợp gửi thông báo và lập kế hoạch bảo vệ dữ liệu học sinh, gồm cả Storage.
