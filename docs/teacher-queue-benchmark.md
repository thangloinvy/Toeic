# Đo hiệu năng hộp thư chấm bài và chuông thông báo

Bản chuẩn: mã ứng dụng tại `5526766`. Đo trên máy Mac Intel Core i5-8259U, Node v26.14.0, PostgreSQL 17.5 trong bộ nhớ (PGlite 0.3.15). Không dùng dữ liệu thật, URL Supabase, Docker, tài khoản production hay API mạng khi chạy phép đo.

## Chạy lại

Từ thư mục gốc repo, cài phụ thuộc riêng trong thư mục tạm (không sửa `package.json` hay lockfile):

```bash
bench_deps="$(mktemp -d)"
npm install --prefix "$bench_deps" --no-save @electric-sql/pglite@0.3.15
BENCHMARK_PGLITE_ROOT="$bench_deps/node_modules/@electric-sql/pglite" \
  node scripts/benchmark-teacher-queue.mjs
```

Mặc định chạy 25, 150 và 500 học viên, 20 mẫu mỗi luồng. Có thể truyền quy mô khác (15–1.000) và `BENCHMARK_SAMPLES` (3–100). Mỗi quy mô chạy trên DB riêng, nạp migration từ đầu, tạo dữ liệu rồi chạy `ANALYZE`. Vai trò `authenticated` và RLS thực được dùng; hàm `auth.uid()` nhận ID giáo viên giả lập. Không khởi động PostgREST.

## Phép đo

- **Chuông (RPC):** gọi `public.teacher_grading_queue` với bộ lọc mặc định, giống màn hình giáo viên ngoài hộp thư. Khi mở chuông, giao diện dùng các nhóm đang có; không có RPC riêng. Dữ liệu gồm số lượng toàn cục, nhóm theo học viên, thông tin bài chờ chấm và câu hỏi phản hồi chưa đọc.
- **Hộp thư:** cùng RPC, lọc lớp đầu tiên và kỹ năng Đọc mở rộng, mở trang 2 của danh sách chờ chấm. Kiểm tra trang 1 và 2 không trùng và không mất bài. Mỗi trang tối đa 15 mục.
- **Báo lỗi trong chuông:** đo riêng truy vấn SQL tương đương trang đầu của yêu cầu PostgREST cho báo lỗi mở, bao gồm đếm chính xác. Mỗi quy mô chỉ cần một trang (<500 báo lỗi), nên không ngoại suy cho trường hợp nhiều trang.
- **Gom nhóm cho chuông:** đo vòng lặp mô phỏng tạo map theo ID và đối chiếu danh sách ID của từng nhóm trong Node; không phải phép đo `decodeTeacherQueue` đầy đủ hoặc thời gian dựng giao diện.
- Mỗi học viên theo dõi có 16 mục thuộc 8 phân hệ, trong đó 8 mục chờ chấm. Dữ liệu nền có giáo viên thứ hai và học viên thử; kiểm tra không lẫn nhóm hay bài chờ chấm giữa hai giáo viên, học viên thử không vào tổng, tổng theo người đúng, các mục trang và nút “chấm tiếp” khớp với dữ liệu trả về.
- Bỏ 3 lượt làm nóng, thực hiện tuần tự 20 lượt mỗi phép đo. Median là trung vị; p95 dùng hạng gần nhất. Độ trễ gồm thực thi SQL và chuyển chuỗi JSON từ PostgreSQL/WASM sang Node; không gồm thời gian mạng, TLS, PostgREST, trình duyệt, lượt tải đồng thời hoặc tải lạnh. Số byte là JSON UTF-8 và gzip mức 6, không phải số byte đo trên mạng.

## Kết quả

Kích thước theo kB thập phân, cột đầu là JSON thô và cột sau là gzip.

| Học viên / lớp / mục chờ | Luồng | Median / p95 (ms) | JSON / gzip (kB) |
|---|---|---:|---:|
| 25 / 1 / 200 | Chuông (RPC dùng chung) | 44,60 / 84,59 | 168,7 / 16,9 |
| 25 / 1 / 200 | Hộp thư, Đọc mở rộng, trang 2 | 49,67 / 59,88 | 180,3 / 17,4 |
| 25 / 1 / 200 | Báo lỗi mở | 2,07 / 2,60 | 1,0 / 0,4 |
| 150 / 6 / 1.200 | Chuông (RPC dùng chung) | 210,82 / 319,99 | 980,4 / 121,9 |
| 150 / 6 / 1.200 | Hộp thư, Đọc mở rộng, trang 2 | 173,45 / 191,88 | 958,9 / 118,9 |
| 150 / 6 / 1.200 | Báo lỗi mở | 1,78 / 2,08 | 7,2 / 1,0 |
| 500 / 20 / 4.000 | Chuông (RPC dùng chung) | 758,60 / 875,31 | 3.257,4 / 408,1 |
| 500 / 20 / 4.000 | Hộp thư, Đọc mở rộng, trang 2 | 570,93 / 943,23 | 3.142,8 / 396,2 |
| 500 / 20 / 4.000 | Báo lỗi mở | 2,93 / 4,58 | 24,1 / 2,8 |

Phần dữ liệu chuông sử dụng về mặt logic (tổng, nhóm, các mục tương ứng và phản hồi chưa đọc) chiếm khoảng 149,1 / 882,9 / 2.941,5 kB JSON. Đây là phép tách để phân tích kích thước, không phải phản hồi riêng qua mạng. Vòng lặp gom nhóm có median lần lượt 0,03 / 0,34 / 0,73 ms và p95 0,09 / 0,57 / 1,83 ms.

## Kết luận

Lọc hộp thư còn một lớp, một kỹ năng và tối đa 15 dòng không giới hạn được kích thước phản hồi: RPC trả thêm thông tin toàn bộ bài chờ chấm để nuôi chuông. Tại 500 học viên, cả hai luồng trả hơn 3 MB JSON thô (khoảng 400 kB gzip). Truy vấn báo lỗi riêng và vòng gom nhóm mô phỏng nhỏ hơn nhiều so với truy vấn chính trong phép đo; p95 của trường hợp lớn biến động giữa hai lượt chạy trên cùng máy. Ví dụ, p95 của RPC chuông là 875 ms ở lượt trong bảng và 4.149 ms ở lượt trước đó. Kích thước phản hồi gần như không đổi.

Đây là đường cơ sở cục bộ để so sánh các phiên bản, không phải SLA production. Không thay đổi RPC hay triển khai dữ liệu dựa trên phép đo này. Nếu cần tối ưu tiếp, ưu tiên thử API tóm tắt riêng cho chuông (chỉ đếm/nhóm và tải chi tiết khi mở nhóm), đồng thời cho hộp thư chỉ nhận trang đã lọc và ứng viên “chấm tiếp”. Đo lại với cùng kịch bản và thử trên staging trước khi chọn phương án, vì cả hai màn hình hiện phụ thuộc vào tính nhất quán của các số tổng và danh sách.

## Sau migration 087

Các bảng phía trên là số đo lịch sử. Ứng dụng mới gửi `compact: true` để nhận tổng số, nhóm học sinh, thẻ của trang hiện tại và ứng viên chấm tiếp. Khi giáo viên mở một nhóm, `bellStudentId` yêu cầu thêm đúng các bài chờ của học sinh đó. Ứng dụng cũ vẫn có thể tải toàn bộ bằng cách bỏ qua hai trường này.

`scripts/benchmark-teacher-queue.mjs` hiện đo hai truy vấn rút gọn. Kịch bản so sánh thứ tự trang, ứng viên chấm tiếp, tổng số của từng em và nội dung một nhóm với phản hồi đầy đủ. Hai trường `legacyBellFields` và `legacyBellDecode` là phép tính đối chiếu trên phản hồi cũ.

Trên cùng bộ dữ liệu 500 học sinh và 8.000 bản ghi, trung vị 5 lượt cục bộ sau khởi động như sau.

| Truy vấn | JSON trước | JSON sau | Trung vị sau |
|---|---:|---:|---:|
| Chuông khi chưa mở nhóm | 3.048.238 byte | 300.738 byte | 1.078,38 ms |
| Đọc mở rộng, trang 2 | 2.932.379 byte | 184.603 byte | 687,44 ms |

Giảm kích thước dữ liệu trả về lần lượt 90,1% và 93,7%. SQL vẫn cần tổng hợp trạng thái toàn cục. Số đo chạy cùng tác vụ khác nên chưa dùng để dự báo độ trễ ngoài thực tế.

Đo riêng bộ tra cứu của ma trận bằng `node scripts/benchmark-class-progress.mjs`. Chương trình so sánh với cách quét và sắp xếp cũ, kiểm tra cùng ID, nhãn và trạng thái cho từng ô, tính cả thời gian dựng chỉ mục. React, mạng và cơ sở dữ liệu nằm ngoài phép đo này.

Trung vị của 9 lượt chạy cục bộ trên dữ liệu đề thi giả lập, với kết quả trùng khớp ở mọi ô.

| Học sinh × đề | Bản ghi | Quét từng ô | Dùng chỉ mục | Tăng tốc |
|---|---:|---:|---:|---:|
| 25 × 20 | 796 | 10,832 ms | 0,355 ms | 30,5 lần |
| 50 × 100 | 7.996 | 748,821 ms | 3,064 ms | 244,4 lần |
| 100 × 100 | 15.999 | 3.194,730 ms | 7,888 ms | 405 lần |

Hệ số tăng tốc phụ thuộc kích thước lớp và số lượt nộp. Cần đo thời gian từ thao tác mở bảng đến khi hiển thị trên môi trường triển khai để đánh giá trải nghiệm thực tế.
