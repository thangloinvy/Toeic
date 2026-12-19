"""Synthetic result-screen regression exercised from the real CBT entry point."""
from urllib.parse import urlparse

from playwright.sync_api import expect


RESULT_FIXTURES = (
    ('wrong', 390, True),
    ('mixed-blanks', 390, True),
    ('split', 1440, True),
    ('unsure', 390, True),
    ('perfect', 1440, True),
    ('score-only', 390, True),
    ('waiting', 320, True),
    ('gap', 390, True),
    ('multi', 390, True),
    ('manual', 390, True),
    ('manual-mixed', 390, True),
    ('locked', 390, False),
    ('unknown', 320, None),
)


def check_result(page, origin, case, width, released, screenshots=None):
    # A pending manual response is hidden, so the single remaining review can
    # fit in 844px. Use a shorter phone here to exercise the scroll assertion.
    height = 667 if case == 'manual-mixed' else (844 if width < 500 else 900)
    page.set_viewport_size({'width': width, 'height': height})
    page.emulate_media(reduced_motion='reduce')
    page.set_default_timeout(15000)
    is_wrong = case in ('wrong', 'split', 'manual-mixed', 'mixed-blanks')
    has_graded_wrong = is_wrong or case in ('gap', 'multi')
    has_manual = case in ('manual', 'manual-mixed')
    scaled = case in ('locked', 'unknown')
    manual_answer = 'Một câu trả lời mẫu cần đọc và chấm.'
    part = 7 if case == 'split' else 5
    assignment = dict(id='41000000-0000-0000-0000-000000000003', code='EXAM39',
                      title='Bài thi mẫu', type='mini_test', track='ielts' if scaled else 'toeic',
                      status='published', time_limit_minutes=15,
                      # Start metadata may be stale; only the submission decides release.
                      show_result_immediately=case != 'split',
                      question_count=7 if case == 'mixed-blanks' else 2 if is_wrong else 1, student_name=None)
    student = dict(id='41000000-0000-0000-0000-000000000002', name='Học sinh mẫu', is_test_student=True)
    questions = [
        dict(id=f'41000000-0000-0000-0000-00000000001{n}', part=part, order_index=n,
             question_format=('short_answer' if has_manual and n == 1 else 'gap_fill' if case == 'gap'
                              else 'mcq_multi' if case == 'multi' else 'mcq_single'),
             source_label=f'Q{n}',
             passage_text='A sample passage used for a reading check.' if part == 7 else None,
             question_text=f'Câu mẫu {n}: Choose the best option.',
             options={} if case == 'gap' else {'A': 'First', 'B': 'Second'})
        for n in range(1, assignment['question_count'] + 1)
    ]
    review = []
    for q in questions:
        is_manual = q['question_format'] == 'short_answer'
        review.append(dict(q, question_id=q['id'], correct_option=None if is_manual or case == 'gap' else 'A',
                           selected_option='B' if case == 'mixed-blanks' and q['order_index'] == 2 else 'A,B' if case == 'multi' else 'A' if q['order_index'] == 1 and
                           not is_manual and case != 'gap' else None,
                           multi_selected_options=['A', 'B'] if case == 'multi' else None,
                           text_answer=manual_answer if is_manual else 'Monday' if case == 'gap' else None,
                           accepted_answers=['Tuesday'] if case == 'gap' else ['A'] if case == 'multi' else [],
                           is_correct=q['order_index'] == 1 and not is_manual and case not in ('gap', 'multi'),
                           is_lucky_guess=case == 'unsure' or (case == 'mixed-blanks' and q['order_index'] == 2),
                           explanation='Lời giải của bài mẫu.'))
    summary = dict(submission_id='41000000-0000-0000-0000-000000000099',
                   assignment_title=assignment['title'], student_name=student['name'],
                   score_correct=0 if case in ('waiting', 'gap', 'multi') or has_manual else 1,
                   score_total=0 if case == 'waiting' else len(questions),
                   # Historical RPC results can carry summary fields even when review is withheld.
                   total_seconds=25, scaled_score=7.5 if scaled else None,
                   score_scale_type='ielts_band' if scaled else 'toeic_raw',
                   section_breakdown={'mcq_single': {'correct': 1, 'total': len(questions)}},
                   review_items=review if case in ('wrong', 'split', 'mixed-blanks', 'unsure', 'perfect', 'gap', 'multi', 'manual', 'manual-mixed') else [])
    if released is not None:
        summary['show_result_immediately'] = released
    called = []

    def rpc(route):
        name = urlparse(route.request.url).path.split('/')[-1]
        headers = {'access-control-allow-origin': origin, 'access-control-allow-headers': '*'}
        if route.request.method == 'OPTIONS':
            return route.fulfill(status=204, headers=headers)
        called.append(name)
        body = {
            'get_assignment_public_info': assignment,
            'start_student_exam': dict(assignment=assignment, student=student, questions=questions),
            'submit_student_exam': summary,
        }.get(name, [])
        return route.fulfill(json=body, headers=headers)

    page.route('http://127.0.0.1:54321/rest/v1/rpc/**', rpc)
    page.goto(origin + '/exam/EXAM39')
    page.locator('#student-exam-pin').fill('410012')
    page.get_by_role('button', name='Xác nhận Mã PIN →').click()
    page.get_by_role('button', name='Bắt đầu làm bài', exact=True).click()
    if has_manual or case == 'gap':
        page.get_by_role('textbox', name='Câu trả lời', exact=True).fill(manual_answer if has_manual else 'Monday')
    elif case == 'multi':
        page.get_by_role('button', name='A. First', exact=False).click()
        page.get_by_role('button', name='B. Second', exact=False).click()
    else:
        page.locator('[data-testid^="question-options-grid-"] button').first.click()
    page.get_by_role('button', name='Nộp bài', exact=True).first.click()
    page.get_by_role('button', name='Nộp bài ngay', exact=True).last.click()
    head = page.get_by_role('heading', name='Đã nộp bài thành công!', exact=True)
    expect(head).to_be_focused()
    hero = page.get_by_test_id('exam-result-hero')
    cta = hero.locator('button[data-variant=accent]')
    expect(cta).to_have_count(1)
    expect(cta).to_be_in_viewport(ratio=1)
    assert cta.bounding_box()['height'] >= 44
    assert page.evaluate('document.documentElement.scrollWidth') <= width
    assert called.count('submit_student_exam') == 1
    score = page.get_by_role('heading', name='Điểm bài làm', exact=True)
    detail = page.get_by_role('heading', name='Đáp án & Giải thích chi tiết', exact=True)
    expect(score).to_have_count(int(released is True and case != 'waiting' and not has_manual))
    expect(detail).to_have_count(int(bool(summary['review_items']) and case != 'manual'))
    if screenshots and case in ('wrong', 'locked'):
        page.screenshot(path=screenshots / f'exam-result-{case}.png')

    if case in ('locked', 'unknown', 'waiting'):
        expect(page.get_by_text('7.5', exact=True)).to_have_count(0)
        expect(page.get_by_text('1/1', exact=True)).to_have_count(0)
        expect(page.get_by_text('Độ chính xác', exact=True)).to_have_count(0)
        expect(page.get_by_text('Điểm cần ôn', exact=False)).to_have_count(0)
        assert not any('weakness' in name for name in called), called
        expect(hero.get_by_text({
            'locked': 'Điểm và đáp án chưa được mở cho bài này.',
            'unknown': 'Thông tin kết quả hiện chưa sẵn sàng.',
            'waiting': 'Hiện chưa có điểm hoặc đáp án để hiển thị.',
        }[case], exact=True)).to_be_visible()
    if has_manual:
        expect(hero.get_by_text('Bài có câu cần chấm tay', exact=False)).to_be_visible()
        expect(page.get_by_text(manual_answer, exact=False)).to_have_count(0)
        expect(page.get_by_role('group', name='Câu 1 · Part 5', exact=True)).to_have_count(0)
        if case == 'manual':
            expect(page.get_by_text('Điểm cần ôn', exact=False)).to_have_count(0)
            assert not any('weakness' in name for name in called), called
    if case == 'mixed-blanks':
        expect(hero.get_by_test_id('exam-result-counts')).to_have_text('1 đúng · 1 sai · 5 bỏ trống')
        examples = page.locator('#exam-debrief-items')
        expect(examples.locator('details')).to_have_count(3)
        page.get_by_role('button', name='Xem tất cả 6 câu').click()
        expect(examples.locator('details')).to_have_count(6)
        expect(examples.get_by_text('Sai · Chưa chắc', exact=False)).to_have_count(1)
        head.focus()
    if has_graded_wrong or case == 'unsure':
        wrong_count = sum(not item['is_correct'] for item in summary['review_items']
                          if item.get('question_format') != 'short_answer' or item.get('accepted_answers'))
        label = f'Chữa {wrong_count} câu' if has_graded_wrong else 'Xem câu chưa chắc'
        expect(cta).to_have_text(label)
        page.keyboard.press('Tab')
        expect(cta).to_be_focused()
        cta.press('Enter')
        n = 2 if is_wrong else 1
        card = page.get_by_role('group', name=f'Câu {n} · Part {part}', exact=True)
        expect(card).to_be_focused()
        expect(card).to_be_in_viewport()
        if is_wrong:
            assert page.evaluate('window.scrollY') > 0
        if case == 'gap':
            expect(card).to_contain_text('Trả lời: Monday → Đáp án: Tuesday')
            expect(card.get_by_text('(A)', exact=True)).to_have_count(0)
            expect(card.get_by_text('Chưa chọn đáp án', exact=True)).to_have_count(0)
        if case == 'multi':
            expect(card.get_by_text('Em chọn · Đáp án đúng', exact=True)).to_be_visible()
            expect(card.get_by_text('Em đã chọn (Sai)', exact=True)).to_be_visible()
        assert called.count('submit_student_exam') == 1
    else:
        expect(cta).to_have_text('Về Cổng học sinh')
        if case in ('locked', 'perfect'):
            cta.click()
            expect(page).to_have_url(origin + '/student')

    print(f'PASS  exam result {case}: {width}px, release gate and next action')
