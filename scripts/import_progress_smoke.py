"""Verify real import UI progress against delayed local-only service fixtures."""
import argparse
import io
import random
import re
import struct
import zlib
import zipfile

from playwright.sync_api import expect, sync_playwright

from import_review_smoke import BOOT, READING_TEXT

JOBS = """
  fixture.writes = [];
  fixture.media = [];
  fixture.closed = 0;
  const inflight = {};
  function hold(key, extra) {
    return new Promise((resolve, reject) => { inflight[key] = { resolve, reject, extra }; });
  }
  dataService.uploadReadingMediaImage = (book, name, blob, inline) => {
    fixture.media.push(name);
    return hold('media', inline);
  };
  dataService.importReadingBookBulk = (teacher, draft) => {
    fixture.writes.push(draft);
    return hold('write', {book: {id: 'fixture-ack', title: draft.title}, sectionsAdded: draft.sections.length,
      activitiesAdded: draft.sections.flatMap(s => s.activities).length, firstSectionId: 'fixture-section'});
  };
  dataService.bulkApplyReadingAnswerKeys = input => {
    fixture.writes.push(input);
    return hold('write', {updated_count: 1, created_sections_count: 1, created_activities_count: 1, regraded_submissions_count: 0});
  };
  fixture.resolve = (key, mode) => {
    const op = inflight[key]; delete inflight[key];
    op.resolve(mode === 'stored' ? 'https://example.invalid/confirmed.webp' : op.extra);
  };
  fixture.reject = (key, message) => {
    const op = inflight[key]; delete inflight[key];
    op.reject(new Error(message));
  };
"""
BOOT_JOBS = BOOT.replace("  const reading =", JOBS + "\n  const reading =").replace(
    "onApplied: async () => {}, onNotify: () => {}", "onApplied: () => hold('refresh'), onNotify: () => {}"
).replace(
    "onClose: () => {}, onImportedToeic: (items, mode) => fixture.calls.push({items, mode})",
    "onClose: () => { fixture.closed++; }, onImportedReading: () => hold('refresh')"
)


def fixture_zip():
    width, height = 420, 336
    rng = random.Random(44)

    def png_chunk(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))

    rows = b''.join(b'\x00' + rng.randbytes(width * 3) for _ in range(height))
    png = b'\x89PNG\r\n\x1a\n' + png_chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
    png += png_chunk(b'IDAT', zlib.compress(rows, 1)) + png_chunk(b'IEND', b'')
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w') as archive:
        archive.writestr('full.md', '# Fixture book\n\n## Chapter 1\n\n' + (
            'In the classroom the reading activity introduces a short passage to help learners understand the main idea. ' * 8
        ) + '\n\n![Map](images/map.png)\n\n![Building](images/building.png)\n')
        archive.writestr('images/map.png', png)
        archive.writestr('images/building.png', png)
    return output.getvalue()


def settle(page, op, mode=None):
    page.evaluate('args => window.__importFixture.resolve(...args)', [op, mode])


def reject(page, op, message):
    page.evaluate('args => window.__importFixture.reject(...args)', [op, message])


def check(origin, width):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': width, 'height': 900 if width >= 768 else 844},
                                      service_workers='block', reduced_motion='reduce')
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda err: print('Browser fixture error:', err))
        for name in ('/reading-fixture', '/reading-import-fixture'):
            page.route(origin + name, lambda route: route.fulfill(
                content_type='text/html',
                body='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'
                '<script type="module" src="/@vite/client"></script><script type="module">'
                'import Runtime from "/@react-refresh"; Runtime.injectIntoGlobalHook(window);'
                'window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;'
                'window.__vite_plugin_react_preamble_installed__=true;'
                '</script><link rel="stylesheet" href="/src/index.css"></head><body><div id="root"></div>'+BOOT_JOBS+'</body></html>'
            ))

        page.goto(origin + '/reading-import-fixture')
        page.locator('input[type=file]').first.set_input_files(
            {'name': 'fixture.zip', 'mimeType': 'application/zip', 'buffer': fixture_zip()})
        expect(page.get_by_label('Văn bản nguồn nhập hàng loạt')).to_have_value(re.compile(r'images/map.png'))
        page.get_by_role('button', name='Phân tích & Xem trước', exact=True).click()
        submit = page.get_by_role('button', name=re.compile(r'^Lưu toàn bộ vào hệ thống'))
        expect(submit).to_be_enabled()
        submit.click()
        job = page.get_by_test_id('import-job-progress')
        meter = job.get_by_role('progressbar', name='Số ảnh đã xử lý')
        expect(job).to_have_attribute('data-stage', 'media')
        expect(meter).to_have_attribute('max', '2')
        expect(meter).to_have_attribute('value', '0')
        expect(page.locator('fieldset')).to_have_attribute('disabled', '')
        expect(page.get_by_role('checkbox', name=re.compile('map.png'))).to_be_disabled()
        expect(job.locator('[data-state=transferring]')).to_have_count(1)
        page.keyboard.press('Escape')
        assert page.evaluate('window.__importFixture.closed') == 0
        settle(page, 'media', 'stored')
        expect(meter).to_have_attribute('value', '1')
        expect(job.locator('[data-state=transferring]')).to_have_count(1)
        reject(page, 'media', 'Ảnh kiểm thử bị lỗi')
        expect(job).to_have_attribute('data-stage', 'failed')
        expect(job.locator('[data-state=failed]')).to_contain_text('building.png')
        expect(job).to_contain_text('Ảnh kiểm thử bị lỗi')
        assert page.evaluate('window.__importFixture.writes.length') == 0

        submit.click()
        expect(meter).to_have_attribute('value', '1')
        expect(job.locator('[data-state=transferring]')).to_have_count(1)
        settle(page, 'media', 'inline')
        expect(meter).to_have_attribute('value', '2')
        expect(job.locator('[data-state=inline]')).to_contain_text('không lưu lên Storage')
        expect(job).to_have_attribute('data-stage', 'writing')
        expect(job).not_to_contain_text('Đã lưu sách')
        expect(page.locator('fieldset')).to_have_attribute('disabled', '')
        assert page.evaluate('window.__importFixture.media') == ['map.png', 'building.png', 'building.png']
        assert page.evaluate('window.__importFixture.writes.length') == 1
        draft_text = page.evaluate('window.__importFixture.writes[0].sections.map(s => s.content_markdown).join()')
        assert 'https://example.invalid/confirmed.webp' in draft_text and 'data:image/' in draft_text
        settle(page, 'write')
        expect(job).to_have_attribute('data-stage', 'refresh')
        expect(job).to_contain_text('Đã lưu')
        reject(page, 'refresh', 'Không thể làm mới fixture')
        expect(job).to_have_attribute('data-stage', 'failed')
        expect(job).to_contain_text('Đã lưu sách. Chưa cập nhật được danh sách.')
        expect(submit).to_be_disabled()
        assert page.evaluate('window.__importFixture.writes.length') == 1
        assert page.evaluate('document.documentElement.scrollWidth') <= width

        page.goto(origin + '/reading-fixture')
        page.get_by_label('Văn bản Answer Key gốc').fill(READING_TEXT)
        page.get_by_role('button', name='Phân tích & Xem trước (2)').click()
        apply = page.get_by_role('button', name='Áp dụng bản xem trước (2 khối)')
        apply.click()
        expect(job).to_have_attribute('data-stage', 'writing')
        expect(job.get_by_role('progressbar')).to_have_count(0)
        expect(page.locator('fieldset')).to_have_attribute('disabled', '')
        reject(page, 'write', 'Không xác nhận được phản hồi RPC fixture')
        expect(job).to_have_attribute('data-stage', 'failed')
        expect(job).to_contain_text('Kiểm tra đáp án trong sách')
        expect(apply).to_be_disabled()
        assert page.evaluate('window.__importFixture.writes.length') == 1
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        print(f'PASS import progress at {width}px: actual counts, scoped failure, no duplicate retry and commit/refresh distinction')
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=4296)
    args = parser.parse_args()
    for px in (390, 1440):
        check(f'http://127.0.0.1:{args.port}', px)
