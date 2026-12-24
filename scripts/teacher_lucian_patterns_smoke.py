"""Offline regression for Lucian #092 and #101 against the TOEIC demo build."""
import argparse
from pathlib import Path
import re
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://toeic-patterns.test'


def check(build):
    def serve(route):
        url = urlparse(route.request.url)
        local = (build / unquote(url.path).lstrip('/')).resolve()
        if route.request.method != 'GET' or url.netloc != 'toeic-patterns.test' or not local.is_relative_to(build):
            return route.abort()
        return route.fulfill(path=str(local if local.is_file() else build / 'index.html'))

    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 900},
                                      service_workers='block', reduced_motion='reduce')
        context.route('**/*', serve)
        page = context.new_page()
        page.set_default_timeout(15000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.goto(ORIGIN + '/')
        page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
        page.get_by_test_id('teacher-open-queue').click()
        queue = page.get_by_test_id('teacher-flat-queue')
        scope = page.get_by_test_id('teacher-inbox-scope')
        search = page.get_by_role('searchbox', name='Tìm học sinh, bài tập')

        page.get_by_role('button', name=re.compile(r'^Lớp:')).click()
        page.get_by_role('menuitem', name=re.compile(r'^Toeic 600')).click()
        expect(scope).to_contain_text('Toeic 600')
        rows = queue.locator('tbody > tr.fc-queue-row')
        expect(rows).to_have_count(8)
        search.fill('khong-the-khop-092')
        empty_search = queue.get_by_test_id('teacher-queue-empty-search')
        expect(empty_search).to_be_visible()
        empty_search.get_by_role('button', name='Xóa từ khóa · Xem 8 bài').click()
        expect(search).to_be_focused()
        expect(search).to_have_value('')
        expect(rows).to_have_count(8)
        expect(scope).to_contain_text('Toeic 600')

        filters = page.get_by_test_id('teacher-inbox-filters')
        summary = filters.locator('summary')
        summary.press('Enter')
        status = filters.get_by_role('combobox', name='Trạng thái bài nộp')
        status.select_option('waiting_student_redo')
        empty_filters = queue.get_by_test_id('teacher-queue-empty-filtered')
        expect(empty_filters).to_be_visible()
        empty_filters.get_by_role('button', name=re.compile(r'^Xem mọi trạng thái · \d+ bài$')).click()
        expect(summary).to_be_focused()
        expect(filters.get_by_label('Trạng thái bài nộp', exact=True)).to_have_value('all')
        expect(scope).to_contain_text('Toeic 600')
        expect(page.get_by_role('button', name=re.compile(r'^Tất cả trạng thái'))).to_be_visible()

        page.get_by_role('button', name=re.compile(r'^Lớp:')).click()
        page.get_by_role('menuitem', name=re.compile(r'^PHÚC & NGỌC')).click()
        expect(scope).to_contain_text('PHÚC & NGỌC')
        expect(queue.get_by_test_id('teacher-queue-empty-none')).to_contain_text('Chưa có bài nộp trong phạm vi này.')
        expect(queue.get_by_test_id('teacher-queue-empty-none').get_by_role('button')).to_have_count(0)
        page.get_by_role('button', name='Xem tất cả lớp', exact=True).click()
        expect(scope).to_have_text('Tất cả lớp')
        print('PASS #092 page-search reset, scoped status suggestion and no-work state')

        queue.get_by_role('button', name='Mở bài chấm').first.click()
        desk = page.get_by_test_id('teacher-grading-desk')
        separator = desk.get_by_role('separator', name='Điều chỉnh độ rộng hàng đợi')
        expect(separator).to_be_visible()
        note = desk.get_by_placeholder(re.compile('Nhập nhận xét tổng kết'))
        note.fill('Nhận xét thử: kéo vách không làm mất bản nháp')
        rail = desk.get_by_test_id('teacher-grading-rail')
        content = desk.get_by_test_id('teacher-grading-content')
        default_width = int(separator.get_attribute('aria-valuenow'))
        minimum = int(separator.get_attribute('aria-valuemin'))
        maximum = int(separator.get_attribute('aria-valuemax'))

        separator.press('ArrowRight')
        expect(separator).to_have_attribute('aria-valuenow', str(default_width + 24))
        separator.press('ArrowLeft')
        expect(separator).to_have_attribute('aria-valuenow', str(default_width))
        separator.press('Home')
        expect(separator).to_have_attribute('aria-valuenow', str(minimum))
        expect(rail.get_by_role('button', name='Thu hẹp hàng đợi')).to_be_disabled()
        rail.get_by_role('button', name='Mở rộng hàng đợi').click()
        expect(separator).to_have_attribute('aria-valuenow', str(minimum + 24))
        separator.press('End')
        expect(separator).to_have_attribute('aria-valuenow', str(maximum))
        expect(rail.get_by_role('button', name='Mở rộng hàng đợi')).to_be_disabled()
        assert content.bounding_box()['width'] >= 544
        rail.get_by_role('button', name='Khôi phục độ rộng hàng đợi').click()
        expect(separator).to_have_attribute('aria-valuenow', str(default_width))
        page.wait_for_function(
            'expected => { const el = document.querySelector("[data-testid=teacher-grading-rail]"); return el && Math.abs(el.getBoundingClientRect().width - expected) <= 1; }',
            arg=default_width,
        )
        at = separator.bounding_box()
        x, y = at['x'] + at['width'] / 2, at['y'] + at['height'] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 69, y)
        page.mouse.up()
        expect(separator).to_have_attribute('aria-valuenow', str(default_width + 69))
        page.wait_for_function(
            'expected => { const el = document.querySelector("[data-testid=teacher-grading-rail]"); return el && Math.abs(el.getBoundingClientRect().width - expected) <= 1; }',
            arg=default_width + 69,
        )
        separator.press('Enter')
        expect(separator).to_have_attribute('aria-valuenow', str(default_width))
        expect(note).to_have_value('Nhận xét thử: kéo vách không làm mất bản nháp')

        page.set_viewport_size({'width': 1024, 'height': 900})
        separator.press('End')
        expect(separator).to_have_attribute('aria-valuenow', str(int(1024 * .42)))
        assert content.bounding_box()['width'] >= 544
        page.set_viewport_size({'width': 375, 'height': 812})
        expect(separator).to_be_hidden()
        expect(rail).to_be_hidden()
        assert content.bounding_box()['width'] == 375
        assert desk.evaluate('el => el.scrollWidth') == 375
        expect(note).to_have_value('Nhận xét thử: kéo vách không làm mất bản nháp')
        assert not errors, errors
        print('PASS #101 keyboard/drag/button/reset bounds, intact draft, tablet and single-pane mobile')
        context.close()
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('build', type=Path, help='Demo build directory')
    check(parser.parse_args().build.resolve(strict=True))
