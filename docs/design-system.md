# Fluency Coach — Design System v4.4 & Page Blueprints (`BP01–BP12`)

> **BP01 · Hôm nay của học sinh** dùng [Phương án 2 (Explore) · 03 Illustration Library · 1:371](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=1-371). Khi có khác biệt giữa các bản, ưu tiên mẫu này. Khung ba cột và `Media/ExploreEllisPopUp` (`2:2`) là tài liệu cũ. Xem [quy tắc hiển thị và kiểm tra](#bp01-explore).

*Các màn hình khác dùng Figma `13 · Page Blueprints` (`55:2`) và `12 · Student Web v4.1` (`21:40`).*
*Ba trạng thái trải nghiệm xuyên suốt: **Explore** (khám phá) · **Focus** (học tập) · **Reflect** (chữa bài).*

---

## 1. Hệ màu ngữ nghĩa (`src/styles/tokens.css`)

### Quy tắc dùng chung

- `src/styles/tokens.css` là nơi duy nhất khai báo màu Explore và Study, phông chữ, khoảng cách, bo góc và vùng bấm. StoryScene v4.6 dùng chung nền tảng này với Page Blueprints v4.4.
- Khai báo vai trò theo ngữ cảnh bằng `--fc-ui-*` trong phạm vi thành phần. Ví dụ, menu trên nền tối có thể đổi `--fc-ui-text` sang `var(--fc-explore-text)`. Không ghi đè biến nền tảng hoặc thay giao diện thanh bên từ CSS của một trang.
- `src/index.css` ánh xạ các biến vào Tailwind. Dùng `bg-fc-primary text-fc-on-primary` cho nút chính Study, `bg-fc-selected text-fc-pressed` cho lựa chọn và `text-fc-muted` cho nhãn phụ.
- Ưu tiên các thành phần trong `src/components/ui` và `src/components/ui/patterns`. Kiểu chung nằm ở `surfaces.css`, `patterns.css` và `exercise.css` trong `src/styles`.
- Giữ màu riêng của tranh, bìa, sân khấu trò chơi và các nhóm dữ liệu cần phân biệt như cặp từ. Chỉ dùng các màu này trong nội dung tương ứng.

### Explore (Trang chủ, Tủ sách, Phân tích, Sảnh trò chơi)
| Token CSS | Giá trị | Vai trò |
|---|---|---|
| `--fc-explore-canvas` | `#071D26` | Nền toàn trang Midnight Navy |
| `--fc-explore-surface` | `#102E3A` | Menu tài khoản, bảng việc cần chú ý, trạng thái rỗng kệ sách |
| `--fc-explore-divider` | `#2B4854` | Đường phân cách mảnh `1px` |
| `--fc-explore-text` | `#FFF8E9` | Tựa sách và chữ chính |
| `--fc-explore-muted` | `#B9CDD2` | Tác giả, tiến độ, nhãn phụ |
| `--fc-explore-gold` | `#FFDA79` | CTA chính, bước hiện tại, gạch chân tab, switch bật |
| `--fc-explore-ribbon` | `#B52745` | Dải ruy băng đánh dấu trang |
| `--fc-explore-done` | `#89DDB7` | Mốc hoàn thành kèm icon |

### Focus & Reflect (Đọc, Nghe, Nói, Viết, Phòng thi, Chữa bài, Quản lý)
| Token CSS | Giá trị | Vai trò |
|---|---|---|
| `--fc-study-paper` | `#FAF9F6` | Cột bài đọc |
| `--fc-study-workspace` | `#F5F6FA` | Cột câu hỏi / khu thao tác |
| `--fc-study-rail` | `#172B3A` | Sidebar rail `64px` (`.reading-siderail`, `.exam-siderail`) |
| `--fc-study-primary` | `#4F52C8` | CTA chính, số câu đang chọn, viền focus sáng |
| `--fc-study-selected` | `#EEEDFF` | Nền đáp án đang chọn (dùng vòng radio, **không** dùng dấu ✓ trước khi chấm) |
| `--fc-study-success` / ink / bg | `#168260` / `#116246` / `#E8F7F0` | Đáp án đúng & bằng chứng đọc/nghe |
| `--fc-study-error` / bg | `#AF3047` / `#FFF1F3` | Cần sửa / lỗi |
| `--fc-study-pending` / bg | `#85520A` / `#FFF5D8` | Chờ chấm / cảnh báo (kèm biểu tượng đồng hồ) |

### Typography & Chuyển động
- **Hiển thị & đọc dài:** `Lora` (bài đọc `20–21px`, line-height `1.65–1.7`, `55–75` ký tự/dòng).
- **UI & điều hướng:** `Be Vietnam Pro` (`14–16px`, số tiến độ dùng `tabular-nums`).
- **Motion (`src/styles/motion-v4.css`):** Tôn trọng `html.fc-reduce-motion` → `Instant` (`0ms`); chỉ phần tử nhỏ vừa thao tác mới nảy nhẹ (`press` 70ms, `tint` 120ms, `release` 180ms, `select` 200ms).
- **Resume CTA Ripple (BP01 / Hôm nay):** chỉ dùng với nút chính `Tiếp tục làm bài` khi có bản nháp đang làm; sau khi chuyển động mở sách (nếu có) kết thúc và nút vào vùng nhìn ≥95%, lan vòng sáng 8px từ độ đậm 35% về 0, 1.5s × 2 (không lặp vô hạn), easing `--fc-ease-out`. Màu `--fc-explore-gold` trên Explore tối, `--fc-study-primary` trên nền sáng. Chữ, icon, khung và hành vi nhấn giữ nguyên. Không áp dụng nút phụ/nút bắt đầu; dừng khi rời vùng nhìn, tab ẩn, focus/nhấn hoặc bật giảm chuyển động (OS hoặc `html.fc-reduce-motion`). Dùng `fc-cta-ripple` riêng, không ghi đè `animate-pulse` của Tailwind. Đây là ngoại lệ hữu hạn để điều hướng, không phải hiệu ứng mặc định của mọi nút.

---

## 2. Sáu khung gốc & 12 Page Blueprints (`BP01–BP12`)

| Khung gốc | Blueprint | Tên & mục đích | Mã nguồn chính |
|---|---|---|---|
| **Explore** | **BP01** | Hôm nay / [Phương án 2 (Explore)](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=1-371) | `src/components/student/StudentHub.tsx`, `DailyGuidedSessionHeroCard.tsx`, `StoryScene.tsx` |
| **Explore** | **BP02** | Tủ sách / Library (bìa gốc `2:3`, ruy băng đỏ, không cắt cạnh) | `src/components/reading/StudentReadingTab.tsx`, `ReadingBookCover.tsx`, `BeforeReadingWorkspace.tsx` |
| **StudySplit** | **BP03** | Đọc mở rộng — mẫu chuẩn (`54/46`, rail `64`, header `56`, kéo chia cột, ẩn hình, fullscreen, ảnh `≤156px` ở `≤720px`) | `ReadingQuestionNavigator.tsx`, `readingQuestionNavModel.ts`, `ReadingStoryContents.tsx`, `ReadingActivityRenderer.tsx`, `UnifiedMatchingBoard.tsx` |
| **StudySingle** | **BP04** | Bài tập một cột (`max-width: 780px` / `48.75rem`) | `ReadingActivityRenderer.tsx`, `ExerciseChoice.tsx`, `src/styles/exercise.css` |
| **StudySplit** | **BP05** | Phòng viết / Writing (đề trái thu gọn, vùng viết giữa, lề phải checklist/ghi chú, Focus mode) | `src/components/writing/StudentWritingRoom.tsx`, `WritingRewriteAndDiffView.tsx` |
| **StudySingle** | **BP06** | Phòng nói / Speaking Studio (1 bước / 1 CTA, sóng âm Web Audio) | `src/components/speaking/StudentSpeakingPortal.tsx`, `SpeakingLiveRecorder.tsx`, `SpeakingPractice.tsx` |
| **Review** | **BP07** | Chữa bài / Review (kế thừa hình học `StudySplit`, bằng chứng xanh ngọc, thu gọn nhận xét GV, timeline Listening) | `ReadingJudgmentReview.tsx`, `PassageSplitReviewBlock.tsx`, `AudioPlayer.tsx`, `listeningReviewTimeline.ts` |
| **Immersive** | **BP08** | Phòng thi / Assessment (bọc BP03/BP04, đồng hồ, `ExamSubmitDialog`, khóa/tự nộp/hàng đợi offline khi hết giờ) | `StudentExamPortal.tsx`, `ExamSubmitDialog.tsx`, `src/utils/examTimeoutPolicy.ts` |
| **Explore** | **BP09** | Tiến độ / Analytics (tách WPM, tỷ lệ hiểu, mức hoàn thành + dải 3 câu hỏi tổng hợp) | `StudentProgressPeriods.tsx`, `StudentHub.tsx` (`student-insights-three-questions`) |
| **Immersive** | **BP10** | Trò chơi học tập / Vocab Audition (HUD gọn, Fullscreen/Exit, báo cáo sau bài hát) | `VocabAuditionGame.tsx`, `AuditionPostDanceReport.tsx` |
| **Manage** | **BP11** | Không gian giáo viên / Teacher Workspace (xem trước qua `is_test_student = true`, không dùng `?mode=preview`) | `AssignmentsTab.tsx`, `AssignmentPreviewPane.tsx`, `AssignmentBuilderModal.tsx` |
| **Manage** | **BP12** | Cá nhân & Cài đặt / Settings (không gian cài đặt 3 nhóm **Hiển thị / Trợ năng / Mục tiêu**, mẫu xem trực tiếp, quy trình **Lưu thay đổi** thống nhất, xác nhận khi đặt lại mặc định, khu vực **Tài khoản** tách riêng đăng xuất, banner lỗi lưu + **Thử lưu lại** giữ nguyên lựa chọn) | `StudentSettingsModal.tsx`, `StudentFontScaleControl.tsx`, `src/utils/studentDisplayPrefs.ts` |

---

## 3. Quy tắc Responsive & Accessibility

| Mốc màn hình | Quy tắc chính |
|---|---|
| `1440×900` | Header Explore `64px`, tranh `1200 × 606px`; Study rail `64`, header `56`, map `52`. |
| `1366×768` | Chuẩn thiết kế chính cho laptop; `StudySplit` mặc định `54/46`. |
| `1280×720` | Header Explore `56px`, tranh `1020 × 515px`; ảnh minh họa BP03 `≤156px`. |
| `1024×768` | Kiểm tra min-width hai cột, thu gọn công cụ phụ khi hẹp. |
| `768×1024` | Tablet dọc, mỗi nửa cuộn độc lập hoặc sheet gọn. |
| `390×844` / `360px` | 1 cột, tab `Đọc bài / Câu hỏi`, mục lục & công cụ mở dạng bottom sheet, vùng chạm `≥44×44px`, không tràn ngang. |

- Tương phản chữ thường tối thiểu `4.5:1`; focus bàn phím `2px` cách `3px` (indigo trên nền sáng, vàng trên nền tối).
- Mọi trạng thái đúng / sai / chờ chấm / đã lưu luôn kèm chữ hoặc biểu tượng, không chỉ dựa vào màu.

---

### Điều hướng học sinh và bộ lọc Hôm nay

| Tham khảo Open UI | Quan sát trong bản ghi | Áp dụng trong Fluency Coach |
|---|---|---|
| [Family · 1975833472](https://github.com/21ar/open-ui/blob/main/guides/references/1975833472/DESIGN.md) | Khoảng 0,5–0,8 giây, người dùng chạm biểu tượng bên phải. Hàng biểu tượng giữ nguyên vị trí khi nội dung đổi và biểu tượng mới hiện đậm. | `FcNotchedTabBar` dịch nền chọn đến giữa biểu tượng. Trên máy tính, `FcSlidingPillTabs` căn gạch dưới theo chiều rộng của mục mới. Cả hai dùng `--fc-motion-switch` (220 ms) và `--fc-ease-reveal`. |
| [YouTube · 1219920130](https://github.com/21ar/open-ui/blob/main/guides/references/1219920130/DESIGN.md) | Khoảng 6,8–7,2 giây, khi vuốt từ Podcasts sang Live, nội dung trượt ngang, gạch dưới đi theo và thanh mục vẫn ở cùng độ cao. | Trong `TodayTaskSwitcher`, chạm bộ lọc để đổi ngay hoặc vuốt ngang trên danh sách. Khi thả tay, vuốt đủ ¼ bề rộng hoặc vuốt nhanh sẽ chuyển một mục. Vuốt ngắn rồi thả hoặc hủy sẽ trở về mục cũ. Danh sách và gạch dưới dừng sau `--fc-motion-select` (200 ms). |

Chỉ lưu bộ lọc sau khi chọn xong. Dùng ←, →, Home hoặc End trên hàng nút để chuyển mục. Khi hệ điều hành hoặc cài đặt học sinh bật giảm chuyển động, nội dung đổi ngay khi xác nhận, không trượt ngang.

### Lộ trình và chuông nhận xét của học sinh

| Mẫu Open UI | Quan sát trong bản ghi | Áp dụng trong Fluency Coach |
|---|---|---|
| [Airlearn · Tiến độ bài học](https://github.com/21ar/open-ui/blob/main/guides/references/1214963423/DESIGN.md) | Thanh tiến độ dài ra trong khi vị trí số bài và nút học giữ nguyên. | Nút Bài tập trong lộ trình hiển thị số bài đã nộp hoặc hoàn thành trên tổng số bài theo bộ lọc chương trình. Chạm vào nút để chuyển tiêu điểm tới danh sách. Chỉ hiện thanh khi đã tải đủ dữ liệu và có bài. |
| [Bump · Chuông](https://github.com/21ar/open-ui/blob/main/guides/references/1056637342/DESIGN.md) | Chuông đung đưa quanh điểm treo, phần chữ bên dưới đứng yên. | Khi có nhận xét mới, chuông lắc một lần trong 660 ms. Huy hiệu đỏ giữ nguyên vị trí. Khi giảm chuyển động, chỉ đổi biểu tượng, màu và số đếm. |
| [Slack · Số chưa đọc](https://github.com/21ar/open-ui/blob/main/guides/references/1439201877/DESIGN.md) | Nội dung nút đổi ngay tại chỗ trên danh sách tin nhắn. | Nút giữ nguyên kích thước khi số chưa xem thay đổi. Dưới 72 rem, chỉ hiện chuông và số. Huy hiệu hiển thị tối đa 99+, tên trợ năng đọc số đầy đủ. Nhận xét chưa xem đứng đầu mục Tất cả. |

### Tìm bài, đọc nhận xét và chia sẻ liên kết

| Mẫu Open UI | Cách áp dụng |
|---|---|
| [Globetrotter · Tìm kiếm](https://github.com/21ar/open-ui/blob/main/guides/references/1130451690/DESIGN.md) và [Family · Sắp xếp](https://github.com/21ar/open-ui/blob/main/guides/references/1336465393/DESIGN.md) | Nút Tìm bài mở ô nhập ngay dưới tiêu đề. Có thể xếp theo hạn nộp hoặc tên trong từng nhóm. Bài thiếu hạn xếp sau cùng khi chọn Hạn sớm nhất. Thanh tiến độ giữ số liệu gốc. |
| [JioHotstar · Lọc theo mục](https://github.com/21ar/open-ui/blob/main/guides/references/1060482617/DESIGN.md) và [Slack · Chưa đọc](https://github.com/21ar/open-ui/blob/main/guides/references/1281036628/DESIGN.md) | Trong chuông nhận xét, nền chọn trượt giữa ba nút cố định. Các số đếm theo nội dung tìm và có thể chồng lấp. Chỉ mở chi tiết mới ghi nhận đã xem. |
| [Telegram · Sao chép](https://github.com/21ar/open-ui/blob/main/guides/references/1412971450/DESIGN.md) và [Family · Hộp thoại](https://github.com/21ar/open-ui/blob/main/guides/references/1151880988/DESIGN.md) | Giữ thao tác một chạm và phản hồi tại nút. Nếu trình duyệt chặn sao chép, hộp thoại cho giáo viên chọn toàn bộ liên kết hoặc lời mời gốc, kèm cảnh báo nếu bài còn ở bản nháp. |

Tìm bài, sách và nhận xét đều hỗ trợ tiếng Việt không dấu. Từ khóa dùng trong phiên xem hiện tại, không lưu vào hồ sơ. Khi đang gõ, Esc xóa từ khóa trước rồi mới đóng ô tìm bài hoặc bảng nhận xét. Tắt hiệu ứng khi học sinh chọn giảm chuyển động.

<a id="bp01-explore"></a>

### Hôm nay · BP01 · Phương án 2 (Explore)

Trang Hôm nay dùng [Phương án 2 (Explore), 03 · Illustration Library](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=1-371). Vùng tranh mặc định rộng khoảng 80–83% màn hình máy tính. Chỉ hiển thị vùng 1280 × 646 px từ tọa độ (236, 100) trong ảnh gốc 1536 × 1024 px. Lộ trình nằm trên nền bên trái. Tiêu đề, tiến độ và nút học căn giữa dưới tranh, dùng dữ liệu của học sinh. Mục Cần chú ý nằm bên dưới. Trên màn hình dưới 1024 px, tranh rộng hết màn hình và lộ trình chuyển thành hàng nút dưới nút chính.

Ảnh gốc `src/components/student/art/explore-harbor.jpg` chứa cả chữ và điều khiển mẫu. Dùng `explore-window.svg` để chỉ hiện tranh. Khi thay đổi bố cục, kiểm tra `frames.BP01` trong `tests/design-system/figma-baseline.json` và chạy `pnpm run test:figma` trên bản xem thử. Ở 1440 × 900, vùng tranh rộng 1200 px. Ở 1280 × 720, vùng tranh rộng 1020 px để nút học hiện trọn.

#### Một khung Explore cho mọi sách

[Hướng dẫn BP01 trên Figma](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=61-459) áp dụng cho ảnh mặc định, ảnh tĩnh, nhiều lớp, hybrid và sách 3D. Chiều rộng trong `artworkPx` là **khung nhìn**. Diện tích tranh thực phụ thuộc tỷ lệ gốc và chiều cao còn lại sau khi đặt tên sách, tiến độ và nút học.

- Lấy tranh, tên và tiến độ từ nhiệm vụ mà nút chính mở. Khi tải lại hoặc khi ưu tiên bài thi, dùng nền Explore chung. Tránh lấy sách đầu tủ làm hình cho bài khác.
- Ảnh do giáo viên tải lên dùng chung vùng bao của các lớp sau khi bỏ lề trong suốt. Với ảnh ngoài không cho đọc điểm ảnh, giữ trọn ảnh theo tỷ lệ gốc. Các bộ tranh phát hành có thông số riêng trong `exploreFraming.ts` theo phiên bản tệp.
- Với Robin Hood, giữ trọn tán cây, mặt trăng, mép sách và ruy băng. Với bộ Ellis Island dọc, đưa trời và sóng ra hai mép, ẩn phần tiêu đề in sẵn. Chỉ dùng mặt nạ `explore-window.svg` cho ảnh gốc của mẫu.
- Kiểm tra nút học trong màn hình đầu, kể cả laptop 1280 × 720 và khi giảm chuyển động. Chạy thêm `scripts/student_today_editorial_smoke.py` với bản dựng có cấu hình để đối chiếu ảnh riêng và hành vi khi đổi loại bài.

## 4. 10 quy chuẩn xuyên suốt Design System

| # | Quy chuẩn | Thực thi trong mã nguồn |
|---|---|---|
| 1 | **Không lồng khung thừa** | Một vùng nội dung chính; dùng khoảng trắng và `.fc-flat-section` (`border-top` mảnh) thay vì bọc thêm card. |
| 2 | **Một tiêu đề chính (`<h1>`)** | Mỗi màn hình chỉ có một `<h1>` chính (`StudentEntry`, `DailyGuidedSessionHeroCard`, `StudentUnifiedProgressPanel`, ...). |
| 3 | **Chiều cao thanh cố định trên desktop** | Token sinh từ `figma-baseline.json`: `--fc-bar-header: 56px`, `--fc-bar-map: 48px`, `--fc-bar-footer: 64px`. |
| 4 | **Một hành động chính mỗi vùng** | Các hành động phụ dùng viền/ghost; hành động chính dùng `--fc-study-primary` hoặc `--fc-explore-gold` (`settings-save-btn`, `today-main-action`). |
| 5 | **Sàn cỡ chữ `≥ 12px`** | Giao diện ưu tiên `14–16px`; các màn học sinh cốt lõi không còn `text-[8..11px]`. |
| 6 | **Vùng chạm tối thiểu `44×44px`** | Mọi biến thể `Button`, `QuestionMapTile`, thanh công cụ và nút đóng/lưu/thử lại đều đạt `--fc-tap-min: 44px`. |
| 7 | **Ngôn ngữ tiếng Việt nhất quán** | Chỉ giữ tiếng Anh cho nội dung học; thống nhất nhãn giao diện (`Tắt (Tức thì)`, `Bản nháp 1`, `Toàn màn`). |
| 8 | **Mẫu báo lỗi kèm phục hồi** | Dùng chung `src/components/ui/FcErrorAlert.tsx` (`role="alert"`, biểu tượng `AlertCircle`, nút **Thử lưu lại / Thử tải lại** giữ nguyên dữ liệu). |
| 9 | **Bản đồ câu hỏi dùng chung** | `src/components/ui/QuestionMap.tsx` + `src/styles/question-map.css` hỗ trợ 3 biến thể `practice` · `review` · `exam`, tái sử dụng ở `ReadingQuestionNavigator` và `ExamIndex`. |
| 10 | **Motion Spec & Giảm chuyển động 100%** | Đủ 10 token chuyển động trong `src/styles/motion-v4.css`; mọi file CSS có `@keyframes` đều kèm guard `prefers-reduced-motion` / `html.fc-reduce-motion`. |

---

## 5. Kiểm chứng

```bash
# Mức 1 (mặc định — chạy nhanh, đã gồm design:check + figmaConformance.test.ts)
pnpm run verify

# Mức 3 (chỉ chạy khi đại tu UI / CSS lớn hoặc đổi lưới khung BP01–BP04)
# Dùng hai cửa sổ lệnh riêng cho máy chủ và Playwright
pnpm run preview --host 127.0.0.1 --port 4277 --strictPort
python3 scripts/figma_conformance_smoke.py --port 4277

# Kiểm tra bài đọc với dữ liệu demo trên Vite (khi sửa luồng Reading BP03/BP07)
pnpm run dev --host 127.0.0.1 --port 4726 --strictPort
python3 scripts/student_reading_practice_smoke.py
```

## Quyết định giao diện web theo 17 phiếu Figma

[Mục lục và phiếu bàn giao](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=108-13) · [Money trên laptop](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=107-891) · [Money trên điện thoại](https://www.figma.com/design/3p9HuoatyEjQ1GN3MGvqXs?node-id=107-1003)

Mỗi dòng chốt một phương án. Giữ quyền truy cập, cách tính điểm và dữ liệu hiện có. Nội dung mẫu trên Figma chỉ minh họa bố cục.

| Mã | Màn hình | Lý do chọn |
|---|---|---|
| 01B | Kho câu yếu | Đối chiếu câu sai ngay trong hàng đợi khi chữa riêng cho học sinh. |
| 02B | Hộp thư | Xem bài trước khi chấm mà vẫn giữ ngữ cảnh của hàng đợi. |
| 03B | Lớp học | Hồ sơ bên cạnh danh sách giúp phân biệt người trùng tên và nhận ra bài còn thiếu. |
| 04B | Phân tích | So hai kỳ của cùng học sinh để chọn nội dung buổi tới. |
| 05B | Đọc mở rộng | Theo chương để tìm bài chờ nhận xét và học sinh còn chưa đọc. |
| 06A | Từ vựng giáo viên | Duyệt theo lô các thẻ đã khớp, giữ các mục cần kiểm tra riêng. |
| 07B | Writing | Giữ bài gốc và ghi chú cùng tầm nhìn để tránh mất vị trí khi đọc bài dài. |
| 08B | Speaking | Gắn góp ý với đoạn âm thanh cụ thể để học sinh có thể nghe lại. |
| 09B | Đọc nhanh giáo viên | Xem độ chính xác cùng tốc độ để phát hiện lượt đọc quá vội. |
| 10A | Đọc nhanh học sinh | Vào bài từ lộ trình mà không bắt chọn mục tiêu mỗi lần. |
| 11B | Ôn từ | Gợi nhớ qua ngữ cảnh khi có ví dụ phù hợp, giữ lịch ôn và dùng thẻ thông thường nếu thiếu dữ liệu. |
| 12B | Paraphrase | Đối chiếu cách diễn đạt trong câu để tránh đồng nhất từ gần nghĩa. |
| 13B | Trò chơi từ vựng | Chọn kỹ năng trước giúp người mới tìm trò và tránh tải trò nặng quá sớm. |
| 14B | Video | Câu hỏi cạnh trình phát, đổi câu không mất đáp án hoặc thay trình phát. Bấm số câu để chuyển câu, chỉ tua bằng điều khiển thật khi nguồn hỗ trợ. Trên màn nhỏ dùng mục lục ở đầu bài. |
| 15A | Chọn vai trò | Phân biệt hai lối vào bằng phương thức đăng nhập ngay từ đầu. |
| 16B | PIN học sinh | Một trường nhập ở giữa giảm phân tâm và giữ số 0 đầu mã. |
| 17B | Đăng nhập giáo viên | Biểu mẫu tập trung hỗ trợ bàn phím và tự điền. |

Chạy scripts/ab_release_smoke.py với thư mục build demo, build cấu hình giả và thư mục ảnh riêng để kiểm tra luồng vào trang. Kiểm tra riêng 14B bằng scripts/student_video_worksheet_smoke.py và scripts/student_video_worksheet_live_markdown_smoke.py với dữ liệu giả. Không dùng tài khoản lớp thật làm dữ liệu kiểm thử.

### Tương tác học sinh bổ sung

- Hôm nay hiển thị số bài đã nộp hoặc hoàn thành theo bộ lọc đang xem, gồm cả bài chờ chấm. Chỉ hiển thị khi tải đủ dữ liệu. Trong phiên ôn, thanh tiến độ dùng số mục đã luyện, còn tổng kết tách riêng số lỗi đã sửa đúng. Tắt hiệu ứng khi học sinh hoặc thiết bị yêu cầu giảm chuyển động.
- Mở Tiến độ, lộ trình và nhận xét cũ. Kéo trên biểu đồ, bấm nút trước/sau hoặc dùng phím mũi tên để xem tối đa sáu bài tương đương. Chênh lệch tính bằng điểm phần trăm so với bài liền trước.
- Khi đọc sách trên điện thoại, bấm Aa để đổi cỡ chữ, nền, mở tiện ích chương hoặc kho từ. Đánh dấu các từ cần ôn hoặc lưu vào SRS. Lựa chọn được giữ qua bộ lọc, kể cả những từ tạm ẩn.
- Trong bài nghe chép lại, Ctrl + Space phát hoặc dừng, Tab chuyển đến điều khiển kế tiếp. Thanh nghe thu gọn giữ nguyên vị trí phát, tốc độ và vòng lặp A–B. Phòng thi vẫn giới hạn lượt nghe.
- Với Part 3–4, giáo viên có thể nhập mỗi câu một dòng ở Audio Script chung, ví dụ `[00:01.25] W: Good morning!` rồi xuống dòng `[00:03] M: Hello.`. Dùng thời điểm bắt đầu từ đầu tệp, theo thứ tự tăng dần. Khi chữa bài, mở Lời thoại đồng bộ rồi chọn một câu để nghe từ mốc đó. Nếu thiếu mốc, sai thứ tự hoặc mốc vượt thời lượng, vẫn đọc được lời thoại ở phần giải thích. Mốc ước lượng của nút nghe lại từng câu hỏi không dùng để tô sáng lời thoại.
