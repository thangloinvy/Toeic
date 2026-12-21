"""Exercise the reading desk against local Vite, in an isolated demo account."""
import os
import sys
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ORIGIN = os.environ.get('READING_PRACTICE_ORIGIN', 'http://127.0.0.1:4726').rstrip('/')
STORY = """Rosalia opened the last box in her new apartment. Under a pile of old letters, she found a little red sketchbook. She hadn’t seen it for years.

“Look at this,” she called to her children. “My friend Nicoletta gave me this book before I left Sicily. I wonder where she is now.”

They turned the pages together. In the first drawing, a great ship waited in the harbor. Rosalia could almost hear the gulls again.

“That was fifteen years ago,” she said. “We sailed all the way from Italy to America.”"""


def check(page, images):
    page.set_default_timeout(10000)
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(ORIGIN + '/') else r.abort())
    page.route(ORIGIN + '/portrait.svg', lambda r: r.fulfill(content_type='image/svg+xml', body=(
        '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1400">'
        '<rect x="6" y="6" width="588" height="1388" stroke="navy" stroke-width="12" fill="#ddeefa"/></svg>')))
    page.goto(ORIGIN + '/student')
    page.get_by_label('Mã PIN học sinh', exact=True).wait_for()
    pin = page.evaluate("""async story => {
        const store = await import('/src/services/demoStore.ts')
        const student = store.demoCreateQuickTestStudent()
        if (!student.is_test_student) throw Error('Only test students')
        const book = store.demoSeedEllisIslandBook()
        const snap = store.loadDemoSnapshot()
        const chapter = snap.readingSections.find(s => s.book_id === book.id && s.sort_order === 2)
        chapter.title = 'Chapter 1 – The Red Sketchbook'
        chapter.content_markdown = story
        const a = snap.readingActivities.find(a => a.section_id === chapter.id)
        a.answer_key = {1:true,2:false,3:true,4:false,5:true,6:true}
        const extra = snap.readingSections.find(s => s.book_id === book.id && s.sort_order === 5)
        const mcq = snap.readingActivities.find(a => a.section_id === extra.id)
        Object.assign(mcq, {activity_type:'multiple_choice', instruction:'Choose one answer.',
            payload:{items:[{id:'1',prompt:'What did Rosalia find?',options:[
                {id:'A',text:'A sketchbook'}, {id:'B',text:'A map'}]}]}, answer_key:{1:'A'}})
        // Four activities in Think Ahead, with counts 1 + 3 + 3 + 4.
        const intro = snap.readingSections.find(s => s.book_id === book.id && s.sort_order === 1)
        const research = snap.readingActivities.find(a => a.section_id === intro.id && a.sort_order === 3)
        snap.readingActivities.push({...research, id:'intro-reflection', title:'Think Ahead', sort_order:4,
            instruction:'Reflect on the story.', payload:{questions:[...research.payload.questions,
                {id:'4',prompt:'What would you like to know about Rosalia?'}]}})
        // Other book titles and a tall illustration exercise the same shared template.
        for (const [id,title] of [['robin','Robin Hood'], ['carol','A Christmas Carol']]) {
            const robin = id === 'robin'
            snap.readingBooks.push({...book,id,title})
            snap.readingSections.push({...intro,id,book_id:id,title:robin ? 'Robin Hood Country' : 'Before Reading',
                content_markdown:robin ? '![Portrait](' + location.origin + '/portrait.svg)\\n\\n' + story : ''})
            snap.readingActivities.push({...research,id,section_id:id,sort_order:1,
                title:robin ? 'LISTENING • Robin Hood Country' : 'First activity',
                payload:{questions:Array.from({length:robin ? 12 : 2},(_,i)=>({id:String(i+1),prompt:'Where is Sherwood Forest?'}))}})
            if (!robin) snap.readingActivities.push({...research,id:'second',section_id:id,sort_order:2,
                payload:{...research.payload,reading_box:{title:'Reference',text:story}}})
        }
        store.saveDemoSnapshot(snap)
        return student.pin_code
    }""", STORY)

    def open_section(section, book='rb-ellis-island'):
        section_id = f'rs-ellis-{section:02}' if isinstance(section, int) else section
        page.goto(f'{ORIGIN}/student?tab=reading&bookId={book}&sectionId={section_id}')
        login = page.get_by_label('Mã PIN học sinh', exact=True)
        page.locator('.reading-edition').or_(login).first.wait_for()
        if login.is_visible():
            login.fill(pin)
            page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
        page.locator('.reading-edition').wait_for()
        page.evaluate('document.fonts.ready')

    def photo(name):
        if images:
            page.screenshot(path=images / (name + '.png'), animations='disabled')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name

    header = page.get_by_test_id('reading-exercise-bar')
    rail = header.locator('.reading-nav-nearby')
    open_section('robin', 'robin')
    expect(rail.get_by_role('button')).to_have_count(12)
    portrait = page.locator('.edition-plate img')
    expect(portrait).to_be_visible()
    portrait.evaluate('el => el.decode()')
    for width, height in [(1440, 960), (1318, 800), (1024, 720)]:
        page.set_viewport_size({'width': width, 'height': height})
        page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
        page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
        header_box = header.bounding_box()
        spread = page.locator('.edition-spread').bounding_box()
        print(width, header_box, spread)
        assert header_box['y'] + header_box['height'] <= spread['y'] + 1
        assert header_box['height'] < 95
        assert portrait.evaluate('''el => {
            const pane = el.closest('.editorial-reading-prose')
            return Math.abs(el.offsetWidth / el.offsetHeight - el.naturalWidth / el.naturalHeight) < .01
              && el.offsetHeight <= pane.clientHeight && el.offsetWidth <= pane.clientWidth
              && el.parentElement.offsetHeight >= el.offsetHeight
        }''')
        photo(f'map-{width}')
    # Long pages must not let the bar pin over the story when the window scrolls.
    assert header.evaluate("el => getComputedStyle(el).position !== 'sticky'")
    header.locator('.reading-nav-open').click()
    page.locator('.reading-nav-dialog [data-reading-nav-tile]').last.click()
    expect(rail.locator('[aria-current]')).to_have_text('12')
    expect(rail.locator('[aria-current]')).to_be_in_viewport(ratio=.95)
    page.locator('[data-reading-nav-anchor="5"] textarea').focus()
    expect(rail.locator('[aria-current]')).to_have_text('5')
    open_section('carol', 'carol')
    expect(rail.get_by_role('button')).to_have_count(2)
    header.locator('.reading-nav-open').click()
    page.locator('.reading-nav-dialog [data-reading-nav-tile]').last.click()
    expect(page.locator('.before-reading-passage')).to_be_visible()
    expect(page.locator('[data-reading-nav-anchor="3"]:focus')).to_have_count(1)
    photo('before-reading')
    print('PASS map position, tall image, jump to last, focus sync and Before Reading')

    page.set_viewport_size({'width': 1280, 'height': 720})
    page.get_by_test_id('reading-back-to-shelf-btn').click()
    search = page.get_by_role('searchbox', name='Tìm sách')
    search.fill('Robin')
    tile = page.locator('.reading-shelf-tile')
    expect(tile).to_have_count(1)
    tile.click()
    page.get_by_test_id('reading-back-to-shelf-btn').click()
    expect(search).to_have_value('Robin')
    expect(tile).to_be_focused()
    page.get_by_role('button', name='Xóa bộ lọc').click()
    print('PASS BP02 return to filtered bookshelf and restore keyboard focus')

    open_section(1)
    page.set_viewport_size({'width': 1320, 'height': 900})
    expect(header.locator('progress')).to_have_attribute('max', '11')
    toolbar = header.locator('.reading-nav-toolbar')
    chooser = toolbar.get_by_role('button', name='Danh sách câu', exact=False)
    chooser.click()
    questions = page.get_by_role('dialog', name='Danh sách câu')
    expect(questions.locator('section')).to_have_count(4)
    expect(questions.locator('[data-reading-nav-tile]')).to_have_count(11)
    questions.get_by_role('button', name='Exercise 2, 2, chưa trả lời').click()
    expect(questions).not_to_be_visible()
    expect(toolbar.locator('[aria-current]')).to_have_text('2')
    expect(page.locator('[data-reading-nav-anchor="2"]:focus')).to_have_count(1)
    expect(toolbar.locator('[data-reading-nav-tile]')).to_have_count(3)
    size = header.bounding_box()
    print('Think Ahead header', size)
    assert size['height'] < 120
    if images:
        header.screenshot(path=images / 'compact.png')
    photo('compact-desktop')
    page.locator('[data-reading-nav-anchor="2"]:focus textarea').first.fill('Some family photos.')
    expect(header.locator('progress')).to_have_attribute('value', '1')
    toolbar.get_by_role('button', name='Đến câu chưa làm').click()
    expect(toolbar.locator('[aria-current]')).to_have_text('3')
    chooser.click()
    questions.get_by_label('Chỉ câu chưa làm').check()
    expect(questions.locator('[data-reading-nav-tile]')).to_have_count(10)
    page.keyboard.press('Escape')
    expect(chooser).to_be_focused()
    for width in (1024, 390, 320):
        page.set_viewport_size({'width': width, 'height': 844})
        if width < 1024:
            page.locator('.edition-mobile-switch button').last.click()
        assert toolbar.evaluate('el => el.scrollWidth <= el.clientWidth')
        if width < 1024:
            assert chooser.bounding_box()['height'] >= 44
            assert toolbar.locator('[data-reading-nav-tile]').evaluate_all('''tiles => {
                const visible = tiles.filter(el => getComputedStyle(el).display !== 'none');
                if (visible.length === 0) return false;
                if (window.innerWidth < 640 && visible.length > 3) return false;
                return visible.every(el => {
                    const box = el.getBoundingClientRect();
                    return box.height >= 44 && box.width >= 44;
                });
            }'''), width
        assert header.bounding_box()['height'] < (175 if width < 640 else 110)
        photo(f'compact-{width}')
        chooser.click()
        expect(questions.locator('[data-reading-nav-tile]')).to_have_count(11)
        if images and width == 390:
            photo('all-questions')
        questions.get_by_role('button', name='Exercise 3 (RESEARCH), 1, chưa trả lời').click()
        expect(chooser).to_contain_text('Exercise 3 (RESEARCH)')
    page.set_viewport_size({'width': 1440, 'height': 960})
    print('PASS compact navigation, keyboard return, filtering, group switch and long titles')

    open_section(2)
    expect(rail.get_by_role('button')).to_have_count(6)
    rows = page.locator('.book-judgment')
    expect(rows).to_have_count(6)
    expect(page.locator('.book-illustration')).to_be_visible()
    for i, answer in enumerate([0, 0, 0, 1, 0]):
        rows.nth(i).locator('button[aria-pressed]').nth(answer).click()
    expect(page.locator('.book-practice-heading progress')).to_have_attribute('value', '5')
    expect(page.locator('.book-status')).to_contain_text('Đã lưu ·')
    photo('desktop')
    for width in [820, 390, 320]:
        page.set_viewport_size({'width': width, 'height': 844})
        if width >= 768:
            # Tablet portrait (768–1023px): vertical split shows both panes + draggable separator
            expect(page.locator('[data-reader-pane="story"]')).to_be_visible()
            expect(page.locator('[data-reader-pane="exercises"]')).to_be_visible()
            expect(page.get_by_test_id('reading-split-resizer')).to_be_visible()
            photo(f'tablet-{width}')
        else:
            page.get_by_role('button', name='Bài đọc', exact=True).click()
            photo(f'read-{width}')
            page.get_by_role('button', name='Bài tập', exact=True).click()
            photo(f'answer-{width}')
    page.set_viewport_size({'width': 640, 'height': 844})
    page.locator('.book-submit').first.click()
    dialog = page.get_by_role('dialog', name='Kiểm tra trước khi nộp')
    expect(dialog).to_be_visible()
    dialog.get_by_text('Quay lại làm tiếp').click()
    expect(rows.last).to_be_focused()
    rows.last.locator('button[aria-pressed]').first.press('Space')
    page.get_by_role('button', name='Bài đọc', exact=True).click()
    page.get_by_role('button', name='Bài tập', exact=True).click()
    expect(rows.last.locator('button[aria-pressed]').first).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('.book-practice-heading progress')).to_have_attribute('value', '6')
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('.book-submit').first.click()
    expect(page.locator('.book-practice-heading')).to_contain_text('Đã nộp')
    review = page.locator('.book-review')
    expect(review.get_by_role('button', name='Câu 2, sai')).to_have_attribute('aria-pressed', 'true')
    expect(review).to_contain_text('Đáp án False')
    review.get_by_role('button', name='Câu 6, đúng').click()
    expect(review).to_contain_text('Fifteen years ago')
    review.get_by_role('button', name='Câu 2, sai').click()
    page.evaluate('window.scrollTo(0,0)')
    photo('review')
    page.set_viewport_size({'width': 1440, 'height': 960})
    photo('review-desktop')
    print('PASS responsive spread, false answers, drafts, skipped question, keyboard, return and submit')

    for section, kind in [(1, 'multi_select'), (3, 'fill_word_bank'), (4, 'ordering'), (5, 'multiple_choice'), (6, 'matching'),
                          (8, 'inline_choice'), (12, 'text_highlight'), (14, 'writing_project')]:
        open_section(section)
        expect(header).to_be_visible()
        expect(page.locator('.edition-book-menu > summary')).to_be_visible()
        expect(page.locator(f'[data-activity-format="{kind}"]').first).to_be_attached()
        if section in (1, 3, 14):
            expect(page.locator('.book-illustration').first).to_be_visible()
        if section == 1:
            expect(page.locator('[data-activity-format="short_answer"]').first).to_be_attached()
        if section == 5:
            page.locator('.exercise-choice').first.click()
            expect(page.locator('.exercise-choice').first).to_have_attribute('aria-pressed', 'true')
        if section == 14:
            expect(page.locator('.book-reference')).to_contain_text('Charlie Chaplin')
            expect(page.locator('[data-paper-exercises]')).not_to_contain_text('One of the people who traveled')
        photo(f'section-{section}')
        page.set_viewport_size({'width': 375, 'height': 812})
        if page.locator('.edition-mobile-switch').is_visible():
            page.locator('.edition-mobile-switch button').last.click()
        photo(f'section-{section}-mobile')
        page.set_viewport_size({'width': 1440, 'height': 960})
        print('PASS', kind)


if __name__ == '__main__':
    dest = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    if dest:
        dest.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        page = browser.new_page(viewport={'width': 1440, 'height': 960}, service_workers='block',
                                locale='vi-VN', reduced_motion='reduce')
        try:
            check(page, dest)
        except Exception:
            if dest:
                page.screenshot(path=dest / 'error.png')
            print(page.locator('body').inner_text()[:420])
            raise
        finally:
            browser.close()
