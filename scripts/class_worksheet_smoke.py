"""Synthetic demo only: run against Vite --host 127.0.0.1 --port 4726. External requests blocked."""
import json
import os
import re
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:' + os.getenv('WORKSHEET_PORT', '4726')
TITLE = "Synthetic mixed worksheet"
ARTICLE = 'Synthetic article with literal <b>markup</b> and ![alt](placeholder.png).'
WORDS = ['red', 'blue', 'white', 'grey', 'pink', 'lime', 'green', 'black']


def activity(title, kind, payload, key=None):
    return dict(title=title, instruction='Practice ' + title, activity_type=kind, payload=payload,
                answer_key=key, grading_mode='teacher_review' if key is None else 'auto')


def choice(title, n):
    items = [dict(id=str(i), prompt=f'{title} item {i}', options=[
        dict(id='a', text=f'{title} first {i}'), dict(id='b', text=f'{title} second {i}')]) for i in range(1, n+1)]
    return activity(title, 'multiple_choice', dict(items=items, passage=ARTICLE if title == 'B' else ''),
                    {q['id']: 'a' for q in items})


def fixture():
    ids = [str(i) for i in range(1, 9)]
    return dict(title=TITLE, level='A2', sections=[
        dict(title='Colour quiz', activities=[
            activity('A', 'fill_word_bank', dict(variant='cloze_passage', reusable=False,
                     word_bank=WORDS, passage=' and '.join('{{'+i+'}}' for i in ids), blank_ids=ids),
                     dict(zip(ids, WORDS)))]),
        dict(title='Reading quiz', activities=[choice('B', 2),
             activity('C', 'multi_select', dict(items=[dict(id=str(i), text=f'Object {i}') for i in range(1, 8)]),
                      ['1', '3', '4']),
             activity('D', 'short_answer', dict(questions=[dict(id=str(i), prompt=f'Write {i} _____.') for i in range(1, 11)])),
             choice('E', 5)])])


def highlight(article, page, quote, label):
    article.scroll_into_view_if_needed()
    article.evaluate("""(element, quote) => {
        const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let text;
        while ((text = texts.nextNode())) {
            const start = text.textContent.indexOf(quote);
            if (start < 0) continue;
            const range = document.createRange();
            range.setStart(text, start);
            range.setEnd(text, start + quote.length);
            window.getSelection().removeAllRanges();
            window.getSelection().addRange(range);
            element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            return;
        }
        throw new Error('Quote not found: ' + quote);
    }""", quote)
    page.get_by_role('button', name=f'Tô sáng ({label})', exact=True).click()
    page.evaluate('window.getSelection().removeAllRanges()')


def check(page):
    page.goto(ORIGIN + '/')
    page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
    page.get_by_text('Giao bài & Kho đề', exact=True).wait_for()
    before = page.evaluate("""async source => {
        const store = await import('/src/services/demoStore.ts');
        const {parseReadingBulkInput} = await import('/src/utils/readingBulkParser.ts');
        const imported = store.demoImportReadingBookBulk(parseReadingBulkInput(source));
        const snap = store.loadDemoSnapshot();
        const b = snap.readingBooks.find(b=>b.id===imported.book.id);
        b.status = 'published'; b.assigned_student_ids = ['stu-02', 'stu-01'];
        snap.students.find(s=>s.id==='stu-02').name = 'Demo';
        snap.readingSubmissions.push({...snap.readingSubmissions[0], id:'receipt-identity',
           student_id:'stu-02', book_id:b.id, section_id:imported.firstSectionId, answers:{'saved':'untouched'}});
        store.saveDemoSnapshot(snap);
        return {b, receipt:snap.readingSubmissions.at(-1)};
    }""", json.dumps(fixture()))
    page.reload()
    page.get_by_text('Giao bài & Kho đề', exact=True).click()
    page.get_by_role('navigation', name='Loại bài tập').get_by_role('button', name='Phiếu bài tập', exact=True).click()
    panel = page.get_by_role('region', name='Phiếu bài tập', exact=True)
    panel.get_by_text('Chuyển từ Đọc mở rộng').click()
    recipient = panel.get_by_label('Lớp nhận phiếu')
    recipient.select_option('cls-phuc-ngoc')
    panel.get_by_label('Bài đang ở Đọc mở rộng').select_option(before['b']['id'])
    confirm = panel.get_by_role('button', name='Xác nhận chuyển phiếu')
    expect(confirm).to_be_disabled()
    recipient.select_option('cls-toeic-600')
    expect(panel).to_contain_text('2 mục · 5 bài tập')
    expect(panel).to_contain_text('Demo')
    expect(confirm).to_be_enabled()
    confirm.click()
    expect(page.get_by_role('heading', name=TITLE, exact=True, level=1)).to_be_visible()
    page.reload()
    page.get_by_text('Giao bài & Kho đề', exact=True).click()
    page.get_by_role('navigation', name='Loại bài tập').get_by_role('button', name='Phiếu bài tập', exact=True).click()
    expect(panel.get_by_text(TITLE, exact=True)).to_have_count(1)
    after = page.evaluate("""async id => {
        const store=await import('/src/services/demoStore.ts'), s=store.loadDemoSnapshot();
        return {b:s.readingBooks.find(b=>b.id===id),
           receipt:s.readingSubmissions.find(sub=>sub.id==='receipt-identity'),
           outsider: store.demoGetStudentReadingBooks('7003').some(b=>b.book.id===id)};
    }""",before['b']['id'])
    assert not after.pop('outsider')
    assert after['b'].pop('worksheet_class_id') == 'cls-toeic-600'
    assert before == after
    print('PASS class mismatch blocked, exact class converted in place; receipt preserved after reload')
    panel.get_by_role('button', name=TITLE, exact=True).click()
    expect(page.get_by_role('heading', name=TITLE, exact=True, level=1)).to_be_visible()
    page.get_by_text('Chỉnh sửa phiếu & đáp án', exact=True).last.click()
    expect(page.get_by_text(re.compile('Người nhận:.*Demo'))).to_be_visible()
    page.get_by_text('Reading quiz', exact=True).first.click()
    page.get_by_text('Xem lời giải', exact=True).first.click()
    article = page.get_by_test_id('worksheet-reading-passage')
    expect(article).to_have_text(ARTICLE)
    page.keyboard.press('Escape')
    expect(article).to_have_count(0)
    header = page.get_by_test_id('seamless-worksheet-header')
    header.get_by_role('button', name=re.compile('Phiếu bài tập')).click()
    panel.get_by_text('Tạo phiếu bài tập').click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_text('Dán nội dung', exact=True).click()
    dialog.get_by_label(re.compile('Tên phiếu bài tập')).fill('New structured draft')
    dialog.get_by_label('Dán văn bản bài tập').fill(json.dumps(fixture()))
    dialog.get_by_text('Phân tích nội dung', exact=True).click()
    dialog.get_by_text('Lưu phiếu & mở soạn', exact=True).click()
    expect(header).to_contain_text('New structured draft')
    expect(header).to_contain_text('Bản nháp')
    header.get_by_role('button', name=re.compile('Phiếu bài tập')).click()
    page.get_by_text('Đọc mở rộng', exact=True).first.click()
    expect(page.get_by_role('heading', name='Đọc mở rộng', exact=True)).to_be_visible()
    expect(page.locator('option').filter(has_text=TITLE)).to_have_count(0)
    print('PASS teacher worksheet editor, new draft and separation from extensive reading')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.goto(ORIGIN+'/student')
    page.get_by_label('Mã PIN học sinh', exact=True).fill('4601')
    page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
    feed = page.get_by_role('region', name='Bài tập của em')
    feed.get_by_role('listitem').first.wait_for()
    if feed.get_by_test_id('today-tasks-toggle').count():
        feed.get_by_test_id('today-tasks-toggle').click()
    feed.get_by_role('button', name='Mở phiếu bài tập ' + TITLE, exact=True).click()
    expect(page.get_by_text('Tiến độ phiếu', exact=True)).to_be_visible()
    expect(page.get_by_text('Tủ sách', exact=True)).to_have_count(0)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    split = page.get_by_test_id('reading-split-workspace')
    expect(split).to_have_count(0)
    expect(page.locator('select')).to_have_count(8)
    for i, word in enumerate(WORDS):
        page.locator('select').nth(i).select_option(label=word)
    page.get_by_role('button', name='Nộp bài', exact=True).click()
    expect(page.get_by_text('Điểm tự động: 8/8').first).to_be_visible()
    page.get_by_role('button', name=re.compile('Reading quiz')).first.click()
    expect(page.get_by_text(ARTICLE,exact=True)).to_be_visible()
    expect(split).to_be_visible()
    expect(article).to_have_text(ARTICLE)
    mcq = split.get_by_test_id('reading-multiple-choice')
    expect(mcq).to_have_count(2)
    expect(mcq.first).not_to_contain_text('Synthetic article')
    assert article.bounding_box()['y'] + article.bounding_box()['height'] <= mcq.first.bounding_box()['y']
    article.focus()
    expect(article).to_be_focused()
    expect(article.locator('b, img')).to_have_count(0)
    picker = page.get_by_label('Câu hỏi để tô sáng')
    expected_labels = [f'{letter}{i}' for letter, total in [('B', 2), ('C', 7), ('D', 10), ('E', 5)]
                       for i in range(1, total + 1)]
    expect(picker.locator('option')).to_have_text(expected_labels)
    expect(picker).to_have_value('B1')
    highlight(article, page, 'Synthetic article', 'B1')
    first_mark = article.locator('mark[title="Bằng chứng cho B1"]')
    expect(first_mark).to_have_text('Synthetic article')
    badge = first_mark.locator('[data-evidence-label="B1"]')
    assert badge.evaluate("(badge) => getComputedStyle(badge, '::before').content") == '"B1"'
    expect(page.get_by_text('Đã tô sáng bằng chứng cho B1!', exact=True)).to_be_visible()
    # Selecting the full marked quote cannot copy the visual badge into evidence.
    assert first_mark.evaluate("""mark => {
        const range = document.createRange();
        range.selectNodeContents(mark);
        window.getSelection().addRange(range);
        const quote = window.getSelection().toString();
        window.getSelection().removeAllRanges();
        return quote;
    }""") == 'Synthetic article'
    reassign = page.get_by_label('Đổi câu hỏi của bằng chứng')
    expect(reassign).to_have_value('B1')
    reassign.select_option('D10')
    expect(first_mark).to_have_count(0)
    expect(article.locator('mark[title="Bằng chứng cho D10"]')).to_have_text('Synthetic article')
    picker.select_option('E5')
    highlight(article, page, '<b>markup</b>', 'E5')
    expect(article.locator('mark[title="Bằng chứng cho E5"]')).to_have_text('<b>markup</b>')
    expect(article.locator('b, img')).to_have_count(0)
    print('PASS B1 through E5 highlight picker, toolbar, toast, reassignment, literal visible markers and exact copied text')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    for title, n in [('B',2),('E',5)]:
        for i in range(1, n+1):
            page.get_by_text(f'{title} first {i}', exact=True).first.click()
    for i in [1,3,4]:
        page.get_by_text(f'Object {i}', exact=True).first.click()
    expect(page.locator('textarea')).to_have_count(10)
    for i in range(10):
        page.locator('textarea').nth(i).fill(f'Answer {i}')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.set_viewport_size({'width': 1440, 'height': 930})
    assert article.bounding_box()['x'] + article.bounding_box()['width'] <= mcq.first.bounding_box()['x']
    expect(page.locator('textarea').last).to_have_value('Answer 9')
    page.get_by_role('button', name='Nộp bài', exact=True).click()
    expect(page.get_by_text('⏳ Chờ giáo viên chấm tự luận', exact=True).first).to_be_visible()
    expect(split).to_be_visible()
    expect(article.locator('mark[title="Bằng chứng cho E5"]')).to_be_visible()
    print('PASS teacher preview, cloze single column, reading stacked at 390px, split at 1440px, preserved draft and review')
    assert page.evaluate("""async id => {
        const {loadDemoSnapshot}=await import('/src/services/demoStore.ts');
        const s=loadDemoSnapshot(), own = s.readingSubmissions.filter(x => x.student_id==='stu-01' && x.book_id===id);
        return own.length===2 && own.every(x=>x.status==='submitted') &&
          own.some(x=>x.grading_status==='pending_review' && Object.keys(x.answers).length===4)
    }""", before['b']['id'])
    print('PASS student worksheet via assignment list, A-E interactive submission and review status')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width':1440, 'height':930}, service_workers='block')
        context.route('**/*',lambda route: route.continue_() if route.request.url.startswith(ORIGIN+'/') else route.abort())
        page = context.new_page()
        page.set_default_timeout(9000)
        page.on('pageerror',lambda e:print('ERROR',e))
        try:
            check(page)
        except Exception:
            print(page.locator('body').inner_text()[-1050:])
            raise
