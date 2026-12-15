"""Smoke-test the three teacher surfaces with local synthetic demo data only."""
import argparse
from pathlib import Path
import re
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://toeic-demo.test'


def check_landing(root, screenshots):
    def serve(route):
        url = urlparse(route.request.url)
        local = (root / unquote(url.path).lstrip('/')).resolve()
        if route.request.method != 'GET' or url.netloc != 'toeic-demo.test' or not local.is_relative_to(root):
            return route.abort()
        return route.fulfill(path=str(local if local.is_file() else root / 'index.html'))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        for width, height in [(320, 800), (390, 844), (1586, 992)]:
            context = browser.new_context(viewport={'width': width, 'height': height}, service_workers='block',
                                          reduced_motion='reduce', locale='vi-VN')
            context.route('**/*', serve)
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.set_default_timeout(15000)
            page.goto(ORIGIN + '/')
            page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
            home = page.get_by_test_id('teacher-work-center')
            expect(home.get_by_role('heading', name='Hôm nay cần chấm gì?')).to_be_visible()
            expect(home.get_by_text('2 bài cần chấm tay · 6 bài cần kiểm tra', exact=True)).to_be_visible()
            expect(home.get_by_test_id('teacher-inbox-scope')).to_have_text('Tất cả lớp')
            expect(page.get_by_test_id('teacher-queue-preview').get_by_role('listitem')).to_have_count(3)
            primary = home.get_by_test_id('inbox-next-priority')
            expect(primary).to_be_in_viewport(ratio=1)
            assert primary.bounding_box()['height'] >= 44
            assert page.evaluate('document.documentElement.scrollWidth') == width
            assert primary.evaluate('el => getComputedStyle(el).backgroundColor') == 'rgb(254, 223, 23)'
            assert home.get_by_test_id('teacher-priority-hero').evaluate("el => getComputedStyle(el).backgroundColor") == 'rgb(13, 33, 67)'
            if screenshots and width > 320:
                expect(page.get_by_text(re.compile(r'^Xin chào Cô Lan Anh'))).to_be_hidden(timeout=8000)
                page.screenshot(path=str(screenshots / f'teacher-priority-{width}.png'), animations='disabled')

            revue = home.get_by_test_id('teacher-review-filter')
            revue.click()
            expect(revue).to_have_attribute('aria-pressed', 'true')
            expect(primary).to_have_text('Kiểm tra bài tiếp theo')
            revue.click()
            expect(primary).to_have_text('Chấm bài tiếp theo')
            filters = page.get_by_test_id('teacher-inbox-filters')
            status = filters.get_by_label('Trạng thái bài nộp', exact=True)
            expect(status).to_be_hidden()
            filters.locator('summary').focus()
            page.keyboard.press('Enter')
            expect(status).to_be_visible()
            status.select_option('reviewed_completed')
            expect(primary).to_have_count(0)
            expect(home.get_by_role('button', name='Xem bài đang chờ')).to_be_visible()
            filters.get_by_role('button', name='Đặt lại bộ lọc hộp thư').click()
            expect(primary).to_have_text('Chấm bài tiếp theo')
            filters.locator('summary').click()

            if width == 1586:
                class_control = page.get_by_role('button', name=re.compile(r'^Lớp:'))
                class_control.click()
                expect(page.get_by_role('menu')).to_be_visible()
                class_control.press('Escape')
                expect(page.get_by_role('menu')).to_have_count(0)
                expect(class_control).to_be_focused()
                class_control.click()
                expect(page.get_by_role('menu')).to_be_visible()
                class_control.press('ArrowDown')
                class_control.press('ArrowDown')
                class_control.press('Enter')
                expect(home.get_by_test_id('teacher-inbox-scope')).to_contain_text('PHÚC & NGỌC')
                expect(home.get_by_text('0 bài cần chấm tay · 0 bài cần kiểm tra', exact=True)).to_be_visible()
                expect(primary).to_have_count(0)
                page.get_by_role('button', name='Xem tất cả lớp', exact=True).click()
                expect(home.get_by_test_id('teacher-inbox-scope')).to_have_text('Tất cả lớp')
                expect(primary).to_be_visible()

            page.get_by_test_id('teacher-open-queue').click()
            expect(page.get_by_role('heading', name='Hộp thư chấm bài', exact=True)).to_be_focused()
            queue = page.get_by_test_id('teacher-flat-queue')
            expect(queue.locator('ol > li')).to_have_count(8)
            search = page.get_by_label('Tìm học viên, bài làm trên trang này', exact=True)
            search.fill('DOES NOT EXIST')
            expect(queue.get_by_text('Không tìm thấy học viên hoặc bài làm khớp trên trang này.')).to_be_visible()
            search.fill('ellis island')
            expect(queue.get_by_role('button', name='Mở bài chấm').first).to_be_visible()
            search.clear()
            expect(queue.locator('ol > li')).to_have_count(8)
            assert page.evaluate('document.documentElement.scrollWidth') == width
            if screenshots and width > 320:
                page.mouse.move(width - 2, height - 2)
                page.keyboard.press('Escape')
                expect(page.get_by_role('menu')).to_have_count(0)
                page.evaluate('document.activeElement.blur(); window.scrollTo(0, 0)')
                page.screenshot(path=str(screenshots / f'teacher-flat-{width}.png'), animations='disabled')

            row_action = queue.get_by_role('button', name='Mở bài chấm').first
            if width == 1586:
                # A mouse-hover class menu must not steal Enter from the focused queue action.
                page.get_by_role('button', name=re.compile(r'^Lớp:')).hover()
                expect(page.get_by_role('menu')).to_be_visible()
            row_action.focus()
            expect(row_action).to_be_focused()
            assert row_action.evaluate('el => getComputedStyle(el).outlineStyle') == 'solid'
            page.keyboard.press('Enter')
            desk = page.get_by_test_id('teacher-grading-desk')
            expect(desk.get_by_role('heading', name='Bàn chấm bài')).to_be_focused()
            expect(desk.get_by_role('button', name='Đóng bàn chấm', exact=True)).to_be_visible()
            rail = desk.get_by_test_id('teacher-grading-rail')
            if width == 1586:
                expect(rail).to_be_visible()
                expect(rail.locator('[aria-current=true]')).to_contain_text('Huy')
            else:
                expect(rail).to_be_hidden()
            assert desk.evaluate('el => el.scrollWidth') == width
            if screenshots and width > 320:
                page.screenshot(path=str(screenshots / f'teacher-desk-{width}.png'), animations='disabled')

            note = desk.get_by_placeholder(re.compile('Nhập nhận xét tổng kết'))
            expect(note).to_be_visible()
            note.fill('Nhận xét thử cần giữ lại')
            if width == 1586:
                next_reader = rail.get_by_role('button', name=re.compile(r'Minh Khôi Đọc mở rộng'))
                expect(next_reader).to_be_enabled()
                next_reader.click()
                expect(rail.locator('[aria-current=true]')).to_contain_text('Minh Khôi')
                rail.get_by_role('button', name=re.compile(r'^Huy Đọc mở rộng · Cần chấm tay')).click()
                expect(note).to_have_value('Nhận xét thử cần giữ lại')
            desk.get_by_role('heading', name='Bàn chấm bài').focus()
            page.keyboard.press('Escape')
            expect(desk).to_have_count(0)
            expect(row_action).to_be_focused()
            row_action.click()
            expect(note).to_have_value('Nhận xét thử cần giữ lại')
            desk.get_by_role('button', name='Đóng bàn chấm', exact=True).click()

            if width == 1586:
                bell = page.get_by_test_id('topbar-pending-bell')
                bell.click()
                expect(page.get_by_test_id('topbar-pending-bell-popover')).to_be_visible()
                page.keyboard.press('Escape')
                expect(page.get_by_test_id('topbar-pending-bell-popover')).to_be_hidden()
            assert not errors, errors
            print(f'PASS teacher priority, flat queue and grader at {width}px: filters, keyboard, draft and no page errors')
            context.close()
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('build', type=Path, help='Path of demo Vite build')
    parser.add_argument('--screenshots', type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    check_landing(args.build.resolve(strict=True), args.screenshots)
