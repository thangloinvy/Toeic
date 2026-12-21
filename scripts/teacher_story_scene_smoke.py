"""Exercise the actual editor in Vite on port 4297. All writes stay inside the page."""
import argparse
import re
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4297'
FIXTURE = """
<script type="module">
  import React from '/node_modules/.vite/deps/react.js';
  import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
  import { dataService } from '/src/services/dataService.ts';
  import { ReadingBookEditorModal } from '/src/components/teacher/reading/ReadingBookEditorModal.tsx';
  import '/src/index.css';
  window.writes = [];
  dataService.upsertReadingBook = async (_, book) => {
    window.writes.push(book);
    return book;
  };
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(ReadingBookEditorModal, {
    open: true, teacherId: 'fixture', book: {id:'demo', title:'Hải đăng', status:'draft'},
    sections: [], activities: [], onReloadWorkspace: async () => {}, onNotify: () => {}
  }));
</script>
"""


def run(screenshot):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True,
            args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        page = browser.new_page(viewport={'width': 1440, 'height': 1024}, service_workers='block')
        page.add_init_script("Object.defineProperty(navigator, 'hardwareConcurrency', {value:8})")
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))

        def route(request):
            if not request.request.url.startswith(ORIGIN + '/'):
                return request.abort()
            if request.request.url != ORIGIN + '/':
                return request.continue_()
            response = request.fetch()
            html = re.sub(r'<script type="module" src="/src/main\.tsx(?:\?[^"]*)?"></script>', FIXTURE, response.text())
            assert FIXTURE in html
            request.fulfill(response=response, body=html)

        page.route('**/*', route)
        page.goto(ORIGIN + '/')
        if errors: raise AssertionError(errors)
        scene = page.get_by_role('region', name='StoryScene')
        select = scene.get_by_role('combobox')
        expect(select).to_have_value('auto', timeout=25000)
        select.select_option('hybrid')
        scene.scroll_into_view_if_needed()
        expect(scene.locator('img')).to_have_count(5)
        expect(scene.locator('canvas')).to_have_count(0)
        for label in ('Xem trước 3D', 'Phát lại'):
            scene.get_by_role('button', name=label).click()
            expect(scene.locator('[data-phase="opening"] canvas')).to_be_visible(timeout=20000)
            expect(scene.locator('[data-phase="settled"]')).to_have_count(1, timeout=15000)
            expect(scene.locator('canvas')).to_have_count(0)
        if screenshot:
            scene.screenshot(path=screenshot)
        assert not page.evaluate('window.writes.length')
        scene.get_by_text('Bộ ảnh nhiều lớp', exact=False).first.click()
        base = scene.get_by_role('textbox', name=re.compile('Lớp 3'))
        src = '/src/components/student/art/beacon/base.svg'
        base.fill(src)
        expect(scene.locator('img')).to_have_count(1)
        select.select_option('static')
        expect(scene.locator('.fc-scene-halo')).to_have_css('animation-name', 'none')
        select.select_option('book3d')
        expect(scene.locator('.fc-scene-layer')).to_have_count(0)
        select.select_option('layered')
        expect(scene.locator('.fc-scene-layer--base')).to_have_attribute('src', src)
        select.select_option('hybrid')
        page.emulate_media(reduced_motion='reduce')
        scene.get_by_role('button', name='Xem trước 3D').click()
        expect(scene.get_by_role('status')).to_contain_text('Giảm chuyển động')
        expect(scene.locator('canvas')).to_have_count(0)
        page.get_by_role('button', name='Lưu thông tin sách').click()
        page.wait_for_function('window.writes.length === 1')
        saved = page.evaluate('window.writes[0].story_scene_layers')
        assert saved['mode'] == 'hybrid' and saved['base_url'] == src
        assert not errors, errors
        print('PASS teacher StoryScene modes, manual replay, reduced motion, custom art and save')
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--screenshot')
    run(parser.parse_args().screenshot)
