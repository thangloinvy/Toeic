# Kiểm tra cảnh báo nộp bài

## Đường đi và giới hạn

- StudentExamPortal ghi nhận khi lời gọi nộp bài ở chế độ Supabase bị từ chối hoặc quá hạn. Lỗi khi dựng báo cáo sau khi đã nhận kết quả không được tính là lỗi nộp bài. Thử lại vẫn giữ mã lượt thi và đáp án.
- Bộ nhớ trình duyệt giữ tối đa 40 sự kiện kỹ thuật đã lọc (toeic:diagnostics:v1). Nếu không đặt VITE_DIAGNOSTICS_PATH, không gửi sự kiện. Chế độ demo không ghi sự kiện nộp bài. Việc gửi không chặn luồng thi và không bảo đảm tới máy chủ nếu mạng gián đoạn.
- Tùy chọn tích hợp sẵn: đặt VITE_DIAGNOSTICS_PATH=/api/diagnostics cho cả lúc build và runtime. Bản build production sẽ POST cùng nguồn, không thân yêu cầu, không cookie hay referrer. Header X-Toeic-Signal chỉ mang một giá trị cố định. Không gửi mã học sinh, mã đề, PIN, đáp án, lời nhắn lỗi hoặc token. Cấu hình đường dẫn khác vẫn dùng giao thức JSON chẩn đoán cũ.
- Hàm Vercel api/diagnostics.js chỉ phát cảnh báo **TOEIC_SUBMISSION_FAILURE_CLIENT_REPORTED** vào log máy chủ cho sự kiện submission. Các loại lỗi khác nằm ở mức thông tin. Hạ tầng lưu trữ có thể tự ghi siêu dữ liệu mạng. Không đặt khóa bí mật vào biến VITE_.
- Giới hạn gửi: một tín hiệu nộp bài mỗi 10 giây trên mỗi trang, độc lập với nhóm sự kiện khác; bộ nhận giới hạn theo từng loại mỗi 10 giây trên từng tiến trình đang chạy. Đây không phải hạn mức toàn hệ thống. Phản hồi 204 = đã ghi log; 429 = gộp bớt trong cửa sổ thời gian; 404 = chưa bật. Không dùng số dòng log làm tổng số bài thi thất bại.

## Thử trên máy cục bộ, không tạo bài nộp thật

Dùng Chrome, Python có Playwright và các phụ thuộc của dự án. Bản mặc định chạy ở chế độ Demo. Không dùng khóa hoặc dữ liệu production. Ở cửa sổ thứ nhất:

```sh
npm run verify
npm run preview -- --host 127.0.0.1 --port 4277 --strictPort
```

Ở cửa sổ thứ hai:

```sh
fixture="$(mktemp -d)"
VITE_DIAGNOSTICS_PATH=/api/diagnostics VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=local-fixture ./node_modules/.bin/vite build --outDir "$fixture/configured"
python3 scripts/exam_smoke.py --check-submission-alert --configured-build "$fixture/configured"
```

Chrome dùng hồ sơ tạm. Playwright chặn RPC bằng dữ liệu giả và chuyển đúng ba header vô danh từ yêu cầu cảnh báo đến hàm Node chạy tại chỗ. Không có dịch vụ gửi tin bên ngoài. Kiểm tra một lỗi RPC, một lỗi mạng, một lần thử lại thành công, tín hiệu trùng, giới hạn dữ liệu và trường hợp bộ nhận chưa bật. Bài kiểm tra không thay thế xác minh định tuyến trên Vercel.

## Trước khi bật cho môi trường thật

1. Chọn môi trường thử riêng, bật giới hạn lưu lượng ở tầng nền tảng cho POST /api/diagnostics và kiểm tra chính sách lưu log. Bật biến ở cả hai giai đoạn rồi build lại. Không thay cấu hình hiện hữu nếu đang có bộ nhận khác mà chưa xác minh chủ sở hữu.
2. Dùng tài khoản và đề thử trên môi trường thử. Kiểm tra 204 và đúng dấu hiệu cảnh báo trong runtime log. Nếu nhận HTML thay vì 204, kiểm tra rewrite của SPA, route Vercel và biến runtime.
3. Đây là **tín hiệu do trình duyệt báo, không xác thực**, không chứng minh cơ sở dữ liệu mất bài. Có thể xảy ra hết thời gian chờ sau khi máy chủ đã lưu. Đối chiếu với mã trạng thái hoặc chỉ số lỗi của RPC submit_student_exam trước khi kết luận. Không gửi thông báo khẩn từ một sự kiện trình duyệt đơn lẻ.
4. Khi được phê duyệt, đặt quy tắc tổng hợp trong công cụ theo dõi log và chọn người/kênh trực nhận cảnh báo. Thử trên môi trường riêng và xác nhận thực nhận. Chỉ khi kiểm tra được bước này mới coi là đã bật thông báo trực vận hành. Không có email, webhook hay dịch vụ trả phí nào tự được cấu hình bởi thay đổi mã này.
