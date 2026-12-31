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
        chapter.content_markdown = story + '\\n\\n<small>1. sketchbook drawing book</small>\\n<small>2. luggage bags</small>'
        const a = snap.readingActivities.find(a => a.section_id === chapter.id)
        a.answer_key = {1:true,2:false,3:true,4:false,5:true,6:true}
        const extra = snap.readingSections.find(s => s.book_id === book.id && s.sort_order === 5)
        const mcq = snap.readingActivities.find(a => a.section_id === extra.id)
        Object.assign(mcq, {activity_type:'multiple_choice', instruction:'Choose one answer.',
            payload:{items:[{id:'1',prompt:'What did Rosalia find?',options:[
                {id:'A',text:'A sketchbook'}, {id:'B',text:'A map'}]}]}, answer_key:{1:'A'}})
        snap.readingActivities.find(a => a.id === 'ra-ellis-04-1').answer_key = ['e','c','f','b','d','a']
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
        // A reference-only sequence with a locked chapter and a later unlocked ending.
        for (const [index, id] of ['note','gate','locked','ending'].entries()) {
            snap.readingSections.push({...chapter,id,book_id:'robin',sort_order:index+2,
                title:'Forest '+id, is_unlocked:id!=='locked'})
        }
        snap.readingBooks.push({...book,id:'anne',title:'The Life and Diaries of Anne Frank'})
        snap.readingSections.push({...chapter,id:'dates',book_id:'anne',title:'Timeline',category:'discussion',
            content_markdown:"64 Timeline 1929 • 12' June Anne is born • October World economy crashes 1942 • June Anne starts to write her diary. 1944 * August The annexe is discovered • August Paris is liberated 1980 • August Otto Frank dies"})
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

    def feedback_link(activity):
        expect(activity.get_by_text('Chi tiết hoạt động', exact=True)).to_have_count(0)
        link = activity.get_by_role('button', name='Báo lỗi hoặc góp ý cho ')
        expect(link).to_have_count(1)
        expect(link.get_by_text('Báo lỗi hoặc góp ý', exact=True)).to_be_visible()
        assert link.evaluate("""button => {
            const activity = button.closest('[data-paper-activity]')
            const rect = button.getBoundingClientRect()
            return activity.lastElementChild.contains(button) && rect.height >= 44 && rect.width >= 44 &&
                Math.abs(rect.right - activity.getBoundingClientRect().right) < 2
        }""")
        return link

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
    written = page.locator('[data-paper-activity]').filter(has=page.locator('[data-reading-nav-anchor="2"]:focus'))
    expect(written).not_to_contain_text('GV chấm')
    feedback_link(written)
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
            if width >= 768:
                assert header.bounding_box()['height'] <= 56, header.bounding_box()
            else:
                assert header.bounding_box()['height'] <= 60, header.bounding_box()
        else:
            assert header.bounding_box()['height'] <= 52, header.bounding_box()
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
    page.set_viewport_size({'width': 360, 'height': 640})
    tools = page.get_by_role('button', name='Cỡ chữ và tiện ích', exact=True)
    tools.click()
    sheet = page.get_by_role('dialog', name='Cỡ chữ và tiện ích đọc')
    expect(sheet).to_be_visible()
    sheet.get_by_role('button', name='A+ Lớn').click()
    expect(sheet.get_by_role('button', name='A+ Lớn')).to_have_attribute('aria-pressed', 'true')
    sheet.get_by_role('button', name='Mặc định').click()
    page.keyboard.press('Escape')
    expect(tools).to_be_focused()
    tools.click()
    sheet.get_by_role('button', name='Kho từ sách').click()
    for word in ['sketchbook', 'luggage']:
        page.get_by_role('checkbox', name=word).check()
    page.get_by_placeholder('Tìm từ vựng hoặc nghĩa...').fill('luggage')
    expect(page.get_by_text('1 từ ngoài bộ lọc', exact=False)).to_be_visible()
    page.get_by_role('button', name='Ôn 2 từ đã chọn').click()
    expect(page.get_by_role('dialog').get_by_text('sketchbook', exact=True)).to_be_visible()
    page.keyboard.press('Escape')
    page.set_viewport_size({'width': 1440, 'height': 960})
    print('PASS mobile reading tools and selected vocabulary practice')
    expect(rail.get_by_role('button')).to_have_count(6)
    rows = page.locator('.book-judgment')
    expect(rows).to_have_count(6)
    expect(page.locator('.book-illustration')).to_be_visible()
    previous = page.get_by_role('button', name='Câu trước', exact=True)
    expect(previous).to_be_disabled()
    page.get_by_test_id('reading-primary-cta').click()
    expect(previous).to_be_enabled()
    divider = page.get_by_test_id('reading-split-resizer')
    for width in (1440, 1024):
        page.set_viewport_size({'width': width, 'height': 900})
        if width == 1024:
            for _ in range(4):
                divider.press('ArrowRight')
        # Right-aligned controls can overflow to the left without increasing scrollWidth.
        assert page.locator('[data-paper-footer]').evaluate("""footer => {
            const rect = footer.getBoundingClientRect()
            return [...footer.querySelectorAll('button')].every(button => {
                const b = button.getBoundingClientRect()
                return !b.width || (b.left >= rect.left && b.right <= rect.right &&
                    b.top >= rect.top && b.bottom <= rect.bottom)
            })
        }"""), f'Question controls outside footer at {width}px'
    previous.press('Enter')
    expect(previous).to_be_disabled()
    expect(rail.locator('[aria-current]')).to_have_text('1')
    divider.press('Home')
    page.set_viewport_size({'width': 1440, 'height': 960})
    for i, answer in enumerate([0, 0, 0, 1, 0]):
        rows.nth(i).locator('button[aria-pressed]').nth(answer).click()
    expect(page.locator('.book-practice-heading progress')).to_have_attribute('value', '5')
    expect(page.locator('.book-status')).to_contain_text('Đã lưu ·')
    photo('desktop')
    activity = page.locator('[data-paper-activity]')
    trigger = feedback_link(activity)
    trigger.scroll_into_view_if_needed()
    trigger.focus()
    top = trigger.bounding_box()['y']
    trigger.press('Enter')
    report = page.get_by_role('dialog', name='Báo lỗi hoặc góp ý')
    expect(report).to_contain_text('Ellis Island · Chapter 1 – The Red Sketchbook')
    expect(report).to_contain_text('Chapter 1 Check')
    expect(report.get_by_label('Em gặp vấn đề gì?').locator('option:enabled')).to_have_count(5)
    report.get_by_role('button', name='Hủy').click()
    expect(trigger).to_be_focused()
    assert abs(trigger.bounding_box()['y'] - top) < 2
    for width in [820, 390, 320]:
        page.set_viewport_size({'width': width, 'height': 844})
        if width >= 768:
            # Tablet portrait (768–1023px): vertical split shows both panes + draggable separator
            expect(page.locator('[data-reader-pane="story"]')).to_be_visible()
            expect(page.locator('[data-reader-pane="exercises"]')).to_be_visible()
            expect(page.get_by_test_id('reading-split-resizer')).to_be_visible()
            photo(f'tablet-{width}')
        else:
            page.get_by_role('button', name='Đọc bài', exact=True).click()
            photo(f'read-{width}')
            page.get_by_role('button', name='Câu hỏi', exact=True).click()
            photo(f'answer-{width}')
    page.set_viewport_size({'width': 320, 'height': 568})
    feedback_link(activity).click()
    report.get_by_label('Câu gặp vấn đề').select_option(label='Câu 2')
    report.get_by_label('Em gặp vấn đề gì?').select_option(label='Khó thao tác')
    report.get_by_role('textbox').fill('Góp ý về bài đọc thử nghiệm')
    assert report.evaluate('el => el.scrollWidth <= el.clientWidth')
    photo('feedback-mobile')
    report.get_by_role('button', name='Gửi góp ý').click()
    expect(report).to_contain_text('Đã gửi góp ý')
    expect(trigger).to_be_focused()
    saved = page.evaluate("""async () => {
        const {issueReportService} = await import('/src/services/modules/issueReportService.ts')
        return (await issueReportService.listTeacherReports({moduleFilter:'extensive_reading'}))[0]
    }""")
    assert saved['container_id'] == 'rb-ellis-island' and saved['item_id'] == 'ra-ellis-02-1'
    assert saved['item_label'].endswith(' · Câu 2')
    assert saved['issue_category'] == 'unclear_or_feedback' and saved['message'] == 'Khó thao tác — Góp ý về bài đọc thử nghiệm'
    expect(header.locator('progress')).to_have_attribute('value', '5')
    print('PASS direct feedback, keyboard focus, mobile submission, activity context, preserved answers')
    page.set_viewport_size({'width': 640, 'height': 844})
    page.locator('.book-submit').first.click()
    dialog = page.get_by_role('dialog', name='Kiểm tra trước khi nộp')
    expect(dialog).to_be_visible()
    dialog.get_by_text('Quay lại làm tiếp').click()
    expect(rows.last).to_be_focused()
    rows.last.locator('button[aria-pressed]').first.press('Space')
    page.get_by_role('button', name='Đọc bài', exact=True).click()
    page.get_by_role('button', name='Câu hỏi', exact=True).click()
    expect(rows.last.locator('button[aria-pressed]').first).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('.book-practice-heading progress')).to_have_attribute('value', '6')
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('.book-submit').first.click()
    expect(page.locator('.book-practice-heading')).to_contain_text('Đã nộp')
    results = page.get_by_test_id('reading-review-breakdown')
    expect(results).to_be_visible()
    expect(results).to_contain_text('5/6 điểm')
    expect(results).to_contain_text('1 mục cần sửa')
    # Mobile (< 768px) switch labels become Bằng chứng / Lời giải in review mode
    expect(page.get_by_role('button', name='Bằng chứng', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='Lời giải', exact=True)).to_be_visible()
    # Result map lives in shared top bar, NOT inside .book-review
    review = page.locator('.book-review')
    expect(review.locator('nav')).to_have_count(0)
    expect(review).to_contain_text('Đáp án False')
    # Retry and progression are separate actions, even with a wrong answer.
    advance = page.locator('[data-paper-footer] .book-continue')
    expect(advance).to_contain_text('Chương tiếp theo')
    expect(advance).to_contain_text('Chapter 2')
    print('Mobile CTA', advance.bounding_box())
    expect(advance).to_be_in_viewport(ratio=1)
    page.get_by_role('button', name='Bằng chứng', exact=True).click()
    expect(page.locator('.book-story-continue .book-continue')).to_be_visible()
    page.get_by_role('button', name='Lời giải', exact=True).click()
    expect(page.get_by_role('button', name='Xem kết quả')).to_have_count(0)
    primary_cta = page.get_by_test_id('reading-primary-cta')
    expect(primary_cta).to_contain_text('Thử lại câu này')
    primary_cta.click()
    reflect = page.get_by_test_id('reading-reflection-panel')
    expect(reflect).to_be_visible()
    reflect.get_by_role('button', name='False', exact=True).click()
    reflect.get_by_test_id('reflection-check-btn').click()
    expect(reflect.get_by_test_id('reflection-matrix-result')).to_have_attribute('data-matrix-code', 'find_evidence')
    expect(reflect.get_by_test_id('reflection-matrix-headline')).to_contain_text('Tìm lại bằng chứng')
    reflect.get_by_role('button', name='True', exact=True).click()
    reflect.get_by_test_id('reflection-check-btn').click()
    expect(reflect.get_by_test_id('reflection-matrix-result')).to_have_attribute('data-matrix-code', 'retry_both')
    expect(reflect.get_by_test_id('reflection-matrix-headline')).to_contain_text('Thử lại cả hai bước')
    reflect.get_by_role('button', name='Đóng khung thử lại').click()
    for w in [820, 390, 320]:
        page.set_viewport_size({'width': w, 'height': 844})
        overflow = page.evaluate('() => document.documentElement.scrollWidth > window.innerWidth')
        assert not overflow, f'Horizontal overflow in review mode at {w}px'
    page.evaluate('window.scrollTo(0,0)')
    photo('review')
    page.set_viewport_size({'width': 1440, 'height': 960})
    review_bar = page.get_by_test_id('reading-exercise-bar')
    expect(review_bar.get_by_role('button', name='Câu 2, cần sửa')).to_have_attribute('aria-current', 'true')
    review_bar.get_by_role('button', name='Câu 6, đúng').click()
    expect(review).to_contain_text('Fifteen years ago')
    review_bar.get_by_role('button', name='Câu 2, cần sửa').click()
    desktop_overflow = page.evaluate('() => document.documentElement.scrollWidth > window.innerWidth')
    assert not desktop_overflow, 'Horizontal overflow in review mode at 1440px'
    bar_h = review_bar.bounding_box()['height']
    assert bar_h <= 52, f'Expected desktop review bar height <= 52px, got {bar_h}px'
    photo('review-desktop')
    page.set_viewport_size({'width': 1280, 'height': 720})
    page.evaluate("window.scrollTo({top:0, behavior:'instant'})")
    expect(advance).to_be_in_viewport(ratio=1)
    expect(primary_cta).to_be_in_viewport(ratio=1)
    for width in [1440, 390]:
        page.set_viewport_size({'width': width, 'height': 844})
        if width == 390:
            open_section(2)
            page.get_by_role('button', name='Lời giải', exact=True).click()
        print('Review CTA', width, advance.bounding_box())
        expect(advance).to_be_visible()
        expect(advance).to_be_in_viewport(ratio=1)
        advance.click()
        expect(page.locator('[data-activity-format="fill_word_bank"]').first).to_be_attached()
        expect(page.locator('.edition-book-menu')).not_to_have_attribute('open', '')
        expect(page.locator('[data-paper-footer] .book-continue')).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.set_viewport_size({'width': 1440, 'height': 960})
    print(f'PASS BP07 review bar ({bar_h:.0f}px), breakdown, Bằng chứng/Lời giải, 2x2 matrix & responsive widths')

    open_section('dates', 'anne')
    reference = page.get_by_test_id('reading-reference-timeline')
    expect(reference.locator('li.ref-personal')).to_have_count(4)
    expect(reference.locator('li.ref-history')).to_have_count(2)
    expect(page.locator('.reading-timeline, .book-submit, .reading-exercise-bar')).to_have_count(0)
    page.set_viewport_size({'width': 390, 'height': 844})
    reference.get_by_role('button', name='1944').click()
    expect(reference.get_by_role('heading', name='1944')).to_be_in_viewport()
    reference.get_by_role('button', name='Tra từ', exact=True).click()
    expect(page.get_by_role('dialog')).to_contain_text('nhật ký')
    page.keyboard.press('Escape')
    reference.get_by_role('button', name='Đánh dấu đã đọc').click()
    expect(reference.get_by_text('Đã đọc xong')).to_be_visible()
    page.set_viewport_size({'width': 1440, 'height': 960})
    open_section('dates', 'anne')
    expect(reference.get_by_text('Đã đọc xong')).to_be_visible()
    expect(reference.get_by_role('button', name='Đánh dấu đã đọc')).to_have_count(0)
    print('PASS reference timeline, repeated dates, glossary and persisted reading status')

    open_section('note', 'robin')
    page.get_by_role('button', name='Đánh dấu đã đọc & Tiếp tục').click()
    expect(page.get_by_role('heading', name='Forest gate').first).to_be_visible()
    page.get_by_role('button', name='Đánh dấu đã đọc', exact=True).click()
    expect(advance).to_contain_text('Chưa mở')
    expect(advance).to_contain_text('Forest locked')
    advance.click()
    expect(page.locator('.edition-book-menu')).to_have_attribute('open', '')
    open_section('ending', 'robin')
    page.get_by_role('button', name='Đánh dấu đã đọc', exact=True).click()
    expect(advance).to_contain_text('Về Tủ sách')
    advance.click()
    expect(page.locator('.reading-shelf-tile').first).to_be_visible()
    print('PASS reading-only continuation, locked successor and return from final section')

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

    # Exercise the same renderer in a saved draft with a shared stem and with a Part B gap.
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const act = snap.readingActivities.find(a => a.id === 'ra-ellis-06-1')
        Object.assign(act, {title:'Buck learnt to …',
            instruction:'Match the halves to complete each sentence beginning “Buck learnt to …”.',
            payload:{left_items:[{id:'1',text:'wear a harness'}, {id:'2',text:'dig a hole in the snow'}],
                right_items:[{id:'c',text:'to pull a sledge.'}, {id:'d',text:'to sleep in.'}]},
            answer_key:{1:'c',2:'d'}})
        store.saveDemoSnapshot(snap)
    }""")
    open_section(6)
    board = page.locator('.sentence-match').first
    sentence = board.locator('.sm-focus .sm-sentence')
    options = board.locator('.sm-options button')
    options.last.click()
    expect(sentence).to_have_text('Buck learnt to wear a harness to sleep in.')
    expect(sentence.locator('strong')).to_have_text('to sleep in.')
    board.get_by_text('Đổi vế sau').click()
    options.first.click()
    expect(sentence).to_have_text('Buck learnt to wear a harness to pull a sledge.')
    board.get_by_text('Câu tiếp theo').click()
    expect(options.first).to_be_disabled()
    options.last.click()
    board.get_by_text('Xem lại bài', exact=True).click()
    expect(board.locator('.sm-list strong')).to_have_text(['to pull a sledge.', 'to sleep in.'])
    open_section(6)
    board.get_by_text('Xem lại', exact=True).or_(board.locator('.sm-list')).first.wait_for()
    if not board.locator('.sm-list').is_visible():
        board.get_by_text('Xem lại', exact=True).click()
    expect(board.locator('.sm-list strong')).to_have_text(['to pull a sledge.', 'to sleep in.'])
    board.locator('.sm-list button').first.click()
    options.last.click()
    board.get_by_text('Xem lại bài', exact=True).click()
    expect(board.locator('.sm-list strong')).to_have_text(['to sleep in.', 'to pull a sledge.'])
    board.locator('.sm-list button').first.click()
    board.get_by_text('Gỡ vế đã chọn').click()
    expect(board.locator('.sm-progress')).to_have_text('Đã nối 1/2')
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const act = snap.readingActivities.find(a => a.id === 'ra-ellis-06-1')
        Object.assign(act, {title:'Part A',
            instruction:'Match these halves of sentences about Buck and Spitz. Add the connecting words in Part B.',
            payload:{left_items:[{id:'2',text:'Spitz hated Buck'}],
                right_items:[{id:'11',text:'___ he knew that Buck wanted to be lead dog.'}]},
            answer_key:{2:'11'}})
        store.saveDemoSnapshot(snap)
    }""")
    open_section(6)
    page.set_viewport_size({'width': 320, 'height': 720})
    if page.locator('.edition-mobile-switch').is_visible():
        page.locator('.edition-mobile-switch button').last.click()
    options.first.click()
    expect(sentence).to_have_text('Spitz hated Buck ___ he knew that Buck wanted to be lead dog.')
    expect(board.locator('.sm-note')).to_be_visible()
    expect(sentence).to_be_in_viewport()
    assert board.evaluate('el => el.scrollWidth <= el.clientWidth')
    print('PASS sentence matching, change, review, resume, swap, remove and Part B gap')

    # Paired sentences use the student's matches, including mismatches, across reloads.
    page.set_viewport_size({'width': 1440, 'height': 960})
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const sec = snap.readingSections.find(s => s.id === 'rs-ellis-06')
        const act = snap.readingActivities.find(a => a.id === 'ra-ellis-06-1')
        const section_id = 'paired-section'
        const starts = ['Buck stopped', 'Spitz hated Buck', 'The pack waited', 'The dogs ran']
        const ends = ['the snow was deep.', 'watched the trail.',
            'he knew that Buck wanted to be lead dog.', 'pulled the sledge.']
        snap.readingSections.push({...sec,id:section_id,sort_order:22,title:'After Reading',
            category:'post_reading',content_markdown:''})
        snap.readingActivities.push({...act,section_id,id:'match-start',sort_order:1,title:'Activity 2 — Part A',
            instruction:'Match these halves of sentences about Buck and Spitz. Add the connecting words in Part B.',
            payload:{left_items:starts.map((text,i)=>({id:String(i+1),text})),
                right_items:ends.map((text,i)=>({id:String(i+9),text:'___ '+text}))},
            answer_key:{1:'9',2:'11',3:'10',4:'12'}},
            {...act,section_id,id:'connector-bank',sort_order:2,title:'Activity 2 — Part B',
            activity_type:'fill_word_bank',instruction:'Use these words to join your sentences. Use each twice.',
            payload:{variant:'sentence_list',word_bank:['because','and'],reusable:true,
                items:ends.map((text,i)=>({id:String(i+1),text:(i+9)+'. ___ '+text}))},
            answer_key:{1:'because',2:'and',3:'because',4:'and'}})
        store.saveDemoSnapshot(snap)
    }""")
    open_section('paired-section')
    board = page.locator('.sentence-match').first
    options = board.locator('.sm-options button')
    connectors = page.locator('.sentence-connectors')
    rows = connectors.locator('.sc-row')
    because = connectors.locator('.sc-options button').filter(has_text='because')
    for i in [0, 2, 1]:
        options.nth(i).click()
        if i != 1:
            board.get_by_text('Câu tiếp theo').click()
    board.get_by_text('Xem lại', exact=True).click()
    board.get_by_text('Sang bài 2B').click()
    expect(rows).to_have_count(4)
    for i in [0, 1]:
        rows.nth(i).locator('.sc-blank').click()
        because.click()
    expect(rows.nth(1).locator('.sc-sentence')).to_have_text(
        'Spitz hated Buck because he knew that Buck wanted to be lead dog.')
    rows.nth(2).locator('.sc-blank').click()
    expect(because).to_be_disabled()
    page.keyboard.press('Escape')
    expect(connectors.locator('.sc-picker')).to_have_count(0)
    rows.nth(3).get_by_text('Ghép câu này ở bài 2A').click()
    expect(board.locator('.sm-number')).to_have_text('Câu 4')
    options.last.click()
    board.get_by_text('Xem lại bài', exact=True).click()
    open_section('paired-section')
    board.get_by_text('Sang bài 2B').click()
    expect(connectors).to_contain_text('Đã điền 2/4')
    page.set_viewport_size({'width': 320, 'height': 720})
    if page.locator('.edition-mobile-switch').is_visible():
        page.locator('.edition-mobile-switch button').last.click()
    rows.nth(1).locator('.sc-blank').click()
    assert connectors.evaluate('el => el.scrollWidth <= el.clientWidth')
    expect(because).to_be_in_viewport(ratio=0.95)
    photo('connectors-mobile')
    connectors.get_by_text('Xóa từ').click()
    rows.nth(1).locator('.sc-blank').click()
    expect(because.locator('.sc-count')).to_have_text('1')
    because.click()
    connectors.get_by_text('Sửa câu đã ghép ở bài 2A').click()
    board.locator('.sm-list button').first.click()
    options.nth(1).click()
    board.get_by_text('Xem lại bài', exact=True).click()
    board.get_by_text('Sang bài 2B').click()
    expect(connectors).to_contain_text('Đã điền 1/4')
    expect(rows.first.locator('.sc-sentence')).to_have_text('Buck stopped ____ watched the trail.')
    expect(rows.nth(1).locator('.sc-blank')).to_have_text('because')
    print('PASS linked sentences, inline connectors, limits, missing pair, reload, mobile and swap')

    # Reopen submitted answers, including a correct connector attached to a wrong pair.
    page.evaluate("""async pin => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const choice = snap.readingActivities.find(a => a.id === 'match-start')
        const options = [{id:'a',text:'Hal'}, {id:'b',text:'Mercedes'}]
        const lines = [{id:'x',text:'Where?'},{id:'y',text:'Here.'}]
        snap.readingActivities.push(
            {...choice,id:'lines',sort_order:3,title:'Activity 4 — Part A',activity_type:'ordering',
                payload:{items:lines},instruction:'Arrange the conversation.',answer_key:['x','y']},
            {...choice,id:'speakers',sort_order:4,title:'Activity 4 — Part B',activity_type:'multiple_choice',
                instruction:'Choose the speakers.',answer_key:{one:'a',two:'b'},
                payload:{items:lines.map((l,i)=>({id:i?'two':'one',prompt:l.text,options}))}},
            {...choice,id:'predict',sort_order:5,title:'Predictions',activity_type:'multiple_choice',
                instruction:'Predict.',answer_key:{one:'a'},payload:{items:[
                    {id:'one',prompt:'Who travels?',options},{id:'two',prompt:'Who might return?',options}]}})
        store.saveDemoSnapshot(snap)
        store.demoSaveStudentReadingSection({pin,bookId:choice.book_id || 'rb-ellis-island',
            sectionId:choice.section_id,status:'submitted',timeSpentSeconds:55,
            answers:{'match-start':{1:'11',2:'9',3:'10',4:'12'},
                'connector-bank':{1:'because',2:'and',3:'because',4:'and'},
                lines:['y','x'],speakers:{one:'a',two:'b'},predict:{one:'a',two:'b'}}})
    }""", pin)
    open_section('paired-section')
    expect(results).to_contain_text('9/13 điểm')
    expect(results).to_contain_text('2 mục cần sửa')
    expect(rows.first).to_contain_text('Hai vế chưa khớp')
    expect(rows.first).to_contain_text('Đúng từ nối')
    expect(rows.nth(2)).not_to_contain_text('Hai vế chưa khớp')
    expect(page.locator('[data-reading-nav-activity="match-start"]')).to_contain_text('2/4 điểm')
    expect(page.locator('[data-reading-nav-activity="speakers"]')).to_have_count(0)
    conversation = page.locator('[data-reading-nav-activity="lines"] .dialogue-exercise')
    speaker = conversation.locator('.de-placed li').first
    expect(speaker).to_contain_text('Here.')
    expect(speaker).to_contain_text('Mercedes')
    expect(conversation).not_to_contain_text('Đúng ở lượt')
    expect(conversation).to_contain_text('Hội thoại chưa khớp')
    expect(page.locator('[data-reading-nav-activity="predict"]')).to_contain_text('Không tính điểm')
    for width in [320, 390, 768, 1024, 1440]:
        page.set_viewport_size({'width':width,'height':900})
        expect(results).to_be_visible()
        assert results.evaluate('el => el.scrollWidth <= el.clientWidth && el.offsetHeight <= 52'), width
    header.locator('.reading-nav-open').click()
    groups = page.locator('.reading-nav-dialog .reading-nav-list section')
    expect(groups.first).to_contain_text('2/4 điểm')
    expect(groups.last).to_contain_text('1/1 điểm')
    expect(groups.last.locator('[data-review-status="neutral"]')).to_have_count(1)
    expect(groups).to_have_count(4)
    expect(groups.nth(2)).to_contain_text('Bài 4 · Hal và Mercedes')
    expect(groups.nth(2)).not_to_contain_text('2/4 điểm')
    expect(groups.nth(2).locator('[data-reading-nav-tile]')).to_have_count(1)
    page.locator('.reading-nav-dialog input[type=checkbox]').check()
    expect(groups).to_have_count(2)
    page.keyboard.press('Escape')
    print('PASS points, unscored predictions, linked connector feedback and ordered speaker review')

    # Reading templates: reuse the published demo's shapes and isolate the two new prompt styles.
    page.set_viewport_size({'width': 1440, 'height': 960})
    open_section(11)
    replacement = page.locator('.rt-replacement').first
    replacement.locator('select').select_option('whispered')
    bank = replacement.locator('xpath=ancestor::*[@data-activity-format][1]')
    expect(bank).to_contain_text('Replace the underlined words')
    expect(bank).to_contain_text('Tap a word in the word bank')
    bank.get_by_role('button', name='Xem hướng dẫn bằng tiếng Việt').press('Enter')
    expect(bank).to_contain_text('Thay các từ được gạch chân')
    expect(bank).to_contain_text('Bấm từ để điền nhanh')
    expect(replacement.locator('.rt-word > span')).to_have_text('whispered')
    expect(replacement).to_contain_text('said quietly')
    replacement.get_by_text('Khôi phục').click()
    expect(replacement.locator('.rt-word > span')).to_have_text('said quietly')
    open_section(8)
    inline = page.locator('[data-activity-format="inline_choice"]').first
    inline.get_by_role('button', name='steerage', exact=True).first.click()
    inline.locator('.rt-word select').first.select_option('first-class')
    expect(inline.locator('.rt-word > span').first).to_have_text('first-class')
    open_section(4)
    timeline = page.locator('.reading-timeline')
    feedback_link(page.locator('[data-paper-activity]').filter(has=timeline))
    events = timeline.locator('li')
    expect(events).to_have_count(6)
    expect(timeline.get_by_text('Giữ thứ tự này')).to_be_visible()
    timeline.locator('button[title="Đẩy xuống"]').first.click()
    expect(timeline).to_contain_text('Put the six events in the correct order.')
    timeline.get_by_role('button', name='Xem hướng dẫn bằng tiếng Việt').click()
    expect(timeline).to_contain_text('Sắp xếp sáu sự kiện theo đúng thứ tự.')
    expect(events.first).to_contain_text('The family had breakfast.')
    timeline.get_by_text('Đọc liền mạch').click()
    expect(timeline.locator('blockquote')).to_contain_text('The family had breakfast. More passengers')
    timeline.get_by_role('button', name='Sắp xếp', exact=True).click()
    expect(events.first).to_contain_text('The family had breakfast.')
    timeline.get_by_role('button', name='Hoàn tác').click()
    expect(events.first).to_contain_text('More passengers')
    events.first.press('ArrowDown')
    expect(events.first).to_contain_text('The family had breakfast.')
    events.nth(1).locator('.timeline-card').drag_to(events.first)
    expect(events.first).to_contain_text('More passengers')
    for width in [320, 390, 768, 1440]:
        page.set_viewport_size({'width':width,'height':880})
        if page.locator('.edition-mobile-switch').is_visible():
            page.locator('.edition-mobile-switch button').last.click()
        expect(timeline).to_be_visible()
        page.wait_for_function('''() => {
            const el = document.querySelector('.reading-timeline')
            return el && el.scrollWidth <= el.clientWidth + 1
        }''')
        assert timeline.locator('.timeline-move button').first.bounding_box()['width'] >= 44
    page.set_viewport_size({'width':1440,'height':1150})
    # From a b c d e f to c e f b d a. Only the first two positions are wrong.
    for start, end in [(0,5), (1,0), (3,1), (4,2)]:
        events.nth(start).locator('.timeline-card').drag_to(events.nth(end))
    assert events.evaluate_all('rows=>rows.map(r=>r.dataset.eventId).join("")') == 'cefbda'
    open_section(4)
    expect(events.first).to_contain_text('Rosalia went to the cabin')
    expect(events.nth(1)).to_contain_text('The ship left Palermo.')
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('button.book-submit:visible').first.click()
    expect(timeline.locator('.book-bd-chip')).to_have_text('4/6 điểm')
    expect(timeline.locator('[data-state=wrong]')).to_have_count(2)
    expect(events.first).to_contain_text('Chuyển đến vị trí 2')
    expect(events.nth(1)).to_contain_text('Chuyển đến vị trí 1')
    expect(timeline.locator('.timeline-move')).to_have_count(0)
    timeline.get_by_role('button', name='Thứ tự đúng').click()
    expect(events.first).to_contain_text('The ship left Palermo.')
    expect(timeline.locator('[data-state=correct]')).to_have_count(6)
    expect(timeline.locator('.book-bd-chip')).to_have_text('4/6 điểm')
    timeline.get_by_role('button', name='Bài của em').click()
    expect(events.first).to_contain_text('Rosalia went to the cabin')
    print('PASS event timeline, drag, undo, keys, mobile, restored draft, submit and comparison')
    # A plain dialogue and a linked speaker exercise use the same authored lines.
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const source = snap.readingSections.find(s => s.id === 'rs-ellis-04')
        const items = [{id:'a',text:'Ben: At the front desk.'},
            {id:'b',text:'Where is my notebook?',speaker:'Mia'}, {id:'c',text:'[Mia] Thank you!'}]
        const options = [{id:'m',text:'Mia'},{id:'b',text:'Ben'}]
        for (const [i,section_id] of ['chat-alone','chat-linked'].entries()) {
            snap.readingSections.push({...source,id:section_id,sort_order:50+i,title:section_id,content_markdown:''})
            snap.readingActivities.push({section_id,id:section_id+'-order',sort_order:1,title:'Part A',
                activity_type:'ordering',grading_mode:'auto',instruction:'Arrange the conversation.',
                payload:{items},answer_key:['b','a','c']})
            if(i) snap.readingActivities.push({section_id,id:'chat-roles',sort_order:2,title:'Part B',
                activity_type:'multiple_choice',grading_mode:'auto',instruction:'Choose the speakers.',
                payload:{items:items.map((item,k)=>({id:'q'+k,prompt:item.text,options}))},
                answer_key:{q0:'b',q1:'m',q2:'m'}})
        }
        store.saveDemoSnapshot(snap)
    }""")
    open_section('chat-alone')
    chat = page.locator('.dialogue-order')
    choices = chat.locator('.do-choice')
    turns = chat.locator('.do-turn')
    expect(choices).to_have_count(3)
    expect(chat.get_by_text('Đọc mẫu')).to_have_count(0)
    choices.filter(has_text='Where is my').press('Enter')
    expect(choices.first).to_be_focused()
    expect(turns.first.locator('.do-meta')).to_contain_text('Mia')
    open_section('chat-alone')
    expect(chat).to_contain_text('1/3 lượt')
    chat.get_by_text('Gợi ý',exact=True).click()
    expect(chat.locator('.do-feedback')).to_contain_text('a place')
    choices.filter(has_text='Thank you').click()
    chat.get_by_role('button',name='Hoàn tác').click()
    choices.filter(has_text='Thank you').click()
    choices.first.click()
    expect(chat.locator('.do-avatar')).to_have_count(3)
    expect(turns.locator('.do-line')).to_have_text(['Where is my notebook?', 'Thank you!', 'At the front desk.'])
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('button.book-submit:visible').first.click()
    chat.get_by_role('button',name='Sửa từ lượt 2').click()
    expect(turns).to_have_count(1)
    choices.filter(has_text='front desk').click()
    choices.first.click()
    chat.get_by_text('Kiểm tra',exact=True).click()
    expect(chat).to_contain_text('đúng cả đoạn')
    chat.get_by_text('Bài của em',exact=True).click()
    expect(turns.nth(1)).to_contain_text('Thank you!')
    chat.get_by_text('Đọc mẫu',exact=True).click()
    expect(turns.nth(1)).to_contain_text('front desk')
    open_section('chat-linked')
    expect(choices).to_have_count(3)
    for width in [320, 390, 1440]:
        page.set_viewport_size({'width':width,'height':880})
        if page.locator('.edition-mobile-switch').is_visible():
            page.locator('.edition-mobile-switch button').last.click()
        expect(chat).to_be_visible()
        page.wait_for_function('''() => {
            const el = document.querySelector('.dialogue-order')
            return el && el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1
        }''')
        assert not any(name in chat.inner_html() for name in ['Mia','Ben'])
        choices.filter(has_text='Where is my').click()
        expect(chat.locator('.do-avatar,[data-side]')).to_have_count(0)
        expect(turns).to_have_count(1)
        assert chat.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        chat.get_by_role('button',name='Gỡ lượt 1').click()
    choices.filter(has_text='Where is my').click()
    choices.filter(has_text='front desk').click()
    choices.first.click()
    expect(chat.locator('.do-avatar,[data-side]')).to_have_count(0)
    assert not any(name in chat.inner_html() for name in ['Mia','Ben'])
    roles = page.locator('[data-reading-nav-activity="chat-roles"]')
    if not roles.is_visible():
        page.get_by_test_id('reading-primary-cta').click()
    expect(roles.locator('[data-reading-nav-anchor]').first).to_have_attribute('data-reading-nav-anchor','q1')
    expect(roles.locator('p[lang=en]')).to_have_text(['Where is my notebook?', 'At the front desk.', 'Thank you!'])
    for i, role in enumerate(['m','b','m']):
        roles.locator('select').nth(i).select_option(role)
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('button.book-submit:visible').first.click()
    chat.get_by_text('Đọc mẫu',exact=True).click()
    expect(chat.locator('.do-avatar,[data-side]')).to_have_count(0)
    assert not any(name in chat.inner_html() for name in ['Mia','Ben'])
    expect(page.get_by_test_id('reading-review-breakdown')).to_contain_text('6/6 điểm')
    print('PASS dialogue order, draft, undo, anonymous roles, mobile, local retry and submitted answer')
    # Two records with the same printed exercise number form a single activity.
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const source = snap.readingSections.find(s => s.id === 'rs-ellis-04')
        const section_id = 'hal-and-mercedes'
        snap.readingSections.push({...source,id:section_id,sort_order:52,title:'After Reading',content_markdown:''})
        const items = [{id:'1',text:'It is too heavy.'},{id:'2',text:'Why?'},{id:'3',text:'Please leave the bag.'}]
        const options = [{id:'h',text:'Hal'},{id:'m',text:'Mercedes'}]
        const base = {section_id,grading_mode:'auto'}
        snap.readingActivities.push({...base,id:'hal-order',sort_order:6,title:'Activity 4 — Part A: Conversation order',
            activity_type:'ordering',instruction:'Arrange the conversation. Hal speaks first (number 3).',
            payload:{items},answer_key:['3','2','1']},
            {...base,id:'hal-roles',sort_order:7,title:'Activity 4 — Part B: Name the speakers',
            activity_type:'multiple_choice',instruction:'Put in the speakers’ names (Hal or Mercedes) for each line.',
            payload:{items:items.map(row=>({id:'q'+row.id,prompt:row.text,options})).reverse()},
            answer_key:{q1:'h',q2:'m',q3:'h'}})
        store.saveDemoSnapshot(snap)
    }""")
    open_section('hal-and-mercedes')
    combined = page.locator('.dialogue-exercise')
    chosen = combined.locator('.de-placed li')
    def dialogue_button(label):
        return combined.get_by_role('button',name=label,exact=True)
    def assign_turn(number, name):
        combined.locator('.de-pick').filter(has=page.get_by_text(str(number),exact=True)).click()
        dialogue_button(f'{name} · Câu {number}').click()
    expect(combined.locator('.de-clue')).to_contain_text('Hal speaks first')
    expect(combined.locator('.de-bank li')).to_have_count(2)
    expect(combined.locator('.de-bank .de-roles')).to_have_count(0)
    expect(page.locator('[data-reading-nav-activity="hal-roles"]')).to_have_count(0)
    page.get_by_test_id('reading-primary-cta').click()
    expect(combined.locator('.de-pick').first).to_be_focused()
    assign_turn(1,'Hal')
    open_section('hal-and-mercedes')
    expect(combined.locator('.de-progress')).to_contain_text('2/3')
    assign_turn(2,'Hal')
    expect(chosen).to_have_count(3)
    expect(combined).to_contain_text('Đọc lại trước khi nộp')
    dialogue_button('Đánh dấu câu 2').click()
    dialogue_button('Chỉnh sửa').click()
    combined.get_by_label('Vị trí câu 2').select_option('1')
    expect(chosen.nth(1)).to_contain_text('Why?')
    dialogue_button('Đọc theo vai').click()
    combined.locator('.de-casting').get_by_role('button',name='Hal',exact=True).click()
    dialogue_button('Tiếp').click()
    expect(combined).not_to_contain_text('Why?')
    dialogue_button('Hiện lời thoại').click()
    expect(combined).to_contain_text('Why?')
    dialogue_button('Đọc lại').click()
    for i in range(5):
        dialogue_button('Kiểm tra' if i==0 else 'Thử lại').click()
        expect(combined.locator('.de-verdict')).to_contain_text('chưa khớp')
        expect(combined.locator('.de-miss,.de-score')).to_have_count(0)
        expect(dialogue_button('Đọc mẫu')).to_have_count(0)
        expect(combined).not_to_contain_text('Người nói đúng')
    chosen.nth(1).locator('.de-turn').click()
    dialogue_button('Gỡ câu 2').click()
    expect(combined.locator('.de-bank li')).to_have_count(1)
    dialogue_button('Hoàn tác').click()
    chosen.nth(1).locator('.de-turn').click()
    dialogue_button('Mercedes · Câu 2').click()
    dialogue_button('Kiểm tra').click()
    expect(combined.locator('.de-verdict')).to_contain_text('đúng cả đoạn')
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('button.book-submit:visible').first.click()
    expect(results).to_contain_text('6/6 điểm')
    dialogue_button('Luyện lại').click()
    chosen.nth(1).locator('.de-turn').click()
    dialogue_button('Hal · Câu 2').click()
    dialogue_button('Kiểm tra').click()
    expect(combined.locator('.de-verdict')).to_contain_text('chưa khớp')
    dialogue_button('Bài của em').click()
    expect(chosen.nth(1)).to_contain_text('Mercedes')
    expect(dialogue_button('Đọc mẫu')).to_have_count(0)
    dialogue_button('Làm từ đầu').click()
    expect(combined.locator('.de-bank li')).to_have_count(2)
    print('PASS dialogue, role rehearsal, unlimited whole-answer trials, no key, saved submission')
    page.set_viewport_size({'width':1440,'height':960})
    open_section(12)
    decode = page.locator('[data-activity-format="text_highlight"]')
    decode.get_by_text('her', exact=True).first.click()
    expect(page.locator('.rt-decode mark')).to_have_text(['her'])
    page.locator('.rt-meaning select').first.select_option('2')
    expect(page.locator('.rt-meaning select').nth(1).locator('option[value="2"]')).to_have_js_property('disabled', True)
    open_section(12)
    expect(page.locator('.rt-meaning select').first).to_have_value('2')
    expect(page.locator('.rt-decode mark')).to_have_text(['her'])
    open_section(13)
    bubbles = page.locator('button.rt-line')
    bubbles.nth(1).click()
    bubbles.nth(4).click()
    picked = page.locator('.rt-dialogue').last
    expect(picked).to_contain_text('Đã điền 2/2')
    bubbles.nth(1).click()
    expect(picked).to_contain_text('Đã điền 1/2')
    expect(bubbles.nth(4)).to_have_attribute('aria-pressed', 'true')
    open_section(14)
    page.locator('[data-activity-format="short_answer"]').last.locator('textarea').first.fill('Mia')
    expect(page.locator('.rt-notes dd').first).to_have_text('Mia')
    page.locator('.rt-writing textarea').fill('Mia lived in New York.')
    expect(page.locator('.rt-writing')).to_contain_text('5 từ')
    print('PASS marked word context, matching, dialogue and research notes')
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const sec = snap.readingSections.find(s => s.id === 'rs-ellis-06')
        const section_id = 'reading-templates'
        snap.readingSections.push({...sec,id:section_id,sort_order:23,title:'Read again',content_markdown:''})
        const base = {section_id,grading_mode:'auto'}
        snap.readingActivities.push({...base,id:'correct-it',sort_order:1,title:'True or False',
            instruction:'Correct the false sentences.',activity_type:'true_false',
            payload:{items:[{id:'1',text:'Mia lived in Rome.'}]},answer_key:{1:false}},
            {...base,id:'ask',sort_order:2,title:'Part A',instruction:'Choose the question word.',
            activity_type:'inline_choice',payload:{items:[{id:'1',template:'{{Where|When}} did Mia live?',
            options:['Where','When']}]},answer_key:{1:'Where'}},
            {...base,id:'respond',sort_order:3,title:'Part B',instruction:'Answer the questions.',
            activity_type:'short_answer',grading_mode:'teacher_review',
            payload:{questions:[{id:'q1',prompt:'Where did Mia live?'}]},answer_key:null})
        store.saveDemoSnapshot(snap)
    }""")
    open_section('reading-templates')
    judgment = page.locator('.book-judgment').first
    judgment.get_by_text('False', exact=True).click()
    fix = page.get_by_test_id('reading-primary-cta')
    expect(fix).to_have_text('Sửa câu False')
    judgment.locator('textarea').fill('   ')
    expect(fix).to_have_text('Sửa câu False')
    judgment.locator('textarea').fill('Mia lived in Rome.')
    expect(fix).to_have_text('Sửa câu False')
    fix.click()
    expect(judgment.locator('textarea')).to_be_focused()
    judgment.locator('textarea').fill('Mia lived in New York.')
    expect(fix).not_to_have_text('Sửa câu False')
    judgment.get_by_text('True', exact=True).click()
    expect(judgment.locator('textarea')).to_have_count(0)
    judgment.get_by_text('False', exact=True).click()
    expect(judgment.locator('textarea')).to_have_value('Mia lived in New York.')
    inline.get_by_role('button', name='Where', exact=True).click()
    inline.locator('textarea').fill('In New York.')
    expect(page.locator('[data-activity-format="short_answer"]')).to_have_count(0)
    open_section('reading-templates')
    expect(inline.locator('textarea')).to_have_value('In New York.')
    expect(judgment.locator('textarea')).to_have_value('Mia lived in New York.')
    page.set_viewport_size({'width': 320, 'height': 720})
    if page.locator('.edition-mobile-switch').is_visible():
        page.locator('.edition-mobile-switch button').last.click()
    expect(judgment.locator('textarea')).to_be_visible()
    page.get_by_test_id('reading-exercise-bar').locator('.reading-nav-open').click()
    page.locator('.reading-nav-dialog [data-reading-nav-tile]').last.click()
    expect(inline.locator('textarea')).to_be_visible()
    photo('question-and-answer-mobile')
    print('PASS corrections, question pairing, persisted drafts and narrow navigation')

    # Separate story and reflection. The matching, blank and event IDs differ.
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const sec = snap.readingSections.find(s => s.id === 'rs-ellis-06')
        const book = snap.readingBooks.find(b => b.id === sec.book_id)
        snap.readingBooks.push({...book,id:'story-wild',title:'The Call of the Wild'})
        const base = {...snap.readingActivities.find(a => a.id === 'ra-ellis-06-1'),
            title:'Activity 2 — Part A', activity_type:'matching', grading_mode:'auto',
            instruction:'Match these halves of sentences about Buck and Spitz. Add the connecting words in Part B.'}
        const section_id = 'story-builder'
        const starts = ['After that, he broke Spitz’s right front leg,', 'Spitz hated Buck',
            'The fight finished', 'He started to help the other dogs',
            'After a few minutes, Buck bit Spitz’s left front leg', 'Buck hated Spitz too,',
            'Then one night Spitz caught a rabbit', 'Each time Buck attacked, Spitz moved']
        const ends = ['the bone broke.', 'the two dogs started to fight.', 'he knew that Buck wanted to be lead dog.',
            'Spitz disappeared under the waiting pack of dogs.', 'bit him on the side.', 'he made his final attack.',
            'Spitz punished them.', 'he remembered him laughing when Curly died.']
        snap.readingSections.push({...sec,id:section_id,book_id:'story-wild',sort_order:1,
            title:'After Reading',category:'post_reading',content_markdown:''})
        snap.readingActivities.push({...base,section_id,id:'story-match',sort_order:1,
            payload:{left_items:starts.map((text,i)=>({id:String(i+1),text})),
                right_items:ends.map((text,i)=>({id:String(i+9),text:'___ '+text}))},
            answer_key:{1:'14',2:'11',3:'12',4:'15',5:'9',6:'16',7:'10',8:'13'}},
            {...base,section_id,id:'story-bank',sort_order:2,activity_type:'fill_word_bank',
            title:'Activity 2 — Part B',instruction:'Use each twice.',
            payload:{variant:'sentence_list',word_bank:['and','and then','because','when'],reusable:true,
                items:ends.map((text,i)=>({id:'gap'+i,text:(i+9)+'. ___ '+text})).reverse()},
            answer_key:{gap0:'and',gap1:'and',gap2:'because',gap3:'when',gap4:'and then',
                gap5:'and then',gap6:'when',gap7:'because'}},
            {...base,section_id,id:'story-order',sort_order:3,activity_type:'ordering',title:'Activity 2 — Part C',
            instruction:'Put the sentence beginnings in story order.',
            payload:{items:starts.map((text,i)=>({id:'event'+(i+1),text})).reverse()},
            answer_key:[2,6,4,7,8,5,1,3].map(i=>'event'+i)},
            {...base,section_id,id:'story-opinion',sort_order:4,activity_type:'short_answer',
            title:'Activity 3 — Your opinion',grading_mode:'teacher_review',answer_key:null,
            instruction:"What did you think about the characters in this story? Were they nice or nasty, clever or stupid? Did you feel sorry for any of them? Were they brave? Choose some characters, and complete some of these sentences.\\n\\nBuck / the fat man / Manuel / François / Perrault / Hal / Mercedes / John Thornton",
            payload:{questions:[{id:'q1',prompt:"Choose and complete some of these sentences:\\n1. I feel sorry for ___ because ___.\\n2. I think ___ was right/wrong to ___.\\n3. I think ___ did a very bad/good/brave thing when ___.\\n4. I think ___ did a very clever/stupid/brave thing when ___.\\n5. I think ___ was stupider/nicer/nastier than ___ because ___."}]}})
        store.saveDemoSnapshot(snap)
    }""")
    page.set_viewport_size({'width': 1440, 'height': 920})
    open_section('story-builder', 'story-wild')
    story = page.locator('.sentence-story')
    reflect = page.locator('.story-opinion')
    character = reflect.get_by_label('Nhân vật câu 5', exact=True)
    comparison = reflect.get_by_label('So sánh với câu 5')
    words = {i: reflect.get_by_role('combobox', name=f'Từ miêu tả câu {i}') for i in range(2, 6)}
    ending = reflect.get_by_label('Điền vào chỗ trống câu 5')
    first_name = reflect.get_by_label('Nhân vật câu 1', exact=True)
    first_ending = reflect.get_by_label('Điền vào chỗ trống câu 1')
    cta = page.get_by_test_id('reading-primary-cta')
    expect(page.locator('[data-reading-nav-activity]')).to_have_count(2)
    expect(story.locator('h2')).to_have_text('Bài 2 · Buck và Spitz')
    expect(reflect.locator('h2')).to_have_text('Bài 3 · Nêu cảm nghĩ')
    expect(reflect).not_to_contain_text('Your teacher will read')
    for panel in (story, reflect):
        feedback_link(page.locator('[data-paper-activity]').filter(has=panel))
    expect(story.locator('textarea')).to_have_count(0)
    expect(story.locator('.sb-start')).to_have_text('Spitz hated Buck')
    expect(story.locator('.sb-model em')).to_have_text(['Mia smiled','when','she saw snow.'])
    expect(story).to_contain_text('Build 8 sentences')
    expect(story).to_contain_text('Choose an ending first')
    expect(story).not_to_contain_text('Ghép 8 câu')
    expect(story.locator('.sb-slot.sb-end')).to_be_enabled()
    expect(story.locator('.sb-half')).to_have_count(8)
    expect(story.locator('.sb-half').last).to_be_in_viewport(ratio=1)
    expect(story.locator('.sb-word')).to_have_count(0)
    photo('story-desktop')
    page.set_viewport_size({'width': 320, 'height': 850})
    if page.locator('.edition-mobile-switch').is_visible():
        page.locator('.edition-mobile-switch button').last.click()
    assert story.evaluate('el => el.scrollWidth <= el.clientWidth')
    expect(reflect).not_to_be_visible()
    expect(story.locator('.sb-half').first).to_be_in_viewport()
    # Students can open Exercise 3 directly. Only the blank at the end needs typing.
    def choose_exercise(index, progress):
        page.get_by_test_id('reading-exercise-bar').locator('.reading-nav-open').click()
        options = page.locator('.reading-nav-dialog [data-reading-nav-tile]')
        expect(options).to_have_text(['2','3'])
        assert options.evaluate_all("nodes => nodes.map(n => n.dataset.answered === 'true')") == progress
        options.nth(index).click()

    choose_exercise(1, [False, False])
    expect(story).not_to_be_visible()
    expect(reflect.locator('textarea')).to_have_count(0)
    expect(reflect.get_by_role('textbox')).to_have_count(5)
    expect(reflect.get_by_role('combobox')).to_have_count(10)
    for i, options in enumerate([['right', 'wrong'], ['bad', 'good', 'brave'],
                                 ['clever', 'stupid', 'brave'], ['stupider', 'nicer', 'nastier']], start=2):
        expect(words[i]).to_have_value('')
        expect(words[i].get_by_role('option')).to_have_text(['Word', *options])
    expect(character).to_have_value('')
    character.select_option('John Thornton')
    expect(comparison.get_by_role('option', name='John Thornton')).to_be_disabled()
    words[5].select_option('nicer')
    comparison.select_option('Manuel')
    assert reflect.evaluate('el => el.scrollWidth <= el.clientWidth')
    expect(reflect).to_contain_text('Finish this sentence or skip it.')
    reflect.get_by_role('button', name='Xem hướng dẫn bằng tiếng Việt').click()
    expect(reflect).to_contain_text('Điền nốt hoặc bỏ qua câu này.')
    expect(reflect).not_to_contain_text('Giáo viên sẽ đọc')
    expect(ending).to_have_value('')
    choose_exercise(1, [False, False])
    thought = 'I think John Thornton was nicer than Manuel because he protected Buck.'
    ending.fill('he protected Buck')
    opinion_link = feedback_link(page.locator('[data-paper-activity]').filter(has=reflect))
    expect(opinion_link).to_have_accessible_name('Báo lỗi hoặc góp ý cho Bài 3 · Nêu cảm nghĩ')
    opinion_link.click()
    expect(report.get_by_label('Câu gặp vấn đề').locator('option')).to_have_count(6)
    page.keyboard.press('Escape')
    expect(opinion_link).to_be_focused()
    expect(ending).to_have_value('he protected Buck')
    expect(words[5]).to_have_value('nicer')
    words[5].select_option('')
    expect(ending).to_have_value('he protected Buck')
    choose_exercise(1, [False, False])
    words[5].select_option('nicer')
    words[2].select_option('right')
    words[2].select_option('wrong')
    expect(words[2]).to_have_value('wrong')
    reflect.get_by_role('button', name='Xóa câu 2').click()
    expect(words[2]).to_have_value('')
    choose_exercise(0, [False, True])
    expect(story.locator('.sb-half')).to_have_count(8)
    story.locator('.sb-half').filter(has_text='the bone broke').click()
    expect(story.locator('.sb-sentence .sb-end')).to_have_text('the bone broke.')
    expect(story.locator('.sb-word')).to_have_count(4)
    story.get_by_role('button', name='Đổi vế sau', exact=True).click()
    story.locator('.sb-half').filter(has_text='he knew that').click()
    expect(story.locator('.sb-sentence .sb-gap')).to_have_text('Chọn từ nối')
    expect(story.locator('.sb-sentence .sb-end')).to_have_text('he knew that Buck wanted to be lead dog.')
    expect(story.locator('.sb-word').first).to_be_in_viewport()
    assert story.evaluate('el => el.scrollWidth <= el.clientWidth')
    photo('story-mobile')
    story.locator('.sb-word').nth(3).click()
    expect(story).to_contain_text('When did Spitz hate Buck?')
    expect(story).not_to_contain_text('Spitz ghét Buck khi nào?')
    story.get_by_role('button', name='Xem hướng dẫn bằng tiếng Việt').click()
    expect(story).to_contain_text('Spitz ghét Buck khi nào?')
    story.locator('.sb-sentence .sb-join').click()
    story.locator('.sb-word').nth(2).click()
    expect(story).to_contain_text('Vì sao Spitz ghét Buck?')
    story.get_by_role('button', name='Show instructions in English').press('Space')
    expect(story).to_contain_text('Why did Spitz hate Buck?')
    expect(story).not_to_contain_text('Vì sao Spitz ghét Buck?')
    expect(story.locator('.sb-sentence')).to_have_text(
        'Spitz hated Buck because he knew that Buck wanted to be lead dog.')
    story.get_by_text('Thêm vào câu chuyện').click()
    expect(story).to_contain_text('Đã ghép 1/8 câu')
    expect(story.locator('.sb-half')).to_have_count(7)
    expect(story.locator('.sb-half').filter(has_text='he knew that')).to_have_count(0)
    assert story.locator('.sb-start').bounding_box()['width'] > story.locator('.sb-slot.sb-join').bounding_box()['width']
    choose_exercise(1, [False, True])
    expect(ending).to_have_value('he protected Buck')
    first_name.select_option('Buck')
    # Reopen with one finished sentence and one independently editable draft.
    page.set_viewport_size({'width': 1440, 'height': 920})
    open_section('story-builder', 'story-wild')
    expect(story).to_contain_text('Đã ghép 1/8 câu')
    expect(first_name).to_have_value('Buck')
    expect(first_ending).to_have_value('')
    expect(character).to_have_value('John Thornton')
    expect(words[5]).to_have_value('nicer')
    expect(comparison).to_have_value('Manuel')
    expect(ending).to_have_value('he protected Buck')
    for choice, suffix in [(1,'final attack'),(3,'disappeared'),(3,'punished'),(0,'bone broke'),
                           (2,'he remembered'),(0,'started to fight'),(1,'on the side')]:
        story.locator('.sb-half').filter(has_text=suffix).click()
        story.locator('.sb-word').nth(choice).click()
        story.get_by_text('Thêm vào câu chuyện').click()
    expect(story.locator('.sb-row')).to_have_count(8)
    story.get_by_role('button', name='Gỡ câu 1 để ghép lại').click()
    expect(story.locator('.sb-half')).to_have_count(1)
    story.locator('.sb-half').click()
    expect(story.locator('.sb-word').nth(2)).to_be_enabled()
    expect(story.locator('.sb-word').nth(3)).to_be_disabled()
    story.get_by_text('Hoàn tác').click()
    order = [2,1,3,4,5,6,7,8]
    for dest, source in enumerate([2,6,4,7,8,5,1,3]):
        index = order.index(source)
        while index > dest:
            story.get_by_role('button', name=f'Đưa câu {index+1} lên').click()
            order[index-1], order[index] = order[index], order[index-1]
            index -= 1
    story.get_by_role('button', name='Hoàn thành bài 2').click()
    expect(story.locator('.sb-finished')).to_contain_text('lead dog. Buck hated Spitz too,')
    expect(cta).to_have_text('Bài tiếp theo')
    choose_exercise(1, [True, False])
    first_ending.fill('he lost his home.')
    open_section('story-builder', 'story-wild')
    expect(first_ending).to_have_value('he lost his home.')
    expect(ending).to_have_value('he protected Buck')
    expect(story.locator('.sb-finished')).to_contain_text('attack. The fight finished')
    choose_exercise(0, [True, True])
    cta.click()
    expect(page.locator('[data-paper-footer] p[role=status]')).to_have_text('Giáo viên sẽ nhận xét phần viết sau khi em nộp bài.')
    page.locator('button.book-submit:visible').first.click()
    expect(results).to_contain_text('24/24 điểm')
    expect(results).to_contain_text('1 chờ nhận xét')
    opinion_result = page.locator('[data-reading-nav-activity="story-opinion"]')
    expect(opinion_result).to_contain_text('Đã nộp · Chờ giáo viên nhận xét')
    expect(page.locator('.reading-edition')).not_to_contain_text('Activity 2 — Part')
    expect(page.locator('.reading-edition')).to_contain_text('Bài 3 · Nêu cảm nghĩ')
    expect(page.locator('.reading-edition')).to_contain_text('I feel sorry for Buck because he lost his home. ' + thought)
    print('PASS inline opinion blanks and choices, mobile, drafts, undo, ordering and scores')
    for redo in [False, True]:
        page.evaluate("""async redo => {
            const store = await import('/src/services/demoStore.ts')
            const snap = store.loadDemoSnapshot()
            const sub = snap.readingSubmissions.find(s => s.section_id === 'story-builder')
            // A wrong auto-scored answer must not hide a required rewrite on mobile.
            if (redo) sub.answers['story-order'] = []
            Object.assign(sub, {status:'reviewed', grading_status:'teacher_graded',
                manual_evaluations:{'story-opinion':{verdict:redo?'needs_revision':'pass',score:1,max_score:2}},
                teacher_item_notes:{'__q__story-opinion__q1':{comment:'Please check Buck.',redo_required:redo},
                    '__meta_workflow':{redo_required:redo}}})
            store.saveDemoSnapshot(snap)
        }""", redo)
        open_section('story-builder', 'story-wild')
        expect(opinion_result).to_contain_text('1/2 điểm')
        expect(opinion_result).not_to_contain_text('Chờ giáo viên nhận xét')
        expect(header.get_by_role('button', name='Đã đúng hết')).to_have_count(0)
        if redo:
            page.set_viewport_size({'width': 390, 'height': 844})
            expect(opinion_result).to_contain_text('Cần sửa')
            expect(opinion_result).to_be_visible()
        opinion_result.get_by_role('button', name='Xem và sửa' if redo else 'Xem nhận xét').click()
        comment = opinion_result.locator('[data-reading-feedback="q1"]')
        expect(comment).to_contain_text('Please check Buck.')
        expect(comment.locator('textarea') if redo else comment).to_be_focused()
        expect(comment.locator('textarea') if redo else comment).to_be_in_viewport()
    print('PASS pending, published feedback, score and rewrite shortcuts')

    # A second title exercises the public template settings without any book-specific data.
    page.evaluate(r"""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const book = snap.readingBooks.find(b => b.id === 'rb-ellis-island')
        const book_id = 'writing-test'
        snap.readingBooks.push({...book,id:book_id,title:'A rainy day'})
        const section = {book_id,category:'chapter_check',is_unlocked:true}
        snap.readingSections.push(
          {...section,id:'rain-one',sort_order:1,title:'Chapter 1: Rain',content_markdown:'Kim went home.'},
          {...section,id:'rain-two',sort_order:2,title:'Chapter 2: Sun',is_unlocked:false,content_markdown:'The sun came out.'},
          {...section,id:'rain-gloss',sort_order:3,title:'Glossary',category:'vocabulary',
            content_markdown:'| Word | Meaning |\n| --- | --- |\n| rain coat | a coat for the rain |\n| sun | a star |'},
          {...section,id:'rain-writing',sort_order:4,title:'Activities',category:'discussion'})
        const activity = {section_id:'rain-writing',activity_type:'short_answer',grading_mode:'teacher_review',answer_key:null}
        snap.readingActivities.push(
          {...activity,id:'rain-join',sort_order:1,title:'Chapters 1–2',instruction:'Join the sentences.',
           payload:{writing_template:'combine',writing_options:'while, although',instruction_vi:'Ghép câu.',
             questions:[{id:'a',prompt:'It rained. Kim went outside.'}]}},
          {...activity,id:'rain-dialogue',sort_order:2,title:'Exercise 2',instruction:'Write a conversation.',
           payload:{writing_template:'dialogue',writing_options:'Kim, Jo',questions:[{id:'b',prompt:'Write here.'}]}})
        store.saveDemoSnapshot(snap)
    }""")
    open_section('rain-gloss', 'writing-test')
    page.get_by_label('Tìm từ hoặc nghĩa').fill('coat')
    expect(page.locator('.rw-glossary dt')).to_have_text('rain coat')
    open_section('rain-writing', 'writing-test')
    lookup = page.locator('[data-reading-nav-activity="rain-join"]')
    expect(lookup.get_by_role('button', name='Chương 2')).to_have_count(0)
    lookup.get_by_role('button', name='Chương 1').click()
    expect(page.get_by_test_id('reading-chapter-comparison-pane')).to_contain_text('Kim went home.')
    page.keyboard.press('Escape')
    lookup.get_by_role('button', name='Xem hướng dẫn bằng tiếng Việt').click()
    expect(lookup).to_contain_text('Ghép câu.')
    lookup.get_by_role('button', name='although').click()
    expect(lookup.locator('textarea')).to_have_value('Although it rained, Kim went outside.')
    page.get_by_role('button', name='Câu tiếp theo', exact=True).click()
    turns = page.locator('.rw-turn textarea')
    turns.first.fill('It is raining.')
    turns.last.fill('I know.')
    page.get_by_role('button', name='Thêm lượt thoại').click()
    expect(turns).to_have_count(3)
    turns.last.fill('Take a coat.')
    page.get_by_role('button', name='Xóa lượt 2').click()
    page.locator('.rw-turn select').last.select_option(label='Jo')
    page.set_viewport_size({'width': 1440, 'height': 960})
    expect(turns).to_have_count(2)
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('button.book-submit:visible').first.click()
    expect(page.locator('.reading-edition')).to_contain_text('Jo: Take a coat.')
    expect(page.locator('.reading-edition')).to_contain_text('Although it rained, Kim went outside.')
    print('PASS reusable open writing, chapter permissions, bilingual prompts, glossary and submitted dialogue')

    # One check after non-consecutive chapters. Switching the reference never changes the submission owner.
    page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const snap = store.loadDemoSnapshot()
        const book = snap.readingBooks.find(b => b.id === 'rb-ellis-island')
        const book_id = 'river'
        snap.readingBooks.push({...book,id:book_id,title:'Downstream'})
        for (const i of [1,2,3]) snap.readingSections.push({
          id:'river-'+i, book_id, category:'chapter_check', is_unlocked:i!==2, sort_order:i,
          title:'Chapter '+i, content_markdown:'The stream crosses valley '+i+'.'})
        snap.readingActivities.push({id:'river-quiz',section_id:'river-3',sort_order:1,title:'River story',
          instruction:'Answer the question.',activity_type:'short_answer',grading_mode:'teacher_review',answer_key:null,
          payload:{chapter_scope:{mode:'multiple',chapter_ids:['river-1','river-3'],allow_reread:true,require_read:true},
            questions:[{id:'q',prompt:'Where does the river go?'}],writing_template:'paragraph'}})
        store.saveDemoSnapshot(snap)
    }""")
    open_section('river-3', 'river')
    guide = page.locator('.chapter-guide')
    expect(guide).to_contain_text('Cần đọc xong Chương 1')
    expect(page.locator('[data-paper-activity]')).to_have_count(0)
    guide.locator('.chapter-sources button').first.click()
    expect(guide).to_contain_text('Bài tập chung')
    guide.get_by_role('button', name='Đánh dấu đã đọc', exact=True).click()
    expect(guide).to_contain_text('Đã đọc xong Chương 1')
    open_section('river-3', 'river')
    guide.locator('.chapter-go').click()
    field = page.locator('.rw-editor textarea')
    field.fill('Through the valley.')
    reader = page.get_by_test_id('chapter-reader')
    expect(reader.locator('button[aria-pressed]')).to_have_count(2)
    reader.get_by_role('button', name='Chương 1', exact=True).click()
    expect(reader).to_contain_text('valley 1')
    expect(field).to_have_value('Through the valley.')
    page.get_by_test_id('reading-primary-cta').click()
    page.locator('button.book-submit:visible').first.click()
    expect(page.locator('.reading-edition')).to_contain_text('Through the valley.')
    assert page.evaluate("""async () => {
        const store = await import('/src/services/demoStore.ts')
        const rows = store.loadDemoSnapshot().readingSubmissions.filter(s=>s.book_id==='river')
        return rows.length===2 && rows.filter(s=>s.answers['river-quiz']).length===1 &&
            rows.some(s=>s.section_id==='river-3' && s.answers['river-quiz']?.responses?.q==='Through the valley.')
    }""")
    print('PASS chapter prerequisites, non-consecutive sources, persisted reading and one check submission')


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
