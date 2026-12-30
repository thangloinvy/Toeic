# Mẫu ghép câu kể chuyện trong Đọc mở rộng

Trong cùng một mục sách, đặt ba hoạt động tự chấm liền nhau theo thứ tự bên dưới. Dùng cùng số bài trong tiêu đề, chẳng hạn “Exercise 2”. Có thể giữ các nhãn Part A, Part B, Part C trong dữ liệu đã nhập. Màn hình làm bài và bản đồ câu hỏi gộp chúng thành **một bài**. Sách đã nhập đúng cấu trúc như *The Call of the Wild*, After Reading, bài 2 tự áp dụng mẫu.

## Học sinh nhìn thấy gì?

| Vế đầu | Từ nối | Vế sau |
| --- | --- | --- |
| Mia smiled | **when** | she saw snow. |
| We left | Từ nối | **Chọn vế sau** |

Câu đầu là ví dụ ngoài bài, có thể ẩn hoặc mở lại. Danh sách vế sau hiện ngay dưới vế đầu. Học sinh chọn **the bell rang.** để thấy “We left ___ the bell rang.”, rồi chọn **when** ở giữa hai vế. Nút **Đổi vế sau** cho phép chọn lại. Học sinh có thể chạm vào phần có màu để sửa trước khi bấm **Thêm vào câu chuyện**. Các vế sau đã dùng sẽ biến mất khỏi danh sách.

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

**Bài 2 · Buck và Spitz** hiện tám vế sau ngay từ câu đầu. Học sinh chọn vế sau, điền từ nối rồi đọc lại câu. Sau khi ghép đủ tám câu, các em sắp xếp sự kiện và bấm **Hoàn thành bài 2**. Kết quả gồm điểm ghép hai vế, từ nối và thứ tự sự kiện.

**Bài 3 · Nêu cảm nghĩ** hiện cả năm câu theo thứ tự trong sách. Học sinh chọn vài câu để làm, rồi chọn tên nhân vật và từ miêu tả từ các danh sách thả xuống ngay trong câu. Các em chỉ gõ phần còn thiếu sau *because*, *to* hoặc *when*. Ví dụ, ở câu 2, học sinh chọn *Buck* và *right*, rồi điền *help the other dogs*. Giáo viên nhận được câu “I think Buck was right to help the other dogs.” để chấm.

Ứng dụng lưu riêng từng lựa chọn và chỗ trống. Khi đã điền đủ ít nhất một câu và không còn câu đang làm dở, bài 3 được đánh dấu đã trả lời. Có thể dùng **Xóa câu** để bỏ riêng một câu. Bản nháp cũ vẫn giữ phần viết tự do. Nếu đề thay đổi cấu trúc, bài viết dùng ô trả lời thông thường.

Hai bài có ô điều hướng và trạng thái hoàn thành riêng. Học sinh có thể làm bài nào trước cũng được. Các bản nháp và bài đã nộp vẫn dùng mã câu hỏi cũ. Khi nộp, học sinh nộp cả mục After Reading như trước.

## Khi chỉ có hai hoạt động

Nếu không có bài xếp thứ tự tương ứng, ứng dụng giữ cách nối câu rồi điền từ theo hai hoạt động riêng. Điều này cũng áp dụng khi các số bài khác nhau, thẻ không khớp một-một, hoặc ngân hàng từ hay phần xếp có âm thanh hoặc ví dụ riêng cần hiển thị.

- Nếu học sinh nối 1 với 10, câu đầu trong phần điền từ là “Mia ran ___ she was late.” Khi chọn “because”, hệ thống lưu vào dòng có mã 2. Từng hoạt động vẫn được chấm theo đáp án riêng.
- Học sinh thấy chính cặp đã chọn, kể cả khi ghép sai. Câu chưa nối có nút quay lại đúng vế đầu. Đổi hoặc gỡ cặp sẽ xóa từ nối của các cặp bị thay đổi và hoàn lại lượt dùng.
- Mẫu áp dụng tự động cho các sách có hai hoạt động phù hợp. Nếu thiếu dòng, không đối chiếu được toàn bộ vế sau hoặc không đủ lượt chọn, phần điền từ vẫn dùng giao diện thông thường. Phiếu bài tập giữ giao diện riêng.
