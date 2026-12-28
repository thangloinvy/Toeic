# Mẫu nối câu và điền từ nối trong Đọc mở rộng

Trong cùng một mục của sách, đặt hai hoạt động liền nhau theo thứ tự A rồi B. Chọn **Xem thử như Học sinh** để ghép thử một câu ở A rồi chuyển sang B. Các lựa chọn trong bản xem thử không lưu vào bài của học sinh.

## A · Nối hai vế câu

Chọn dạng `matching`. Viết hướng dẫn có cụm “Nối hai vế câu” hoặc “Match the sentence halves”. Mỗi vế sau dùng một lần. Dùng `___` ở đầu vế sau để học sinh thấy vị trí còn thiếu.

| Mã vế đầu | Vế đầu | Mã vế sau | Vế sau |
| --- | --- | --- | --- |
| 1 | Mia ran | 9 | ___ the bell rang. |
| 2 | We left | 10 | ___ she was late. |

Đáp án A trong ví dụ là `{"1":"10","2":"9"}`.

## B · Điền từ nối

Chọn dạng `fill_word_bank` với `variant` là `sentence_list`. Mỗi dòng chứa ô trống và nguyên văn một vế sau của A. Có thể giữ số in trong sách trước ô trống. Mã dòng B độc lập với mã vế sau A.

| Mã dòng B | Nội dung | Đáp án |
| --- | --- | --- |
| 1 | 9. ___ the bell rang. | when |
| 2 | 10. ___ she was late. | because |

Với ngân hàng `["when", "because"]` và `reusable` bằng `false`, mỗi từ được dùng một lần. Để quy định mỗi từ được dùng hai lần, viết “Use each twice.” hoặc “Mỗi từ dùng hai lần.” trong hướng dẫn B. Cũng có thể lặp từng từ theo số lượt cần dùng trong ngân hàng. Nếu tất cả các từ đều khác nhau và `reusable` bằng `true`, học sinh được dùng lại từ tùy ý trừ khi có hướng dẫn dùng hai lần.

## Khi học sinh làm bài

- Nếu học sinh nối 1 với 10, câu đầu ở B là “Mia ran ___ she was late.” Khi chọn “because”, hệ thống lưu vào dòng B có mã 2. Từng hoạt động vẫn được chấm theo đáp án riêng.
- Học sinh thấy chính cặp đã chọn, kể cả khi ghép sai. Câu chưa nối có nút quay lại đúng vế đầu. Đổi hoặc gỡ cặp sẽ xóa từ nối của các cặp bị thay đổi và hoàn lại lượt dùng.
- Mẫu áp dụng tự động cho các sách có hai hoạt động phù hợp. Nếu thiếu dòng, không đối chiếu được toàn bộ vế sau hoặc không đủ lượt chọn, bài B vẫn dùng giao diện điền từ thông thường. Phiếu bài tập giữ giao diện riêng.
