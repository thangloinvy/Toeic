# Mẫu trang làm bài Đọc mở rộng

Tất cả sách học sinh dùng chung bố cục của `StudentReadingTab`, không tạo một bản đồ riêng cho từng tên sách hoặc số lượng câu.

- **Mục lục** ở thanh tên sách, dùng để chuyển **chương/phần**. Chỉ mở phần được phép; không bỏ qua mục đang khóa.
- **Bản đồ câu hỏi** nằm ngay dưới thanh tên sách, phía trên nội dung đọc và bài tập. Dùng chung cho bài ngắn hoặc dài; số câu và danh sách đầy đủ lấy từ hoạt động của phần đang mở. Chương chỉ đọc và màn xem lại sau khi nộp không hiện nút làm bài mới.
- **Máy tính:** bài đọc và bài tập cạnh nhau khi cần đối chiếu. **Điện thoại:** chuyển qua hai nút Bài đọc / Bài tập. Riêng hoạt động Before Reading chỉ chia khung khi có phần đọc cần đối chiếu.
- Ảnh minh họa giữ nguyên tỷ lệ, không dùng kiểu cắt để lấp đầy khung. Ảnh có điều khiển phóng to thì mở toàn cảnh khi bấm. Kiểm tra cả ảnh dọc và ảnh ngang.
- Trước phát hành, chạy `npm run verify` và `scripts/student_reading_practice_smoke.py` với Vite cục bộ (cổng mặc định 4726), kiểm tra bài ngắn, bài nhiều câu và Before Reading trên ít nhất hai sách; không thay đổi bài giao, bài nộp hay quyền mở phần của học sinh.

## Mẫu tương tác trong sách

Dùng **Xem như Học sinh** để kiểm tra sau khi nhập. Các lựa chọn trong màn xem thử được xóa khi đóng cửa sổ. Các cặp dưới đây nằm liền nhau trong cùng một mục sách. Mỗi hoạt động vẫn lưu đáp án theo mã riêng.

| Dạng bài | Cách soạn và kiểm tra |
| --- | --- |
| Thay cụm từ | Chọn `fill_word_bank` với `replace_underlined`, nhập ngân hàng từ và đánh dấu một cụm bằng `<u>said quietly</u>` trong mỗi câu. Học sinh chọn từ ngay tại cụm, xem lại cụm gốc và có thể khôi phục. |
| Gạch chân rồi nối nghĩa | Đặt `text_highlight` dạng đoạn văn trước `matching`. Dùng hướng dẫn “Match the underlined words to the meanings”. Đặt nghĩa ở cột trái, cụm từ có ngữ cảnh ở cột phải, số lượng bằng nhau. Đoạn văn hiển thị các vị trí học sinh đã chọn, kể cả khi cùng một từ xuất hiện nhiều lần. |
| Đúng/Sai và sửa câu | Với bài đọc `true_false`, thêm “Correct the false statements.” hoặc “Sửa các câu sai.” Học sinh chọn False sẽ có ô viết lại và bản đồ câu hỏi chờ học sinh nhập câu sửa. Giáo viên đọc phần sửa khi chấm. Điểm tự động vẫn dựa trên lựa chọn Đúng/Sai. Bài nghe giữ cơ chế giải thích riêng. |
| Chọn lời thoại | Đặt hội thoại `dialogue_lines` ở bài trả lời ngắn đầu. Bài trả lời ngắn tiếp theo có các ô trả lời và hướng dẫn “Which two questions in the conversation ask for more information?” Bấm lời thoại để điền ô trống tiếp theo, bấm lại để gỡ. Học sinh vẫn có thể gõ câu trả lời. |
| Ghi chú và viết | Đặt các câu hỏi nghiên cứu ở `short_answer` trước `writing_project`. Dùng hướng dẫn “Use your answers to write a short profile.” Ghi chú hiển thị câu trả lời của chính học sinh, có thể thu gọn khi viết. |
| Trình tự sự kiện | Dùng `ordering` không có nhãn hai đầu. Học sinh đổi vị trí, đọc lại đoạn đã xếp hoặc giữ thứ tự ban đầu. Xếp hạng quan điểm vẫn có thang riêng. |
| Chọn từ trong câu | Dùng `inline_choice`. Sau khi chọn, chỉ từ đã chọn xuất hiện trong câu. Bấm từ đó để đổi hoặc xóa lựa chọn. |
| Hoàn thành câu hỏi rồi trả lời | Phần A dùng `inline_choice` hoặc `fill_word_bank` dạng `sentence_list`, ví dụ “___ did Mia live?” với Where và When. Phần B dùng `short_answer` do giáo viên chấm, ví dụ “Where did Mia live?” Mỗi câu hỏi phải đối chiếu duy nhất được với một dòng A bằng nội dung. Thứ tự câu B có thể thay đổi. Nếu không khớp hoặc B có nội dung đọc, âm thanh hay hội thoại riêng, hai hoạt động vẫn hiển thị độc lập. |

Xem thêm [Mẫu nối hai vế và điền từ nối](reading-sentence-connectors.md).
