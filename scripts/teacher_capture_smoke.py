"""Exercise selection → shared paraphrase → personal vocabulary in an isolated demo."""
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright

ROOT = Path('dist').resolve()
ORIGIN = 'http://toeic-demo.test'


def serve(route):
    url = urlparse(route.request.url)
    local = (ROOT / unquote(url.path).lstrip('/')).resolve()
    if route.request.method != 'GET' or url.netloc != 'toeic-demo.test' or not local.is_relative_to(ROOT):
        return route.abort()
    return route.fulfill(path=str(local if local.is_file() else ROOT / 'index.html'))


def capture(page, width):
    page.set_default_timeout(5000)
    page.goto(ORIGIN)
    page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
    page.get_by_test_id('teacher-open-queue').click()
    page.get_by_role('button', name='Mở bài chấm').first.click()
    desk = page.get_by_test_id('teacher-grading-desk')
    answer = desk.locator('[data-reading-question][data-selected="true"] [data-reading-answer]').first
    expect(answer).to_be_visible()
    expect(desk.locator('[data-selected="true"] [data-reading-q-heading]')).to_be_focused()

    def select_phrase():
        for close in page.get_by_role('button', name='Đóng thông báo').all():
            close.click()
        answer.scroll_into_view_if_needed()
        selected, x, y, right = answer.evaluate(r"""el => {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const node = walker.nextNode();
            const match = /[a-z]{3,}/i.exec(node.textContent);
            const range = new Range();
            range.setStart(node,match.index);
            range.setEnd(node,match.index+match[0].length);
            const rect = range.getBoundingClientRect();
            return [match[0],rect.left+1,rect.top+rect.height/2,rect.right-1];
        }""")
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(right, y, steps=8)
        page.mouse.up()
        bar = page.get_by_test_id('reading-selection-bar')
        expect(bar).to_be_visible()
        bounds = bar.bounding_box()
        assert bounds['x'] >= 0 and bounds['x'] + bounds['width'] <= width
        return selected, bar

    selected, bar = select_phrase()
    bar.get_by_role('button', name='Paraphrase').click()
    pair = page.get_by_role('dialog', name='Trích Paraphrase')
    expect(pair.get_by_label('Cụm gốc')).to_have_value(selected)
    assert pair.evaluate('el => el.scrollWidth <= el.clientWidth')
    pair.get_by_label('Ngữ cảnh gốc').fill('They put off the meeting.')
    pair.get_by_label('Câu diễn đạt lại').fill('They postponed the meeting.')
    for label, count in [('Ngữ cảnh gốc', 7), ('Câu diễn đạt lại', 9)]:
        box = pair.get_by_label(label)
        box.focus()
        box.evaluate('el => el.setSelectionRange(5,5)')
        for _ in range(count):
            box.press('Shift+ArrowRight')
    expect(pair.get_by_label('Cụm gốc')).to_have_value('put off')
    expect(pair.get_by_label('Cụm tương đương')).to_have_value('postponed')
    if os.environ.get('CAPTURE_PREVIEWS') and width == 1366:
        pair.screenshot(path='/tmp/teacher-capture-pair.png')
    expect(pair.get_by_label('Lưu cả ngữ cảnh')).not_to_be_checked()
    pair.get_by_label('Soạn thẻ từ vựng').check()
    save = pair.get_by_role('button', name='Lưu cặp và soạn thẻ')
    expect(save).to_be_disabled()
    pair.get_by_label('Tôi đã bỏ').check()
    save.click()
    card = page.get_by_role('dialog', name='Thêm từ vựng SRS')
    expect(card.get_by_label('Từ hoặc cụm từ')).to_have_value('put off')
    expect(card.get_by_label('Nghĩa hoặc cách diễn đạt tương đương')).to_have_value('postponed')
    expect(card.get_by_label('Câu ví dụ')).to_have_value('')
    student = card.get_by_role('combobox')
    assert 'Huy' in student.locator('option:checked').inner_text()
    student_id = student.input_value()
    if os.environ.get('CAPTURE_PREVIEWS') and width == 375:
        card.screenshot(path='/tmp/teacher-capture-srs.png')
    assert card.evaluate('el => el.scrollWidth <= el.clientWidth')
    card.get_by_label('Từ hoặc cụm từ').fill('put off QA')
    card.get_by_role('button', name='Thêm vào SRS').click()
    expect(card).not_to_be_visible()
    expect(desk).to_be_visible()

    def snapshot():
        return page.evaluate("JSON.parse(localStorage.getItem('toeic_cbt_platform_demo_v1'))")

    def cards():
        return [item for item in snapshot()['vocabCards'] if item['student_id'] == student_id and item['word'] == 'put off QA']

    assert snapshot()['paraphraseMappings'][0]['source_context_sentence'] is None
    assert len(cards()) == 1
    original = cards()[0]
    assert original['toeic_meaning'] == 'postponed'
    selected, bar = select_phrase()
    bar.get_by_role('button', name='SRS').click()
    expect(card.get_by_label('Từ hoặc cụm từ')).to_have_value(selected)
    card.get_by_label('Từ hoặc cụm từ').fill('PUT  OFF QA')
    meaning = card.get_by_label('Bổ sung nghĩa')
    meaning.fill('trì hoãn')
    meaning.press('Enter')
    expect(card).to_be_visible()
    expect(card.get_by_role('button', name='Cập nhật thẻ')).to_be_disabled()
    card.get_by_label('Bổ sung vào thẻ này').check()
    card.get_by_role('button', name='Cập nhật thẻ').click()
    expect(card).not_to_be_visible()
    assert len(cards()) == 1
    updated = cards()[0]
    for prop in ('id', 'mastery_level', 'next_review_at', 'cohort', 'example_sentence'):
        assert updated[prop] == original[prop], prop
    assert updated['toeic_meaning'] == 'postponed / trì hoãn'
    entry = next(item for item in snapshot()['vocabLibrary'] if item['word'] == 'put off QA')
    assert entry['toeic_meaning'] == 'postponed'
    _, bar = select_phrase()
    bar.get_by_role('button', name='Paraphrase').click()
    expect(pair).to_be_visible()
    page.keyboard.press('Escape')
    expect(pair).not_to_be_visible()
    expect(desk).to_be_visible()
    desk.get_by_test_id('reading-question-toolbar').get_by_role('button', name='Thêm').click()
    desk.get_by_role('menuitem', name='Đẩy vào Từ vựng SRS').click()
    example = card.get_by_label('Câu ví dụ')
    expect(card.get_by_label('Từ hoặc cụm từ')).to_be_focused()
    example.focus()
    example.evaluate('el => el.setSelectionRange(0, 0)')
    for _ in selected:
        example.press('Shift+ArrowRight')
    card.get_by_role('button', name='Dùng cụm').click()
    expect(card.get_by_label('Từ hoặc cụm từ')).to_have_value(selected)
    page.keyboard.press('Escape')
    expect(card).not_to_be_visible()
    expect(desk).to_be_visible()
    print('PASS selection, pair, SRS, duplicate, example and Escape', width)


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        for width, height, theme in [(1366, 768, 'light'), (375, 812, 'dark')]:
            context = browser.new_context(viewport={'width': width, 'height': height},
                                          reduced_motion='reduce', color_scheme=theme, service_workers='block')
            context.route('**/*', serve)
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            capture(page, width)
            assert not errors, errors
            context.close()
        browser.close()
