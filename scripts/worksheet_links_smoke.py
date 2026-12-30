"""Synthetic worksheet browser regression; no real learner data or external requests."""
import json
import os
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:' + os.getenv('WORKSHEET_PORT', '4726')
TITLE = 'Synthetic hyperlink worksheet'
RAW = 'https://example.invalid/record'
NAMED = 'https://example.invalid/help'
INSTRUCTION = ('1. Practise the four questions. Focus on stress and intonation.\n\n'
               '(a) Are you free on Saturday?\n(b) Would you like to help out at a care home?\n'
               '(c) What kind of volunteer work would you like to do?\n(d) When can you start?\n\n'
               f'2. Record all four in one clip: {RAW}.\n3. [Recording instructions]({NAMED}).')
FIXTURE = dict(title=TITLE, level='A2', sections=[dict(title='Pronunciation', activities=[
    dict(title='Record', instruction=INSTRUCTION, activity_type='short_answer',
         payload=dict(questions=[dict(id='q1', prompt='Paste the link to your recording.')]),
         grading_mode='teacher_review'),
    dict(title='Short link', instruction=f'[Short help]({NAMED})', activity_type='short_answer',
         payload=dict(questions=[dict(id='q2', prompt='Optional reflection.')]), grading_mode='teacher_review')])])


def verify_links(scope):
    raw = scope.get_by_role('link', name=RAW + ' (mở trong tab mới)')
    named = scope.get_by_role('link', name='Recording instructions (mở trong tab mới)')
    for locator, url in [(raw, RAW), (named, NAMED)]:
        expect(locator).to_be_visible()
        expect(locator).to_have_attribute('href', url)
        expect(locator).to_have_attribute('target', '_blank')
        expect(locator).to_have_attribute('rel', 'noopener noreferrer')
    return raw, named


def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport=dict(width=1440, height=930), service_workers='block')
        def handle(route):
            url = route.request.url
            if url.startswith(ORIGIN + '/'): route.continue_()
            elif url in (RAW, NAMED): route.fulfill(status=200, content_type='text/html', body='<title>Synthetic link target</title>OK')
            else: route.abort()
        context.route('**/*', handle)
        page = context.new_page()
        page.set_default_timeout(12000)
        page.goto(ORIGIN + '/')
        page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
        page.get_by_text('Giao bài & Kho đề', exact=True).wait_for()
        student_path = page.evaluate('''async source => {
            const store = await import('/src/services/demoStore.ts');
            const {parseReadingBulkInput} = await import('/src/utils/readingBulkParser.ts');
            const imported = store.demoImportReadingBookBulk(parseReadingBulkInput(source), null,
                {worksheet: {classId:'cls-toeic-600', studentIds:['stu-01']}});
            const snap = store.loadDemoSnapshot();
            snap.readingBooks.find(b=>b.id===imported.book.id).status='published';
            store.saveDemoSnapshot(snap);
            return `/student?tab=reading&bookId=${imported.book.id}&sectionId=${imported.firstSectionId}`;
        }''', json.dumps(FIXTURE))
        page.reload()
        page.get_by_text('Giao bài & Kho đề', exact=True).click()
        page.get_by_role('navigation', name='Loại bài tập').get_by_role('button', name='Phiếu bài tập', exact=True).click()
        expect(page.get_by_text(TITLE, exact=True)).to_be_visible()
        page.get_by_role('button', name=TITLE, exact=True).click()
        expect(page.get_by_role('heading', name=TITLE, exact=True, level=1)).to_be_visible()
        if page.get_by_text('Chỉnh sửa phiếu & đáp án', exact=True).count():
            page.get_by_text('Chỉnh sửa phiếu & đáp án', exact=True).last.click()
        verify_links(page)
        expect(page.get_by_role('link', name='Short help (mở trong tab mới)')).to_be_visible()
        page.get_by_text('Xem lời giải', exact=True).first.click()
        dialog=page.get_by_role('dialog')
        verify_links(dialog)
        page.keyboard.press('Escape')
        print('PASS teacher and student preview links', flush=True)
        page.set_viewport_size(dict(width=390, height=844))
        page.goto(ORIGIN + student_path)
        page.get_by_label('Mã PIN học sinh', exact=True).fill('4601')
        page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
        # Direct worksheet links are the same entry point teachers send to learners.
        try:
            expect(page.get_by_text(TITLE, exact=True).first).to_be_visible(timeout=15000)
        except Exception:
            print(page.locator('body').inner_text()[-2000:], flush=True)
            raise
        raw, named = verify_links(page)
        field = page.locator('textarea').first
        field.fill('My synthetic answer')
        raw.focus()
        expect(raw).to_be_focused()
        with page.expect_popup() as popup:
            raw.press('Enter')
        tab = popup.value
        tab.wait_for_load_state()
        assert tab.url == RAW
        tab.close()
        expect(field).to_have_value('My synthetic answer')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        print('PASS mobile student keyboard link opens new tab, answer preserved, no horizontal overflow', flush=True)
        # A retry must remain local, even after the old 900ms autosave window.
        page.locator('textarea').nth(1).fill('Second answer')
        page.evaluate("""async () => {
            const {dataService} = await import('/src/services/dataService.ts');
            const load = dataService.getStudentReadingBooks;
            window.shelfRefreshes = 0;
            dataService.getStudentReadingBooks = (...args) => {
                window.shelfRefreshes++;
                return load(...args);
            };
        }""")
        submit = page.get_by_role('button', name='Nộp bài', exact=True)
        submit.click()
        retry = page.get_by_role('button', name='Chỉnh sửa / Nộp lại mục này')
        expect(retry).to_be_visible()
        assert page.evaluate('window.shelfRefreshes') == 1, 'Worksheet should refresh the shared shelf once'
        print('PASS single shelf refresh after worksheet submission')
        page.evaluate('''async path => {
            const store = await import('/src/services/demoStore.ts');
            const section = new URL(path, location.href).searchParams.get('sectionId');
            const sub = store.loadDemoSnapshot().readingSubmissions.find(
                s => s.section_id === section && s.student_id === 'stu-01');
            const marks = Object.fromEntries(Object.keys(sub.answers).map(k =>
                [k, {score: 8, max_score: 10, verdict: 'pass'}]));
            store.demoReviewReadingSubmission({submissionId: sub.id, teacherFeedback: 'Original',
                teacherItemNotes: {}, manualEvaluations: marks, gradingStatus: 'teacher_graded', redoRequired: false});
        }''', student_path)
        page.reload()
        retry.click()
        field.fill('New local retry')
        page.wait_for_timeout(1100)
        def saved_answers():
            return page.evaluate("""async path => {
                const store = await import('/src/services/demoStore.ts');
                const section = new URL(path, location.href).searchParams.get('sectionId');
                return JSON.stringify(store.loadDemoSnapshot().readingSubmissions.find(
                    s => s.section_id === section && s.student_id === 'stu-01').answers);
            }""", student_path)
        assert 'My synthetic answer' in saved_answers() and 'New local retry' not in saved_answers()
        page.goto(ORIGIN + student_path)
        retry.click()
        expect(field).to_have_value('New local retry')
        submit.click()
        expect(retry).to_be_visible()
        assert 'New local retry' in saved_answers()
        print('PASS retry draft isolated from original receipt, restored after reload, replaced only on submission')
        review = page.evaluate('''async path => {
            const store = await import('/src/services/demoStore.ts');
            const section = new URL(path, location.href).searchParams.get('sectionId');
            const data = store.loadDemoSnapshot();
            const sub = data.readingSubmissions.find(s => s.section_id === section && s.student_id === 'stu-01');
            const activity = text => Object.keys(sub.answers).find(id => JSON.stringify(sub.answers[id]).includes(text));
            const changed = activity('New local retry');
            const same = activity('Second answer');
            const original = data.readingRevisions.find(s => s.id === sub.id);
            return [sub.status, sub.grading_status, sub.teacher_feedback, sub.manual_evaluations[changed],
                sub.manual_evaluations[same]?.score, original.manual_evaluations[changed]?.score];
        }''', student_path)
        assert review == ['submitted', 'pending_review', None, None, 8, 8], review
        print('PASS revised answer awaits grading, unchanged answer and archived version retain scores')
        browser.close()


if __name__ == '__main__':
    run()
