"""Check the local demo build in an isolated Chrome profile using Python Playwright.

Run the preview with npm run preview -- --host 127.0.0.1 --port 4277 --strictPort
and run this script with a Python interpreter containing playwright.
Only requests to the local preview are allowed. Test data lives in the temporary profile.
"""
import argparse
import gzip
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

from exam_navigation_smoke import check_navigation
from exercise_template_smoke import check_template
from exam_result_smoke import RESULT_FIXTURES, check_result

ORIGIN = 'http://127.0.0.1:4277'


def enter_demo(page):
    page.goto(ORIGIN)
    expect(page.get_by_text("Demo Mode", exact=True)).to_be_visible()
    page.get_by_text("Vào ngay Cổng Giáo viên (Demo)", exact=True).click()
    expect(page.get_by_text("2 bài cần chấm tay · 6 bài cần kiểm tra", exact=True)).to_be_visible()
    page.get_by_test_id("inbox-next-priority").click()
    grading_desk = page.get_by_test_id("teacher-grading-desk")
    expect(grading_desk).to_be_visible()
    current_reader = grading_desk.get_by_test_id("teacher-grading-rail").locator("[aria-current=true]")
    expect(current_reader).to_contain_text("Huy")
    next_review = page.get_by_role("button", name="Trả bài & mở bài tiếp", exact=True)
    expect(next_review).to_be_visible()
    for button in page.get_by_role("button", name="✓ Đạt", exact=True).all():
        button.click()
    expect(next_review).to_be_enabled()
    next_review.click()
    expect(current_reader).to_contain_text("Minh Khôi")
    expect(page.get_by_text("1 bài cần chấm tay · 6 bài cần kiểm tra", exact=True)).to_be_visible()
    page.get_by_role("button", name="Đóng bàn chấm", exact=True).click()
    print("PASS  teacher queue counts, grade and advance to next submission")
    page.get_by_text("Lớp học & Học viên", exact=True).first.click()
    page.get_by_text("Tạo nhanh Học sinh Test (1 chạm)", exact=True).first.click()
    test_code = page.get_by_text(re.compile(r'^PIN: [0-9]{6}$')).first.inner_text().split()[1]
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(ORIGIN + "/student")
    page.get_by_label("Mã PIN học sinh", exact=True).fill(test_code)
    page.get_by_text("Vào Cổng Học sinh", exact=True).click()
    hero = page.get_by_test_id("daily-guided-session-hero")
    expect(hero).to_be_visible()
    expect(hero).not_to_contain_text("100%")
    expect(page.get_by_test_id("recommended-task")).to_be_in_viewport(ratio=1)
    review = hero.locator(".today-review-details")
    expect(review).not_to_have_attribute("open", "")
    review.locator("summary").click()
    expect(review).to_have_attribute("open", "")
    review.get_by_role("button", name="5 phút", exact=True).click()
    expect(hero.get_by_role("button", name="5 phút", exact=True)).to_have_attribute("aria-pressed", "true")
    print("PASS  student mobile next action")


def check_exam(page, code, width, height, count, *, indexed_only=False):
    page.set_viewport_size({"width": width, "height": height})
    if indexed_only:
        block_local_drafts(page)
    page.goto(f"{ORIGIN}/exam/{code}")
    if code == "B2-01-P5-Walls":
        ready = page.get_by_test_id("exam-ready")
        expect(ready.get_by_role("heading", level=1)).not_to_contain_text(code)
        expect(ready.get_by_test_id("exam-ready-summary")).to_have_text("Part 5 · 7 câu · 4 phút")
        before = ready.locator("#exam-ready-conditions")
        expect(before).to_be_in_viewport(ratio=1)
        button = ready.get_by_role("button", name="Bắt đầu làm bài", exact=True)
        expect(button).to_be_in_viewport(ratio=1)
        expect(button).to_have_attribute("aria-describedby", "exam-ready-conditions")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        expect(ready.get_by_text("Xem điểm ngay sau khi nộp", exact=True)).to_be_visible()
        # Direct entry must not begin timing before explicit confirmation.
        page.wait_for_timeout(1250)
        expect(ready).to_be_visible()
        expect(page.get_by_test_id("exam-countdown")).to_have_count(0)
    page.get_by_role("button", name="Bắt đầu làm bài", exact=True).click()
    if code == "B2-01-P5-Walls":
        expect(page.get_by_test_id("exam-countdown")).to_contain_text(re.compile(r"03:[0-5][0-9]"))
    option = page.locator('[data-testid^="question-options-grid-"] button').first
    error = page.get_by_text("Xem chi tiết mã lỗi kỹ thuật", exact=True).first
    option.or_(error).first.wait_for()
    if error.is_visible():
        error.click()
        raise AssertionError(page.locator("details").first.inner_text())
    option.click()
    directions = page.locator('.exercise-content > .exercise-hint')
    expect(directions).to_contain_text('Choose the best answer.')
    directions.get_by_role('button', name='Xem hướng dẫn bằng tiếng Việt').click()
    expect(directions).to_contain_text('Chọn đáp án phù hợp nhất.')
    expect(option).to_have_attribute('aria-pressed', 'true')
    directions.get_by_role('button', name='Show instructions in English').click()
    expect(directions).to_contain_text('Choose the best answer.')
    expect(page.get_by_text(f"Đã làm 1/{count}", exact=False).first).to_be_visible()
    check_navigation(page, count, width, height)
    if indexed_only:
        # Wait for an actual committed answer before exercising navigation.
        page.wait_for_function('''code => new Promise(resolve => {
          const request = indexedDB.open('toeic_cbt_exam_drafts_db_v1');
          request.onsuccess = () => {
            const db = request.result;
            const read = db.transaction('exam_drafts').objectStore('exam_drafts').getAll();
            read.onsuccess = () => {
              db.close();
              resolve(read.result.some(d => d.assignmentCode === code && Object.keys(d.answers).length));
            };
          };
        })''', arg=code)
        page.goto(ORIGIN + '/student')
        resume = page.get_by_test_id("recommended-task")
        expect(resume).to_contain_text('Tiếp tục làm bài')
        expect(resume).to_be_in_viewport(ratio=1)
        resume.click()
        expect(page.get_by_test_id("restored-draft-banner")).to_contain_text(f"1/{count}")
    page.reload()
    expect(page.get_by_test_id("restored-draft-banner")).to_contain_text(f"1/{count}")
    page.get_by_role("button", name="Nộp bài", exact=True).first.click()
    page.get_by_role("button", name="Nộp bài ngay", exact=True).last.click()
    expect(page.get_by_text("Đã nộp bài thành công!", exact=True)).to_be_visible()
    if code == "B2-01-P5-Walls":
        page.get_by_role("button", name="Về Cổng học sinh", exact=True).click()
        hero = page.get_by_test_id("daily-guided-session-hero")
        receipt = hero.get_by_role("status").filter(has_text="Đã nộp Part 5")
        expect(receipt).to_be_visible()
        expect(receipt).to_contain_text("Bài đã nộp:")
        expect(hero.get_by_text("Mục ôn hôm nay", exact=False).first).to_be_visible()
        receipt.get_by_role("button", name="Xem lại Part 5", exact=True).click()
        expect(page.get_by_role("heading", name="Đã nộp bài thành công!", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name="Bắt đầu làm bài", exact=True)).to_have_count(0)
        print("PASS  after submission, Today confirms receipt and reopens the same released review")
    print(f"PASS  {code}  {width}x{height}  start, answer, reload, restore, submit")


def block_local_drafts(page):
    page.add_init_script('''
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.startsWith('toeic_idb_exam_draft_') || key.startsWith('toeic_exam_draft_'))
          throw new DOMException('quota', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    ''')


def check_storage(page):
    block_local_drafts(page)
    page.add_init_script("Object.defineProperty(window, 'indexedDB', {value: undefined})")
    page.goto(ORIGIN + '/exam/DRILL-P5')
    page.get_by_role('button', name='Bắt đầu làm bài', exact=True).click()
    page.locator('[data-testid^="question-options-grid-"] button').first.click()
    state = page.get_by_test_id('exam-submission-status')
    expect(state).to_have_attribute('data-state', 'unsaved')
    expect(state.get_by_text('Chưa thể lưu bài trên thiết bị.', exact=True)).to_be_visible()
    expect(state).not_to_contain_text('Đã lưu trên máy')
    page.get_by_role('banner').get_by_role('button', name='Nộp bài', exact=True).click()
    expect(page.get_by_role('dialog')).to_contain_text('Bản nháp chỉ còn trong tab này.')
    page.keyboard.press('Escape')
    with page.expect_download() as download:
        page.get_by_role('button', name='Tải bản sao bài làm ngay', exact=False).click()
    backup = json.loads(download.value.path().read_text())
    assert len(backup['answers']) == 1 and backup['clientAttemptId'] and 'pin' not in backup
    print('PASS  memory-only warning and emergency backup')


def serve_configured_build(page, root):
    # Serve local assets from the second build. No requests reach Supabase.
    root = root.resolve()

    def local_files(route):
        path = urlparse(route.request.url).path
        file = (root / ('index.html' if path in ('/', '/student') or path.startswith('/exam/') else path.lstrip('/'))).resolve()
        if route.request.url.startswith(ORIGIN + '/') and root in file.parents and file.is_file():
            route.fulfill(path=file)
        else:
            route.abort()

    page.route("**/*", local_files)


def sign_in_scripts(page, root, name):
    page.wait_for_load_state('networkidle')
    scripts = page.evaluate("performance.getEntriesByType('resource').map(r => r.name)")
    paths = {urlparse(url).path for url in scripts if url.startswith(ORIGIN + '/') and urlparse(url).path.endswith('.js')}
    size = sum(len(gzip.compress((root / path.lstrip('/')).read_bytes(), 6)) for path in paths)
    print(f"{name}: {size:,} gzip bytes")
    assert 0 < size < 250000, size
    return {Path(path).name for path in paths}


def check_budget(page, root, configured=False):
    if configured:
        serve_configured_build(page, root)
    page.goto(ORIGIN + "/student")
    expect(page.get_by_label("Mã PIN học sinh", exact=True)).to_be_visible()
    expect(page.get_by_text("PIN Demo nhanh", exact=False)).to_have_count(0 if configured else 1)
    scripts = sign_in_scripts(page, root, f"Student sign-in JS ({'configured' if configured else 'demo'})")
    assert not any(name.startswith(('supabase-', 'dataService-')) for name in scripts), scripts

    if configured:
        page.goto(ORIGIN + '/')
        expect(page.get_by_role('heading', name='Chọn vai trò')).to_be_visible()
        page.get_by_role('button', name=re.compile('^Giáo viên')).click()
        expect(page.get_by_label('Email', exact=True)).to_be_visible()
        scripts = sign_in_scripts(page, root, 'Teacher sign-in JS (configured)')
        assert not any(name.startswith(('dataService-', 'srs-')) for name in scripts), scripts
        page.get_by_text('Chọn lại vai trò', exact=False).click()
        page.get_by_role('button', name=re.compile('^Học sinh')).click()
        expect(page.get_by_label("Mã PIN học sinh", exact=True)).to_be_visible()
        page.get_by_role('button', name=re.compile('^Cổng Giáo viên')).click()
        expect(page.get_by_role('heading', name='Chọn vai trò')).to_be_visible()


def check_submit_retry(page, *, check_alert=False, auto_retry=True):
    # A local PostgREST double exercises the configured frontend. The SQL
    # suite independently verifies scoring and replay in real PostgreSQL.
    assignment = dict(id='39000000-0000-0000-0000-000000000003', code='EXAM39',
                      title='Exam integrity', type='mini_test', track='toeic',
                      status='published', time_limit_minutes=15, show_result_immediately=False,
                      question_count=1, student_name=None)
    student = dict(id='39000000-0000-0000-0000-000000000002', name='Test exam', is_test_student=True)
    question = dict(id='39000000-0000-0000-0000-000000000011', part=5, order_index=1,
                    question_format='mcq_single', source_label='Test', question_text='Fixture',
                    options={'A': 'First', 'B': 'Second'})
    attempts = []
    signals = []
    held_requests = []

    def capture_signal(route):
        # Browser never reaches an external monitor. Relay only a fixed category,
        # not the exam request or any browser credentials, into the real handler.
        request = route.request
        headers = request.all_headers()
        assert request.method == 'POST' and request.url == ORIGIN + '/api/diagnostics'
        assert request.post_data_buffer in (None, b'')
        assert not {'cookie', 'authorization', 'apikey', 'x-student-token', 'referer'} & headers.keys()
        assert headers['origin'] == ORIGIN
        kind = headers.get('x-toeic-signal')
        if kind == 'submission':
            signals.append(kind)
            subprocess.run(['node', str(Path(__file__).resolve().with_name('check_submission_alert.mjs'))],
                           input=json.dumps({'host': urlparse(request.url).netloc,
                                             'origin': headers['origin'],
                                             'x-toeic-signal': kind}),
                           text=True, check=True, timeout=10)
        route.fulfill(status=204)

    if check_alert:
        page.route(ORIGIN + '/api/diagnostics', capture_signal)

    def rpc(route):
        name = urlparse(route.request.url).path.split('/')[-1]
        headers = {'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': '*'}
        if route.request.method == 'OPTIONS':
            return route.fulfill(status=204, headers=headers)
        if name == 'get_assignment_public_info':
            return route.fulfill(json=assignment, headers=headers)
        if name == 'start_student_exam':
            return route.fulfill(json=dict(assignment=assignment, student=student, questions=[question]), headers=headers)
        if name == 'submit_student_exam':
            attempts.append(route.request.post_data_json)
            if len(attempts) == 2:
                return route.abort('internetdisconnected')
            held_requests.append((route, headers))
            return None
        return route.fulfill(json=[], headers=headers)

    page.route('http://127.0.0.1:54321/rest/v1/rpc/**', rpc)
    page.goto(ORIGIN + '/exam/EXAM39')
    page.locator('#student-exam-pin').fill('390012')
    page.get_by_role('button', name='Xác nhận Mã PIN →').click()
    page.get_by_role('button', name='Bắt đầu làm bài', exact=True).click()
    page.locator('[data-testid^="question-options-grid-"] button').first.click()

    state = page.get_by_test_id('exam-submission-status')
    confirmed = page.get_by_text('Đã nộp bài thành công!', exact=True)
    expect(state).to_have_attribute('data-state', 'saved')
    expect(state).to_contain_text('Đã lưu trên máy')
    expect(state).to_contain_text('Chưa nộp')
    expect(state.get_by_role('status')).to_have_attribute('aria-live', 'polite')

    def submit():
        page.get_by_role('banner').get_by_role('button', name='Nộp bài', exact=True).click()
        dialog = page.get_by_role('dialog')
        expect(dialog).to_contain_text('Bài chỉ được tính là đã nộp khi có xác nhận.')
        with page.expect_request(lambda req: req.method == 'POST' and req.url.endswith('/rpc/submit_student_exam')):
            dialog.get_by_role('button', name='Nộp bài ngay', exact=True).click()

    def show_sending():
        expect(state).to_have_attribute('data-state', 'sending')
        expect(state).to_contain_text('Đang chờ máy chủ xác nhận.')
        expect(confirmed).to_have_count(0)

    def terminal_error():
        show_sending()
        assert held_requests
        pending, headers = held_requests.pop(0)
        pending.fulfill(status=400, headers=headers,
                        json={'code': '42703', 'message': 'column assignment_id does not exist'})

    submit()
    if check_alert:
        assert not signals
        with page.expect_response(lambda r: r.url == ORIGIN + '/api/diagnostics' and
                                  r.request.headers.get('x-toeic-signal') == 'submission') as signal:
            terminal_error()
        assert signal.value.status == 204 and signals == ['submission']
    else:
        terminal_error()
    expect(state).to_have_attribute('data-state', 'failed')
    expect(state).to_contain_text('Không thể nộp bài')
    expect(state).not_to_contain_text('assignment_id')
    assert len(attempts) == 1, 'Schema error must not initiate a hidden retry'

    page.evaluate("""() => {
      Object.defineProperty(navigator, 'onLine', {get: () => window.testOnline});
      window.testOnline = false;
      window.dispatchEvent(new Event('offline'));
    }""")
    submit()
    expect(state).to_have_attribute('data-state', 'queued')
    expect(state.get_by_text('Chưa nộp · Chờ đồng bộ', exact=True)).to_be_visible()
    expect(state.get_by_role('button', name='Tải file sao lưu bài làm .json')).to_be_visible()
    expect(state).to_be_in_viewport(ratio=1)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert len(attempts) == 2, 'Must not retry before manual action or a new online event'
    retry = state.get_by_role('button', name='Thử nộp lại ngay', exact=True)
    with page.expect_request(lambda req: req.method == 'POST' and req.url.endswith('/rpc/submit_student_exam')):
        if auto_retry:
            page.evaluate("""() => {
              window.testOnline = true;
              window.dispatchEvent(new Event('online'));
            }""")
        else:
            retry.click()
    show_sending()
    expect(retry).to_be_disabled()
    pending, headers = held_requests.pop(0)
    pending.fulfill(headers=headers, json=dict(
        submission_id='39000000-0000-0000-0000-000000000099', assignment_title=assignment['title'],
        student_name=student['name'], score_correct=0, score_total=1, total_seconds=15,
        show_result_immediately=False, idempotent_replay=True, review_items=[]))
    expect(confirmed).to_be_visible()
    expect(state).to_have_count(0)
    assert len(attempts) == 3 and attempts[0].get('p_client_attempt_id')
    assert all(a.get('p_client_attempt_id') == attempts[0]['p_client_attempt_id'] and
               a['p_answers'][0]['selected_option'] == 'A' for a in attempts)
    if check_alert:
        failures = page.evaluate("""JSON.parse(localStorage.getItem('toeic:diagnostics:v1') || '[]')
            .filter(event => event.kind === 'submission')""")
        assert len(failures) == 2, 'One terminal error, one transient failure, no error on success'
        assert all(set(event) == {'at', 'kind', 'name', 'portal', 'build', 'version'} for event in failures)
        if failures[1]['at'] - failures[0]['at'] < 10000:
            assert signals == ['submission'], 'Retry sent a duplicate within the throttle window'
        print('PASS  failed RPC → category-only local alert; no duplicate during throttle, no alert on success')
    print('PASS  configured exam shows saved, sending, failed and queued; confirms only after RPC, retains stable attempt ID')


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument('--configured-build', type=Path, help='Additional build with local Supabase settings')
    parser.add_argument('--check-submission-alert', action='store_true',
                        help='Configured build includes VITE_DIAGNOSTICS_PATH=/api/diagnostics')
    parser.add_argument('--result-screenshots', type=Path, help='Save synthetic result-screen screenshots')
    args = parser.parse_args()
    if args.check_submission_alert and not args.configured_build:
        parser.error('--check-submission-alert requires --configured-build')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        context = browser.new_context(
            viewport={"width": 1440, "height": 900}, locale="vi-VN",
            timezone_id="Asia/Ho_Chi_Minh", service_workers="block",
        )
        context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(ORIGIN + "/") else r.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        try:
            check_budget(page, Path("dist"))
            if args.configured_build:
                configured = browser.new_page(service_workers='block', locale='vi-VN')
                configured.set_default_timeout(15000)
                check_budget(configured, args.configured_build, configured=True)
                check_submit_retry(configured, check_alert=args.check_submission_alert)
                configured.close()
                if args.result_screenshots:
                    args.result_screenshots.mkdir(parents=True, exist_ok=True)
                template = browser.new_page(service_workers='block', locale='vi-VN')
                try:
                    serve_configured_build(template, args.configured_build)
                    check_template(template, ORIGIN, args.result_screenshots)
                finally:
                    template.close()
                for case, width, released in RESULT_FIXTURES:
                    result_page = browser.new_page(service_workers='block', locale='vi-VN')
                    try:
                        # Reuse the same virtual local origin without the sign-in JS budget check.
                        serve_configured_build(result_page, args.configured_build)
                        check_result(result_page, ORIGIN, case, width, released, args.result_screenshots)
                    finally:
                        result_page.close()
            enter_demo(page)
            storage_page = context.new_page()
            check_storage(storage_page)
            storage_page.close()
            indexed_page = context.new_page()
            check_exam(indexed_page, "B2-01-P5-Walls", 390, 844, 7, indexed_only=True)
            indexed_page.close()
            page.add_init_script("Object.defineProperty(window, 'indexedDB', {value: undefined})")
            check_exam(page, "DRILL-P5", 1440, 900, 4)
        finally:
            context.close()
            browser.close()


if __name__ == "__main__":
    run()
