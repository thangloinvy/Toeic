"""Smoke-test the redesigned teacher Today, Inbox Queue, and Reading Paper Desk."""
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
        for width, height in [(320, 800), (390, 844), (1366, 768), (1586, 992)]:
            context = browser.new_context(
                viewport={'width': width, 'height': height},
                service_workers='block',
                reduced_motion='reduce',
                locale='vi-VN',
            )
            context.route('**/*', serve)
            page = context.new_page()
            errors = []
            scripts = []
            page.on('request', lambda req: scripts.append(urlparse(req.url).path) if req.resource_type == 'script' else None)
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.set_default_timeout(15000)
            page.goto(ORIGIN + '/')
            page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
            home = page.get_by_test_id('teacher-work-center')
            expect(home.get_by_role('heading', name='Hôm nay cần chấm gì?')).to_be_visible()
            expect(home.get_by_text('2 bài cần chấm tay · 6 bài cần kiểm tra', exact=True)).to_be_visible()
            expect(home.get_by_test_id('teacher-inbox-scope')).to_have_text('Tất cả lớp')
            preview = page.get_by_test_id('teacher-queue-preview')
            expect(preview.get_by_role('listitem')).to_have_count(5)
            assert not any(re.search(r'/(SubmissionReportView|TeacherReadingGradingModal|charts)-', path)
                           for path in scripts), 'Grading details should load only after selecting a submission'

            hero = home.get_by_test_id('teacher-priority-hero')
            primary = home.get_by_test_id('inbox-next-priority')
            open_queue_btn = home.get_by_test_id('teacher-open-queue')
            expect(primary).to_be_in_viewport(ratio=1)
            expect(open_queue_btn).to_be_in_viewport(ratio=1)
            expect(open_queue_btn).to_contain_text('Xem hàng đợi (8)')
            assert primary.bounding_box()['height'] >= 44
            assert open_queue_btn.bounding_box()['height'] >= 44
            assert page.evaluate('document.documentElement.scrollWidth') == width

            if width == 1366:
                hero_box = hero.bounding_box()
                primary_box = primary.bounding_box()
                queue_btn_box = open_queue_btn.bounding_box()
                print(f'1366x768 Today metrics: hero={hero_box["height"]:.1f}px (y={hero_box["y"]:.1f}), openQueueY={queue_btn_box["y"]:.1f}')
                assert hero_box['height'] <= 130, f'Hero too tall: {hero_box["height"]}'
                assert abs(primary_box['y'] - queue_btn_box['y']) <= 8, 'Xem hàng đợi must sit beside Chấm bài tiếp theo'
                alerts_toggle = page.get_by_test_id('momentum-alerts-toggle')
                if alerts_toggle.count() > 0:
                    expect(alerts_toggle).to_have_attribute('aria-expanded', 'false')
                    alerts_box = alerts_toggle.bounding_box()
                    preview_box = preview.bounding_box()
                    assert alerts_box['y'] > preview_box['y'] + preview_box['height'] - 2, 'Momentum alerts must sit below queue preview'
                    assert alerts_box['height'] <= 56, f'Collapsed momentum row too tall: {alerts_box["height"]}'
                    alerts_toggle.click()
                    expect(alerts_toggle).to_have_attribute('aria-expanded', 'true')
                    alerts_toggle.click()
                    expect(alerts_toggle).to_have_attribute('aria-expanded', 'false')

            if screenshots and width == 1366:
                expect(page.get_by_text(re.compile(r'^Xin chào Cô Lan Anh'))).to_be_hidden(timeout=8000)
                page.screenshot(path=str(screenshots / f'teacher-priority-{width}.png'), animations='disabled')

            revue = home.get_by_test_id('teacher-review-filter')
            revue.click()
            expect(revue).to_have_attribute('aria-pressed', 'true')
            expect(primary).to_have_text('Kiểm tra bài tiếp theo')
            revue.click()
            expect(primary).to_have_text('Tiếp tục Exercise 3')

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

            open_queue_btn.click()
            expect(page.get_by_role('heading', name='Hộp thư chấm bài', exact=True)).to_be_focused()
            queue = page.get_by_test_id('teacher-flat-queue')
            rows = queue.locator('tbody > tr.fc-queue-row')
            expect(rows).to_have_count(8)

            # Momentum alerts must NOT appear inside the grading queue view
            expect(page.get_by_test_id('momentum-alerts-section')).to_have_count(0)

            if width == 1366:
                first_row_box = rows.nth(0).bounding_box()
                fully_visible_count = 0
                for idx in range(rows.count()):
                    b = rows.nth(idx).bounding_box()
                    if b and b['y'] + b['height'] <= height:
                        fully_visible_count += 1
                print(f'1366x768 Queue metrics: firstRowY={first_row_box["y"]:.1f}px, rowH={first_row_box["height"]:.1f}px, fullyVisible={fully_visible_count}/8')
                assert first_row_box['y'] <= 320, f'First queue row starts too low: {first_row_box["y"]}px'
                assert fully_visible_count >= 6, f'Expected >= 6 full rows above 768px, got {fully_visible_count}'

            filters = page.get_by_test_id('teacher-inbox-filters')
            status = filters.get_by_label('Trạng thái bài nộp', exact=True)
            expect(status).to_be_hidden()
            filters.locator('summary').focus()
            page.keyboard.press('Enter')
            expect(status).to_be_visible()
            status.select_option('reviewed_completed')
            expect(queue.get_by_test_id('teacher-queue-empty-filtered')).to_be_visible()
            filters.get_by_role('button', name='Đặt lại bộ lọc').click()
            expect(rows).to_have_count(8)
            filters.locator('summary').click()

            search = page.get_by_label('Tìm học sinh, bài tập', exact=True)
            search.fill('DOES NOT EXIST')
            expect(queue.get_by_text('Không tìm thấy học sinh hoặc bài tập khớp trong lớp đang chọn.')).to_be_visible()
            search.fill('ellis island')
            expect(queue.get_by_role('button', name='Mở bài chấm').first).to_be_visible()
            search.clear()
            expect(rows).to_have_count(8)
            assert page.evaluate('document.documentElement.scrollWidth') == width

            if screenshots and width == 1366:
                page.mouse.move(width - 2, height - 2)
                page.keyboard.press('Escape')
                page.evaluate('document.activeElement.blur(); window.scrollTo(0, 0)')
                page.screenshot(path=str(screenshots / f'teacher-queue-{width}.png'), animations='disabled')

            row_action = queue.get_by_role('button', name='Mở bài chấm').first
            if width == 1586:
                page.get_by_role('button', name=re.compile(r'^Lớp:')).hover()
                expect(page.get_by_role('menu')).to_be_visible()
            row_action.focus()
            expect(row_action).to_be_focused()
            assert row_action.evaluate('el => getComputedStyle(el).outlineStyle') == 'solid'
            page.keyboard.press('Enter')

            desk = page.get_by_test_id('teacher-grading-desk')
            expect(desk.get_by_role('heading', name='Bàn chấm bài')).to_be_focused()
            expect(desk.get_by_role('button', name='Đóng bàn chấm', exact=True)).to_be_visible()
            if width <= 390:
                heading = desk.get_by_role('heading', name=re.compile(r'3\. RESEARCH: Find'))
                expect(heading).to_be_visible()
                box = heading.bounding_box()
                assert box['width'] > 220 and box['height'] < 240, f'Exercise heading squeezed: {box}'

            # Single non-duplicated studio title in top bar (student name first)
            heading_text = desk.get_by_test_id('studio-top-bar').inner_text()
            assert 'Huy' in heading_text, f'Expected student name first in header, got: {heading_text}'

            toolbars = desk.get_by_test_id('reading-question-toolbar')
            if toolbars.count() > 0:
                expect(toolbars).to_have_count(1)
                for btn_name in ['Sửa', 'Nhận xét', 'Thêm']:
                    btn = toolbars.get_by_role('button', name=re.compile(f'^{btn_name}'))
                    assert btn.bounding_box()['height'] >= 44, f'Toolbar button {btn_name} < 44px'
                # Verify More menu groups SRS, Paraphrase, Redo
                more_btn = toolbars.get_by_role('button', name='Thêm')
                more_btn.click()
                menu = desk.get_by_role('menu', name='Công cụ bổ sung')
                expect(menu.get_by_role('menuitem', name='Đẩy vào Từ vựng SRS')).to_be_visible()
                expect(menu.get_by_role('menuitemcheckbox', name='Đánh dấu bắt sửa')).to_be_visible()
                page.keyboard.press('Escape')
                expect(menu).to_have_count(0)

            verdict_btn = desk.get_by_role('button', name='✓ Đạt').first
            if verdict_btn.count() > 0 and verdict_btn.is_visible():
                assert verdict_btn.bounding_box()['height'] >= 44, 'Verdict button must be >= 44px'

            rail = desk.get_by_test_id('teacher-grading-rail')
            if width >= 1366:
                expect(rail).to_be_visible()
                expect(rail.locator('[aria-current=true]')).to_contain_text('Huy')
            else:
                expect(rail).to_be_hidden()
            assert desk.evaluate('el => el.scrollWidth') == width
            if screenshots and width == 1366:
                page.screenshot(path=str(screenshots / f'teacher-desk-{width}.png'), animations='disabled')

            note = desk.get_by_placeholder(re.compile('Nhập nhận xét tổng kết'))
            expect(note).to_be_visible()
            note.fill('Nhận xét thử cần giữ lại')
            if width >= 1366:
                next_reader = rail.get_by_role('button', name=re.compile(r'Minh Khôi.*Ellis Island'))
                expect(next_reader).to_be_enabled()
                next_reader.click()
                expect(rail.locator('[aria-current=true]')).to_contain_text('Minh Khôi')
                rail.get_by_role('button', name=re.compile(r'^Huy.*(Chấm dở|Chưa chấm)')).click()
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
            print(f'PASS teacher Today, Queue table & Paper Reading Desk at {width}x{height}')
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
