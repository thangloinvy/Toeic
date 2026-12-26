"""Synthetic reading grader/learner browser regression: no live site or student data."""
import argparse
from playwright.sync_api import sync_playwright, expect


def run(url):
    with sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True)
        for width,height in [(1366,820),(390,844)]:
            page=b.new_page(viewport={'width':width,'height':height}); errors=[]
            page.on('pageerror',lambda err:errors.append(str(err)))
            page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(url.split('/tests/')[0]) else route.abort())
            page.goto(url); expect(page.get_by_text('Who asked about sadness?',exact=True)).to_be_visible(timeout=20000)
            page.get_by_role('button',name='Mở đoạn sách',exact=True).first.click()
            def dismiss_feedback():
                if width<1024:
                    page.keyboard.press('Escape')
            def open_second():
                if width<1024:
                    page.locator('[data-reading-question="fixture-citation-activity__q2"]').get_by_text('Mở đoạn sách',exact=True).click()
            pane=page.locator('[data-testid="reading-chapter-comparison-pane"]:visible'); expect(pane).to_be_visible()
            search=pane.get_by_role('searchbox',name='Tìm từ khóa trong chương sách'); search.fill('Why are you sad?')
            hit=pane.locator('[data-reading-search-hit]').first
            expect(hit).to_have_text('Why are you sad?')
            page.wait_for_function('''() => {const pane=[...document.querySelectorAll('[data-testid="reading-chapter-comparison-pane"]')].find(e=>e.getBoundingClientRect().width>0);const hit=pane.querySelector('[data-reading-search-hit]').getBoundingClientRect();const scroll=pane.querySelector('[data-testid="reading-citation-scroll"]').getBoundingClientRect();return hit.top>=scroll.top-1&&hit.bottom<=scroll.bottom+1;}''')
            # Select two adjacent lines, with endpoints inside precise text nodes. No control labels become part of the quotations.
            pane.evaluate('''el=>{let a=[...el.querySelectorAll('[data-citation-block]')].find(p=>p.textContent.includes('Mina asked'));let z=[...el.querySelectorAll('[data-citation-block]')].find(p=>p.textContent.includes('Sam replied'));const mark=a.querySelector('mark');const node=z.firstChild;let r=document.createRange();r.setStart(mark.firstChild,0);r.setEnd(node,node.textContent.indexOf('key.')+4);let s=window.getSelection();s.removeAllRanges();s.addRange(r);document.dispatchEvent(new Event('selectionchange'));}''')
            expect(pane.get_by_test_id('reading-add-selected-citations')).to_contain_text('Thêm 2 dẫn chứng')
            pane.get_by_test_id('reading-add-selected-citations').click();expect(page.get_by_test_id('fixture-count-q1')).to_have_text('2')
            expect(page.get_by_test_id('fixture-count-q2')).to_have_text('0')
            dismiss_feedback()
            # Confirm an existing comment remains and the exact excerpt link opens the correct location.
            expect(page.get_by_text('Existing comment is preserved.',exact=True).first).to_be_visible()
            source_link=page.get_by_role('button',name='Mở nguồn dẫn chứng 1',exact=True).first; source_link.click()
            dialog=page.get_by_role('dialog',name='Dẫn chứng trong sách');expect(dialog).to_be_visible()
            focus=dialog.locator('[data-citation-focus]');expect(focus).to_contain_text('Why are you sad?')
            expect(dialog.locator('[data-citation-focus]')).to_be_in_viewport()
            dialog.get_by_role('button',name='Đóng',exact=True).click()
            # Switching target never carries previous citations. Duplicate exact quotations are deduplicated.
            page.get_by_text('Who lost something?',exact=True).click()
            open_second()
            expect(pane).to_contain_text('Conversation · Câu 2')
            pane.get_by_role('button',name='Chọn nhiều',exact=True).click()
            search.fill('Sam replied')
            block=pane.locator('[data-citation-block]').filter(has_text='Sam replied').locator('..')
            for attempt in range(2):
                block.get_by_role('button',name='Trích dẫn vào nhận xét',exact=True).click()
                expect(page.get_by_test_id('fixture-count-q2')).to_have_text('1')
                if not attempt:
                    expect(page.get_by_role('button', name='Hoàn tác',exact=True)).to_be_visible()
                    dismiss_feedback()
                    open_second()
            if width<1024: pane.get_by_role('button',name='Quay lại chấm bài').click()
            expect(page.get_by_test_id('fixture-count-q1')).to_have_text('2')
            q2=page.locator('[data-reading-question="fixture-citation-activity__q2"]')
            q2.get_by_role('button',name='Xóa dẫn chứng 1').click()
            expect(page.get_by_test_id('fixture-count-q2')).to_have_text('0')
            expect(page.get_by_test_id('fixture-count-q1')).to_have_text('2')
            open_second()
            search.fill('quiet garden')
            expect(pane.get_by_text('1/18',exact=True)).to_be_visible()
            pane.get_by_role('button',name='Kết quả tiếp theo').click()
            expect(pane.get_by_text('2/18',exact=True)).to_be_visible()
            page.wait_for_function('''() => {const pane=[...document.querySelectorAll('[data-testid="reading-chapter-comparison-pane"]')].find(e=>e.getBoundingClientRect().width>0);const hit=pane.querySelectorAll('[data-reading-search-hit]')[1].getBoundingClientRect();const scroll=pane.querySelector('[data-testid="reading-citation-scroll"]').getBoundingClientRect();return hit.top>=scroll.top-1&&hit.bottom<=scroll.bottom+1;}''')
            if width<1024: pane.get_by_role('button',name='Quay lại chấm bài').click()
            # Save exclusively as a non-publishing draft; reload persistence is exercised by the harness.
            if width<640:
                page.get_by_test_id('reading-mobile-action-bar').get_by_text('Thêm',exact=True).click()
                page.get_by_role('button',name='Lưu tạm (chưa gửi HS)',exact=True).click()
            else:
                page.get_by_test_id('reading-save-draft-btn').click()
            expect(page.get_by_test_id('fixture-saved')).to_have_text('Draft saved')
            page.reload();expect(page.get_by_test_id('fixture-count-q1')).to_have_text('2')
            page.get_by_role('button',name='Fixture pending learner').click();expect(page.get_by_test_id('reading-citation-list')).to_have_count(0)
            page.get_by_role('button',name='Fixture reviewed learner').click();expect(page.get_by_test_id('reading-citation-list')).to_have_count(1)
            expect(page.get_by_placeholder('Gõ lại câu diễn đạt chuẩn của thầy/cô bằng tay vào đây...')).to_have_count(1)
            page.get_by_role('button',name='Mở nguồn dẫn chứng 2').click();dialog=page.get_by_role('dialog',name='Dẫn chứng trong sách');expect(dialog.locator('[data-citation-focus]')).to_contain_text('I lost my key.');expect(dialog.locator('[data-citation-focus]')).to_be_in_viewport()
            assert not errors,errors
            print(f'PASS {width}px: auto-scroll, exact multi-paragraph selection, attached to correct question, saved draft, hidden until publication, student exact-source link, targeted redo')
            page.close()
        b.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--url',default='http://127.0.0.1:4291/tests/reading-citations/');run(parser.parse_args().url)
