# Theo dõi bài chưa hoàn thành của từng học sinh

## Cách dùng

1. Trong cổng giáo viên, vào **Hộp thư & Chấm bài → Ma trận Tiến độ Lớp**. Trên điện thoại, chọn ma trận trong danh sách chế độ xem.
2. Chọn lớp. Tại **Bài chưa hoàn thành**, chọn tên học sinh. Cũng có thể bấm tên trên dòng của em đó trong bảng.
3. Xem các mục chưa nộp, đang làm dở hoặc cần sửa. Hạn gần nhất nằm trên cùng. Mục quá hạn có nhãn riêng. Số mục chờ chấm được tách riêng.
4. Bấm **Sao chép lời nhắc riêng** để lấy nội dung chỉ dành cho học sinh đang chọn. Nút này chỉ sao chép, không gửi tin. Chọn **Cả lớp** để trở lại ma trận.

Danh sách riêng bao gồm tất cả các trang và bài cá nhân trong phạm vi lớp. Khi mở danh sách riêng, bộ lọc tên bài, thời gian và kỹ năng được đặt lại. Mỗi mục đọc đang mở tính là một việc. Một phiếu ba mục có thể vừa có mục chờ giáo viên chấm, vừa có mục học sinh chưa làm. Đề mở không gắn người nhận, học sinh thử, mục bị khóa, đợt chưa phát hành và người không được giao không tạo lời nhắc.

Mỗi đợt giao loại trừ người nhận trước khi hợp nhất với các đợt khác. Khi cùng nguồn được giao nhiều lần, áp dụng hạn sớm nhất trong các đợt đang mở mà em đó nhận. Một lượt nộp cho cùng mục được tính một lần. Phiếu cũ gắn với lớp sử dụng danh sách giao gốc và thành viên hiện tại. Nếu nguồn dữ liệu lỗi, bấm **Làm mới** trước khi sao chép lời nhắc.

## Bảo toàn bài đọc

Bài đã nộp hoặc đã chấm được bảo vệ khỏi yêu cầu lưu nháp đến trễ. Sau khi chọn **Chỉnh sửa / Nộp lại mục này**, bản chỉnh sửa được lưu trên trình duyệt hiện tại, gắn với học sinh, sách, mục và phiên bản đã nộp. Để mở lại, dùng cùng thiết bị và chọn chỉnh sửa trên mục đó. Chỉ khi nộp lại thành công thì bài trên máy chủ mới đổi. Khi có phiên bản mới ở tab khác, ứng dụng yêu cầu tải lại để kiểm tra. Xóa dữ liệu trình duyệt có thể mất bản làm lại chưa nộp.

## Thứ tự triển khai

- Kiểm tra lịch sử migration Supabase. Đưa các tệp migration còn thiếu vào phiên bản phát hành theo thứ tự, gồm 085, 086 và 087. Không chạy lại migration đã áp dụng.
- Triển khai cơ sở dữ liệu trước ứng dụng. Phiên bản mới cần hai RPC `submit_reading_section_checked` và `teacher_video_matrix`. Ứng dụng cũ vẫn dùng được RPC trước đây. Chỉ ứng dụng mới truyền phiên bản khi nộp lại.
- Cập nhật kiểu dữ liệu từ Supabase cục bộ sau khi chạy migration. Kiểm tra các ca SQL `text_worksheet_class_scope.sql` và `teacher_queue.sql` trong môi trường dùng dữ liệu giả lập.
- Không tự động thay đổi đáp án lịch sử. Trường hợp bị ghi đè trước khi nâng cấp cần đối chiếu riêng với bản sao lưu nếu có.

## Kiểm thử cục bộ

```sh
npm run verify
node scripts/benchmark-class-progress.mjs
python3.11 -B .agents/skills/ci-playwright-smoke-verify/scripts/run-smoke.py --full
```

Các lệnh kiểm tra trình duyệt dưới đây cần Vite ở `127.0.0.1:4726` và Python có Playwright cùng Chrome. Mỗi ca dùng dữ liệu demo riêng. CI khởi động Vite rồi chạy `npm run test:progress` qua pnpm. Lệnh này chạy hai kịch bản đầu bằng `python3`. Có thể chạy riêng bằng Python 3.11 nếu Playwright nằm trong môi trường đó.

```sh
python3.11 scripts/student_outstanding_smoke.py
python3.11 scripts/worksheet_links_smoke.py
python3.11 scripts/class_worksheet_smoke.py
python3.11 scripts/teacher_assignment_bank_smoke.py --port 4726
python3.11 scripts/teacher_reading_save_smoke.py --port 4726
```

Hai kịch bản đầu kiểm tra việc đổi lớp, loại trừ người nhận, mục khóa, bài video, sao chép lời nhắc riêng, mở liên kết bằng bàn phím và lưu bản làm lại qua lần tải trang tiếp theo. Các ca SQL trong `supabase/tests/text_worksheet_class_scope.sql` kiểm tra cả nháp đến trễ và nộp bài bằng phiên bản cũ. Xem thêm [số đo hiệu năng](teacher-queue-benchmark.md#sau-migration-087).
