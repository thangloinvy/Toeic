"""Check actual import components in Chrome with a fixture-only data adapter."""
import argparse
import json
import re

from playwright.sync_api import expect, sync_playwright

BOOT = """
<script type="module">
  import React from '/node_modules/.vite/deps/react.js';
  import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js';
  import { SmartBulkImportModal } from '/src/components/SmartBulkImportModal.tsx';
  import { ReadingBulkAnswerKeyPanel } from '/src/components/teacher/reading/ReadingBulkAnswerKeyModal.tsx';
  import { dataService } from '/src/services/dataService.ts';
  const fixture = window.__importFixture = { calls: [] };
  dataService.bulkApplyReadingAnswerKeys = async input => {
    fixture.calls.push(input);
    return {updated_count: 1, created_sections_count: 0, created_activities_count: 1, regraded_submissions_count: 0};
  };
  const book = {id: 'book', title: 'Fixture Reading'};
  const sections = [{id: 'chapter-1', title: 'Chapter 1', book_id: book.id, category: 'chapter_check', sort_order: 1}];
  const activities = [{
    id: 'fill', section_id: 'chapter-1', sort_order: 1, title: 'Chapter 1 Check',
    instruction: 'Complete the sentences', activity_type: 'fill_word_bank', grading_mode: 'auto',
    payload: { variant: 'sentence_list', reusable: false, word_bank: ['No one', 'taxes'],
               items: [{ id: 'real-blank', text: '_________ liked King John.' }] },
    answer_key: { 'real-blank': 'taxes' }
  }];
  const reading = location.pathname === '/reading-fixture';
  ReactDOM.createRoot(document.getElementById('root')).render(reading
    ? React.createElement('main', {className: 'mx-auto max-w-4xl px-3'}, React.createElement(ReadingBulkAnswerKeyPanel,
      {active: true, book, sections, activities, onApplied: async () => {}, onNotify: () => {}}))
    : React.createElement(SmartBulkImportModal, {open: true, domain: location.pathname === '/reading-import-fixture' ? 'reading' : 'toeic', defaultTrack: 'toeic',
      onClose: () => {}, onImportedToeic: (items, mode) => fixture.calls.push({items, mode})}));
</script>
"""

TOEIC_TEXT = """## Part 5
101. She has _____ the report.
(A) finish
(B) finished
(C) finishes
(D) finishing

102. The office opens _____ nine.
(A) on
(B) at
(C) in
(D) by
Answer: B
"""

READING_TEXT = """## Chapter Check
**CHAPTER 1 Complete the sentences**
No one (1) No one liked King John. King John.

**CHAPTER 2 Discuss the idea**
A reader’s interpretation could be different.
"""


def check(origin, width):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': width, 'height': 900 if width >= 768 else 844},
                                      service_workers='block', reduced_motion='reduce')
        context.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin + '/') else route.abort())
        page = context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda err: print('Browser fixture error:', err))
        for name in ('/toeic-fixture', '/reading-fixture', '/reading-import-fixture'):
            page.route(origin + name, lambda route: route.fulfill(
                content_type='text/html',
                body='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'
                '<script type="module" src="/@vite/client"></script><script type="module">'
                'import RefreshRuntime from "/@react-refresh"; RefreshRuntime.injectIntoGlobalHook(window);'
                'window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;'
                'window.__vite_plugin_react_preamble_installed__=true;'
                '</script><link rel="stylesheet" href="/src/index.css"></head><body><div id="root"></div>'+BOOT+'</body></html>'
            ))
        page.goto(origin + '/toeic-fixture')
        page.get_by_label('Văn bản nguồn nhập hàng loạt').fill(TOEIC_TEXT)
        page.get_by_role('button', name='Phân tích & Xem trước', exact=True).click()
        issue = page.get_by_test_id('import-issue-summary').get_by_role('button', name='Q101: Chưa có đáp án đúng.')
        issue.focus()
        page.keyboard.press('Enter')
        first = page.get_by_test_id('bulk-question-0')
        expect(first.get_by_role('button', name='Đáp án A · Q101')).to_be_focused()
        expect(page.get_by_test_id('bulk-question-1').get_by_role('button', name='Đáp án B · Q102')).to_have_attribute('aria-pressed', 'true')
        first.get_by_role('button', name='Đối chiếu đáp án với nguồn').click()
        compare = first.get_by_test_id('import-answer-compare')
        assert compare.get_by_role('region', name='Toàn bộ văn bản gốc').locator('pre').text_content() == TOEIC_TEXT
        expect(compare.get_by_role('region', name='Đáp án trong bản xem trước')).to_contain_text('Chưa xác định đáp án')
        first.get_by_role('button', name='Đáp án B · Q101').click()
        expect(issue).to_have_count(0)
        expect(compare.get_by_role('region', name='Đáp án trong bản xem trước').locator('pre')).to_have_text('B')
        assert page.evaluate('window.__importFixture.calls.length') == 0
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        page.get_by_role('button', name='Nạp 2 câu trong bản xem trước (Thêm nối tiếp)').click()
        payload = page.evaluate('window.__importFixture.calls[0]')
        assert payload['mode'] == 'append'
        assert [q['correct_option'] for q in payload['items']] == ['B', 'B']

        page.goto(origin + '/reading-fixture')
        page.get_by_label('Văn bản Answer Key gốc').fill(READING_TEXT)
        page.get_by_role('button', name='Phân tích & Xem trước (2)', exact=True).click()
        issue = page.get_by_test_id('import-issue-summary').get_by_role('button').first
        expect(issue).to_contain_text('Không nhận diện rõ cấu trúc đáp án')
        issue.focus()
        page.keyboard.press('Enter')
        expect(page.get_by_role("combobox", name=re.compile("CHAPTER 2", re.I))).to_be_focused()
        comparisons = page.get_by_role('button', name='Đối chiếu đáp án với nguồn', exact=True)
        comparisons.nth(1).click()
        compare = page.get_by_test_id('import-answer-compare')
        expect(compare.get_by_role('region', name='Khối Answer Key gốc')).to_contain_text('reader’s interpretation')
        expect(compare.get_by_role('region', name='Đáp án sẽ áp dụng')).to_contain_text('Không có đáp án tự chấm')
        comparisons.first.click()
        expect(compare.get_by_role('region', name='Khối Answer Key gốc')).to_contain_text('No one (1)')
        expect(compare.get_by_role('region', name='Đáp án sẽ áp dụng')).to_contain_text('"real-blank": "No one"')
        assert page.evaluate('window.__importFixture.calls.length') == 0
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        page.get_by_role('button', name='Áp dụng bản xem trước (2 khối)', exact=True).click()
        payload = page.evaluate('window.__importFixture.calls[0]')
        assert payload['items'][0]['target_activity_id'] == 'fill'
        assert payload['items'][0]['answer_key'] == {'real-blank': 'No one'}
        assert payload['items'][1]['grading_mode'] == 'manual' and payload['items'][1]['answer_key'] is None
        page.goto(origin + '/reading-import-fixture')
        reading_source = json.dumps({'title': 'Fixture book', 'sections': [{
            'title': 'Chapter 1', 'category': 'chapter_check',
            'activities': [{'title': 'Listening for clues', 'instruction': 'Choose the correct answer.',
                            'activity_type': 'multiple_choice', 'grading_mode': 'auto',
                            'payload': {'items': [{'id': 'one', 'prompt': 'Choose a word',
                                                   'options': [{'id': 'A', 'text': 'Clue'}]}]}}]
        }]}, ensure_ascii=False)
        page.get_by_label('Văn bản nguồn nhập hàng loạt').fill(reading_source)
        page.get_by_role('button', name='Phân tích & Xem trước', exact=True).click()
        issue = page.get_by_test_id('import-issue-summary').get_by_role('button', name=re.compile('Listening for clues'))
        issue.focus()
        page.keyboard.press('Enter')
        expect(page.get_by_role('combobox', name='Chế độ chấm Listening for clues')).to_be_focused()
        page.get_by_role('button', name='Đối chiếu đáp án với nguồn').click()
        assert page.get_by_role('region', name='Toàn bộ văn bản đầu vào').locator('pre').text_content() == reading_source
        page.get_by_text('Đoạn đã trích khi phân tích', exact=True).click()
        expect(page.locator('details[open] pre')).to_contain_text('Listening for clues')
        assert page.evaluate('document.documentElement.scrollWidth') <= width
        assert page.evaluate('window.__importFixture.calls.length') == 0
        browser.close()
        print(f'PASS import preview at {width}px: exact focus, original text, actual key and explicit apply')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=4296)
    args = parser.parse_args()
    for px in (390, 1440):
        check(f'http://127.0.0.1:{args.port}', px)
