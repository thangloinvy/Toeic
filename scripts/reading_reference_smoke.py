"""Check both reference readers with identical local book data and isolated sessions."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:' + os.getenv('READING_PORT', '4726')
TREE = """63

Anne Frank's family tree

Alice Betty (Omi Frank) Rosa (Oma Hollander) m. Abraham Hollander m. Michael Frank

Otto m. Edith Robert Helene Herbert Walter Betti Julius m. Erich Elias

Stephan Bernd Margot Anne

About this family tree • 'm.' means 'married to' • Anne and her sister Margot called their grandmothers Omi Frank and Oma Hollander; 'Omi' and 'Oma' mean 'Grandma' (a short word for 'Grandmother')"""
TITLE = 'Anne Frank’s Family Tree'
DATES = "64 Timeline 1929 • 12' June Anne Frank is born 1942 • June Anne starts to write her diary."


def seed(page, teacher):
    page.set_default_timeout(12000)
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(ORIGIN + '/') else r.abort())
    page.goto(ORIGIN + ('/' if teacher else '/student'))
    return page.evaluate("""async ([teacher, title, content, timeline]) => {
        const demo = await import('/src/services/demoStore.ts')
        const student = teacher ? null : demo.demoCreateQuickTestStudent()
        if (!teacher && !student?.is_test_student) throw Error('Only test students')
        const book = demo.demoSeedEllisIslandBook()
        const snap = demo.loadDemoSnapshot()
        snap.readingBooks.find(b => b.id === book.id).title = 'The Life and Diaries of Anne Frank'
        const section = snap.readingSections.find(s => s.book_id === book.id)
        for (const [id, name, body, order] of [['tree', title, content, 100], ['dates', 'Timeline', timeline, 101]]) {
            snap.readingSections.push({...section, id, title: name, category:'discussion',
                content_markdown:body, sort_order:order, is_unlocked:!teacher})
        }
        demo.saveDemoSnapshot(snap)
        return student?.pin_code
    }""", [teacher, TITLE, TREE, DATES])


def check_tree(page, teacher):
    tree = page.get_by_test_id('reading-family-tree')
    expect(tree).to_be_visible()
    expect(tree.locator('.ft-full .ft-person')).to_have_count(17)
    expect(tree.locator('.ft-full .ft-person .lucide-venus')).to_have_count(7)
    expect(tree.locator('.ft-full .ft-person .lucide-mars')).to_have_count(10)
    expect(tree.locator('.ft-full .ft-marriage')).to_have_count(4)
    expect(tree.locator('.ft-person [lang="vi"]')).to_have_count(0)
    expect(page.locator('.reading-timeline, .book-submit')).to_have_count(0)
    page.evaluate('document.fonts.ready')
    people = tree.locator('.ft-full .ft-person').all_inner_texts()
    for width, height in [(1440, 960), (390, 844), (320, 640), (768, 1024), (1280, 720)]:
        page.set_viewport_size({'width': width, 'height': height})
        desktop = width >= 1200
        pane = tree.locator('.ft-full' if desktop else '.ft-compact')
        expect(pane).to_be_visible()
        if not teacher and width in (1440, 390) and os.getenv('REFERENCE_IMAGES'):
            page.screenshot(path=Path(os.environ['REFERENCE_IMAGES']) / f'tree-{width}.png', animations='disabled')
        assert tree.evaluate("""e => e.scrollWidth <= e.clientWidth + 1 &&
            e.scrollHeight <= e.clientHeight + 1 && [...e.querySelectorAll('.ft-full,.ft-branch,.ft-person,.ref-toolbar,footer')]
            .every(n => n.scrollWidth <= n.clientWidth + 1)"""), (teacher, width)
        if height > 760:
            expect(tree.locator('picture img')).to_be_visible()
            assert tree.locator('picture img').evaluate('img => img.decode().then(() => img.naturalWidth > 0)')
        if not desktop:
            pane.get_by_text('Mum’s side', exact=True).click()
            expect(pane.locator('[data-person="Rosa"]')).to_be_visible()
            pane.get_by_text('Dad’s side', exact=True).click()
            expect(pane.locator('[data-person="Stephan"]')).to_be_visible()
        pane.locator('[data-person="Helene"]').first.click()
        panel = tree.get_by_role('dialog', name='Helene Frank', exact=False)
        expect(panel).to_contain_text('Helene was Otto’s sister.')
        expect(panel).not_to_contain_text('Cô ruột')
        panel.get_by_text('Xem bản dịch').click()
        expect(panel).to_contain_text('Cô ruột')
        expect(panel).to_contain_text('Helene was Otto’s sister.')
        panel.get_by_text('Ẩn bản dịch').click()
        page.keyboard.press('Escape')
        expect(panel).to_have_count(0)
        tree.locator('header .ft-translate').click()
        expect(pane.locator('[data-person="Helene"]').first).to_contain_text('Cô ruột')
        if width == 390:
            pane.locator('[data-person="Helene"]').first.click()
            expect(panel).to_contain_text('Cô ruột')
            expect(panel).to_contain_text('Helene was Otto’s sister.')
            page.keyboard.press('Escape')
        tree.locator('header .ft-translate').click()
        if not desktop:
            pane.get_by_text('Anne’s family', exact=True).click()
        tree.locator('footer > button').click()
        guide = tree.get_by_role('dialog', name='Reading guide')
        guide.get_by_text('Xem bản dịch').click()
        expect(guide).to_contain_text('vợ chồng')
        page.keyboard.press('Escape')
    tree.get_by_role('button', name='Mark as read').click()
    expect(tree.locator('.ref-progress')).to_contain_text('Read')
    return people


def receipts(page):
    return page.evaluate("""async () => (await import('/src/services/demoStore.ts')).loadDemoSnapshot()
        .readingSubmissions.filter(s => s.section_id === 'tree')""")


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    options = dict(viewport={'width': 1440, 'height': 960}, reduced_motion='reduce', service_workers='block')
    teacher = browser.new_page(**options)
    seed(teacher, True)
    teacher.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
    teacher.get_by_test_id('teacher-work-center').wait_for()
    teacher.get_by_text('Đọc mở rộng', exact=True).first.click()
    teacher.get_by_test_id('reading-chapter-preview').wait_for()
    teacher.get_by_text('Sửa sách, Chương & Đáp án', exact=True).first.click()
    teacher.locator('div.truncate').filter(has_text=TITLE).last.click()
    launch = teacher.get_by_text('Xem như Học sinh', exact=True)
    launch.click()
    expected = check_tree(teacher, True)
    teacher.keyboard.press('Escape')
    launch.click()
    expect(teacher.get_by_role('button', name='Mark as read')).to_be_visible()
    assert not receipts(teacher)
    teacher.keyboard.press('Escape')
    teacher.locator('div.truncate').filter(has_text='Timeline').last.click()
    launch.click()
    expect(teacher.get_by_test_id('reading-reference-timeline')).to_be_visible()
    teacher.close()
    print('PASS teacher preview: Family Tree, local-only read state, Timeline')

    student = browser.new_page(**options)
    pin = seed(student, False)
    url = ORIGIN + '/student?tab=reading&bookId=rb-ellis-island&sectionId=tree'
    student.goto(url)
    student.get_by_label('Mã PIN học sinh', exact=True).fill(pin)
    student.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
    actual = check_tree(student, False)
    assert actual == expected
    student.goto(url)
    expect(student.get_by_test_id('reading-family-tree').locator('.ref-progress')).to_contain_text('Read')
    saved = receipts(student)
    assert len(saved) == 1 and not saved[0]['answers'] and not saved[0]['auto_total']
    student.get_by_role('button', name='Continue', exact=True).click()
    expect(student.get_by_test_id('reading-reference-timeline')).to_be_visible()
    print('PASS matching tree, translation, saved read status, no points, continue to Timeline')
    browser.close()
