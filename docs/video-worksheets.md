# Xem video & trả lời

This class assignment is separate from exams, Listening Redo, Writing and
Extensive Reading. It produces no score, timer, answer key or Error Bank rows.

- Teacher: open **Giao bài & Kho đề → Bài tập Video**, pick exactly one
  active class, write or paste the Markdown worksheet, then add the open
  prompts. **Lưu nháp** is private; **Giao cho lớp** is a separate action.
  The class and response slots lock after publication. Open **Chỉnh sửa** and
  choose **Thông tin & video** for the title and optional HTTPS video link, or
  **Nội dung bài** for the versioned Markdown and guidance. Each tab saves only
  its own fields. Switching tabs retains edits; closing asks before discarding them.
  A stalled save stops waiting after 12 seconds. This does not cancel a write
  the server has already received: retry checks the same Markdown request and
  revision key, without sending new edits or making a duplicate revision.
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
controls; the file is not fetched until the learner clicks Phát video. That
click starts playback in the page; learners do not have to download first. Release pages, unrelated repositories,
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
the centered **Phát video** control or, for supported providers, **Mở video (tab mới)**. There is no
unsolicited playback on page load. If the native player is unavailable, the
learner can retry in the page; embedded providers keep a new-tab alternative.
Unrecognized video shapes offer the external link only; a worksheet with no
valid video link stays single-column.

To put an answer box in the worksheet itself, add `[[answer]]` once at the
end of the question line or inside its table cell, before the closing pipe.
The teacher preview shows the boxes; authoring does not need a second list.
The saved answer indexes follow the existing worksheet order; already
published worksheets and submissions aren't rewritten. Older worksheets
without a complete, unambiguous mapping keep their existing response list
instead of guessing which original question an answer belongs to.

## Editing a worksheet after assignment

From **Bài tập Video**, choose **Chỉnh sửa** on the published worksheet, open
**Nội dung bài**, then choose **Lưu nội dung bài**. This saves a new revision on
the same assignment; the class, video link,
response indexes and existing submissions are unchanged. For verified
inline worksheets the textarea exposes numbered answer markers. You can change
wording, headings, supported formatting, blank lines and table text. Preserve
the existing numbered codes in their displayed order and keep each response
on its original answer-bearing line, in the same table row and column, beside
its blank, or under its original image. Blank lines are flexible; adding visible
lines before an anchored response within that section may be rejected. Use the
separate guidance field when you need to add new instructions. If the older
source cannot be mapped with certainty, the editor allows only the separate
Markdown guidance, not an unsafe conversion. Guidance is optional and visible
on its own before the worksheet. The original worksheet always remains v1.

To remove an unwanted response from the current worksheet without deleting
history, select **Chỉnh sửa → Nội dung bài → Ẩn hoặc hiện câu hỏi**. Pick
**Ẩn câu khỏi đề** on the exact prompt, preview **Xem đề học viên**, then
**Lưu nội dung bài**. Use **Hiện lại** and save to restore it. Keep at least one
question visible. An independent question line disappears; a hidden response in
a table, a picture, or a shared sentence does not remove neighboring cells or
text. The Markdown and original answer indexes do not change.

A new submission fills only the currently visible answers. If a question is
hidden while a learner works, its typed answer remains available in that draft
if the question returns before submission; it is not sent in a new submission
while hidden. Existing submitted answers, feedback and pinned version stay
unchanged. New receipts record which displayed revision and omitted slots were
in effect. Students on an older cached app can reload to see the reduced set.

Saving publishes the latest Markdown and any added guidance immediately for
every eligible student, whether they have an open draft or have already turned
it in. The updated app checks when the worksheet opens or the tab becomes
visible, and every 8–12 seconds while visible and online, plus network time.
No requests are scheduled in hidden tabs; an already-running read may finish.
Unchanged checks return only revision metadata, not the text or images.
An offline tab shows its last available version until it can refresh.

A separate answer revision is pinned at the learner’s first version-aware
open; old local drafts without a version and old clients use v1. Display
refresh never rewrites that pin, the answer indexes, a draft or the original
receipt. If the current display differs from the submitted revision, students
see the latest worksheet and a separate read-only receipt; teachers can open
the bound historical worksheet in **Bài nộp**. Legacy clients must refresh
the app to see this current display, and cannot submit a newer pinned revision
against the legacy source.

Migration 043 adds two private revision/pin tables and one nullable response
version FK. It leaves existing worksheet bytes, response bytes and feedback
untouched. NULL denotes immutable v1. Revision writes compare the teacher's
expected version in the same transaction and accept identical retries of an
already committed request. Database-first deployment is preferred; if the
web bundle arrives first, only a definitive PostgREST missing-RPC response
can fall back to legacy v1 endpoints. The teacher editor is unavailable until
the migration is visible, network/authorization errors do not trigger a
fallback, and a known later learner revision is never sent to legacy endpoints.

Migration 044 adds a class- and session-scoped read-only RPC for the current
display; it does not touch the grade or any learner rows. If the app lands
first, a missing RPC still shows the existing pinned worksheet until migration.

`supabase/tests/video_worksheet_revisions.sql` exercises scoped revision
reads/writes, invalid slots, optimistic conflict/replay, old and new learner
pins and exact teacher review. Both Chromium worksheet smokes cover version
flows with synthetic data, including the app-first rollout condition.
