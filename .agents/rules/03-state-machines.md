# 03 — Explicit State Machines (`src/machines/`) & StrictMode Safety (`toeic-1on1-coach`)

Mọi luồng nhiều pha, đồng hồ đếm ngược, phân giải quyền/giao diện hoặc quy trình Student ↔ Teacher đều phải tuân thủ quy ước **Zero-Dependency Typed State Machine** tại `src/machines/`:

## 1. Danh mục 14 State Machines Toàn Hệ Thống (`src/machines/registry.ts`)
- **Executable Runtime Machines (đang điều phối UI trực tiếp):**
  1. `reading-section` ([readingSectionMachine.ts](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/src/machines/readingSectionMachine.ts)): Phân giải 10 trạng thái hiển thị, bố cục `split` vs `single_story`, khóa làm lại khi còn lỗi `remediation`, và luồng Giáo viên yêu cầu sửa lại trong `StudentReadingTab.tsx`.
  2. `speaking-part2-timer` ([speakingTimerMachine.ts](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/src/machines/speakingTimerMachine.ts)): Chuyển pha nguyên tử `idle -> prep -> speak -> done` trong `StudentSpeakingPortal.tsx`.
  3. `speaking-fluency-432-timer` ([speakingTimerMachine.ts](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/src/machines/speakingTimerMachine.ts)): Chuyển vòng liên hoàn `4m -> 3m -> 2m -> done`.
  4. `exam-pre-read` ([examLifecycleMachine.ts](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/src/machines/examLifecycleMachine.ts)): Đồng hồ ẩn/hiện câu hỏi đọc trước (`inactive -> running -> expired -> revealed`) trong `StudentExamPortal.tsx`.
  5. `unified-pedagogical-workflow` ([unifiedWorkflowMachine.ts](file:///Users/nguyenthangloi/Documents/antigravity/Toeic/src/machines/unifiedWorkflowMachine.ts)): Chuẩn hóa `next actor` (`student` | `teacher` | `none`) thống nhất cho cả 7 phân hệ (`exam`, `reading`, `writing`, `speaking`, `structure_clinic`, `listening_redo`, `error_redo`).
- **Documented Domain State Machines (cùng sổ đăng ký tại `ALL_APP_STATE_MACHINES`):**
  6. `exam-portal-lifecycle` (`pin -> ready -> taking -> submitted` + offline `pending_sync` idempotency).
  7. `error-bank-transfer-mastery` (`new -> reviewing -> resolved -> mastered <-> relapsed`, 24h spacing lock).
  8. `speed-reading-3-mode-player` (`guided_pacer`, `timed_wpm`, `skim_scan`).
  9. `daily-guided-session-3-stage` (`summary -> vocab_warmup -> error_lock -> reflex_boost -> all_clear`).
  10. `vocab-srs-progressive-reveal` (`idle -> step 0..3 -> done`).
  11. `vocab-arcade-round-lifecycle` (`playing <-> paused -> summary`, dùng chung `InteractiveMatchTile`).
  12. `listening-redo-2-step-dictation` (`step1_dictation -> step2_choose_without_trap -> completed`).
  13. `structure-clinic-4-stage-gate` (`stage1 -> stage2 concept gate -> stage3 X-Ray -> stage4 Composer -> submitted`).
  14. `portal-auth-and-authoring-wizards` (Auth isolation + `SmartBulkImportModal` / `ReadingBookHealthModal` input -> preview -> apply).

---

## 2. Quy Tắc Thiết Kế Bắt Buộc (UX + DX + AX)
1. **TUYỆT ĐỐI KHÔNG gọi `setState` bên trong callback updater của một `setState` khác** (VD: gọi `setPhase(...)` bên trong `setSecondsLeft(prev => ...)` sẽ bị React 19 StrictMode chạy 2 lần gây nhảy cóc pha hoặc kẹt timer). Mọi bộ đếm nhiều pha bắt buộc dùng `useMachine(...)` với event `TICK` nguyên tử.
2. **Mọi transition hợp pháp phải khai báo rõ trong `states[status].allowedNext`:** `createMachine` sẽ chặn các bước nhảy bất hợp pháp lúc runtime ở chế độ an toàn (trả nguyên trạng thái cũ, không làm sập UI của học sinh).
3. **Mọi state machine mới hoặc thay đổi phân trạng thái UI phức tạp:**
   - Phải định nghĩa hàm thuần hoặc `createMachine(...)` trong `src/machines/`.
   - Đăng ký vào `ALL_APP_STATE_MACHINES` tại `src/machines/registry.ts` (giữ khớp `describeMachineMermaid` để AI agent và dev đọc tức thì).
   - Bổ sung unit test chuyển trạng thái & bất biến trong `src/utils/__tests__/stateMachines.test.ts`.
