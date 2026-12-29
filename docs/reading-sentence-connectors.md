# Mẫu ghép câu kể chuyện trong Đọc mở rộng

Trong cùng một mục sách, đặt ba hoạt động tự chấm liền nhau theo thứ tự bên dưới. Dùng cùng số bài trong tiêu đề, chẳng hạn “Exercise 2”. Có thể giữ các nhãn Part A, Part B, Part C trong dữ liệu đã nhập. Màn hình làm bài và bản đồ câu hỏi gộp chúng thành **một bài**. Sách đã nhập đúng cấu trúc như *The Call of the Wild*, After Reading, bài 2 tự áp dụng mẫu.

## Học sinh nhìn thấy gì?

| Vế đầu | Từ nối | Vế sau |
| --- | --- | --- |
| Mia smiled | **when** | she saw snow. |
| We left | Chọn từ nối | Vế sau |

Câu đầu là ví dụ ngoài bài, có thể ẩn hoặc mở lại. Học sinh chọn từ nối ở ô giữa, sau đó mới chọn vế sau. Với “because”, hãy tìm lý do. Với “when”, hãy tìm thời điểm. Học sinh có thể chạm vào phần có màu để đổi lựa chọn trước khi bấm **Thêm vào câu chuyện**.

Mỗi lần thêm, ứng dụng lưu cặp ghép và từ nối cùng nhau. **Gỡ** trả lại lượt dùng và cho phép ghép lại câu. Khi đủ câu, dùng mũi tên để xếp các sự kiện. Bấm **Hoàn thành** để xác nhận kể cả khi giữ thứ tự hiện có. Học sinh vẫn cần nộp toàn bộ mục sách như bình thường.

## Soạn các vế câu

Chọn dạng `matching`. Viết hướng dẫn có cụm “Nối hai vế câu” hoặc “Match the sentence halves”. Mỗi vế sau dùng một lần. Dùng `___` ở đầu vế sau để học sinh thấy vị trí còn thiếu.

| Mã vế đầu | Vế đầu | Mã vế sau | Vế sau |
| --- | --- | --- | --- |
| 1 | Mia ran | 9 | ___ the bell rang. |
| 2 | We left | 10 | ___ she was late. |

Đáp án ghép hai vế trong ví dụ là `{"1":"10","2":"9"}`.

## Soạn ngân hàng từ nối

Chọn dạng `fill_word_bank` với `variant` là `sentence_list`. Mỗi dòng chứa ô trống và nguyên văn một vế sau. Có thể giữ số in trong sách trước ô trống. Mã dòng độc lập với mã vế sau.

| Mã dòng | Nội dung | Đáp án |
| --- | --- | --- |
| 1 | 9. ___ the bell rang. | when |
| 2 | 10. ___ she was late. | because |

Với ngân hàng `["when", "because"]` và `reusable` bằng `false`, mỗi từ được dùng một lần. Để quy định mỗi từ được dùng hai lần, viết “Use each twice.” hoặc “Mỗi từ dùng hai lần.” trong hướng dẫn điền từ. Cũng có thể lặp từng từ theo số lượt cần dùng trong ngân hàng. Nếu tất cả các từ đều khác nhau và `reusable` bằng `true`, học sinh được dùng lại từ tùy ý trừ khi có hướng dẫn dùng hai lần.

## Soạn trình tự sự kiện

Chọn `ordering`. Mỗi thẻ chỉ ghi một vế đầu, đầy đủ và duy nhất. Không thêm số thứ tự vào nội dung, ảnh hoặc nhãn hai đầu. Thứ tự nhập và mã thẻ có thể khác với các mã trên.

| Mã thẻ | Nội dung |
| --- | --- |
| a | We left |
| b | Mia ran |

Ví dụ, nếu Mia chạy trước khi cả nhóm rời đi, khóa chấm thứ tự là `["b","a"]`. Câu “Mia ran because she was late.” lưu cặp `1 → 10` và từ `because` ở dòng có mã `2`. Mã thẻ của câu này là `b`. Ba khóa chấm độc lập và điểm số giữ nguyên.

Chọn **Xem như Học sinh** để kiểm tra trước khi giao. Thử đổi từ nối, gỡ câu, ghép lại và xếp thứ tự. Bản xem thử không lưu vào bài của học sinh.

## The Call of the Wild · After Reading

**Bài 2–3 · Theo dấu Buck** có một ô điều hướng và hai phần. Trong **Kể lại câu chuyện**, học sinh ghép và sắp xếp tám câu về Buck và Spitz. Trong **Nêu cảm nghĩ**, học sinh tự viết hoặc chọn nhân vật và từ miêu tả trong năm mẫu của sách. **Dùng mẫu** thêm đầu câu ở dòng mới. Học sinh viết tiếp bằng lời của mình. Các em có thể chuyển qua lại giữa hai phần.

Ứng dụng chỉ ghép thêm **Activity 3 — Your opinion** khi hoạt động này nằm ngay sau ba phần của bài 2 trong cùng mục, có danh sách nhân vật, năm mẫu câu và một câu trả lời do giáo viên chấm. Nếu đề thay đổi cấu trúc, phần viết vẫn hiện riêng. Bản nháp dùng lại mã câu hỏi cũ. Khi xem kết quả, học sinh vẫn thấy ba điểm tự động và nhận xét riêng cho phần viết. Không cần đổi dữ liệu bài tập hay bài đã nộp.

## Khi chỉ có hai hoạt động

Nếu không có bài xếp thứ tự tương ứng, ứng dụng giữ cách nối câu rồi điền từ theo hai hoạt động riêng. Điều này cũng áp dụng khi các số bài khác nhau, thẻ không khớp một-một, hoặc ngân hàng từ hay phần xếp có âm thanh hoặc ví dụ riêng cần hiển thị.

- Nếu học sinh nối 1 với 10, câu đầu trong phần điền từ là “Mia ran ___ she was late.” Khi chọn “because”, hệ thống lưu vào dòng có mã 2. Từng hoạt động vẫn được chấm theo đáp án riêng.
- Học sinh thấy chính cặp đã chọn, kể cả khi ghép sai. Câu chưa nối có nút quay lại đúng vế đầu. Đổi hoặc gỡ cặp sẽ xóa từ nối của các cặp bị thay đổi và hoàn lại lượt dùng.
- Mẫu áp dụng tự động cho các sách có hai hoạt động phù hợp. Nếu thiếu dòng, không đối chiếu được toàn bộ vế sau hoặc không đủ lượt chọn, phần điền từ vẫn dùng giao diện thông thường. Phiếu bài tập giữ giao diện riêng.
