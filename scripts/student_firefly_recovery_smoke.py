"""Exercise recovery on a production build with fake network and PIN responses."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4277'
DB = 'http://127.0.0.1:54321'


def run(build, chromium=None, screenshots=None):
    build = build.resolve()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chromium, headless=True) if chromium else pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 320, 'height': 740}, service_workers='block')
        page = context.new_page()
        page.set_default_timeout(15000)

        def files(route):
            path = urlsplit(route.request.url).path
            entry = build / path.lstrip('/')
            if '.' not in Path(path).name:
                entry = build / 'index.html'
            if entry.is_file():
                return route.fulfill(path=entry)
            return route.abort()

        slow_requests = []
        requests = 0
        hang = False

        def db(route):
            nonlocal requests
            headers = {'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': '*'}
            if route.request.method == 'OPTIONS':
                return route.fulfill(status=204, headers=headers)
            requests += 1
            if hang:
                slow_requests.append(route)
                return
            route.fulfill(status=400, headers=headers, json={'code': 'P0001', 'message': 'Fixture: Mã PIN không chính xác'})

        context.route(ORIGIN + '/**', files)
        context.route(DB + '/**', db)

        def expect_art(kind):
            art = page.locator(f'[data-firefly="{kind}"]')
            expect(art).to_be_visible()
            expect(art.locator('img')).to_have_attribute('alt', '')
            page.wait_for_function('(kind) => document.querySelector(`[data-firefly="${kind}"] img`).naturalWidth === 480', arg=kind)
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            return art

        page.goto(ORIGIN + '/does-not-exist')
        expect(page.get_by_role('heading', name='Không tìm thấy trang')).to_be_visible()
        art = expect_art('not-found')
        expect(art.locator('[data-firefly-animated] svg')).to_be_attached()
        expect(page.get_by_role('link', name='Về trang chủ')).to_be_visible()
        if screenshots:
            page.screenshot(path=str(screenshots / '404-320.png'), animations='disabled')
            page.set_viewport_size({'width': 1440, 'height': 900})
            page.screenshot(path=str(screenshots / '404-1440.png'), animations='disabled')
            page.set_viewport_size({'width': 320, 'height': 740})
        page.emulate_media(reduced_motion='reduce')
        expect(art.locator('svg')).to_have_count(0)
        page.get_by_role('link', name='Về trang chủ').click()
        expect(page).to_have_url(ORIGIN + '/')

        page.goto(ORIGIN + '/student')
        pin = page.get_by_label('Mã PIN học sinh')
        pin.fill('9911')
        page.get_by_role('button', name='Vào Cổng Học sinh').click()
        expect(page.get_by_role('alert')).to_contain_text('Mã PIN')
        expect(page.locator('[data-firefly]')).to_have_count(0)

        context.set_offline(True)
        before_offline = requests
        pin.fill("9911")
        page.get_by_role('button', name='Vào Cổng Học sinh').click()
        expect(page.get_by_role('alert')).to_contain_text('Không có kết nối mạng')
        expect_art('offline')
        expect(pin).to_have_value('9911')
        expect(pin).to_have_attribute('aria-invalid', 'false')
        assert requests == before_offline
        if screenshots:
            page.screenshot(path=str(screenshots / 'mat-mang-320.png'), animations='disabled')

        context.set_offline(False)
        hang = True
        page.get_by_role('button', name='Thử kết nối lại').click()
        expect(page.get_by_role('button', name='Thử lại', exact=True)).to_be_visible(timeout=13500)
        expect_art('timeout')
        assert len(slow_requests) > 0
        expect(pin).to_have_value('9911')
        for request in slow_requests:
            request.abort()
        if screenshots:
            page.screenshot(path=str(screenshots / 'qua-han-320.png'), animations='disabled')

        hang = False
        page.get_by_role('button', name='Thử lại', exact=True).click()
        expect(page.get_by_role('alert')).to_contain_text('Mã PIN')
        expect(page.locator('[data-firefly]')).to_have_count(0)
        browser.close()
    print('PASS: 404 route and CTA, Lottie / reduced motion, wrong PIN isolation, offline and retry, real load deadline, retry recovery, and responsive layout.')


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('build', type=Path)
    cli.add_argument('--chromium')
    cli.add_argument('--screenshots', type=Path)
    args = cli.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(exist_ok=True, parents=True)
    run(args.build, args.chromium, args.screenshots)
