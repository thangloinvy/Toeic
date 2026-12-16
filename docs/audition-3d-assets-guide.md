# Hướng dẫn Nhân vật Anime VRM 3D & Kiến trúc Thi đấu Nhiều người

Tài liệu này hướng dẫn về bộ 3 nhân vật Anime 3D tích hợp sẵn (`Vita`, `Shibu`, `Victoria`) và cách tự nạp thêm nhân vật mới cho trò chơi **Vocab Audition 3D** (`src/components/vocab/arcade/VocabAuditionGame.tsx`) dùng **`@pixiv/three-vrm`** (miễn phí 100%, hỗ trợ đầy đủ cel-shading MToon, rung tóc/váy SpringBone và biểu cảm khuôn mặt), đồng thời ghi nhận kiến trúc thi đấu trực tiếp nhiều người.

---

## 1. Bộ 3 Idol Anime 3D CC0 Tích hợp sẵn

Thư mục `public/models/audition/` đã được tích hợp sẵn 3 nhân vật VRoid chính thức thuộc giấy phép **CC0 1.0 Public Domain** (đã tối ưu kích thước texture 512px qua `scripts/optimize-vrm.mjs`, giữ nguyên xương VRM, SpringBone & BlendShapes):
- `vita.vrm` — **Vita** (Pastel Street Idol)
- `shibu.vrm` — **Shibu** (Cool Street Dancer)
- `victoria.vrm` — **Victoria** (Neon Pop Star)

## 2. Tự tạo thêm Nhân vật phong cách Audition (0 đồng)

### Bước 1: Tạo nhân vật Anime 3D bằng **VRoid Studio**
1. Tải **VRoid Studio** (miễn phí trên Windows/macOS/Steam).
2. Tùy biến khuôn mặt mắt to, kiểu tóc, trang phục streetwear/váy/giày sneaker đúng phong cách Audition.
3. Bấm **Export → Export as VRM** (khuyên dùng VRM 0.x hoặc VRM 1.0, resize texture `512px` để tải nhanh trên mạng).
4. Vào ngay sảnh game **Audition 3D**, bấm **"Nạp .vrm / .glb riêng"** → nhân vật vừa xuất sẽ tự động thực hiện toàn bộ vũ đạo 18 khớp xương, tự nháy mắt, cười khi `PERFECT` và bung rung tóc theo nhịp nhạc!

> *(Tùy chọn nâng cao)* Nếu muốn gắn điệu nhảy MoCap từ **[Adobe Mixamo](https://www.mixamo.com)**: chuyển `.vrm` sang `.fbx` qua Blender → tải lên Mixamo → ghép các clip nhảy trong Blender NLA Editor → xuất `.glb` nén Draco.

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
