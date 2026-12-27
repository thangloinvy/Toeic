"""Run against local Vite. Only the isolated Demo context can be reached."""
import argparse
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


def check(page, origin, screenshots):
    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def capture(name):
        if screenshots:
            page.screenshot(path=screenshots / (name + '.png'))

    page.goto(origin)
    button('Vào ngay Cổng Giáo viên (Demo)').click()
    page.get_by_text('Giao bài & Kho đề', exact=True).click()
    bank = page.get_by_role('region', name='Kho đề', exact=True)
    rows = bank.get_by_role('list', name='Danh sách đề').get_by_role('listitem')
    search = bank.get_by_role('searchbox')
    expect(rows.first).to_be_visible()
    # Seed a second page independently of the demo catalogue size.
    page.evaluate('''async () => {
        const store = await import('/src/services/demoStore.ts');
        const snap = store.loadDemoSnapshot();
        const sample = snap.assignments.find(a => a.folder_id && a.status !== 'archived');
        for (let i = 0; i < 13; i++) {
            snap.assignments.push({...sample, id:'qa-page-' + i, title:'Pagination ' + i,
                code:'QA-PAGE-' + i, created_at:'2020-01-01T00:00:00Z'});
        }
        store.saveDemoSnapshot(snap);
    }''')
    page.reload()
    page.get_by_text('Giao bài & Kho đề', exact=True).click()
    expect(rows).to_have_count(12)
    initial_count = rows.count()
    assert initial_count >= 2
    page.wait_for_timeout(3500)
    for w in (1440, 1280, 1024, 768, 375):
        page.set_viewport_size({'width': w, 'height': 860})
        page.wait_for_timeout(160)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), w
        assert rows.first.bounding_box()['y'] < 500, w
        bell = page.get_by_test_id('topbar-pending-bell').bounding_box()
        left = page.get_by_role('button', name=re.compile(r'^Hệ:|^Lớp:')).all()
        for trigger in left:
            bounds = trigger.bounding_box()
            if bounds:
                assert bounds['x'] + bounds['width'] <= bell['x'] + 1, (w, bounds, bell)
        capture('bank-' + str(w))
    assert initial_count == 12
    button('Trang sau').click()
    expect(rows.first).to_contain_text('QA-PAGE-')
    expect(button('Trang trước')).to_be_enabled()
    bank.get_by_role('combobox', name='Phần thi TOEIC').select_option('5')
    expect(rows.first).to_contain_text('HW-460')
    expect(bank.get_by_text('LC-P23', exact=True)).to_have_count(0)
    button('Bỏ lọc phần thi').click()
    expect(rows).to_have_count(initial_count)
    page.evaluate('window.scrollTo(0, 0)')
    preview = page.locator('dialog.exam-preview')
    rows.first.get_by_title('Xem trước đề').click()
    expect(preview.get_by_role('heading', level=2)).not_to_be_empty()
    expect(preview.get_by_role('article')).to_have_count(6)
    expect(preview.get_by_text('HW-460', exact=True)).to_be_visible()
    for w in (375, 320, 768, 1024, 1440):
        page.set_viewport_size({'width': w, 'height': 860})
        page.evaluate('document.fonts.ready')
        assert preview.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), w
        capture('preview-' + str(w))
    switch = preview.get_by_role('switch', name='Hiện đáp án')
    correct = preview.locator('[data-correct=true]')
    expect(correct).to_have_count(6)
    switch.click()
    expect(correct).to_have_count(0)
    expect(preview.locator('.preview-explanation')).to_have_count(0)
    switch.click()
    expect(correct).to_have_count(6)
    preview.get_by_role('button', name='Ẩn giải thích').first.click()
    preview.get_by_role('button', name='Xem giải thích').first.click()
    preview.get_by_role('button', name='Sao chép link', exact=True).click()
    expect(preview.get_by_role('button', name='Đã chép link', exact=True)).to_be_visible()
    preview.get_by_role('navigation', name='Chuyển đến câu hỏi').get_by_role('button').last.click()
    expect(preview.get_by_role('article').last).to_be_focused()
    expect(preview.get_by_role('article').last).to_be_in_viewport()
    page.keyboard.press('Escape')
    expect(preview).to_have_count(0)
    # Desktop uses the split pane, where a double click opens the full preview.
    rows.nth(1).locator('.bank-split-row-btn').dblclick()
    page.set_viewport_size({'width': 960, 'height': 900})
    expect(preview.get_by_text('DRILL-P5', exact=True)).to_be_visible()
    capture('preview-mixed')
    preview.get_by_role('button', name=re.compile('^Sửa câu ')).first.click()
    editor = page.locator('.exam-editor')
    expect(editor.get_by_text('Đang sửa câu #1', exact=True)).to_be_in_viewport()
    button('Hủy').last.click()
    expect(editor).to_have_count(0)
    rows.filter(has_text='B2-01-P5-Walls').get_by_title('Xem trước đề').click()
    expect(preview.locator('.preview-kicker').first).to_contain_text('Incomplete Sentences')
    capture('preview-grammar')
    preview.get_by_role('button', name='Kho đề', exact=True).click()
    rows.filter(has_text='B2-02-P7-Evidence').get_by_title('Xem trước đề').click()
    expect(preview.locator('.preview-passage')).to_have_count(1)
    expect(preview.locator('.preview-warning')).to_have_count(0)
    preview.get_by_role('button', name='Kho đề', exact=True).click()
    button('Nhập đề').click()
    importer = page.get_by_text(re.compile('Nhập hàng loạt thông minh'))
    expect(importer.first).to_be_visible()
    page.keyboard.press('Escape')
    expect(importer).to_have_count(0)
    expect(editor).to_be_visible()
    page.keyboard.press('Escape')
    expect(editor).to_have_count(0)
    print('PASS preview layouts, answers, explanation, copy, edit and smart import')
    page.set_viewport_size({'width': 375, 'height': 860})
    page.emulate_media(color_scheme='dark', reduced_motion='reduce')
    button('Thao tác khác với HW-460').press('Enter')
    expect(rows.first.get_by_role('button', name='Đáp án')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    button('Thao tác khác với HW-460').press('Space')
    search.fill('bay part')
    expect(rows.first).to_contain_text('HW-460')
    search.fill('not-a-title-000')
    reset = bank.get_by_role('button', name=re.compile('^Bỏ từ khóa'))
    expect(reset).to_be_visible()
    page.wait_for_timeout(250)
    capture('empty')
    reset.press('Enter')
    expect(search).to_be_focused()
    expect(rows).to_have_count(initial_count)
    bank.get_by_role('button', name='Thư mục', exact=True).click()
    bank.get_by_role('button', name='Chưa phân loại', exact=False).click()
    expect(rows).to_have_count(1)
    button('Tất cả thư mục').click()
    expect(rows).to_have_count(initial_count)
    print('PASS layouts, keyboard actions, empty search, folder scope')

    rows.nth(1).get_by_role('button', name=re.compile('^Theo dõi')).click()
    progress = page.get_by_role('combobox').filter(has=page.locator('option', has_text='DRILL-P5'))
    expect(progress.locator('option:checked')).to_contain_text('DRILL-P5')
    page.keyboard.press('Escape')
    rows.first.get_by_role('button', name=re.compile('^Theo dõi')).click()
    expect(progress.locator('option:checked')).to_contain_text('HW-460')
    page.keyboard.press('Escape')
    print('PASS progress dialog follows the selected assignment on reopen')

    button('Tạo đề').click()
    editor = page.locator('.exam-editor')
    expect(editor.get_by_text('Chưa chọn người nhận')).to_be_visible()
    capture('compose-mobile')
    assert editor.evaluate('e => e.parentElement.scrollWidth <= e.parentElement.clientWidth + 1')
    page.set_viewport_size({'width': 1440, 'height': 930})
    page.emulate_media(color_scheme='light', reduced_motion='no-preference')
    page.get_by_label('Tên đề', exact=True).fill('Đề kiểm tra tháng 12')
    page.get_by_label('Mã đề', exact=True).fill('QA-BANK')
    page.get_by_label('Hạn nộp', exact=True).fill('2030-12-20T20:30')
    editor.get_by_role('button', name='Toeic 600', exact=True).click()
    expect(editor.get_by_role('status')).to_contain_text('Toeic 600')
    capture('compose')
    editor.get_by_role('button', name='Toeic 600', exact=True).click()
    expect(editor.get_by_text('Chưa chọn người nhận')).to_be_visible()
    editor.get_by_role('button', name='Toeic 600', exact=True).click()
    button('Chọn tất cả chưa vượt qua').click()
    button('+ Thêm vào đề').click()
    expect(button('Lưu bản nháp')).to_be_enabled()
    editor.get_by_role('button', name=re.compile(r'^Xem trước \(')).click()
    expect(preview.get_by_text('Đề kiểm tra tháng 12', exact=True)).to_be_visible()
    preview.get_by_role('button', name='Soạn đề').click()
    expect(page.get_by_label('Mã đề', exact=True)).to_have_value('QA-BANK')
    page.set_viewport_size({'width': 960, 'height': 930})
    button('Lưu bản nháp').click()
    draft = rows.filter(has_text='QA-BANK')
    expect(draft).to_contain_text('Bản nháp')
    expect(draft).to_contain_text('Toeic 600')
    bank.get_by_role('button', name='Đóng thông báo').click()
    draft.get_by_title('Xem trước đề').click()
    preview.get_by_role('button', name='Giao đề').click()
    expect(button('Xác nhận giao đề')).to_be_visible()
    expect(page.get_by_label('Xóa dữ liệu làm bài cũ')).not_to_be_checked()
    button('Hủy').click()
    expect(draft).to_contain_text('Bản nháp')
    button('Sửa đề QA-BANK').click()
    expect(page.get_by_label('Hạn nộp', exact=True)).to_have_value('2030-12-20T20:30')
    button('Hủy').click()
    search.fill('de kiem tra thang 12')
    expect(rows).to_have_count(1)
    button('Bảng Kanban').click()
    capture('board')
    page.get_by_title('Chuyển sang "Đang giao"').click()
    confirm = button('Xác nhận giao đề')
    expect(confirm).to_be_visible()
    expect(page.get_by_label('Xóa dữ liệu làm bài cũ')).not_to_be_checked()
    button('Hủy').click()
    button('Danh sách').click()
    draft.get_by_role('button', name='Giao đề').click()
    capture('confirm')
    confirm.click()
    expect(draft).to_contain_text('Đang giao')
    bank.get_by_role('button', name='Đóng thông báo').click()
    draft.get_by_role('button', name='Sao chép link').click()
    expect(draft).to_contain_text('Đã chép')
    button('Thao tác khác với QA-BANK').click()
    draft.get_by_role('button', name='Lưu trữ', exact=True).click()
    expect(draft).to_contain_text('Lưu trữ')
    bank.get_by_role('group', name='Trạng thái đề').get_by_text('Lưu trữ').click()
    expect(rows).to_have_count(1)
    draft.get_by_role('button', name='Về bản nháp').click()
    expect(rows).to_have_count(0)
    bank.get_by_role('button', name='Bỏ trạng thái để xem 1 đề').click()
    expect(draft).to_contain_text('Bản nháp')
    print('PASS create, local deadline, publish from list and cancel from board, copy, archive, restore')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=5173)
    parser.add_argument('--screenshots', type=Path)
    args = parser.parse_args()
    origin = f'http://127.0.0.1:{args.port}'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 930}, service_workers='block',
                                      locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', permissions=['clipboard-write'])
        context.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else r.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        try:
            check(page, origin, args.screenshots)
            assert not errors, errors
        except Exception:
            if args.screenshots:
                page.screenshot(path=args.screenshots / 'failure.png')
            print(errors)
            raise
        finally:
            browser.close()
