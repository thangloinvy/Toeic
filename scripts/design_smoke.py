"""Check the Fluency Coach design roles in an isolated local demo Chrome profile."""
import argparse
import json
import re
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

def contrast(foreground, background):
    def luminance(rgb):
        values = [int(rgb[i:i + 2], 16) / 255 for i in (1, 3, 5)]
        channels = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in values]
        return sum(v * w for v, w in zip(channels, (.2126, .7152, .0722)))
    light, dark = sorted((luminance(foreground), luminance(background)), reverse=True)
    return (light + .05) / (dark + .05)

def check_contrast():
    root = Path('src/styles/tokens.css').read_text().split(':root {', 1)[1].split('}', 1)[0]
    tokens = dict(re.findall(r'--fc-([\w-]+): ([^;]+);', root))

    def color(role):
        value = tokens[role]
        if value.startswith('var(--fc-') and value.endswith(')'):
            return color(value[len('var(--fc-'):-1])
        assert re.fullmatch(r'#[0-9a-fA-F]{6}', value), (role, value)
        return value.lower()

    normal = [
        ('study-text', 'study-paper'), ('study-text', 'study-surface'),
        ('study-muted', 'study-paper'), ('study-muted', 'study-workspace'),
        ('study-primary', 'study-selected'), ('study-on-primary', 'study-primary'),
        ('study-on-primary', 'study-hover'), ('study-on-primary', 'study-pressed'),
        ('study-success-ink', 'study-success-bg'), ('study-error', 'study-error-bg'),
        ('study-pending', 'study-pending-bg'), ('explore-text', 'explore-surface'),
        ('explore-muted', 'explore-canvas'), ('explore-muted', 'explore-surface'),
        ('explore-on-gold', 'explore-gold'), ('explore-gold', 'explore-surface'),
    ]
    nontext = [('study-control', 'study-surface'), ('study-control', 'study-paper'),
               ('study-primary', 'study-paper'), ('explore-gold', 'study-rail')]
    for pairs, minimum in ((normal, 4.5), (nontext, 3)):
        for a, b in pairs:
            ratio = contrast(color(a), color(b))
            assert ratio >= minimum, f'{a} against {b}: {ratio:.2f} < {minimum}'
    print(f'PASS  {len(normal)} text roles and {len(nontext)} control/focus roles meet contrast thresholds')

def assert_no_overflow(page, expected_width):
    assert page.locator('html').evaluate('el => el.scrollWidth') <= expected_width

def design_rgb(token):
    baseline = json.loads(Path('tests/design-system/figma-baseline.json').read_text())
    color = baseline['tokens']['--fc-' + token].lstrip('#')
    return 'rgb({}, {}, {})'.format(*(int(color[i:i+2], 16) for i in (0, 2, 4)))


def check_app(origin, captures):
    check_contrast()
    with sync_playwright() as play:
        browser = play.chromium.launch(channel='chrome', headless=True)
        for width in (320, 390, 1440):
            context = browser.new_context(
                viewport={'width': width, 'height': 900 if width >= 768 else 844},
                reduced_motion='reduce' if width == 320 else 'no-preference',
                service_workers='block',
                locale='vi-VN',
            )
            context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
            page = context.new_page()
            page.goto(origin + '/student')
            field = page.get_by_label('Mã PIN học sinh', exact=True)
            expect(field).to_be_visible()
            action = page.get_by_role('button', name='Vào Cổng Học sinh')
            expect(action).to_be_disabled()
            field.fill('4601')
            expect(action).to_be_enabled()
            page.keyboard.press('Tab')
            action.focus()
            assert action.evaluate("el => getComputedStyle(el).outlineStyle") == 'solid'
            assert float(action.evaluate("el => parseFloat(getComputedStyle(el).minHeight)")) >= 44
            if width == 320:
                assert action.evaluate("el => getComputedStyle(el).transitionDuration") in ('0s', '1e-05s')
            if width == 1440:
                wait_color = "expected => getComputedStyle(document.querySelector('button[type=submit]')).backgroundColor === expected"
                page.mouse.move(0, 0)
                page.wait_for_function(wait_color, arg=design_rgb('study-primary'))
                action.hover()
                page.wait_for_function(wait_color, arg=design_rgb('study-hover'))
                page.mouse.down()
                page.wait_for_function(wait_color, arg=design_rgb('study-pressed'))
                # Release outside the control to avoid submitting the form before the screenshot.
                page.mouse.move(0, 0)
                page.mouse.up()
            if width == 1440:
                index = page.get_by_role('heading', name='Đăng nhập bằng Mã PIN', exact=True)
                expect(index).to_be_visible()
                assert index.evaluate("el => getComputedStyle(el).color") == design_rgb('study-text')
                if captures:
                    page.screenshot(path=captures / '01-student-entry-desktop.png', animations='disabled')
            action.click()
            hero = page.get_by_test_id('daily-guided-session-hero')
            expect(hero).to_be_visible()
            expect(hero.get_by_text(re.compile(r'^Chào .+'))).to_be_visible()
            expect(hero.get_by_role('heading', level=1, name=re.compile('Weakness Drill'))).to_be_visible()
            expect(hero.get_by_role('button', name='Bắt đầu làm ngay', exact=True)).to_be_visible()
            expect(hero.locator('.fc-signal')).to_have_count(0)
            next_task = hero.get_by_test_id('recommended-task')
            expect(page.get_by_test_id('recommended-task')).to_have_count(1)
            assert next_task.evaluate("el => getComputedStyle(el).backgroundColor") == design_rgb('explore-gold')
            expect(next_task).to_be_in_viewport(ratio=1)
            assert next_task.bounding_box()['height'] >= 44
            feed = page.get_by_role('region', name='Bài tập của em', exact=True)
            expect(feed.get_by_role('heading', name='Bài tập của em', exact=True)).to_be_visible()
            filters = feed.get_by_role('group', name='Lọc bài tập theo trạng thái')
            expect(filters.get_by_role('button', name=re.compile(r'^Cần làm \d+$'))).to_have_attribute('aria-pressed', 'true')
            redo = filters.get_by_role('button', name=re.compile(r'^Cần sửa \d+$'))
            redo.click()
            expect(redo).to_have_attribute('aria-pressed', 'true')
            expect(filters.get_by_role('button', name=re.compile(r'^Đã xong \d+$'))).to_be_visible()
            assert_no_overflow(page, width)
            if width < 768:
                dock = page.get_by_role('navigation', name='Điều hướng di động')
                expect(dock.get_by_role('button', name=re.compile(r'^Hôm nay(?:, \d+ mục)?$'))).to_have_attribute('aria-current', 'page')
                assert not page.locator('.fc-notched-orb').count()
                toggle = page.get_by_role('button', name='Mở bảng tùy chọn')
                drawer = page.locator('[inert][aria-hidden="true"]')
                assert drawer.count() >= 1
                toggle.click()
                expect(page.get_by_role('button', name='Đóng bảng tùy chọn')).to_be_focused()
                page.keyboard.press('Escape')
                expect(toggle).to_be_focused()
            if captures and width == 390:
                page.screenshot(path=captures / '02-today-mobile.png', animations='disabled')
            if width == 390:
                page.goto(origin + '/exam/DRILL-P5')
                page.get_by_role('button', name='Bắt đầu làm bài', exact=True).click()
                assert not page.locator('.fc-signal').count()
                expect(page.get_by_role('heading', name=re.compile('Luyện tập|Drill|Part|TOEIC', re.I)).first).to_be_visible()
                page.get_by_role('button', name='Nộp bài', exact=True).first.click()
                dialog = page.get_by_role('dialog', name='Xác nhận nộp bài?')
                expect(dialog).to_be_visible()
                expect(dialog.get_by_role('button', name='Quay lại câu chưa làm')).to_be_focused()
                if captures:
                    page.screenshot(path=captures / '03-exam-dialog-mobile.png', animations='disabled')
                page.keyboard.press('Escape')
                expect(dialog).not_to_be_visible()
                expect(page.get_by_role('button', name='Nộp bài', exact=True).first).to_be_focused()
                assert_no_overflow(page, width)
            print(f'PASS  student entry and Today at {width}px; next action fully visible')
            context.close()
        context = browser.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
        page = context.new_page()
        page.goto(origin + '/')
        page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
        band = page.get_by_test_id('teacher-priority-hero')
        action = band.get_by_test_id('inbox-next-priority')
        expect(action).to_be_in_viewport(ratio=1)
        assert action.bounding_box()['height'] >= 44
        expect(band).to_have_attribute('data-surface', 'dark')
        gradient = band.evaluate("el => getComputedStyle(el).backgroundImage")
        assert 'linear-gradient' in gradient and design_rgb('study-text') in gradient and design_rgb('study-pressed') in gradient, gradient
        assert action.evaluate("el => getComputedStyle(el).backgroundColor") == design_rgb('study-surface')
        assert action.evaluate("el => getComputedStyle(el).color") == design_rgb('study-text')
        expect(band.get_by_test_id('teacher-open-queue')).to_be_visible()
        expect(page.get_by_role('group', name='Lối tắt lọc bài')).to_be_visible()
        expect(page.get_by_text('2 bài cần chấm tay · 6 bài cần kiểm tra', exact=True)).to_be_visible()
        assert_no_overflow(page, 1440)
        if captures:
            page.screenshot(path=captures / '04-inbox-desktop.png', animations='disabled')
        page.get_by_test_id('topbar-pending-bell').click()
        expect(page.get_by_test_id('topbar-pending-bell-popover')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_test_id('topbar-pending-bell-popover')).not_to_be_visible()
        print('PASS  teacher inbox priority, queue count and bell dismissal')
        context.close()
        browser.close()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=4288)
    parser.add_argument('--screenshots', type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    check_app(f'http://127.0.0.1:{args.port}', args.screenshots)
