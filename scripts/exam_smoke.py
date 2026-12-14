"""Check the local demo build in an isolated Chrome profile using Python Playwright.

Run the preview with npm run preview -- --host 127.0.0.1 --port 4277 --strictPort
and run this script with a Python interpreter containing playwright.
Only requests to the local preview are allowed. Test data lives in the temporary profile.
"""
import argparse
import gzip
import json
import re
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4277'


def enter_demo(page):
    page.goto(ORIGIN)
    expect(page.get_by_text("Demo Mode", exact=True)).to_be_visible()
    page.get_by_text("Vào ngay Cổng Giáo viên (Demo)", exact=True).click()
    expect(page.get_by_text("2 bài cần chấm tay · 6 bài cần kiểm tra", exact=True)).to_be_visible()
    page.get_by_text("Mở chấm phần còn lại", exact=False).first.click()
    next_review = page.get_by_role("button", name="Lưu & chấm bài đọc tiếp theo", exact=True)
    expect(next_review).to_be_visible()
    for button in page.get_by_role("button", name="✓ Đạt", exact=True).all():
        button.click()
    expect(next_review).to_be_enabled()
    next_review.click()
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
    hero.get_by_role("button", name="5 phút", exact=True).click()
    expect(hero.get_by_role("button", name="5 phút", exact=True)).to_have_attribute("aria-pressed", "true")
    print("PASS  student mobile next action")


def check_exam(page, code, width, height, count, *, indexed_only=False):
    page.set_viewport_size({"width": width, "height": height})
    if indexed_only:
        block_local_drafts(page)
    page.goto(f"{ORIGIN}/exam/{code}")
    page.get_by_role("button", name="Bắt đầu làm bài", exact=True).click()
    option = page.locator('[data-testid^="question-options-grid-"] button').first
    error = page.get_by_text("Xem chi tiết mã lỗi kỹ thuật", exact=True).first
    option.or_(error).first.wait_for()
    if error.is_visible():
        error.click()
        raise AssertionError(page.locator("details").first.inner_text())
    option.click()
    expect(page.get_by_text(f"Đã làm 1/{count}", exact=False).first).to_be_visible()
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
    expect(page.get_by_text('Chưa thể lưu bài trên thiết bị.', exact=True)).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role('button', name='Tải bản sao bài làm ngay', exact=False).click()
    backup = json.loads(download.value.path().read_text())
    assert len(backup['answers']) == 1 and backup['clientAttemptId'] and 'pin' not in backup
    print('PASS  memory-only warning and emergency backup')


def check_budget(page, root, configured=False):
    if configured:
        # Serve local assets from the second build. No requests reach Supabase.
        root = root.resolve()

        def local_files(route):
            path = urlparse(route.request.url).path
            file = (root / ('index.html' if path in ('/student', '/exam/EXAM39') else path.lstrip('/'))).resolve()
            if route.request.url.startswith(ORIGIN + '/') and root in file.parents and file.is_file():
                route.fulfill(path=file)
            else:
                route.abort()

        page.route("**/*", local_files)
    page.goto(ORIGIN + "/student")
    expect(page.get_by_label("Mã PIN học sinh", exact=True)).to_be_visible()
    if configured:
        expect(page.get_by_text("Mã PIN Demo", exact=False)).to_have_count(0)
    page.wait_for_load_state('networkidle')
    scripts = page.evaluate("performance.getEntriesByType('resource').map(r => r.name)")
    paths = {urlparse(url).path for url in scripts if url.startswith(ORIGIN + '/') and urlparse(url).path.endswith('.js')}
    size = sum(len(gzip.compress((root / path.lstrip('/')).read_bytes(), 6)) for path in paths)
    print(f"Student sign-in JS ({'configured' if configured else 'demo'}): {size:,} gzip bytes")
    assert 0 < size < 250000, size


def check_submit_retry(page):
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
            if len(attempts) == 1:
                return route.fulfill(status=400, headers=headers,
                                     json={'code': '42703', 'message': 'column assignment_id does not exist'})
            if len(attempts) == 2:
                return route.abort('internetdisconnected')
            return route.fulfill(headers=headers, json=dict(
                submission_id='39000000-0000-0000-0000-000000000099', assignment_title=assignment['title'],
                student_name=student['name'], score_correct=0, score_total=1, total_seconds=15,
                show_result_immediately=False, idempotent_replay=True, review_items=[]))
        return route.fulfill(json=[], headers=headers)

    page.route('http://127.0.0.1:54321/rest/v1/rpc/**', rpc)
    page.goto(ORIGIN + '/exam/EXAM39')
    page.locator('#student-exam-pin').fill('390012')
    page.get_by_role('button', name='Xác nhận Mã PIN →').click()
    page.get_by_role('button', name='Bắt đầu làm bài', exact=True).click()
    page.locator('[data-testid^="question-options-grid-"] button').first.click()

    def submit():
        page.get_by_role('button', name='Nộp bài', exact=True).first.click()
        page.get_by_role('button', name='Nộp bài ngay', exact=True).last.click()

    submit()
    expect(page.get_by_text('Không thể nộp bài', exact=False).first).to_be_visible()
    assert len(attempts) == 1, 'Schema error must not trigger a second submission without an attempt ID'
    submit()
    expect(page.get_by_text('Đã nộp bài thành công!', exact=True)).to_be_visible()
    assert len(attempts) == 3 and attempts[0].get('p_client_attempt_id')
    assert all(a.get('p_client_attempt_id') == attempts[0]['p_client_attempt_id'] and
               a['p_answers'][0]['selected_option'] == 'A' for a in attempts)
    print('PASS  configured exam keeps answer and attempt ID on manual and automatic retries')


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument('--configured-build', type=Path, help='Additional build with local Supabase settings')
    args = parser.parse_args()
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
                check_submit_retry(configured)
                configured.close()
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
