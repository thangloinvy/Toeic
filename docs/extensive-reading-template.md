# Mẫu trang làm bài Đọc mở rộng

Tất cả sách học sinh dùng chung bố cục của `StudentReadingTab`, không tạo một bản đồ riêng cho từng tên sách hoặc số lượng câu.

- **Mục lục** ở thanh tên sách, dùng để chuyển **chương/phần**. Chỉ mở phần được phép; không bỏ qua mục đang khóa.
- **Bản đồ câu hỏi** nằm ngay dưới thanh tên sách, phía trên nội dung đọc và bài tập. Dùng chung cho bài ngắn hoặc dài; số câu và danh sách đầy đủ lấy từ hoạt động của phần đang mở. Chương chỉ đọc và màn xem lại sau khi nộp không hiện nút làm bài mới.
- **Máy tính:** bài đọc và bài tập cạnh nhau khi cần đối chiếu. **Điện thoại:** chuyển qua hai nút Bài đọc / Bài tập. Riêng hoạt động Before Reading chỉ chia khung khi có phần đọc cần đối chiếu.
- Ảnh minh họa giữ nguyên tỷ lệ, không dùng kiểu cắt để lấp đầy khung. Ảnh có điều khiển phóng to thì mở toàn cảnh khi bấm. Kiểm tra cả ảnh dọc và ảnh ngang.
- Trước phát hành, chạy `npm run verify` và `scripts/student_reading_practice_smoke.py` với Vite cục bộ (cổng mặc định 4726), kiểm tra bài ngắn, bài nhiều câu và Before Reading trên ít nhất hai sách; không thay đổi bài giao, bài nộp hay quyền mở phần của học sinh.

## Tự chọn mẫu theo đề và đáp án

Khi nhập Markdown, ghi đáp án ở cuối bài sau `Answers:`, `Answer key:`, `Key:` hoặc `Đáp án:`. Hệ thống đối chiếu hướng dẫn, cấu trúc câu hỏi và đáp án của giáo viên. Nếu đã chỉ định `[type: ...]`, hệ thống ưu tiên dạng đó.

| Đề và đáp án | Mẫu được chọn |
| --- | --- |
| Hai câu đánh số, đáp án `1. True, 2. False` | Đúng/Sai. Với `2. False → Mia walked.`, học sinh còn phải sửa câu sai. Lời giải thích trong ngoặc chỉ dùng để chữa bài. |
| Ba sự kiện, đáp án `3, 1, 2` | Xếp thứ tự. Mỗi mã phải xuất hiện đúng một lần. |
| Một cột số và một cột chữ dùng chung, đáp án `1-b, 2-a` | Nối cặp. Nếu từng câu có nhóm lựa chọn riêng, dùng trắc nghiệm. |
| Các vế có dấu ba chấm hoặc vế sau bắt đầu bằng `___` | Khi đáp án nối một-một, có thể nhận ra bài ghép câu dù hướng dẫn chỉ ghi “Match”. Nếu nhiều câu cùng dùng một vế sau, bảng nối cho phép dùng lại thẻ. |
| Đáp án điền từ cần dùng lại một từ hoặc có từ ngoài ngân hàng | Cho phép dùng lại khi cần. Nếu một ô không có lựa chọn nào được chấp nhận, bài chuyển sang gõ trực tiếp. |

Khi chưa có đáp án, sách cũ tiếp tục dùng hướng dẫn và nội dung đề. Trước khi nộp, máy chủ chỉ gửi dấu hiệu cấu trúc trong `template_key_kind` để chọn mẫu. Dấu hiệu này không chứa từ cần điền, cặp đúng hay thứ tự đúng. Bài làm của học sinh không quyết định mẫu.

## Mẫu tương tác trong sách

Dùng **Xem như Học sinh** để kiểm tra sau khi nhập. Các lựa chọn trong màn xem thử được xóa khi đóng cửa sổ. Các cặp dưới đây nằm liền nhau trong cùng một mục sách. Mỗi hoạt động vẫn lưu đáp án theo mã riêng.

| Dạng bài | Cách soạn và kiểm tra |
| --- | --- |
| Thay cụm từ | Chọn `fill_word_bank` với `replace_underlined`, nhập ngân hàng từ và đánh dấu một cụm bằng `<u>said quietly</u>` trong mỗi câu. Học sinh chọn từ ngay tại cụm, xem lại cụm gốc và có thể khôi phục. |
| Gạch chân rồi nối nghĩa | Đặt `text_highlight` dạng đoạn văn trước `matching`. Dùng hướng dẫn “Match the underlined words to the meanings”. Đặt nghĩa ở cột trái, cụm từ có ngữ cảnh ở cột phải, số lượng bằng nhau. Đoạn văn hiển thị các vị trí học sinh đã chọn, kể cả khi cùng một từ xuất hiện nhiều lần. |
| Đúng/Sai | Chọn **True / False** hoặc nhập `[type: true_false]`. Học sinh chỉ chọn True hoặc False. |
| Đúng/Sai và sửa câu | Chọn **True / False & Correction** hoặc nhập `[type: true_false_correction]`. Mỗi lần chọn False, học sinh phải viết lại câu ngay bên dưới trước khi nộp. Có thể lưu nháp khi chưa viết xong. Giáo viên xem câu sửa khi chấm. Điểm tự động chỉ dựa trên lựa chọn True/False. |
| Chọn lời thoại | Đặt hội thoại `dialogue_lines` ở bài trả lời ngắn đầu. Bài trả lời ngắn tiếp theo có các ô trả lời và hướng dẫn “Which two questions in the conversation ask for more information?” Bấm lời thoại để điền ô trống tiếp theo, bấm lại để gỡ. Học sinh vẫn có thể gõ câu trả lời. |
| Ghi chú và viết | Đặt các câu hỏi nghiên cứu ở `short_answer` trước `writing_project`. Dùng hướng dẫn “Use your answers to write a short profile.” Ghi chú hiển thị câu trả lời của chính học sinh, có thể thu gọn khi viết. |
| Ghép câu kể chuyện | Đặt liền nhau `matching`, `fill_word_bank` dạng `sentence_list` và `ordering` trong cùng một bài. Mỗi thẻ xếp thứ tự ghi đúng một vế đầu. Học sinh thấy ngay các vế sau để chọn, sau đó điền từ nối giữa hai vế, đọc lại và thêm câu vào truyện. Khi đủ câu, học sinh xếp lại và xác nhận thứ tự. |
| Trình tự sự kiện | Dùng `ordering` không có nhãn hai đầu. Học sinh đổi vị trí, đọc lại đoạn đã xếp hoặc giữ thứ tự ban đầu. Xếp hạng quan điểm vẫn có thang riêng. |
| Chọn từ trong câu | Dùng `inline_choice`. Sau khi chọn, chỉ từ đã chọn xuất hiện trong câu. Bấm từ đó để đổi hoặc xóa lựa chọn. |
| Hoàn thành câu hỏi rồi trả lời | Phần A dùng `inline_choice` hoặc `fill_word_bank` dạng `sentence_list`, ví dụ “___ did Mia live?” với Where và When. Phần B dùng `short_answer` do giáo viên chấm, ví dụ “Where did Mia live?” Mỗi câu hỏi phải đối chiếu duy nhất được với một dòng A bằng nội dung. Thứ tự câu B có thể thay đổi. Nếu không khớp hoặc B có nội dung đọc, âm thanh hay hội thoại riêng, hai hoạt động vẫn hiển thị độc lập. |

Xem [cách nhập mẫu ghép câu kể chuyện, quy tắc nhận diện và bài mẫu](reading-sentence-connectors.md).

## Nhập nhanh True / False

Bài đọc, bài nghe và phiếu bài tập dùng cùng tùy chọn trong trình sửa hoạt động. Với bài đã có, `payload.require_false_reason` quyết định mẫu. Khi thiếu trường này, hệ thống nhận diện hướng dẫn như “Correct the false statements.” hoặc “Sửa các câu sai.”

```markdown
## Exercise 1
[type: true_false_correction]
Correct the false statements.

1. A week has seven days. (T)
2. A year has ten months. (F)
```

Trong Video Worksheet, bấm nút chèn mẫu vào Markdown hoặc chọn dạng cho từng câu hỏi bổ sung hay cả nhóm khi dán nhiều dòng. Nhập đáp án trong phần **Đáp án** để giữ kín đáp án khi học sinh đang làm bài. Mỗi dòng Markdown có một ô trả lời riêng.

```markdown
1. [type: true_false] Mia is at home. [[answer]]
2. [type: true_false_correction] Mia lives in London. [[answer]]
```

## Nối tiếp kết quả giữa các bài

- Dùng cùng số bài cho ba hoạt động tự chấm của bài kể chuyện. Trong **Xem như Học sinh**, kiểm tra rằng danh sách vế sau hiện ngay. Chọn một vế sau để thấy cả hai vế và ô điền từ nối ở giữa. Bản đồ có một mục cho bài kể chuyện. Bài viết cảm nghĩ kế tiếp có mục và tiến độ riêng.
- Với bài xếp hội thoại và chọn người nói, xem phần **Xếp hội thoại** bên dưới.
- Bài chọn từ hỏi nhận cả trắc nghiệm nhiều phương án. Phải đối chiếu được mỗi câu với đúng một câu mở ở hoạt động sau. Dùng đề đầy đủ có dấu hỏi.
- Sau Đúng/Sai, tạo một câu trả lời mở có hướng dẫn “Rewrite the false sentences”. Phần sửa giữ số câu gốc và lưu vào ô trả lời chung cho giáo viên. Có thể dùng mẫu sửa trực tiếp trong một hoạt động nếu không chia phần.
- Dùng mẫu thay từ gạch chân với ngân hàng trống để cho gõ trực tiếp. Với bài dùng từ có giới hạn, liệt kê đủ số lần trong hướng dẫn “Use each occurrence once: so / so / but.” hoặc lặp từ trong ngân hàng. Tổng số lượt phải khớp số chỗ trống.
- Dùng hai nhãn trong trường columns của bài điền theo danh sách để tạo bảng từ hoặc phiếu nghe. Ảnh trong từng lựa chọn và từng thẻ xếp được đặt ở image_url. Với bài chú thích ngay sau xếp tranh, viết “each picture” và dùng đúng nhãn của từng tranh làm câu hỏi.
- Với bài viết có nhiều khoảng trống, dùng “Complete this passage” và model_profile.text có ít nhất hai cụm ba dấu gạch dưới. Bản lưu giữ cả nội dung đã ghép và các cụm học sinh nhập. Bài viết tự do đã lưu tiếp tục dùng ô viết cũ.
- Muốn ghim lại câu hỏi thảo luận, dùng “Use the questions in exercise 2” và đặt tên bài nguồn là “Exercise 2”. Với dự án “Choose one of the books from exercise 1”, danh sách lấy từ bài 1, các câu ở bài liền trước dùng làm gợi ý ghi chú mới.

## Kết quả sau khi nộp

- Dùng `ReadingResults` cho toàn mục và `ReadingActivityResult` cho từng hoạt động trong mục có nhiều bài. Điểm ở thanh trên lấy từ bài nộp. Điểm từng hoạt động và bảng điều hướng dùng chung kết quả của `evaluateReadingActivity`.
- Một ô điều hướng có thể đại diện cho cả bài. Ví dụ, xếp đúng 4 trong 6 vị trí hiện “4/6 điểm” và “1 mục cần sửa”. Số mục cần sửa giúp học sinh tìm lại bài. Phần chờ giáo viên chấm được ghi riêng.
- Với bài có cả dự đoán và câu có đáp án, chỉ khai báo trong khóa chấm những mã câu tính điểm. Câu không có khóa mang nhãn “Không tính điểm”. Câu đã có khóa mà học sinh bỏ trống vẫn cần sửa. Khi giáo viên ẩn đáp án, thanh kết quả và bảng điều hướng không công bố điểm tự động.
- Khi xem kết quả bài ghép câu kể chuyện, học sinh thấy ba tiêu chí dưới cùng số bài gồm **Ghép hai vế**, **Từ nối** và **Thứ tự sự kiện**. Từng tiêu chí giữ nguyên mã chấm và điểm của hoạt động gốc.
- Khi xem lại hội thoại có cả xếp câu và điền tên trong cùng một bài, hiển thị thứ tự và người nói do học sinh đã chọn. Chỉ báo kết quả chung cho cả đoạn.

## Xếp hội thoại

### The Call of the Wild · After Reading · Bài 4

Học sinh xếp 10 lời thoại và điền tên trong một màn hình **Bài 4 · Hal và Mercedes**. Hal ở bên trái, Mercedes ở bên phải. Câu số 3 của Hal được đặt sẵn vì đề bài đã cho biết lượt mở đầu. Chọn một câu chưa xếp rồi chạm vào nhân vật hoặc tên bên dưới câu. Mỗi lần chọn sẽ lưu cả câu và tên vào bản nháp.

**Đọc lại** mở phần đã xếp bất cứ lúc nào. Khi đủ 10 lượt, cả đoạn tự mở. Học sinh có thể đánh dấu câu còn phân vân, chạm vào lời thoại để đổi người nói, chuyển vị trí hoặc gỡ câu, rồi **Hoàn tác** nếu cần. **Đọc theo vai** tạm che lời của vai đang luyện. **Hiện lời thoại** chỉ mở câu chính học sinh đã chọn.

**Kiểm tra** cho phép thử không giới hạn khi đã xếp đủ câu và chọn đủ tên. Máy chủ chỉ báo cả đoạn đã đúng hay cần xem lại. Học sinh không nhận được đáp án, gợi ý vị trí sai hay điểm từng phần, kể cả sau khi nộp. **Nộp bài** vẫn nộp cả mục After Reading và giữ cách tính tổng điểm hiện có. **Luyện lại** và **Làm từ đầu** sau khi nộp chỉ thay đổi bản luyện tập trên màn hình.

Để dùng mẫu này, đặt hai hoạt động tự chấm `ordering` và `multiple_choice` liền nhau, cùng số bài và cùng mục. Dùng lời thoại dạng chữ khớp một đối một và cùng hai tên cho mọi câu. Hệ thống giữ mã câu gốc của từng hoạt động và một ô điều hướng chung. Chỉ giáo viên có thể bật đáp án trong bản xem trước. Áp dụng migration `092_private_reading_dialogues.sql` trước khi đưa giao diện mới vào sử dụng để bảo vệ cả hai khóa chấm và bật kiểm tra trực tuyến.

### Các bài hội thoại khác

- Trong sách Đọc mở rộng, tạo bài `ordering` với hướng dẫn “Arrange the conversation.” hoặc “Sắp xếp lời thoại.” Dùng ít nhất hai lượt dạng chữ, mỗi lượt có mã riêng. Giữ nguyên mã khi chỉnh sửa. Đáp án là dãy mã theo thứ tự đúng.
- Nếu tên nhân vật đã được cho sẵn, viết “Mia: Where is it?” hoặc đặt `speaker` trên từng phần tử trong `payload.items`. Không có tên thì lời thoại hiển thị cùng phía, không tự gán vai theo số chẵn lẻ.
- Nếu học sinh phải tự xác định vai, đặt bài `multiple_choice` “Choose the speakers.” hoặc “Chọn người nói.” ngay sau bài xếp trong cùng mục. Mỗi câu hỏi chứa một lượt thoại, tên nhân vật nằm trong các phương án. Nên nhập lời thoại **không kèm tên** ở cả hai bài. Giao diện ẩn nhãn vai, hình đại diện và cách phân phía, kể cả khi đọc mẫu. Nội dung học tập gốc vẫn được gửi đến trình duyệt, gồm cả tên nếu giáo viên nhập trong văn bản.
- Khi các lượt khớp duy nhất, thứ tự ở phần chọn người nói đi theo bài đã xếp. Nếu có hai câu trùng nhau hoặc thiếu câu, giữ thứ tự câu hỏi ban đầu. Điểm và lựa chọn luôn gắn với mã câu gốc.
- Học sinh chạm từng câu, có thể hoàn tác hoặc gỡ riêng một lượt. Bản nháp lưu cả khi chưa xếp đủ. Gợi ý dựa trên câu vừa chọn. Sau khi nộp và được phép xem đáp án, học sinh có thể xem câu đầu tiên cần sửa, luyện lại từ đó hoặc đọc mẫu. Luyện lại tại đây không thay đổi điểm và bài đã nộp.

## Timeline sự kiện

[Mẫu Timeline đã duyệt trên Figma](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=131-3)

- Tạo hoạt động `ordering` với ít nhất hai sự kiện dạng chữ. Mỗi phần tử trong `payload.items` có `id` riêng và `text`. Khóa chấm là mảng mã sự kiện theo trình tự đúng. Khi sửa câu chữ, giữ nguyên mã để bài đã lưu vẫn khớp.
- Trong trang sách, `ReadingTimeline` tự nhận bài xếp sự kiện. Bài xếp hạng theo quan điểm, hội thoại, thư, tranh hoặc thang có nhãn đầu và cuối tiếp tục dùng giao diện riêng.
- Học sinh kéo thẻ, bấm nút lên xuống hoặc dùng phím mũi tên khi mốc đang được chọn. Nếu giữ nguyên thứ tự đề bài, bấm “Giữ thứ tự này” để ghi nhận câu trả lời. “Đọc liền mạch” chỉ thay đổi cách xem.
- Khi giáo viên cho xem đáp án, “Bài của em” giữ nguyên thứ tự đã nộp. Mỗi mốc sai ghi vị trí đích của chính sự kiện đó. “Thứ tự đúng” chỉ để đối chiếu, không đổi bài làm hoặc điểm. Với câu nối tiếp từ các bài trước, điểm ở đây chỉ tính thứ tự.

## Timeline tham khảo

[Mẫu máy tính](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=138-2) · [Mẫu điện thoại](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=138-799)

- Tạo mục đọc có tiêu đề `Timeline`, không thêm hoạt động. Trong nội dung, ghi ít nhất hai năm theo thứ tự tăng dần. Mỗi sự kiện bắt đầu bằng dấu •, ngày nếu có, tên tháng tiếng Anh đầy đủ rồi đến câu mô tả. Ví dụ `1929 • 12 June Anne is born. • October World economy crashes.`
- `referenceTimelineModel` đọc trực tiếp văn bản, giữ riêng các sự kiện trùng tháng và trả về bản đọc thông thường nếu không tách được các mốc. Với Anne Frank, mẫu còn có chú giải gia đình và lịch sử, minh họa Amsterdam và từ vựng theo câu.
- “Đánh dấu đã đọc” lưu tiến độ mục theo luồng đọc tham khảo. Học sinh có thể xem lại hoặc bấm “Tiếp tục” nếu mục kế tiếp đã mở. Không tạo câu hỏi, đáp án hay điểm cho Timeline tham khảo.

## Family Tree tham khảo

[Mẫu máy tính](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=141-171) · [Mẫu điện thoại](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=142-199)

- Trong sách *The Life and Diaries of Anne Frank*, mở mục **Anne Frank’s Family Tree**. Màn hình rộng hiển thị ba thế hệ. Khung hẹp chia thành gia đình Anne, bên nội và bên ngoại.
- Chọn một người để xem họ tên, vai trò và câu mô tả bằng tiếng Anh. **Xem bản dịch** trên thanh công cụ hiện tiếng Việt cho toàn sơ đồ. Trong cửa sổ chi tiết, nút này chỉ áp dụng cho nội dung đang xem. **Reading guide** giải thích các đường nối, ký hiệu “m.” và hai cách gọi bà của Anne.
- Văn bản trích xuất ở trang 63 đã mất đường nối. `familyTreeModel.ts` lưu riêng các quan hệ đã xác định cho bản sách này. Khi nội dung thay đổi ngoài khoảng trắng, dấu nháy hoặc tiêu đề đầu trang, cả hai màn hình trở về văn bản để giáo viên và học sinh thấy phần vừa sửa.
- Để dùng lại mẫu ba thế hệ cho một sách khác, khai báo dữ liệu `FamilyTree` và cách nhận diện bản sách trong `familyTreeFor`. Các hộ gia đình dùng chung đối tượng cho cùng một người. Trong `adults`, xếp hai vợ chồng kề nhau theo thứ tự `parents` và xếp anh chị em cùng nhánh liền nhau. Kiểm tra sơ đồ với bản gốc trước khi giao.

## Đồng bộ với Xem như Học sinh

Trang học sinh và bản xem trước của giáo viên đều mở `ReadingWorkspace` trong `StudentReadingTab.tsx`. Khi thêm dạng bài, chỉ cần cài đặt trong luồng đọc chung, gồm bố cục trang, bản đồ câu hỏi, tương tác và kết quả. Không tạo nhánh hiển thị riêng theo vai trò trong trang biên tập sách. Mục **Xem lời giải** của phiếu bài tập có luồng riêng.

- Bản xem trước lấy nội dung mục đã lưu, kể cả sách nháp và chương khóa. Bài đọc, mẫu viết, từ vựng, Before Reading và các cặp hoạt động dùng cùng dữ liệu, thứ tự và cách chọn giao diện như trang học sinh.
- **Hiện đáp án** là công cụ riêng của giáo viên. Khi ẩn lại, các lựa chọn trước đó vẫn còn. **Nộp thử** dùng bộ chấm tại máy và hiển thị kết quả theo cài đặt của sách. Câu tự luận vẫn ở trạng thái chờ chấm.
- Không truyền mã PIN, hồ sơ hay bài nộp của học sinh vào cửa sổ xem thử. Câu trả lời, kết quả và tiến độ thử chỉ nằm trong bộ nhớ cho tới khi đóng cửa sổ. Không thể lưu từ vào kho chung từ bản xem thử.
- `readingActivityForStudent` dùng chung quy tắc ẩn đáp án cho bản xem trước và tài khoản demo. Khi sử dụng trực tuyến, máy chủ kiểm soát dữ liệu mà học sinh được nhận.
- `pnpm run test:progress` kiểm tra hai vai trò trên máy chủ Vite demo cổng 4726, gồm mở bài, chuyển khung, ẩn và hiện đáp án, thử xem điểm, đóng và mở lại.

### Mục tham khảo

Đăng ký điều kiện nhận diện trong `resolveReadingReference` và giao diện trong `ReferenceReader`. Nút đánh dấu đã đọc chỉ lưu tiến độ cho học sinh. Các mục có bài tập đi qua luồng làm bài chung.

## Bài viết và hội thoại trong sách

Trong trình sửa hoạt động, chọn **Trả lời câu hỏi mở / Thảo luận**, chọn chế độ giáo viên chấm rồi chọn **Mẫu trả lời trong sách**. Dùng **Xem như Học sinh** để kiểm tra. Các mẫu dùng chung cho mọi sách, không phụ thuộc vào tiêu đề hay số thứ tự bài. Bỏ trống lựa chọn để dùng cách trả lời cũ.

| Mẫu | Cách soạn |
| --- | --- |
| Ghép câu bằng từ nối (`combine`) | Nhập danh sách như `because, although, so`. Mỗi câu hỏi gồm hai câu đơn ngăn bằng dấu chấm, ví dụ “Mia was tired. She kept playing.” Học sinh chọn từ nối, có thể đảo vế rồi tự sửa bản ghép. Khi đang sửa tự do, nút từ nối chèn tại con trỏ. |
| Viết hội thoại (`dialogue`) | Nhập ít nhất hai tên khác nhau, ví dụ `Kim, Pat`. Học sinh chọn người nói, thêm hoặc xóa lượt. Bản nháp giữ cả lượt trống. Bản văn bản để chấm chỉ ghi các lượt đã viết. Bài viết tự do cũ được giữ nguyên trong ô văn bản. |
| Ai nói? (`speaker`) | Mỗi câu hỏi là một lời trích. Có thể thêm tên nhân vật để học sinh mở gợi ý. Dùng tên phân biệt vai nếu có người trùng tên. |
| Viết thư, viết đoạn văn, nêu quan điểm (`letter`, `paragraph`, `opinion`) | Mỗi câu hỏi có một ô tự giãn và bộ đếm từ. Ô viết thư có dòng kẻ, ô nêu quan điểm gọn hơn. |

Trong JSON, đặt mã mẫu ở `payload.writing_template`. Nhập tên hoặc từ nối vào `payload.writing_options` dưới dạng chuỗi phân cách bằng dấu phẩy. Đây là thông tin công khai cho học sinh. Không đưa đáp án vào danh sách theo thứ tự đúng. Nhập bản dịch đề vào **Hướng dẫn tiếng Việt** (`payload.instruction_vi`). Trường này cũng dùng cho Đúng/Sai, trình tự sự kiện và dự án viết.

Mỗi câu trả lời vẫn lưu ở `responses` theo mã câu hỏi. Khi thêm mẫu cho bài đã giao, giữ nguyên loại hoạt động, mã câu hỏi và cách chấm. Với bài viết cần bài mẫu hoặc ghi chú nghiên cứu, tiếp tục dùng `writing_project`.

### Đối chiếu chương và bảng từ vựng

- Ghi phạm vi như “Chapters 2–4” trong tên bài hoặc “Check with Chapters 2 and 4” trong đề. Mẫu đầu mở lối tra cả ba chương, mẫu sau chỉ hiện hai chương được nêu. Tiêu đề mục tương ứng bắt đầu bằng “Chapter 2” hoặc “Chương 2”. Chỉ chương đã mở và có nội dung mới được tra. Đóng cửa sổ để tiếp tục làm câu hiện tại.
- Trong mục **Từ vựng**, nhập bảng Markdown hai cột như dưới đây. Cụm từ ở cột đầu được giữ nguyên khi tìm kiếm hoặc đưa vào Kho từ sách. Bản xem trước không lưu thẻ.

```markdown
| Word | Meaning |
| --- | --- |
| ice hockey | a sport played on ice |
| scholarship | money to help pay for studies |
```

## Bài tập liên chương

Trong **Truyện đọc & Kiểm tra chương**, thêm hoặc sửa một bài tập rồi chọn **Phạm vi bài tập**.

- **Theo mục hiện tại** giữ cách hiển thị cũ. Các sách chưa cấu hình vẫn tra nhanh bằng tên chương trong đề.
- **Một chương** và **Nhiều chương** dùng những chương giáo viên đánh dấu, kể cả các chương không liền nhau. **Toàn sách** dùng tất cả mục thuộc loại chương theo thứ tự trong sách.
- **Hiển thị sau** chọn chương cuối cùng trong nhóm hoặc một chương muộn hơn. Bài vẫn có duy nhất một mục nộp. Khi chuyển bài, chương nguồn và chương đích cần chưa có bản nháp hay bài nộp. Nên chọn vị trí trước khi giao sách.
- **Yêu cầu đọc hết các chương trước khi làm** dựa trên thao tác xác nhận đã đọc của học sinh. Nếu còn thiếu, học sinh thấy danh sách chương cần đọc. Chương bị khóa cần được giáo viên mở trước. Tùy chọn này hướng dẫn trình tự học trên giao diện, không kiểm chứng thời lượng đọc.
- **Cho phép đọc lại khi làm bài** mở khung văn bản có tìm kiếm và nút chọn chương. Trên điện thoại, chuyển giữa **Đọc truyện** và **Câu hỏi**. Việc tra chương giữ nguyên câu hỏi và bản nháp.
- Các hoạt động ở cùng một chương nộp chung. Học sinh phải hoàn thành tất cả điều kiện đọc đã bật trong nhóm. Nếu một hoạt động tắt đọc lại, cả nhóm ẩn khung văn bản khi làm bài.

Ví dụ, để đặt một bài sau chương 5 cho các chương 2 và 5, chọn hai chương đó và chọn chương 5 làm vị trí. Trong **Mục lục**, trạng thái đọc từng chương và số câu đã làm được hiển thị riêng. Dùng **Xem như Học sinh** để thử trước khi giao.

Khi nhập dữ liệu, đặt `section_id` của hoạt động bằng ID chương đặt bài. Dùng `payload.chapter_scope` như ví dụ dưới đây. Thay hai ID bằng ID thực trong cùng sách. Khi sao chép sang sách mới cần ánh xạ lại các ID. Chế độ `book` dùng danh sách trống và tự lấy các chương của sách.

```json
{
  "mode": "multiple",
  "chapter_ids": ["chapter-2-id", "chapter-5-id"],
  "allow_reread": true,
  "require_read": true
}
```

Mục chỉ đọc dùng xác nhận hoàn thành sẵn có. Với chương có bài tập, xác nhận đọc được lưu vào trường riêng `__fc_read_chapter` của bản nháp. Trường này không phải câu trả lời và không được tính điểm. Không tạo bản sao bài tập ở chương nguồn.
