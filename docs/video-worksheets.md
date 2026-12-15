# Xem video & trả lời

This class assignment is separate from exams, Listening Redo, Writing and
Extensive Reading. It produces no score, timer, answer key or Error Bank rows.

- Teacher: open **Giao bài & Kho đề → Bài tập Video**, pick exactly one
  active class, write or paste the Markdown worksheet, then add the open
  prompts. **Lưu nháp** is private; **Giao cho lớp** is a separate action.
  The worksheet, class and prompts lock after publication. The title and
  an optional HTTPS video link can still be added or changed.
- Student: open the card on **Hôm nay**, read the original worksheet and
  answer the prompts. The video is never loaded automatically. A missing link
  is shown plainly, and a teacher can still run the activity in class.
  A submission is confirmed only after the server acknowledges it; the student
  can reopen it to see their answer and any feedback.
- Teacher: open **Bài nộp** from the same video section and give text feedback.
  Class membership is checked by the server. Leaving an active assignment's
  class removes student access. No real worksheet or student record is in Git.

The Markdown subset covers headings, paragraphs, lists, tables and up to
five inline WebP/PNG/JPEG images. It doesn't execute HTML or auto-fetch remote
images. The complete source is limited to 700,000 characters. Up to 60 prompts
are allowed, and each response/feedback is limited to 5,000 characters. The
video link is restricted to HTTPS YouTube, Vimeo, Google Drive or a direct MP4
download link from the existing public GitHub Release media repository
(`thangloinvy/toeic-vocabulary-gif`). This last link uses the browser's native
controls; the file is not fetched until requested and never autoplays. Its
new-tab fallback may download the file. Release pages, unrelated repositories,
and links with query strings or fragments are not direct MP4 links. Media
opens only after the learner chooses it.

## Verification

Migration 041 provides two dedicated tables and scoped RPCs. Learner RPCs
require the existing session token and verify its identity matches the
calling learner; teacher writes use the signed-in teacher and class ownership.
The SQL regression runs in Verify CI and the database workflow's preflight.
Teacher and student browser smokes run against local demo/configured builds,
and the Markdown tests use generated fixture images. Publish/retry uses a
stable client UUID to prevent duplicate assignments. Student retries cannot
replace an existing submitted answer.

When a valid video link is configured, students see the player beside their
answers on desktop and above them on mobile. The full worksheet instructions
can be expanded. Nothing loads from the video provider until a student chooses
**Tải video trong trang** or **Mở video (tab mới)**. Embedded playback has no
autoplay, and the new-tab link remains available if playback is blocked.
Unrecognized video shapes offer the external link only; a worksheet with no
valid video link stays single-column.
