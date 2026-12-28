"""Offline #047 regression through the real student Today entry, with synthetic local demo data."""
import argparse
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://toeic-progress.test'
NOW = '2026-12-14T15:00:00Z'
STUDENT_ID = 'student-progress-synthetic'


def fixtures(profile):
    data = {'students': [{'id': STUDENT_ID, 'name': 'Kiểm thử tiến độ', 'is_test_student': True,
                          'pin_code': '4701', 'active_tracks': ['toeic', 'ielts', 'thptqg'],
                          'target_score': 600, 'current_listening': 0, 'current_reading': 0}],
            'assignments': [], 'submissions': [], 'questions': []}

    def add(title, date, correct=8, total=10, **opts):
        key = f"a-{len(data['assignments'])}"
        assignment = {'id': key, 'code': f'QA-{key}', 'title': title, 'student_id': STUDENT_ID,
                      'type': opts.get('kind', 'mini_test'), 'track': opts.get('track', 'toeic'),
                      'module_type': opts.get('module', 'standard_exam'),
                      'status': opts.get('assignment_status', 'published'),
                      'time_limit_minutes': 15, 'created_at': '2026-11-01T00:00:00Z'}
        if not opts.get('missing_release'):
            assignment['show_result_immediately'] = opts.get('release', True)
        data['assignments'].append(assignment)

        def submit(submitted_at, answers_correct):
            data['submissions'].append({'id': f"sub-{key}-{len(data['submissions'])}",
                                        'assignment_id': key, 'student_id': STUDENT_ID,
                                        'submitted_at': submitted_at, 'started_at': submitted_at,
                                        'score_total': total, 'score_correct': answers_correct,
                                        'status': opts.get('sub_status', 'reviewed'), 'total_seconds': 480})
        if opts.get('prior'):
            submit('2026-11-25T10:00:00Z', total)
        submit(date, correct)
        data['questions'].extend({'id': f'{key}-q{n}', 'assignment_id': key}
                                 for n in range(opts.get('question_count', total)))

    if profile != 'empty':
        add('Bài TOEIC mới nhất', '2026-12-02T11:00:00Z' if profile == 'older' else '2026-12-12T11:00:00Z',
            prior=True)
    if profile == 'main':
        add('Ranh giới bảy ngày', '2026-12-07T17:00:00Z', correct=5)
        add('Một giây trước ngày đầu của tuần', '2026-12-07T16:59:59Z', correct=2)
        add('Bài tháng 2', '2026-12-01T10:00:00Z', correct=6)
        add('Bài tháng 3', '2026-11-27T10:00:00Z', correct=9)
        add('Bài tháng 4', '2026-11-26T10:00:00Z', correct=7)
        add('Bài tháng 5', '2026-11-21T10:00:00Z', correct=6)
        add('Ranh giới ba mươi ngày', '2026-11-14T17:00:00Z', correct=4)
        add('Quá ba mươi ngày', '2026-11-14T16:59:59Z', correct=10)
    for title, opts in [
        ('Bài bị khóa', {'release': False, 'correct': 1}),
        ('Không biết trạng thái công bố', {'missing_release': True}),
        ('IELTS nhiễu', {'track': 'ielts'}), ('THPT nhiễu', {'track': 'thptqg'}),
        ('Bài dạng khác', {'kind': 'micro_homework'}), ('Bài số câu khác', {'total': 8}),
        ('Không phải đề chuẩn', {'module': 'speed_reading'}),
        ('Chờ duyệt', {'sub_status': 'submitted'}), ('Cần làm lại', {'sub_status': 'needs_redo'}),
        ('Chưa xuất bản', {'assignment_status': 'draft'}),
        ('Điểm hỏng', {'correct': 11}), ('Số câu không khớp', {'question_count': 8}),
    ]:
        if profile in ['empty', 'older'] and title in ['Bài dạng khác', 'Bài số câu khác']:
            continue
        add(title, '2026-12-13T10:00:00Z' if title not in ['Bài dạng khác', 'Bài số câu khác']
            else '2026-12-11T10:00:00Z', **opts)
    add('Cùng ngày nhưng chưa tới giờ nộp', '2026-12-14T15:01:00Z')
    add('Ngày giờ không hợp lệ', '2026-11-31T11:00:00Z')
    add('Không có ngày', '')
    return data


def check(build, capture):
    def serve(route):
        url = urlparse(route.request.url)
        local = (build / unquote(url.path).lstrip('/')).resolve()
        if route.request.method != 'GET' or url.netloc != 'toeic-progress.test' or not local.is_relative_to(build):
            return route.abort()
        return route.fulfill(path=str(local if local.is_file() else build / 'index.html'))

    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(channel='chrome', headless=True)
        for profile, width, reduced in [('main', 1440, 'no-preference'),
                                        ('main', 320, 'reduce'),
                                        ('single', 390, 'reduce'), ('older', 390, 'reduce'),
                                        ('empty', 390, 'reduce')]:
            ctx = browser.new_context(viewport={'width': width, 'height': 900},
                                      service_workers='block', reduced_motion=reduced,
                                      timezone_id='America/Los_Angeles')
            ctx.route('**/*', serve)
            page = ctx.new_page()
            page.clock.set_fixed_time(NOW)
            errors = []
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.goto(ORIGIN + '/student')
            # Check single-track boundaries independently of the mixed-track BP09 fixture.
            data = fixtures(profile)
            data['students'][0]['active_tracks'] = ['toeic']
            page.evaluate("(data) => localStorage.setItem('toeic_cbt_platform_demo_v1', JSON.stringify(data))", data)
            page.get_by_label('Mã PIN học sinh', exact=True).fill('4701')
            page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
            page.locator('#student-today-performance > summary').click()
            chart = page.get_by_role('region', name='Tiến độ luyện TOEIC')
            expect(chart).to_be_visible()
            week = chart.get_by_role('radio', name='7 ngày')
            month = chart.get_by_role('radio', name='30 ngày')
            expect(week).to_be_checked()
            assert week.bounding_box()['height'] >= 44 and month.bounding_box()['height'] >= 44
            if reduced == 'reduce':
                assert chart.locator('.student-period-switch-knob').evaluate(
                    'el => getComputedStyle(el).transitionDuration') in ('0s', '1e-05s')
            assert page.locator('html').evaluate('el => el.scrollWidth') == width
            count = chart.get_by_role('status')
            series = chart.get_by_test_id('student-progress-series')
            if profile == 'main':
                expect(count).to_have_text('2 bài hợp lệ trong 7 ngày')
                expect(chart).to_contain_text('Bài kiểm tra ngắn · 10 câu/bài')
                expect(chart).to_contain_text('80%')
                expect(series.locator('circle')).to_have_count(2)
                scrub = chart.get_by_role('slider', name='Chọn bài để xem kết quả')
                scrub.press('Home')
                expect(scrub).to_have_value('0')
                expect(chart.locator('.student-period-latest')).to_contain_text('5/10 câu đúng')
                chart.get_by_role('button', name='Bài sau →').click()
                expect(scrub).to_have_value('1')
                expect(chart.locator('.student-period-latest')).to_contain_text('8/10 câu đúng')
                chart.get_by_text('Xem 2 bài', exact=True).click()
                expect(chart).to_contain_text('Ranh giới bảy ngày')
                expect(chart.locator('li time').first).to_have_attribute('datetime', '2026-12-08')
                expect(chart).not_to_contain_text('Một giây trước ngày đầu của tuần')
                if capture:
                    chart.screenshot(path=str(capture / f'progress-7d-{width}.png'), animations='disabled')
                week.focus()
                week.press('ArrowRight')
                expect(month).to_be_focused()
                expect(month).to_be_checked()
                expect(count).to_have_text('8 bài hợp lệ trong 30 ngày')
                expect(series.locator('circle')).to_have_count(6)
                expect(chart).to_contain_text('Một giây trước ngày đầu của tuần')
                expect(chart).to_contain_text('Xem 6 bài gần nhất')
                expect(chart).not_to_contain_text('IELTS nhiễu')
                expect(chart).not_to_contain_text('Bài bị khóa')
                expect(chart).not_to_contain_text('Bài số câu khác')
                if capture:
                    chart.screenshot(path=str(capture / f'progress-30d-{width}.png'), animations='disabled')
                month.press('ArrowLeft')
                expect(week).to_be_focused()
                expect(week).to_be_checked()
                expect(count).to_have_text('2 bài hợp lệ trong 7 ngày')
                month.click()
                expect(month).to_be_checked()
                expect(count).to_have_text('8 bài hợp lệ trong 30 ngày')
                print(f'PASS #047 {width}px: Vietnam midnight boundaries, real 2/8 totals & 6 marks cap, safe cohort, keyboard and click')
            elif profile == 'single':
                expect(count).to_have_text('1 bài hợp lệ trong 7 ngày')
                expect(chart).to_contain_text('80%')
                expect(chart).to_contain_text('Cần ít nhất 2 bài tương đương')
                expect(series).to_have_count(0)
                month.click()
                expect(count).to_have_text('1 bài hợp lệ trong 30 ngày')
                expect(series).to_have_count(0)
                print('PASS #047 one eligible released reviewed attempt: real value, no invented trend')
            elif profile == 'older':
                expect(count).to_have_text('0 bài hợp lệ trong 7 ngày')
                expect(chart).not_to_contain_text('%')
                expect(chart).to_contain_text('Bài kiểm tra ngắn · 10 câu/bài')
                month.click()
                expect(count).to_have_text('1 bài hợp lệ trong 30 ngày')
                expect(chart).to_contain_text('Bài kiểm tra ngắn · 10 câu/bài')
                expect(chart).to_contain_text('80%')
                expect(series).to_have_count(0)
                print('PASS #047 older cohort: no out-of-period fallback on 7 days, same group at 30 days')
            else:
                expect(count).to_have_text('0 bài hợp lệ trong 7 ngày')
                expect(series).to_have_count(0)
                expect(chart).to_contain_text('Chưa có bài TOEIC nào được công bố và duyệt')
                month.click()
                expect(count).to_have_text('0 bài hợp lệ trong 30 ngày')
                expect(chart).not_to_contain_text('%')
                print('PASS #047 no eligible attempts: zero count, no chart or leaked score')
            assert not errors, errors
            ctx.close()
        check_unified_progress(browser, serve)


def check_unified_progress(browser, serve):
    """BP09 unified Progress page: 3 KPIs, 7d/30d/custom filter, >=3 WPM trend gate, mobile table-first."""
    for width, height, expect_table_first in [(1440, 900, False), (390, 844, True), (320, 844, True)]:
        ctx = browser.new_context(
            viewport={'width': width, 'height': height},
            service_workers='block',
            reduced_motion='reduce',
            timezone_id='Asia/Ho_Chi_Minh',
        )
        ctx.route('**/*', serve)
        page = ctx.new_page()
        page.clock.set_fixed_time(NOW)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.goto(ORIGIN + '/student')
        data = fixtures('main')
        data['students'][0]['active_tracks'].append('communication')
        data['students'][0]['track_targets'] = {'communication': {'current_level': 'A2/B1'}}
        data['vocabCards'] = [
            {'id': word, 'word': word, 'student_id': STUDENT_ID, 'mastery_level': level,
             'created_at': created, 'next_review_at': due, 'status': status}
            for word, level, created, due, status in [
                ('budget', 2, '2026-12-07T17:00:00Z', NOW, 'approved'),
                ('follow up', 1, '2026-12-07T16:59:59Z', '2026-12-18T10:00:00Z', 'approved'),
                ('unapproved', 5, NOW, NOW, 'pending'),
            ]
        ]
        page.evaluate(
            "(data) => localStorage.setItem('toeic_cbt_platform_demo_v1', JSON.stringify(data))",
            data,
        )
        page.get_by_label('Mã PIN học sinh', exact=True).fill('4701')
        page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
        page.locator('#student-today-performance > summary').click()
        mixed = page.get_by_role('region', name='Tiến độ luyện tập', exact=True)
        expect(mixed.get_by_role('status')).to_have_text('4 bài hợp lệ trong 7 ngày')
        # Navigate to unified Tiến độ tab (button inside FcSlidingPillTabs or FcNotchedTabBar)
        page.get_by_role('tab', name='Tiến độ').or_(page.get_by_role('button', name='Tiến độ')).first.click()
        expect(page.get_by_test_id('progress-synthesis-banner')).to_be_visible()
        expect(page.get_by_test_id('progress-synthesis-action')).to_be_visible()
        kpis = page.get_by_test_id('unified-progress-kpis')
        expect(kpis).to_be_visible()
        assert kpis.locator('> div').count() == 3, f'Expected strictly 3 KPI cards, got {kpis.locator("> div").count()}'
        tf = page.get_by_test_id('progress-time-filter')
        expect(tf.locator('[data-range-preset="7d"]')).to_be_visible()
        expect(tf.locator('[data-range-preset="30d"]')).to_be_visible()
        vocab = page.get_by_role('region', name='Tiến độ từ vựng')
        expect(vocab).to_contain_text('1/2 thẻ đã nhớ')
        expect(vocab).to_contain_text('Đã thêm 2 thẻ trong kỳ')
        expect(vocab.get_by_role('button', name='Ôn 1 thẻ đến hạn')).to_be_visible()
        expect(vocab).to_contain_text('Bậc tiếp theo · B1')
        vocab.get_by_role('button', name='B2').click()
        expect(vocab).to_contain_text('Thay đổi cách diễn đạt')
        tf.locator('[data-range-preset="7d"]').click()
        expect(vocab).to_contain_text('Đã thêm 1 thẻ trong kỳ')
        expect(vocab).to_contain_text('1/2 thẻ đã nhớ')
        tf.locator('[data-range-preset="custom"]').click()
        expect(tf.get_by_label('Từ ngày')).to_be_visible()
        expect(tf.get_by_label('Đến ngày')).to_be_visible()
        tf.get_by_label('Từ ngày').fill('2026-12-09')
        expect(vocab).to_contain_text('Đã thêm 0 thẻ trong kỳ')
        tf.locator('[data-range-preset="30d"]').click()
        expect(vocab).to_contain_text('Đã thêm 2 thẻ trong kỳ')
        # With 0 timed reading sessions in fixtures('main'), WPM card must NOT invent a trend
        expect(kpis).to_contain_text('Cần ≥ 3 buổi')
        expect(page.get_by_test_id('progress-compact-table')).to_be_visible()
        if expect_table_first:
            expect(page.get_by_test_id('progress-chart-panel')).to_have_count(0)
            page.get_by_test_id('progress-view-chart').click()
            expect(page.get_by_test_id('progress-chart-panel')).to_be_visible()
        else:
            expect(page.get_by_test_id('progress-chart-panel')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'), f'Overflow at {width}px'
        vocab.get_by_role('button', name='Ôn 1 thẻ đến hạn').click()
        expect(page.get_by_test_id('vocab-due-hero')).to_contain_text('1 từ đến hạn')
        assert not errors, errors
        ctx.close()
    print('PASS BP09 unified progress: synthesis+action, 3 KPIs, vocab+CEFR, 7d/30d/custom, >=3 WPM gate, mobile table-first & no overflow')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path, help='Offline Vite demo build directory')
    parser.add_argument('--capture', type=Path, help='An existing evidence output directory')
    args = parser.parse_args()
    check(args.build.resolve(), args.capture)
