"""Render each supported response format in the production build with synthetic RPCs."""
from urllib.parse import urlparse

from playwright.sync_api import expect


def check_template(page, origin, screenshots=None):
    page.set_default_timeout(10000)
    page.emulate_media(reduced_motion='reduce')
    formats = ('mcq_single', 'mcq_multi', 'tfng_ynng', 'gap_fill', 'short_answer',
               'matching', 'thpt_leaflet_cloze', 'thpt_arrangement', 'thpt_clause_cloze',
               'thpt_reading_comp')
    assignment = dict(id='51000000-0000-4000-8000-000000000003', code='EXAM39',
                      title='Tiếng Anh nơi công sở', type='mini_test', track='toeic',
                      status='published', time_limit_minutes=10, question_count=len(formats))
    student = dict(id='51000000-0000-4000-8000-000000000002', name='Demo', is_test_student=True)
    questions = []
    for i, kind in enumerate(formats, start=1):
        questions.append(dict(
            id=f'51000000-0000-4000-8000-0000000000{i:02}', part=5, order_index=i,
            question_format=kind, source_label=f'Q{i}',
            question_text='a. When is the trip?\nb. On Friday.' if kind == 'thpt_arrangement'
                          else 'Please submit your travel expenses ______ Friday.',
            options=dict(A='until', B='by', C='during', D='since'),
            shared_options_pool=[dict(key='ii', text='Travel expenses')] if kind == 'matching' else None))

    questions[1].update(question_text='Which TWO services are included in the conference fee?',
                        options=dict(A='Airport transfers', B='Lunch vouchers', C='Hotel stays', D='Guided tours'))
    questions[2].update(question_text='The registration desk opens before the first session.')
    questions[3].update(question_text='Registration closes on ______.')
    questions[4].update(question_text='When does the conference start?')
    questions[5].update(question_text='Match the heading to the section about reimbursement.')

    def rpc(route):
        name = urlparse(route.request.url).path.split('/')[-1]
        headers = {'access-control-allow-origin': origin, 'access-control-allow-headers': '*'}
        if route.request.method == 'OPTIONS':
            return route.fulfill(status=204, headers=headers)
        body = {'get_assignment_public_info': assignment, 'start_student_exam': dict(
            assignment=assignment, student=student, questions=questions)}.get(name, [])
        return route.fulfill(json=body, headers=headers)

    page.route('http://127.0.0.1:54321/rest/v1/rpc/**', rpc)
    page.set_viewport_size({'width': 1440, 'height': 920})
    page.goto(origin + '/exam/EXAM39')
    page.locator('#student-exam-pin').fill('510012')
    page.get_by_role('button', name='Xác nhận Mã PIN →').click()
    page.get_by_role('button', name='Bắt đầu làm bài', exact=True).click()
    page.get_by_role('button', name='Tùy chọn').click()
    page.get_by_role('button', name='Xem dạng danh sách').click()
    rows = page.locator('.exercise-question')
    expect(rows).to_have_count(len(formats))
    for i, kind in enumerate(formats):
        row = rows.nth(i)
        if kind in ('gap_fill', 'short_answer'):
            row.get_by_role('textbox').fill('Friday')
        else:
            if kind == 'thpt_arrangement':
                expect(row.get_by_text('When is the trip?', exact=False)).to_have_count(1)
            if kind == 'tfng_ynng':
                option = row.get_by_role('button', name='TRUE', exact=True)
            else:
                option = row.locator('button.exercise-choice').nth(1 if kind == 'mcq_single' else 0)
            option.press('Space')
            expect(option).to_have_attribute('aria-pressed', 'true')
            if kind == 'mcq_multi':
                second = row.locator('button.exercise-choice').nth(1)
                second.press('Space')
                expect(second).to_have_attribute('aria-pressed', 'true')
                expect(option).to_have_attribute('aria-pressed', 'true')
        expect(page.get_by_role('progressbar', name='Số câu đã làm')).to_have_attribute('value', str(i+1))
    page.get_by_role('button', name='Câu 1, đã làm', exact=True).click()
    expect(rows.first).to_be_focused()
    page.evaluate('document.fonts.ready')
    for width in (1440, 820, 375, 320):
        page.set_viewport_size({'width': width, 'height': 900})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        if screenshots:
            page.evaluate('window.scrollTo(0,0)')
            page.screenshot(path=screenshots/f'exercises-{width}.png', animations='disabled')
    rows.first.get_by_role('button', name='Chưa chắc', exact=True).click()
    page.get_by_role('button', name='Danh sách câu', exact=True).click()
    expect(page.get_by_role('button', name='Câu 1, đã làm, chưa chắc')).to_be_visible()
    page.get_by_role('button', name='Câu 6, đã làm', exact=True).click()
    expect(rows.nth(5)).to_be_focused()
    expect(rows.nth(5).locator('.exercise-choice')).to_have_attribute('aria-pressed', 'true')
    print('PASS exercise template: 10 formats, keyboard, progress, flag, jump and responsive layout')
