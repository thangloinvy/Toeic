"""Exercise the real Reading desk with an isolated, explicitly controlled save response.

Run Vite dev at 127.0.0.1:4297. The normal app is loaded from Vite, with only the
write and notification adapter replaced inside this temporary browser context.
No credentials, live API or student records are used.
"""
import argparse
import re

from playwright.sync_api import expect, sync_playwright


BOOT = """
<script type="module">
  import { dataService } from '/src/services/dataService.ts';
  import { feedbackReceiptService } from '/src/services/modules/feedbackReceiptService.ts';
  import { getLocalReviewedMap } from '/src/services/modules/inboxReviewService.ts';
  import { loadDemoSnapshot } from '/src/services/demoStore.ts';
  import { saveSupabaseConfig, clearSupabaseConfig, isLiveSupabaseMode } from '/src/services/supabaseClient.ts';
  // Keep the shell on its demo workspace during re-renders. Only the Reading
  // writer switches to the controlled localhost transport below.
  dataService.isLiveSupabase = () => false;
  const calls = [];
  const realReview = dataService.reviewReadingSubmission;
  let next, allowLocalRpc = false;
  dataService.reviewReadingSubmission = request => {
    calls.push(structuredClone(request));
    if (allowLocalRpc) return realReview(request);
    return new Promise((resolve, reject) => { next = { request, resolve, reject }; });
  };
  feedbackReceiptService.notifyStudentOfTeacherFeedback = async () => {};
  window.__readingSave = {
    calls,
    localRpc: () => { allowLocalRpc = true; },
    reviewMarkers: getLocalReviewedMap,
    live: () => {
      saveSupabaseConfig('http://127.0.0.1:54001', 'fixture-anon-key');
      return isLiveSupabaseMode();
    },
    demo: clearSupabaseConfig,
    succeed: () => {
      const { request, resolve } = next;
      next = null;
      resolve({
        ...loadDemoSnapshot().readingSubmissions.find(sub => sub.id === request.submissionId),
        id: request.submissionId, teacher_feedback: request.teacherFeedback.trim(),
        teacher_item_notes: request.teacherItemNotes, manual_evaluations: request.manualEvaluations,
        status: 'reviewed', grading_status: request.gradingStatus, updated_at: new Date().toISOString(),
      });
    },
    fail: () => {
      const { reject } = next; next = null;
      reject(new Error('Phản hồi thử bị từ chối'));
    },
    failLocal: () => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('draft_reading_grade_')) throw new DOMException('unit quota', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    },
  };
  await import('/src/main.tsx');
</script>
"""


def check_rpc_rejection(page, origin, desk):
    page.get_by_role('button', name='Đóng bàn chấm', exact=True).click()
    home = page.get_by_test_id('teacher-work-center')
    home.get_by_test_id('teacher-review-filter').click()
    primary = home.get_by_test_id('inbox-next-priority')
    expect(primary).to_have_text('Kiểm tra bài tiếp theo')
    count = home.get_by_text(re.compile(r'\d+ bài cần chấm tay · \d+ bài cần kiểm tra'))
    before = count.inner_text()
    primary.click()
    expect(desk.get_by_test_id('studio-top-bar')).to_contain_text('Ellis Island · Chapter')
    complete = desk.get_by_role('button', name='Trả bài', exact=True)
    status = desk.get_by_test_id('reading-grade-save-status')
    rpc_url = 'http://127.0.0.1:54001/rest/v1/rpc/teacher_grade_reading_submission'
    headers = {'access-control-allow-origin': origin, 'access-control-allow-headers': '*'}
    requests = []

    def rpc(route):
        if route.request.method == 'OPTIONS':
            route.fulfill(status=204, headers=headers)
        else:
            requests.append(route)

    page.route(rpc_url, rpc)
    markers = page.evaluate('window.__readingSave.reviewMarkers()')
    assert page.evaluate('window.__readingSave.localRpc(); window.__readingSave.live()')
    with page.expect_request(lambda request: request.url == rpc_url and request.method == 'POST'):
        complete.click()
    expect(status).to_have_attribute('data-state', 'pending')
    assert len(requests) == 1
    target = requests[0].request.post_data_json['p_submission_id']
    assert 'reading:' + target not in markers
    assert page.evaluate('window.__readingSave.reviewMarkers()') == markers
    page.evaluate('window.__readingSave.demo()')
    requests[0].fulfill(status=400, headers=headers, json={'code': 'P0001', 'message': 'Từ chối kiểm tra fixture'})
    expect(status).to_contain_text('Từ chối kiểm tra fixture')
    page.get_by_role('button', name='Đóng bàn chấm', exact=True).click()
    expect(count).to_have_text(before)
    expect(primary).to_have_text('Kiểm tra bài tiếp theo')
    assert page.evaluate('window.__readingSave.reviewMarkers()') == markers
    print('PASS real Reading domain against a localhost RPC rejection: queue count and review markers unchanged')


def check(origin, width):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': width, 'height': 844 if width < 768 else 900},
                                      service_workers='block', reduced_motion='reduce')
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)

        def fixture_index(route):
            response = route.fetch()
            body, replacements = re.subn(r'<script type="module" src="/src/main\.tsx(?:\?[^"]*)?"></script>',
                                         lambda _match: BOOT, response.text())
            if replacements != 1:
                route.fulfill(status=500, body='Missing Vite source module in fixture index')
                return
            route.fulfill(response=response, body=body)

        page.route(origin + '/', fixture_index)
        page.goto(origin + '/')
        page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
        login_notice = page.get_by_role('button', name='Đóng thông báo', exact=True)
        if login_notice.count():
            login_notice.first.click()
        page.get_by_test_id('inbox-next-priority').click()
        desk = page.get_by_test_id('teacher-grading-desk')
        note = desk.get_by_placeholder(re.compile('Nhập nhận xét tổng kết'))
        status = desk.get_by_test_id('reading-grade-save-status')
        expect(status).to_have_attribute('data-state', 'idle')
        expect(status).to_have_attribute('role', 'status')
        expect(status).to_be_in_viewport()
        assert desk.evaluate('el => el.scrollWidth') == width

        note.fill('Nhận xét bản một')
        expect(status).to_have_attribute('data-state', 'local')
        expect(status).to_contain_text('Đã lưu nháp trên thiết bị này')
        for button in desk.get_by_role('button', name='✓ Đạt', exact=True).all():
            button.click()
        next_action = desk.get_by_role('button', name='Trả bài & mở bài tiếp', exact=True)
        expect(next_action).to_be_enabled()
        assert page.evaluate('window.__readingSave.live()')
        next_action.click()
        expect(status).to_have_attribute('data-state', 'pending')
        expect(status).to_contain_text('Đang lưu lên máy chủ')
        page.evaluate('window.__readingSave.demo()')
        expect(status).to_contain_text('Đang lưu lên máy chủ')
        expect(next_action).to_be_disabled()
        assert page.evaluate('window.__readingSave.calls.length') == 1
        expect(desk.get_by_role('button', name=re.compile(r'^Quay lại'))).to_be_disabled()
        note.fill('Nhận xét bản hai gõ khi đang lưu')
        expect(status).to_have_attribute('data-state', 'pending')
        page.evaluate('window.__readingSave.succeed()')
        expect(note).to_have_value('Nhận xét bản hai gõ khi đang lưu')
        expect(status).to_contain_text('Máy chủ đã lưu phiên bản trước')
        expect(status).to_contain_text('Đã lưu nháp trên thiết bị này')
        if width >= 1024:
            rail = desk.get_by_test_id('teacher-grading-rail')
            expect(rail.locator('[aria-current=true]')).to_contain_text('Huy')
            rail.get_by_role('button', name=re.compile(r'Minh Khôi.*Ellis Island')).click()
            expect(note).not_to_have_value('Nhận xét bản hai gõ khi đang lưu')
            expect(status).not_to_contain_text('Máy chủ đã lưu phiên bản trước')
            rail.get_by_role('button', name=re.compile(r'^Huy.*(Chấm dở|Chưa chấm)')).click()
            expect(note).to_have_value('Nhận xét bản hai gõ khi đang lưu')
            expect(status).to_contain_text('Máy chủ đã lưu phiên bản trước')

        page.evaluate('window.__readingSave.failLocal()')
        note.fill('Nhận xét mới nếu thiết bị hết dung lượng')
        assert page.evaluate('window.__readingSave.live()')
        next_action.click()
        expect(status).to_have_attribute('data-state', 'pending')
        page.evaluate('window.__readingSave.demo(); window.__readingSave.fail()')
        expect(status).to_have_attribute('data-state', 'caution')
        expect(status).to_contain_text('Phản hồi thử bị từ chối')
        expect(status).to_contain_text('Thay đổi chưa lưu')
        expect(note).to_have_value('Nhận xét mới nếu thiết bị hết dung lượng')
        assert page.evaluate('window.__readingSave.calls.map(x => x.teacherFeedback)') == [
            'Nhận xét bản một', 'Nhận xét mới nếu thiết bị hết dung lượng',
        ]
        # Successful retry without an edit uses existing save-and-advance, with one confirmation.
        assert page.evaluate('window.__readingSave.live()')
        next_action.click()
        expect(status).to_have_attribute('data-state', 'pending')
        page.evaluate('window.__readingSave.demo(); window.__readingSave.succeed()')
        expect(status).to_contain_text('Đã lưu bài chấm trước trên máy chủ')
        expect(note).not_to_have_value('Nhận xét mới nếu thiết bị hết dung lượng')
        expect(status).not_to_contain_text('Đã lưu trên máy chủ')
        assert page.evaluate('window.__readingSave.calls.length') == 3
        if width >= 1024:
            check_rpc_rejection(page, origin, desk)
        print(f'PASS Reading save on {width}px: local, pending, failure, newer edit, confirmation and advance')
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=4297)
    args = parser.parse_args()
    for px in (390, 1440):
        check(f'http://127.0.0.1:{args.port}', px)
