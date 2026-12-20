# Mẫu trang làm bài Đọc mở rộng

Tất cả sách học sinh dùng chung bố cục của `StudentReadingTab`, không tạo một bản đồ riêng cho từng tên sách hoặc số lượng câu.

- **Mục lục** ở thanh tên sách, dùng để chuyển **chương/phần**. Chỉ mở phần được phép; không bỏ qua mục đang khóa.
- **Bản đồ câu hỏi** nằm ngay dưới thanh tên sách, phía trên nội dung đọc và bài tập. Dùng chung cho bài ngắn hoặc dài; số câu và danh sách đầy đủ lấy từ hoạt động của phần đang mở. Chương chỉ đọc và màn xem lại sau khi nộp không hiện nút làm bài mới.
- **Máy tính:** bài đọc và bài tập cạnh nhau khi cần đối chiếu. **Điện thoại:** chuyển qua hai nút Bài đọc / Bài tập. Riêng hoạt động Before Reading chỉ chia khung khi có phần đọc cần đối chiếu.
- Ảnh minh họa giữ nguyên tỷ lệ, không dùng kiểu cắt để lấp đầy khung. Ảnh có điều khiển phóng to thì mở toàn cảnh khi bấm. Kiểm tra cả ảnh dọc và ảnh ngang.
- Trước phát hành, chạy `npm run verify` và `scripts/student_reading_practice_smoke.py` với Vite cục bộ (cổng mặc định 4726), kiểm tra bài ngắn, bài nhiều câu và Before Reading trên ít nhất hai sách; không thay đổi bài giao, bài nộp hay quyền mở phần của học sinh.
