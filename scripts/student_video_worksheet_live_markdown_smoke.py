"""Two configured, isolated learner browsers see a new worksheet display revision."""
import base64
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import expect, sync_playwright
from student_video_worksheet_smoke import DB, ORIGIN, SYNTHETIC_MP4

ASSIGNMENT = '84400000-0000-0000-0000-000000000001'
CLASS = '84400000-0000-0000-0000-000000000002'
LEARNERS = {
    '84401': '84400000-0000-0000-0000-000000000041',
    '84402': '84400000-0000-0000-0000-000000000042',
}
SOURCE = '# Original worksheet\n\nFirst original prompt [[answer]]\n\nSecond original prompt [[answer]]'
UPDATED = '# Revised worksheet\n\nFirst corrected prompt [[answer:1]]\n\nSecond corrected prompt [[answer:2]]'
MEDIA = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/qa-2026/fixture.mp4'
RECEIPTS = {'84402': {
    'id': '84400000-0000-0000-0000-000000000022', 'assignment_id': ASSIGNMENT,
    'student_id': LEARNERS['84402'], 'answers': ['historical first', 'historical second'],
    'feedback': 'Historical receipt feedback', 'submitted_at': '2026-11-01T01:02:03Z',
    'reviewed_at': '2026-11-01T01:02:05Z', 'revision': 1,
}}


def check(build: Path, hide=False, keep_draft=True):
    receipts = dict(RECEIPTS)
    base = {
        'id': ASSIGNMENT, 'class_id': CLASS, 'title': 'Worksheet for live Markdown', 'instructions': SOURCE,
        'questions': ['First original prompt', 'Second original prompt'],
        'video_url': MEDIA, 'status': 'published', 'revision': 1, 'numbered_revision': False,
        'created_at': '2026-11-01T01:00:00Z', 'updated_at': '2026-11-01T01:00:00Z',
    }
    latest_revision = 1
    hidden = []
    signed_in = set()
    reads = {pin: [] for pin in LEARNERS}
    opens = {pin: [] for pin in LEARNERS}
    submissions = []
    media_reads = 0

    def asset(route):
        nonlocal media_reads
        address = route.request.url
        if address == MEDIA:
            media_reads += 1
            return route.fulfill(content_type='video/mp4', body=base64.b64decode(SYNTHETIC_MP4))
        if not address.startswith(ORIGIN + '/'):
            return route.abort()
        path = urlparse(address).path
        file = (build / ('index.html' if path == '/student' else path.lstrip('/'))).resolve()
        return route.fulfill(path=file) if build in file.parents and file.is_file() else route.abort()

    def mock(pin, route):
        nonlocal latest_revision
        user_id = LEARNERS[pin]
        token = pin[-1] * 64
        request = route.request
        name = urlparse(request.url).path.rsplit('/', 1)[1]
        headers = {'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': '*'}
        if request.method == 'OPTIONS':
            return route.fulfill(status=204, headers=headers)
        args = request.post_data_json
        student = {'id': user_id, 'name': 'Synthetic learner', 'active_tracks': ['toeic'],
                   'is_test_student': True, 'current_listening': 100, 'current_reading': 100, 'target_score': 500}
        if name == 'login_student_hub':
            if pin in signed_in:
                # Reopening the worksheet restores the learner's session without retaining a PIN.
                assert args['p_pin'] == '' and request.headers.get('x-student-token') == token
            else:
                assert args['p_pin'] == pin
                signed_in.add(pin)
            return route.fulfill(headers=headers, json={
                'student': student, 'assignments': [], 'vocab_cards': [], 'classes': [],
                'session_token': token, 'session_expires_at': '2099-01-01T00:00:00Z',
                'recent_game_sessions': [], 'pedagogy_settings': {'mastery_streak_threshold': 3}
            })
        if name.startswith('video_worksheet_student_'):
            assert request.headers.get('x-student-token') == token and args['p_expected_student_id'] == user_id
        receipt = receipts.get(pin)
        if name == 'video_worksheet_student_list':
            listing = {k: v for k, v in base.items() if k not in ('instructions', 'questions')}
            listing['question_count'] = len(base['questions'])
            meta = {k: v for k, v in receipt.items() if k not in ('answers', 'feedback')} if receipt else None
            return route.fulfill(headers=headers, json=[{'assignment': listing, 'submission': meta}])
        if name == 'video_worksheet_student_open_revision':
            opens[pin].append(args)
            return route.fulfill(headers=headers, json={'assignment': base, 'submission': receipt})
        if name == 'video_worksheet_student_current_markdown':
            reads[pin].append(args)
            assert set(args) == {'p_assignment_id', 'p_expected_student_id', 'p_seen_revision'}
            assert args['p_assignment_id'] == ASSIGNMENT
            return route.fulfill(headers=headers, json={
                'assignment_id': ASSIGNMENT, 'class_id': CLASS, 'revision': latest_revision,
                'content': None if args['p_seen_revision'] == latest_revision else {
                    'instructions': UPDATED, 'numbered_revision': True, 'teacher_guidance': 'A new note',
                    **({'hidden_answer_indexes': hidden} if hide else {}),
                },
            })
        if name == ('video_worksheet_student_submit_display_revision' if hide else 'video_worksheet_student_submit_revision'):
            assert pin == '84401' and args['p_revision'] == 1
            assert args['p_answers'] == ['work in progress' if not hide and keep_draft else '', 'second answer']
            if hide and keep_draft and latest_revision == 5:
                assert args['p_display_revision'] == 5
                latest_revision = 6
                return route.fulfill(status=409, headers=headers, json={'code': '40001', 'message': 'Display changed'})
            if hide:
                assert args['p_display_revision'] == latest_revision
            submissions.append(args)
            receipts[pin] = {'id': '84400000-0000-0000-0000-000000000011', 'assignment_id': ASSIGNMENT,
                            'student_id': user_id, 'answers': args['p_answers'],
                            'feedback': None, 'reviewed_at': None, 'submitted_at': '2026-11-02T01:02:03Z',
                            'revision': 1}
            if hide:
                receipts[pin].update(display_revision=latest_revision, hidden_answer_indexes=[0])
            return route.fulfill(headers=headers, json=receipts[pin])
        if name == 'get_student_weakness_profile':
            return route.fulfill(headers=headers, json={
                'student': student, 'error_items': [], 'part_stats': [], 'recent_time_logs': [],
                'vocab_summary': {'due_count': 0, 'approved_total': 0, 'top_missed_words': []}, 'pending_assignments': [],
            })
        if name == 'get_student_progress_summary':
            return route.fulfill(status=404, headers=headers, json={'code': 'PGRST202', 'message': 'Not in fixture'})
        return route.fulfill(headers=headers, json=[])

    with sync_playwright() as PW:
        browser = PW.chromium.launch(channel='chrome', headless=True)
        def open_learner(pin, width):
            ctx = browser.new_context(viewport={'width': width, 'height': 880}, locale='vi-VN', service_workers='block')
            page = ctx.new_page()
            page.route('**/*', asset)
            page.route(DB + '/rest/v1/rpc/**', lambda route: mock(pin, route))
            page.goto(ORIGIN + '/student')
            page.get_by_label('Mã PIN học sinh', exact=True).fill(pin)
            page.get_by_text('Vào Cổng Học sinh', exact=True).click()
            if pin == '84401':
                page.get_by_test_id('recommended-task').click()
            else:
                ledger = page.get_by_role('region', name='Bài tập của em', exact=True)
                ledger.get_by_role('button', name=re.compile(r'^Đã xong \d+$')).click()
                ledger.get_by_role('button', name=re.compile(r'^Xem lại bài video ')).click()
            return page

        prior = open_learner('84402', 390)
        expect(prior.get_by_role('heading', name='Đã nộp cho giáo viên')).to_be_visible()
        expect(prior.locator('#worksheet-answer-0')).to_have_value('historical first')
        active = open_learner('84401', 1440)
        active.bring_to_front()
        expect(active.get_by_role('heading', name='Original worksheet')).to_be_visible()
        active.get_by_role('button', name='Phát video', exact=True).click()
        active.wait_for_function("document.querySelector('video').readyState >= 2")
        active.evaluate("window.__originalWorksheetVideo = document.querySelector('video')")
        original_reads = media_reads
        field = active.locator('#worksheet-answer-0')
        field.fill('work in progress' if keep_draft else '')
        field.evaluate("node => node.setSelectionRange(2, 6)")
        assert reads['84401'][0]['p_seen_revision'] == 1
        assert len(opens['84401']) == 1
        latest_revision = 2  # The next read sees the commit made by Save; SQL tests execute the actual save.
        expect(active.get_by_role('heading', name='Revised worksheet')).to_be_visible(timeout=16_000)
        expect(active.get_by_test_id('video-worksheet-display-version')).to_contain_text('phiên bản 2')
        expect(field).to_have_value('work in progress' if keep_draft else '')
        expect(field).to_be_focused()
        assert field.evaluate("n => [n.selectionStart, n.selectionEnd]") == ([2, 6] if keep_draft else [0, 0])
        assert active.evaluate("window.__originalWorksheetVideo === document.querySelector('video')")
        assert media_reads == original_reads, 'display refresh restarted the same video'
        assert len(opens['84401']) == 1 and not submissions, 'display refresh opened or submitted a new attempt'
        prior.bring_to_front()
        prior.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(prior.get_by_role('heading', name='Revised worksheet')).to_be_visible(timeout=5_000)
        expect(prior.get_by_test_id('video-worksheet-current-copy').get_by_role('textbox')).to_have_count(0)
        expect(prior.get_by_text('Bản gắn với bài nộp: phiên bản 1', exact=False)).to_be_visible()
        expect(prior.get_by_text('Historical receipt feedback', exact=False)).to_be_visible()
        expect(prior.locator('#worksheet-answer-0')).to_have_value('historical first')
        assert not submissions
        expected_opens = len(opens['84401'])
        active.bring_to_front()
        # Opening the worksheet now makes it the deep-link target. Reloading
        # should resume that same worksheet, not return to today's recommendation.
        assert parse_qs(urlparse(active.url).query).get('videoId') == [ASSIGNMENT], active.url
        active.reload()
        expect(active.get_by_role('heading', name='Revised worksheet')).to_be_visible(timeout=25_000)
        expect(active.locator('#worksheet-answer-0')).to_have_value('work in progress' if keep_draft else '')
        assert len(opens['84401']) == expected_opens + 1
        if keep_draft:
            assert opens['84401'][-1]['p_preferred_revision'] == 1
        if hide:
            field.focus()
            hidden = [0]
            latest_revision = 3
            expect(field).to_have_count(0, timeout=16_000)
            expect(active.get_by_text('First corrected prompt', exact=True)).to_have_count(0)
            expect(active.get_by_role('heading', name='Câu trả lời của em')).to_be_focused()
            expect(active.get_by_text('0/1 câu đã điền.', exact=False)).to_be_visible()
            expect(active.get_by_text('Câu đã ẩn không được gửi trong lượt này.', exact=False)).to_be_visible()
            hidden = []
            latest_revision = 4
            expect(field).to_have_value('work in progress' if keep_draft else '', timeout=16_000)
            hidden = [0]
            latest_revision = 5
            expect(field).to_have_count(0, timeout=16_000)
        active.locator('#worksheet-answer-1').fill('second answer')
        active.get_by_role('button', name='Nộp bài cho giáo viên').click()
        if hide and keep_draft:
            expect(active.get_by_role('alert')).to_contain_text('Phiếu vừa thay đổi')
            expect(active.get_by_test_id('video-worksheet-display-version')).to_contain_text('phiên bản 6')
            expect(active.locator('#worksheet-answer-1')).to_have_value('second answer')
            active.get_by_role('button', name='Thử nộp lại').click()
        expect(active.get_by_role('heading', name='Đã nộp cho giáo viên')).to_be_visible()
        expect(active.get_by_text('Bản gắn với bài nộp: phiên bản 1', exact=False)).to_be_visible()
        assert len(submissions) == 1
        if hide:
            expect(active.get_by_text('Câu này được ẩn khi nộp, không có câu trả lời.')).to_be_visible()
            prior.bring_to_front()
            prior.evaluate("window.dispatchEvent(new Event('focus'))")
            expect(prior.get_by_test_id('video-worksheet-display-version')).to_contain_text(f'phiên bản {latest_revision}')
            current = prior.get_by_test_id('video-worksheet-current-copy')
            expect(current.get_by_text('First corrected prompt', exact=True)).to_have_count(0)
            expect(prior.locator('#worksheet-answer-0')).to_have_value('historical first')
        browser.close()
    print('PASS current Markdown in two learners; existing receipt, draft, selected text, playback and bound slots intact')


if __name__ == '__main__':
    for hide, draft in [(False, True), (True, True), (True, False)]:
        check(Path(sys.argv[1]).resolve(), hide, draft)
