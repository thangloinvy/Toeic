"""Confirm previously assigned work loads after sign-in, retry and token-only reload."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4277'
DB = 'http://127.0.0.1:54321'
SID = '90000000-0000-4000-8000-000000000001'
CID = '90000000-0000-4000-8000-000000000002'
TOKEN = 'a' * 64
PIN = '190024'
OLD = '2025-01-01T00:00:00Z'
STUDENT = {'id': SID, 'name': 'Synthetic Learner', 'active_tracks': ['toeic', 'ielts']}
TITLES = ['Old Reading worksheet', 'Old Video worksheet', 'Old Writing task', 'Old Speaking task']

def assignment(n, title, **extra):
    return {'id': f'90000000-0000-4000-8000-00000000000{n}',
            'title': title, 'status': 'published', 'created_at': OLD,
            'assigned_student_ids': [SID], **extra}

def run(build):
    build = build.resolve()
    headers = {'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': '*'}
    seen = []
    login_calls = 0
    deferred = []
    data = {
        'get_student_reading_books': [{'book': assignment(3, TITLES[0], worksheet_class_id=CID),
                                       'total_sections': 1, 'completed_sections': 0, 'redo_sections_count': 0}],
        'video_worksheet_student_list': [{'assignment': assignment(4, TITLES[1], question_count=1,
                                                                    class_id=CID), 'submission': None}],
        'get_student_writing_hub': {'student': STUDENT, 'tasks': [assignment(5, TITLES[2], min_words=50)]},
        'get_student_speaking_hub': {'student': STUDENT, 'tasks': [assignment(6, TITLES[3])]},
        'get_student_structure_clinics': {'student': STUDENT, 'clinics': []},
        'get_student_speed_reading_hub': {'student': STUDENT, 'assigned_tasks': [], 'attempts': []},

    }
    weakness = dict(student=STUDENT, error_items=[], part_stats=[], recent_time_logs=[],
                    vocab_summary=dict(due_count=0, approved_total=0, top_missed_words=[]),
                    pending_assignments=[])
    login = {'student': STUDENT, 'classes': [], 'assignments': [], 'vocab_cards': [],
             'session_token': TOKEN, 'session_expires_at': '2099-01-01T00:00:00Z',
             'pedagogy_settings': {'mastery_streak_threshold': 3}}

    def dispatch(route):
        nonlocal login_calls
        req = route.request
        if req.url.startswith(ORIGIN + '/'):
            path = urlparse(req.url).path
            file = (build / ('index.html' if path == '/student' else path.lstrip('/'))).resolve()
            if build in file.parents and file.is_file():
                return route.fulfill(path=file)
        if not req.url.startswith(DB + '/rest/v1/rpc/'):
            return route.abort()
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=headers)
        rpc = urlparse(req.url).path.rsplit('/', 1)[-1]
        args = req.post_data_json or {}
        seen.append((rpc, req.headers.get('x-student-token'), args))
        if rpc == 'login_student_hub':
            login_calls += 1
        if login_calls == 2 and rpc in ('get_student_feedback_notifications', 'get_student_question_issue_reports'):
            # Hold the bell responses until the assignments have actually rendered.
            deferred.append(route)
            return
        # A non-retriable fixture error before a manual refresh; current PostgREST
        # clients retry some 5xx responses and could hide a one-off fixture error.
        if rpc == 'video_worksheet_student_list' and login_calls <= 1:
            return route.fulfill(status=400, headers=headers, json={'message': 'Fixture retry'})
        return route.fulfill(headers=headers, json=login if rpc == 'login_student_hub' else weakness if rpc == 'get_student_weakness_profile' else data.get(rpc, []))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 800}, service_workers='block')
        page = context.new_page()
        page.route('**/*', dispatch)
        page.goto(ORIGIN + '/student')
        page.get_by_label('Mã PIN học sinh', exact=True).fill(PIN)
        page.get_by_text('Vào Cổng Học sinh', exact=True).click()
        page.get_by_role('button', name=re.compile('Chưa tải được bài video')).click(timeout=10000)
        expect(page.get_by_role('region', name='Bài tập của em', exact=True)).to_be_visible()
        for title in TITLES:
            expect(page.get_by_role('heading', name=title, exact=True).first).to_be_visible(timeout=10000)
        assert {urlparse(route.request.url).path.rsplit('/', 1)[-1] for route in deferred} == {
            'get_student_feedback_notifications', 'get_student_question_issue_reports'}
        for route in deferred:
            route.fulfill(headers=headers, json=[])
        print('PASS assignments visible while feedback and issue reports are pending')
        session = json.loads(page.evaluate('localStorage.getItem("toeic_student_session")'))
        assert session.get('pin') == '', 'The live session must not retain the plaintext PIN'
        page.reload()
        expect(page.get_by_role('region', name='Bài tập của em', exact=True)).to_be_visible()
        for title in TITLES:
            expect(page.get_by_role('heading', name=title, exact=True).first).to_be_visible(timeout=10000)

        # A short viewport must keep both the feedback panel and sign-out usable.
        page.set_viewport_size({'width': 360, 'height': 640})
        page.get_by_role('button', name='Phản hồi', exact=True).click()
        box = page.get_by_test_id('student-feedback-bell-popover').bounding_box()
        assert box['x'] >= 0 and box['x'] + box['width'] <= 360, box
        page.keyboard.press('Escape')
        page.get_by_role('button', name='Mở bảng tùy chọn').click()
        page.get_by_role('button', name=re.compile('Đăng xuất mã PIN')).click(trial=True)
        page.keyboard.press('Escape')

        for rpc in data:
            entries = [(token, args) for name, token, args in seen if name == rpc]
            assert len(entries) >= 2, f'{rpc} did not run after login and reload'
            assert all(token == TOKEN for token, _ in entries), f'Missing session token on {rpc}'
            assert all(PIN not in json.dumps(args) for _, args in entries), f'PIN sent to {rpc}'
        logins = [(token, args) for name, token, args in seen if name == 'login_student_hub']
        assert len(logins) >= 3 and all(token == TOKEN and PIN not in json.dumps(args)
                                        for token, args in logins[1:]), logins
        browser.close()
    print('PASS: old Reading, Video, Writing and Speaking tasks; manual retry; token-only reload')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build', type=Path, required=True)
    run(parser.parse_args().build)
