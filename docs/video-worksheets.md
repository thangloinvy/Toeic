# Xem video & trả lời

This class assignment is separate from exams, Listening Redo, Writing and
Extensive Reading. It produces no score, timer, answer key or Error Bank rows.

- Teacher: open **Giao bài & Kho đề → Bài tập Video**, pick exactly one
  active class, write or paste the Markdown worksheet, then add the open
  prompts. **Lưu nháp** is private; **Giao cho lớp** is a separate action.
  The class and response slots lock after publication; versioned Markdown editing is separate. The title and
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
**Phát video** or, for supported providers, **Mở video (tab mới)**. There is no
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

From **Bài tập Video**, choose **Sửa Markdown** on the published worksheet.
This saves a new revision on the same assignment; the class, video link,
response indexes and existing submissions are unchanged. For verified
inline worksheets the textarea exposes numbered answer markers. Edit wording
and supported formatting in place, but preserve the line structure, the
marker sequence and positions, table structure, and images. If the older
source cannot be mapped with certainty, the editor allows only the separate
Markdown guidance, not an unsafe conversion. Guidance is optional and visible
on its own before the worksheet. The original worksheet always remains v1.

The learner's first version-aware open pins the version; old local drafts
without a version and old clients use v1. A server receipt always selects the
version used for that submission. Teachers can open that exact worksheet with
answers in their places from **Bài nộp**. Legacy clients cannot review or
submit against a newer pinned worksheet; they must reload the application.

Migration 043 adds two private revision/pin tables and one nullable response
version FK. It leaves existing worksheet bytes, response bytes and feedback
untouched. NULL denotes immutable v1. Revision writes compare the teacher's
expected version in the same transaction and accept identical retries of an
already committed request. Database-first deployment is preferred; if the
web bundle arrives first, only a definitive PostgREST missing-RPC response
can fall back to legacy v1 endpoints. The teacher editor is unavailable until
the migration is visible, network/authorization errors do not trigger a
fallback, and a known later learner revision is never sent to legacy endpoints.

`supabase/tests/video_worksheet_revisions.sql` exercises scoped revision
reads/writes, invalid slots, optimistic conflict/replay, old and new learner
pins and exact teacher review. Both Chromium worksheet smokes cover version
flows with synthetic data, including the app-first rollout condition.

### Money media compatibility

The public Money release MP4 keeps its original GitHub URL in the worksheet.
For this exact asset only, Apple WebKit/iOS and iPad desktop mode use
`/api/money-video` on the first Play. Other browsers retain the direct
GitHub path; an explicit retry after a native media failure uses the same
relay. No source is attached until Play. The relay is not a download button,
new storage, or a generic proxy: it only streams the existing pinned public
asset. The session token, cookies, referrer and authorization headers are
not sent to GitHub. Other worksheet videos keep their current behavior.

The relay accepts GET/HEAD and a single valid byte range, keeps HTTP validators,
and cancels the upstream stream if playback disconnects. It pins the exact HTTPS
release and its CDN asset path and does not return GitHub's signed redirect.
It uses backpressure, not a file buffer or a browser Blob. A complete playback
can transfer about 57 MB through Vercel plus the upstream traffic. Streams are
[exempt from Vercel's non-streaming 4.5 MB body limit](https://vercel.com/docs/functions/limitations#response-body-size),
but deployment streaming, cost and maximum invocation duration still apply.
A platform preview should verify HEAD/206, stream greater than 4.5 MB, play and
seek on the actual target Apple browser before enabling production.

`node --test scripts/money_video_proxy.test.mjs` tests real local HTTP
routing against synthetic upstream responses; the configured student smoke
covers first Play on an iPad-style identity and an explicit direct-to-relay
retry. A separately run Apple AVFoundation loopback check plays and seeks
through the real GitHub source. This is evidence about the native Apple
engine, not by itself a production Safari test.
