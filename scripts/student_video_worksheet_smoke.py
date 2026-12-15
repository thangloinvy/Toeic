"""Smoke the configured student Video Worksheet route with isolated synthetic RPCs."""
import argparse
import base64
import struct
import zlib
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4277'
DB = 'http://127.0.0.1:54321'
STUDENT = '00890000-0000-0000-0000-000000000001'
ASSIGNMENT = '00890000-0000-0000-0000-000000000002'
TOKEN = '0' * 64


def image_data(index):
    if index == 0:
        return 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAoAAAAfQnUZ1sf+BiOh/AAA='  # synthetic 3×3 solid-color image

    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))

    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes([0, 10 + index, 50, 90]))) + chunk(b'IEND', b'')
    return 'data:image/png;base64,' + base64.b64encode(png).decode('ascii')


def run(build: Path):
    build = build.resolve()
    source = '\n'.join(
        ['# Fixture only', '### Part A', '**a** “Write ____ here.” ©', '1. First step', '2. Second step', '',
         *[f'![Synthetic illustration {index + 1}]({image_data(index)})' for index in range(5)], '',
         '### Part B', '| Item | Action | Extra |', '| --- | --- | --- |', '| Toy | | None |',
         '### Part C', 'Final note.',
         '<img src="https://invalid.example/should-not-load" onload="window.rawHtmlRan=true">']
    )
    assignment = {
        'id': ASSIGNMENT, 'class_id': '00890000-0000-0000-0000-000000000003',
        'title': 'Synthetic video worksheet', 'instructions': source, 'video_url': None,
        'questions': ['Describe what you notice', 'Fill the blank', 'Give one example'],
        'status': 'published', 'created_at': '2026-01-01T11:00:00Z', 'updated_at': '2026-01-01T11:00:00Z'
    }
    student = {
        'id': STUDENT, 'name': 'Synthetic learner', 'active_tracks': ['toeic'], 'is_test_student': True,
        'current_listening': 100, 'current_reading': 100, 'target_score': 500
    }
    attempts = []
    saved = None
    delay_readback = False
    requests = []
    seen_rpc = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 320, 'height': 740}, locale='vi-VN', service_workers='block')
        page = context.new_page()
        page.set_default_timeout(14000)

        def local_assets(route):
            url = route.request.url
            path = urlparse(url).path
            if not url.startswith(ORIGIN + '/'):
                requests.append(url)
                return route.abort()
            file = (build / ('index.html' if path == '/student' else path.lstrip('/'))).resolve()
            if build in file.parents and file.is_file():
                return route.fulfill(path=file)
            return route.abort()

        def synthetic_rpc(route):
            nonlocal saved, delay_readback
            request = route.request
            rpc = urlparse(request.url).path.split('/')[-1]
            headers = {'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': '*'}
            if request.method == 'OPTIONS':
                return route.fulfill(status=204, headers=headers)
            if rpc == 'login_student_hub':
                return route.fulfill(headers=headers, json={
                    'student': student, 'assignments': [], 'vocab_cards': [], 'classes': [],
                    'session_token': TOKEN, 'session_expires_at': '2099-01-01T00:00:00Z',
                    'recent_game_sessions': [], 'pedagogy_settings': {'mastery_streak_threshold': 3}
                })
            if rpc == 'get_student_weakness_profile':
                return route.fulfill(headers=headers, json={
                    'student': student, 'error_items': [], 'part_stats': [], 'recent_time_logs': [],
                    'vocab_summary': {'due_count': 0, 'approved_total': 0, 'top_missed_words': []},
                    'pending_assignments': [],
                })
            if rpc.startswith('video_worksheet_student_'):
                assert request.headers.get('x-student-token') == TOKEN, 'Video RPC lacks the authenticated student token'
                seen_rpc.append(rpc)
            if rpc == 'video_worksheet_student_list':
                summary = {k: v for k, v in assignment.items() if k not in ('questions', 'instructions')}
                summary['question_count'] = len(assignment['questions'])
                metadata = {k: v for k, v in saved.items() if k not in ('answers', 'feedback')} if saved else None
                return route.fulfill(headers=headers, json=[{'assignment': summary, 'submission': metadata}])
            if rpc == 'video_worksheet_student_get':
                assert request.post_data_json == {'p_assignment_id': ASSIGNMENT, 'p_expected_student_id': STUDENT}
                if delay_readback:
                    delay_readback = False
                    return route.abort('internetdisconnected')
                return route.fulfill(headers=headers, json={'assignment': assignment, 'submission': saved})
            if rpc == 'video_worksheet_student_submit':
                args = request.post_data_json
                assert set(args) == {'p_assignment_id', 'p_answers', 'p_expected_student_id'}
                assert args['p_assignment_id'] == ASSIGNMENT and args['p_expected_student_id'] == STUDENT
                attempts.append(args['p_answers'])
                if not saved:
                    saved = {'id': '00890000-0000-0000-0000-000000000004', 'assignment_id': ASSIGNMENT,
                             'student_id': STUDENT, 'answers': args['p_answers'], 'feedback': None,
                             'submitted_at': '2026-03-01T10:00:00Z', 'reviewed_at': None}
                    delay_readback = True
                    return route.abort('internetdisconnected')
                return route.fulfill(status=409, headers=headers,
                                     json={'code': '23505', 'message': 'Already submitted'})
            if rpc == 'get_student_progress_summary':
                return route.fulfill(status=404, headers=headers, json={'code': 'PGRST202', 'message': 'Not in fixture'})
            return route.fulfill(headers=headers, json=[])

        page.route('**/*', local_assets)
        page.route(DB + '/rest/v1/rpc/**', synthetic_rpc)
        page.goto(ORIGIN + '/student')
        page.get_by_label('Mã PIN học sinh', exact=True).fill('870004')
        page.get_by_text('Vào Cổng Học sinh', exact=True).click()
        hero = page.get_by_test_id('daily-guided-session-hero')
        expect(hero).to_contain_text(assignment['title'])
        expect(page.get_by_test_id('recommended-task')).to_have_text('Mở phiếu video')
        assert 'video_worksheet_student_get' not in seen_rpc
        page.get_by_test_id('recommended-task').click()
        worksheet = page.get_by_test_id('student-video-worksheet')
        expect(worksheet.get_by_role('heading', name=assignment['title'])).to_be_focused()
        expect(worksheet.get_by_text('Giáo viên chưa thêm liên kết video.', exact=True)).to_be_visible()
        expect(worksheet.locator('iframe,video')).to_have_count(0)
        expect(worksheet.get_by_text('“Write ____ here.” ©', exact=False)).to_be_visible()
        expect(worksheet.get_by_role('table').locator('td')).to_have_count(3)
        expect(worksheet.get_by_role('table').locator('td').nth(1)).to_be_empty()
        expect(worksheet.get_by_role('img')).to_have_count(5)
        for image in worksheet.get_by_role('img').all():
            image.scroll_into_view_if_needed()
            image.evaluate('img => img.decode()')
        assert len(requests) == 0, requests
        assert not page.evaluate('window.rawHtmlRan')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

        for index, answer in enumerate(['First answer', 'Second answer', 'Third answer']):
            worksheet.get_by_role('textbox').nth(index).fill(answer)
        expect(worksheet.get_by_text('Đã giữ bản nháp trong tab này', exact=False)).to_be_visible()
        worksheet.get_by_role('button', name='Quay lại bài tập').click()
        page.get_by_test_id('recommended-task').click()
        expect(worksheet.get_by_role('textbox').first).to_have_value('First answer')
        worksheet.get_by_role('button', name='Nộp bài cho giáo viên').click()
        expect(worksheet.get_by_role('alert')).to_contain_text('Chưa xác nhận được bài đã nộp')
        expect(worksheet.get_by_role('heading', name='Đã nộp cho giáo viên')).to_have_count(0)
        worksheet.get_by_role('textbox').first.fill('Edited after disconnect')
        worksheet.get_by_role('button', name='Thử nộp lại').click()
        receipt = worksheet.get_by_role('heading', name='Đã nộp cho giáo viên')
        expect(receipt).to_be_focused()
        expect(worksheet.get_by_text('Các chỉnh sửa sau đó chưa được gửi.', exact=False)).to_be_visible()
        expect(worksheet.get_by_role('textbox').first).to_have_value('First answer')
        expect(worksheet.get_by_role('textbox').first).to_have_attribute('readonly', '')
        assert [attempt[0] for attempt in attempts] == ['First answer', 'Edited after disconnect'], attempts
        assert page.evaluate("!Object.keys(sessionStorage).some(k => k.startsWith('toeic:student-video-draft:'))")
        print('PASS 320px: worksheet, 5 images, empty table cell, blank video, scoped lazy RPC, draft, recovery and receipt')
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('configured_build', type=Path)
    run(parser.parse_args().configured_build)
