# Hướng dẫn Tạo Nhân vật Audition 3D (VRoid + Mixamo) & Kiến trúc Thi đấu Nhiều người

Tài liệu này hướng dẫn cách nâng cấp ngoại hình nhân vật 3D cho trò chơi **Vocab Audition 3D** (`src/components/vocab/arcade/VocabAuditionGame.tsx`) bằng bộ công cụ **miễn phí 100%, sạch bản quyền**, đồng thời ghi nhận kiến trúc mở rộng sang thi đấu trực tiếp nhiều người ở giai đoạn tiếp theo.

---

## 1. Quy trình tạo Nhân vật & Điệu nhảy chuẩn Audition (0 đồng)

### Bước 1: Tạo nhân vật Anime / Stylised 3D bằng **VRoid Studio**
1. Tải **VRoid Studio** (miễn phí trên Windows/macOS/Steam).
2. Chọn khung nhân vật phong cách chibi/anime mắt to, chỉnh kiểu tóc, trang phục streetwear/đồng phục, giày sneaker.
3. Bấm **Export → Export as VRM** (`.vrm`, thực chất dựa trên chuẩn glTF 2.0).

### Bước 2: Chuyển sang **Blender** & Gắn điệu nhảy **Adobe Mixamo**
1. Cài **Blender** (miễn phí) + add-on *VRM Add-on for Blender* (hoặc chuyển đổi VRM → FBX bằng plugin miễn phí).
2. Xuất nhân vật ở tư thế chữ T (*T-Pose*) ra file `.fbx` rồi tải lên **[Adobe Mixamo](https://www.mixamo.com)** (miễn phí, cho phép dùng thương mại).
3. Trong Mixamo, tìm kiếm từ khóa nhảy: `Hip Hop Dancing`, `Wave Hip Hop`, `Salsa`, `Breakdance`, `House Dancing`, `Victory`, `Stumble`. Chọn **With Skin** (cho nhân vật đầu tiên) hoặc **Without Skin** (để lấy thêm clip animation gọn nhẹ).
4. Đưa các file `.fbx` về Blender, gộp các Action (*Idle, Groove, Perfect, Fever, Miss*) vào cùng 1 nhân vật trong **NLA Editor**.

### Bước 3: Xuất `.glb` nén nhẹ & Nạp ngay vào **Vocab Audition 3D**
1. Trong Blender: **File → Export → glTF 2.0 (.glb)**.
   - Tích chọn **Compression (Draco)** để giảm dung lượng file từ ~12 MB xuống còn **1.5 – 2.5 MB**.
   - Ảnh texture nên resize tối đa `1024×1024` (WebP/PNG).
2. Vào **Cổng Học sinh → Trò chơi Từ vựng → Audition 3D (Vocab Beat)**, bấm nút **"Nạp .glb (VRoid/Mixamo)"** để xem trực tiếp nhân vật và điệu nhảy chạy trên sân khấu Three.js 3D ở trình duyệt!
3. Khi đã chốt 4–6 nhân vật cố định cho trường/lớp, chỉ cần lưu các file `.glb` vào `public/models/audition/` hoặc **Supabase Storage** CDN để tải tự động cho mọi học viên.

---

## 2. Cấu hình Đồ họa Hybrid (Tránh giật lag trên điện thoại)

`Audition3DStage.tsx` hỗ trợ 3 mức đồ họa ngay trên HUD trong lúc đang chơi:

| Mức đồ họa | Hiệu ứng bật | Thiết bị phù hợp |
| :--- | :--- | :--- |
| **`3D Cao`** | WebGL2 Antialias, ShadowMap, đèn Spotlight nón 3D, Equalizer 16 cột, 140 hạt ánh sáng | Laptop, PC, iPhone/iPad đời mới |
| **`3D Vừa`** | Tắt ShadowMap & giảm độ phân giải pixel (`<= 1.25x`), giảm số hạt | Laptop văn phòng, tablet tầm trung |
| **`2D Nhẹ`** | Tắt WebGL hoàn toàn, dùng sân khấu Neon CSS/SVG 60 FPS | Điện thoại Android cấu hình yếu / tiết kiệm pin |

> **Lưu ý kiến trúc Bundle:** `three` được tách thành chunk lazy riêng (`three-stage` trong `vite.config.ts`). Cổng Giáo viên, Trang Đăng nhập và Phòng thi CBT **không tải bất kỳ byte Three.js nào** khi chưa mở game Audition 3D.

---

## 3. Kiến trúc Mở rộng Đấu trường Nhiều người (Giai đoạn 2 & 3)

Nền tảng hiện đã có **Supabase Realtime (Broadcast + Presence)** và xác thực **`x-student-token`**:

1. **Phòng tiêu chuẩn Audition (2–8 người/phòng):**
   - Tạo 2 bảng SQL (`vocab_battle_rooms` với cột `room_code`, `track_id`, `max_players default 6 check (max_players between 2 and 30)`, `channel_secret`, `status` và `vocab_battle_participants`).
   - RPC `join_vocab_battle_room` dùng `SELECT ... FOR UPDATE` kiểm tra sĩ số không vượt `max_players`.
   - Khi đấu, mỗi máy chỉ gửi 1 gói **Broadcast** nhẹ mỗi **2–4 giây** (khi kết thúc mỗi lượt gõ + `Space`: `{ studentId, score, combo, grade, danceState }`) — không gửi 60 FPS → chỉ ~10–15 msg/s trên toàn phòng, chạy mượt ngay trên gói **Supabase Free**.
2. **Phòng Lớp học giới hạn (15–30 người/phòng):**
   - Áp dụng mô hình **Host-Aggregated Tick**: học viên gửi kết quả lượt về kênh tổng hợp của Giáo viên (Host), Host gom bảng xếp hạng & phát ra cả lớp **1 lần/giây** để tránh bùng nổ `N × N` tin nhắn Broadcast.
   - Cuối trận, RPC server chốt điểm & lưu lịch sử vào `vocab_game_sessions` (`game_type = 'audition'`).
