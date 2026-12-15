"""Smoke-test the teacher landing with synthetic demo data and no external network."""
import argparse
import re
from pathlib import Path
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
        for width, height in [(320, 800), (390, 844), (1440, 900)]:
            context = browser.new_context(viewport={'width': width, 'height': height}, service_workers='block',
                                          reduced_motion='reduce', locale='vi-VN')
            context.route('**/*', serve)
            page = context.new_page()
            page.set_default_timeout(10000)
            page.goto(ORIGIN + '/')
            page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
            center = page.get_by_test_id('teacher-work-center')
            expect(center.get_by_role('heading', name='Việc cần xử lý')).to_be_visible()
            expect(center.get_by_text('2 bài cần chấm tay · 6 bài cần kiểm tra', exact=True)).to_be_visible()
            expect(center.get_by_test_id('teacher-inbox-scope')).to_have_text('Tất cả lớp')
            primary = center.get_by_test_id('inbox-next-priority')
            expect(primary).to_be_in_viewport(ratio=1)
            assert primary.bounding_box()['height'] >= 44
            assert page.evaluate('document.documentElement.scrollWidth') == width
            assert primary.evaluate('el => getComputedStyle(el).backgroundColor') == 'rgb(254, 223, 23)'
            assert center.evaluate('el => getComputedStyle(el).backgroundColor') == 'rgb(128, 180, 227)'
            assert primary.evaluate('el => getComputedStyle(el.parentElement).backgroundColor') == 'rgb(13, 33, 67)'
            if screenshots and width != 320:
                page.screenshot(path=str(screenshots / f'teacher-work-center-{width}.png'), animations='disabled')

            review = center.get_by_test_id('teacher-review-filter')
            review.click()
            expect(review).to_have_attribute('aria-pressed', 'true')
            expect(primary).to_have_text('Kiểm tra bài tiếp theo')
            review.click()
            expect(primary).to_have_text('Chấm bài tiếp theo')
            filters = page.get_by_test_id('teacher-inbox-filters')
            status = filters.get_by_label('Trạng thái bài nộp', exact=True)
            expect(status).to_be_hidden()
            filters.locator('summary').focus()
            page.keyboard.press('Enter')
            expect(status).to_be_visible()
            status.select_option('reviewed_completed')
            expect(primary).to_have_count(0)
            expect(center.get_by_role('button', name='Xem bài đang chờ')).to_be_visible()
            filters.get_by_role('button', name='Đặt lại bộ lọc hộp thư').click()
            expect(primary).to_have_text('Chấm bài tiếp theo')
            filters.get_by_label('Kỹ năng', exact=True).select_option('reading')
            expect(center.get_by_text('Bài tiếp theo · Đọc mở rộng')).to_be_visible()
            filters.get_by_role('button', name='Đặt lại bộ lọc hộp thư').click()
            assert page.evaluate('document.documentElement.scrollWidth') == width

            if width == 1440:
                page.get_by_role('button', name=re.compile(r'^Lớp:')).click()
                page.get_by_role('menuitem', name=re.compile(r'^PHÚC & NGỌC')).click()
                expect(center.get_by_test_id('teacher-inbox-scope')).to_contain_text('PHÚC & NGỌC')
                expect(center.get_by_text('0 bài cần chấm tay · 0 bài cần kiểm tra', exact=True)).to_be_visible()
                expect(primary).to_have_count(0)
                expect(center.get_by_text('Không có bài cần xử lý trong phạm vi này.')).to_be_visible()
                page.get_by_role('button', name='Xem tất cả lớp', exact=True).click()
                expect(center.get_by_test_id('teacher-inbox-scope')).to_have_text('Tất cả lớp')
                expect(primary).to_be_visible()

            bell = page.get_by_test_id('topbar-pending-bell')
            bell.click()
            popover = page.get_by_test_id('topbar-pending-bell-popover')
            expect(popover).to_be_visible()
            box = popover.bounding_box()
            assert box['x'] >= 0 and box['x'] + box['width'] <= width
            page.keyboard.press('Escape')
            expect(popover).not_to_be_visible()

            page.keyboard.press('Tab')
            primary.focus()
            assert primary.evaluate('el => getComputedStyle(el).outlineStyle') == 'solid'
            page.keyboard.press('Enter')
            expect(page.get_by_role('button', name='Đóng bàn chấm', exact=True)).to_be_visible()
            print(f'PASS teacher command center at {width}px: drilldown, keyboard, bell and opens grader')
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
