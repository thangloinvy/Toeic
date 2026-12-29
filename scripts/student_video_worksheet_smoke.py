"""Smoke the configured student Video Worksheet route with isolated synthetic RPCs."""
import argparse
import base64
import re
import struct
import zlib
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4277'
DB = 'http://127.0.0.1:54321'
STUDENT = '00890000-0000-0000-0000-000000000001'
ASSIGNMENT = '00890000-0000-0000-0000-000000000002'
TOKEN = '0' * 64

# Rendered as colored rectangles using a synthetic 64x40 canvas. No worksheet media.
SYNTHETIC_MP4 = (
    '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'
)


def image_data(index):
    if index == 0:
        return 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAoAAAAfQnUZ1sf+BiOh/AAA='  # synthetic 3×3 solid-color image

    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))

    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes([0, 10 + index, 50, 90]))) + chunk(b'IEND', b'')
    return 'data:image/png;base64,' + base64.b64encode(png).decode('ascii')


def run(build: Path, screenshots: Path | None = None):
    if screenshots:
        screenshots.mkdir(parents=True, exist_ok=True)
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
    revisions = []
    latest = 2
    rollout = False
    reject_later_submit = False

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 320, 'height': 740}, locale='vi-VN', service_workers='block', has_touch=True)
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
            if rpc == 'video_worksheet_student_current_markdown':
                return route.fulfill(status=404, headers=headers,
                                     json={'code': 'PGRST202', 'message': 'Missing RPC'})
            if rpc == 'video_worksheet_student_list':
                summary = {k: v for k, v in assignment.items() if k not in ('questions', 'instructions')}
                summary['question_count'] = len(assignment['questions'])
                metadata = {k: v for k, v in saved.items() if k not in ('answers', 'feedback')} if saved else None
                return route.fulfill(headers=headers, json=[{'assignment': summary, 'submission': metadata}])
            if rpc == 'video_worksheet_student_submit_revision' and reject_later_submit:
                assert request.post_data_json['p_revision'] == 2
                return route.fulfill(status=404, headers=headers, json={'code': 'PGRST202', 'message': 'Missing RPC'})
            if rollout and rpc in ('video_worksheet_student_open_revision', 'video_worksheet_student_submit_revision'):
                return route.fulfill(status=404, headers=headers, json={'code': 'PGRST202', 'message': 'Missing RPC'})
            if rollout and rpc == 'video_worksheet_student_get':
                assert request.post_data_json == {'p_assignment_id': ASSIGNMENT, 'p_expected_student_id': STUDENT}
                return route.fulfill(headers=headers, json={'assignment': assignment, 'submission': saved})
            if rollout and rpc == 'video_worksheet_student_submit':
                args = request.post_data_json
                assert args == {'p_assignment_id': ASSIGNMENT, 'p_expected_student_id': STUDENT, 'p_answers': ['v1 answer 1', 'v1 answer 2', 'v1 answer 3']}
                saved = {'id': '00890000-0000-0000-0000-000000000004', 'assignment_id': ASSIGNMENT,
                         'student_id': STUDENT, 'answers': args['p_answers'], 'feedback': None,
                         'submitted_at': '2026-03-02T10:00:00Z', 'reviewed_at': None}
                return route.fulfill(headers=headers, json=saved)
            if rpc == 'video_worksheet_student_open_revision':
                args = request.post_data_json
                assert args['p_assignment_id'] == ASSIGNMENT and args['p_expected_student_id'] == STUDENT
                preferred = args.get('p_preferred_revision')
                revisions.append(preferred)
                revision = saved['revision'] if saved else preferred or latest
                projection = {**assignment, 'revision': revision}
                if revision > 1:
                    projection['numbered_revision'] = True
                    projection['instructions'] = '\n\n'.join([
                        '# Read the latest teacher note.', 'Describe the image [[answer:2]]',
                        'Add a comment [[answer:1]]', 'Give an example [[answer:3]]',
                    ])
                if delay_readback:
                    delay_readback = False
                    return route.abort('internetdisconnected')
                return route.fulfill(headers=headers, json={'assignment': projection, 'submission': saved})
            if rpc == 'video_worksheet_student_submit_revision':
                args = request.post_data_json
                assert set(args) == {'p_assignment_id', 'p_answers', 'p_expected_student_id', 'p_revision'}
                assert args['p_assignment_id'] == ASSIGNMENT and args['p_expected_student_id'] == STUDENT
                assert args['p_revision'] in (1, 2)
                if args['p_revision'] == 2:
                    assert args['p_answers'] == ['Logical first', 'Current-version draft', 'Logical third']
                    saved = {'id': '00890000-0000-0000-0000-000000000004', 'assignment_id': ASSIGNMENT,
                             'student_id': STUDENT, 'answers': args['p_answers'], 'feedback': None,
                             'submitted_at': '2026-03-02T10:00:00Z', 'reviewed_at': None, 'revision': 2}
                    return route.fulfill(headers=headers, json=saved)
                attempts.append(args['p_answers'])
                if not saved:
                    saved = {'id': '00890000-0000-0000-0000-000000000004', 'assignment_id': ASSIGNMENT,
                             'student_id': STUDENT, 'answers': args['p_answers'], 'feedback': None,
                             'submitted_at': '2026-03-01T10:00:00Z', 'reviewed_at': None, 'revision': args['p_revision']}
                    delay_readback = True
                    return route.abort('internetdisconnected')
                return route.fulfill(status=409, headers=headers,
                                     json={'code': '23505', 'message': 'Already submitted'})
            if rpc == 'get_student_progress_summary':
                return route.fulfill(status=404, headers=headers, json={'code': 'PGRST202', 'message': 'Not in fixture'})
            return route.fulfill(headers=headers, json=[])

        def synthetic_paraphrase_due_count(route):
            request = route.request
            headers = {
                'access-control-allow-origin': ORIGIN,
                'access-control-allow-headers': '*',
                'access-control-allow-methods': 'HEAD, OPTIONS',
                'access-control-expose-headers': 'content-range',
            }
            if request.method == 'OPTIONS':
                return route.fulfill(status=204, headers=headers)
            assert request.method == 'HEAD'
            assert request.headers.get('x-student-token') == TOKEN
            params = parse_qs(urlparse(request.url).query)
            assert params.get('student_id') == [f'eq.{STUDENT}']
            assert params.get('select') == ['id']
            return route.fulfill(status=200, headers={**headers, 'content-range': '*/0'})

        def synthetic_journey_rails(route):
            request = route.request
            headers = {
                'access-control-allow-origin': ORIGIN,
                'access-control-allow-headers': '*',
                'access-control-allow-methods': 'GET, HEAD, OPTIONS',
            }
            if request.method == 'OPTIONS':
                return route.fulfill(status=204, headers=headers)
            assert request.method in ('GET', 'HEAD')
            assert request.headers.get('x-student-token') == TOKEN
            params = parse_qs(urlparse(request.url).query)
            assert params.get('student_id') == [f'eq.{STUDENT}']
            return route.fulfill(status=200, headers=headers, json=[])

        page.route('**/*', local_assets)
        page.route(DB + '/rest/v1/student_paraphrase_srs?**', synthetic_paraphrase_due_count)
        page.route(DB + '/rest/v1/student_journey_rails?**', synthetic_journey_rails)
        page.route(DB + '/rest/v1/rpc/**', synthetic_rpc)
        page.goto(ORIGIN + '/student')
        page.get_by_label('Mã PIN học sinh', exact=True).fill('870004')
        page.get_by_text('Vào Cổng Học sinh', exact=True).click()
        hero = page.get_by_test_id('daily-guided-session-hero')
        expect(hero).to_contain_text(assignment['title'])
        expect(page.get_by_test_id('recommended-task')).to_have_text('Mở phiếu video')
        assert 'video_worksheet_student_open_revision' not in seen_rpc
        page.evaluate('([key, questions]) => sessionStorage.setItem(key, JSON.stringify({time:Date.now(), questions, answers:["Old draft", "", ""]}))',
                      [f'toeic:student-video-draft:{STUDENT}:{ASSIGNMENT}', assignment['questions']])
        page.get_by_test_id('recommended-task').click()
        worksheet = page.get_by_test_id('student-video-worksheet')
        expect(worksheet.get_by_role('heading', name=assignment['title'])).to_be_focused()
        expect(worksheet.get_by_text('Giáo viên chưa thêm liên kết video.', exact=True)).to_be_visible()
        expect(worksheet).to_have_attribute('data-layout', 'single')
        expect(worksheet.get_by_test_id('video-worksheet-media')).to_have_count(0)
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

        assert revisions == [1], revisions
        expect(worksheet.get_by_role('textbox').first).to_have_value('Old draft')
        expect(worksheet.get_by_text('Read the latest teacher note.')).to_have_count(0)
        for index, answer in enumerate(['First answer', 'Second answer', 'Third answer']):
            worksheet.get_by_role('textbox').nth(index).fill(answer)
        expect(worksheet.get_by_text('Đã giữ bản nháp trong tab này', exact=False)).to_be_visible()
        worksheet.get_by_role('button', name='Quay lại bài tập').click()
        page.get_by_test_id('recommended-task').click()
        expect(worksheet.get_by_role('textbox').first).to_have_value('First answer')
        worksheet.get_by_role('button', name='Nộp bài cho giáo viên').click()
        expect(worksheet.get_by_role('alert')).to_contain_text('Chưa xác nhận được bài đã nộp')
        expect(worksheet.get_by_role('heading', name='Đã nộp cho giáo viên')).to_have_count(0)
        expect(worksheet.get_by_test_id('mascot-success-cheer')).to_have_count(0)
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

        # Fresh learner (no existing receipt/draft in fixture) starts on latest.
        saved = None
        worksheet.get_by_role('button', name='Quay lại bài tập').click()
        page.reload()
        page.get_by_test_id('recommended-task').click()
        expect(worksheet.get_by_text('Read the latest teacher note.')).to_be_visible()
        assert worksheet.get_by_role('textbox').evaluate_all('(fields) => fields.map(field => field.id)') == [
            'worksheet-answer-1', 'worksheet-answer-0', 'worksheet-answer-2',
        ]
        assert revisions[-1] is None
        worksheet.get_by_role('textbox').first.fill('Current-version draft')
        latest = 3
        worksheet.get_by_role('button', name='Quay lại bài tập').click()
        page.get_by_test_id('recommended-task').click()
        expect(worksheet.get_by_role('textbox').first).to_have_value('Current-version draft')
        assert revisions[-1] == 2
        worksheet.get_by_role('textbox').nth(1).fill('Logical first')
        worksheet.get_by_role('textbox').nth(2).fill('Logical third')
        reject_later_submit = True
        count_before = seen_rpc.count('video_worksheet_student_submit')
        worksheet.get_by_role('button', name='Nộp bài cho giáo viên').click()
        expect(worksheet.get_by_role('alert')).to_contain_text('Chưa xác nhận được bài đã nộp')
        assert seen_rpc.count('video_worksheet_student_submit') == count_before and saved is None
        reject_later_submit = False
        worksheet.get_by_role('button', name='Thử nộp lại').click()
        expect(worksheet.get_by_role('heading', name='Đã nộp cho giáo viên')).to_be_focused()
        assert saved['revision'] == 2
        expect(worksheet.get_by_role('textbox').first).to_have_value('Current-version draft')
        latest = 1
        cheer = worksheet.get_by_test_id('mascot-success-cheer')
        expect(cheer.locator('[data-lottie-ready]')).to_have_count(1)
        page.emulate_media(reduced_motion='reduce')
        expect(cheer.locator('img')).to_be_visible()
        expect(cheer.locator('svg')).to_have_count(0)
        page.emulate_media(reduced_motion='no-preference')
        expect(cheer.locator('svg')).to_have_count(0)
        # Reopening the same stored receipt must not replay the celebration.
        page.goto(f'{ORIGIN}/student?room=video&videoId={ASSIGNMENT}')
        expect(worksheet.get_by_role('heading', name='Đã nộp cho giáo viên')).to_be_visible()
        expect(worksheet.get_by_test_id('mascot-success-cheer')).to_have_count(0)
        print('PASS fresh receipt plays Lottie once; reduced-motion and stored receipt stay quiet')
        print('PASS latest revision, pinned current-version draft and numbered submit order')

        # The fixture supplies a linked assignment; all provider traffic stays in Chrome's route mock.
        saved = None
        assignment.update({
            'title': 'How neighbourhood gardens grow (demo)',
            'video_url': 'https://www.youtube.com/watch?v=abCDef123_4&autoplay=1&si=fixture',
            'instructions': '### While you watch\nNotice what the neighbours share. Use a detail from the video.',
            'questions': [
                'What did the neighbours do first?',
                'Why did they open the garden to the community?',
                'Name one tool they shared and explain how they used it.',
                *[f'How did the neighbourhood change? Add detail {i}.' for i in range(4, 22)],
            ],
        })
        safe_embed = 'https://www.youtube-nocookie.com/embed/abCDef123_4?autoplay=1'

        def synthetic_player(route):
            requested = route.request.url
            requests.append(requested)
            assert requested == safe_embed
            route.fulfill(content_type='text/html', body=
                '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Trình phát mô phỏng</title>'
                '<body><button type="button" aria-pressed="false" '
                'onclick="this.setAttribute(&quot;aria-pressed&quot;,&quot;true&quot;)">'
                'Điều khiển video mô phỏng</button></body></html>')

        page.route('https://www.youtube-nocookie.com/embed/**', synthetic_player)

        def open_prepared_room():
            page.goto(ORIGIN + '/student')
            next_task = page.get_by_test_id('recommended-task')
            expect(next_task).to_have_text('Mở phiếu video')
            next_task.click()
            expect(worksheet.get_by_role('heading', name=assignment['title'])).to_be_focused()

        page.set_viewport_size({'width': 1440, 'height': 900})
        open_prepared_room()
        pane = worksheet.get_by_test_id('video-worksheet-media')
        work = worksheet.get_by_test_id('video-worksheet-work')
        frame = pane.locator('iframe')
        stage = pane.get_by_role('group', name='Khung phát video bài học')
        toggle = pane.get_by_role('button', name='Phát video', exact=True)

        def assert_centered_play(control):
            expect(control).to_have_count(1)
            assert stage.locator('button').count() == 1
            assert control.evaluate("el => el.closest('#video-worksheet-player') !== null")
            outer, inner = stage.bounding_box(), control.bounding_box()
            assert inner['width'] >= 44 and inner['height'] >= 44, inner
            for axis, extent in [('x', 'width'), ('y', 'height')]:
                assert abs(outer[axis] + outer[extent] / 2 - inner[axis] - inner[extent] / 2) < 2, (outer, inner)

        assert_centered_play(toggle)
        expect(toggle).to_have_attribute('aria-expanded', 'false')
        expect(toggle).to_have_attribute('aria-controls', 'video-worksheet-player')
        link = pane.get_by_role('link', name='Mở video (tab mới)')
        expect(worksheet).to_have_attribute('data-layout', 'media')
        expect(frame).to_have_count(0)
        expect(link).to_have_attribute('rel', 'noopener noreferrer')
        expect(link).to_have_attribute('target', '_blank')
        assert not requests, requests
        desktop_video, desktop_work = pane.bounding_box(), work.bounding_box()
        assert abs(desktop_video['y'] - desktop_work['y']) <= 2, (desktop_video, desktop_work)
        assert desktop_video['x'] + desktop_video['width'] < desktop_work['x'], (desktop_video, desktop_work)
        expect(worksheet.get_by_role('textbox').first).to_be_visible()
        # 14B: move between answer slots without replacing the single video or submitting.
        shortcuts = worksheet.get_by_role('navigation', name='Chọn câu bên dưới video')
        expect(shortcuts).to_be_visible()
        nav = worksheet.get_by_test_id('video-worksheet-question-navigation')
        expect(nav.get_by_role('button', name='Câu trước')).to_be_disabled()
        worksheet.locator('#worksheet-answer-0').fill('A temporary answer')
        nav.get_by_role('button', name='Câu tiếp').click()
        expect(worksheet.locator('#worksheet-answer-1')).to_be_focused()
        expect(shortcuts.get_by_role('button', name='Câu 2 · Chưa trả lời')).to_have_attribute('aria-current', 'step')
        shortcuts.get_by_role('button', name='Câu 1 · Đã trả lời').click()
        expect(worksheet.locator('#worksheet-answer-0')).to_be_focused()
        worksheet.get_by_test_id('video-question-map-trigger').click()
        question_map = worksheet.get_by_test_id('video-question-map')
        expect(question_map.get_by_role('button', name='Câu 1 · Đã trả lời')).to_be_visible()
        question_map.get_by_role('button', name='Câu 1 · Đã trả lời').click()
        expect(worksheet.locator('#worksheet-answer-0')).to_have_value('A temporary answer')
        expect(worksheet.locator('#worksheet-answer-0')).to_be_focused()
        worksheet.locator('#worksheet-answer-0').fill('')
        expect(pane).to_have_count(1)
        assert not requests, requests
        assert saved is None
        page.evaluate('window.scrollTo(0, 0)')
        print('PASS 14B question navigation, review and local answer retention without submission')
        if screenshots:
            page.screenshot(path=screenshots / 'video-worksheet-desktop.png', animations='disabled')

        disclosure = work.locator('summary').filter(has_text='Tài liệu và hướng dẫn')
        expect(work.get_by_text('While you watch', exact=True)).not_to_be_visible()
        disclosure.press('Enter')
        expect(work.get_by_text('While you watch', exact=True)).to_be_visible()
        disclosure.press('Enter')
        pane.get_by_role('button', name='Đến phần trả lời').press('Enter')
        expect(work.get_by_role('heading', name='Câu trả lời của em')).to_be_focused()
        page.evaluate('window.scrollTo(0, 850)')
        page.wait_for_function("""() => {
          const pane = document.querySelector('[data-testid=video-worksheet-media]');
          return window.scrollY > 450 && Math.abs(pane.getBoundingClientRect().top - 80) < 2;
        }""")
        assert pane.evaluate('e => e.getBoundingClientRect().bottom < innerHeight')
        page.set_viewport_size({'width': 1440, 'height': 620})
        expect(pane).not_to_have_css('position', 'sticky')
        page.set_viewport_size({'width': 1440, 'height': 900})
        page.evaluate('window.scrollTo(0, 0)')
        assert not requests, requests

        toggle.focus()
        expect(toggle).to_be_focused()
        expect(toggle).to_have_css('outline-width', '3px')
        page.keyboard.press('Enter')
        collapse = pane.get_by_role('button', name='Ẩn trình phát')
        expect(stage).to_be_focused()
        expect(toggle).to_have_count(0)
        expect(collapse).to_have_attribute('aria-expanded', 'true')
        expect(frame).to_have_attribute('src', safe_embed)
        expect(frame).to_have_attribute('referrerpolicy', 'strict-origin-when-cross-origin')
        expect(frame).to_have_attribute('sandbox', 'allow-scripts allow-same-origin allow-presentation')
        expect(frame).to_have_attribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture')
        player_document = frame.element_handle().content_frame()
        assert player_document is not None
        player_document.wait_for_load_state('load')
        player_button = pane.frame_locator('iframe').get_by_role('button', name='Điều khiển video mô phỏng')
        expect(player_button).to_be_visible()
        expect(player_button).to_be_enabled()
        assert requests == [safe_embed], requests
        expect(link).to_be_visible()
        expect(frame).to_have_attribute('tabindex', '0')
        expect(stage).to_be_focused()
        page.keyboard.press('Tab')
        expect(frame).to_be_focused()
        # Chromium can stop on the iframe or enter its first control in one move.
        # In both cases the learner must be able to activate the control by keyboard.
        try:
            expect(player_button).to_be_focused(timeout=1200)
        except AssertionError:
            page.keyboard.press('Tab')
            expect(player_button).to_be_focused()
        page.keyboard.press('Enter')
        expect(player_button).to_have_attribute('aria-pressed', 'true')
        work.get_by_role('textbox').first.fill('Our test learner is typing while the video is loaded.')
        expect(frame).to_have_attribute('src', safe_embed)
        assert requests == [safe_embed], requests
        collapse.press('Enter')
        expect(toggle).to_be_focused()
        expect(frame).to_have_count(0)
        print('PASS linked desktop: sticky two columns, keyboard, consent-gated canonical iframe and preserved answer')

        page.set_viewport_size({'width': 390, 'height': 844})
        page.evaluate('window.scrollTo(0, 0)')
        mobile_video, mobile_work = pane.bounding_box(), work.bounding_box()
        assert abs(mobile_video['x'] - mobile_work['x']) <= 2, (mobile_video, mobile_work)
        assert mobile_video['y'] + mobile_video['height'] < mobile_work['y'], (mobile_video, mobile_work)
        expect(pane).not_to_have_css('position', 'sticky')
        if screenshots:
            page.screenshot(path=screenshots / 'video-worksheet-mobile.png', animations='disabled')

        page.set_viewport_size({'width': 320, 'height': 740})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert_centered_play(toggle)
        assert not requests or set(requests) == {safe_embed}, requests
        toggle.tap()
        expect(toggle).to_have_count(0)
        expect(frame).to_be_visible()
        assert frame.bounding_box()['height'] >= 200
        expect(work.get_by_role('textbox').first).to_have_value('Our test learner is typing while the video is loaded.')
        expect(link).to_be_visible()
        collapse.press('Enter')
        print('PASS linked mobile: video first, no horizontal overflow and at least 200px player, answer retained')

        assignment['video_url'] = 'https://drive.google.com/open?id=FixtureOnly1234'
        requests.clear()
        open_prepared_room()
        expect(worksheet).to_have_attribute('data-layout', 'media')
        expect(link).to_have_attribute('href', assignment['video_url'])
        expect(toggle).to_have_count(0)
        expect(frame).to_have_count(0)
        assert not requests, requests


        # A generated two-color H.264 fixture; this does not contain or use any class media.
        mp4 = base64.b64decode(SYNTHETIC_MP4)
        mp4_url = 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4'
        serve_mp4 = False

        def synthetic_release(route):
            # Fulfil on the intercepted mock URL. Never send a redirect onto the real network.
            request = route.request
            requests.append(request.url)
            assert request.url == mp4_url
            if not serve_mp4:
                return route.fulfill(status=503)
            headers = {'content-type': 'application/octet-stream', 'accept-ranges': 'bytes'}
            found = re.fullmatch(r'bytes=(\d+)-(\d*)', request.headers.get('range', ''))
            if found:
                start = int(found.group(1))
                if start >= len(mp4):
                    return route.fulfill(status=416, headers={'content-range': f'bytes */{len(mp4)}'})
                end = min(int(found.group(2)) if found.group(2) else len(mp4) - 1, len(mp4) - 1)
                headers['content-range'] = f'bytes {start}-{end}/{len(mp4)}'
                return route.fulfill(status=206, headers=headers, body=mp4[start:end+1])
            return route.fulfill(status=200, headers=headers, body=mp4)

        page.route(mp4_url, synthetic_release)
        assignment['video_url'] = mp4_url
        requests.clear()
        open_prepared_room()
        expect(worksheet).to_have_attribute('data-layout', 'media')
        native = pane.locator('video')
        expect(pane.get_by_role('link')).to_have_count(0)
        expect(native).to_be_hidden()
        expect(native.locator('source')).not_to_have_attribute('src', re.compile('.+'))
        expect(frame).to_have_count(0)
        assert not requests, requests

        first_answer = work.get_by_role('textbox').first
        first_answer.fill('The MP4 might fail, but this answer must survive.')
        assert_centered_play(toggle)
        toggle.click()
        expect(pane.get_by_role('status')).to_contain_text('Không phát được video trong trang')
        expect(first_answer).to_have_value('The MP4 might fail, but this answer must survive.')
        retry = pane.get_by_role('button', name='Phát lại', exact=True)
        assert_centered_play(retry)
        expect(retry).to_be_focused()

        serve_mp4 = True
        requests.clear()
        native.evaluate('''el => {
          el.__played = false;
          el.__pausedByUi = false;
          el.addEventListener('playing', () => { el.__played = true; });
          const pause = el.pause.bind(el);
          el.pause = () => { el.__pausedByUi = true; return pause(); };
        }''')
        retry.press('Enter')
        expect(native).to_have_attribute('controls', '')
        expect(native).to_have_attribute('playsinline', '')
        expect(native).to_have_attribute('preload', 'metadata')
        expect(native.locator('source')).to_have_attribute('type', 'video/mp4')
        expect(frame).to_have_count(0)
        assert native.get_attribute('autoplay') is None and native.get_attribute('crossorigin') is None
        page.wait_for_function("el => el.__played && el.currentTime > 0.05", arg=native.element_handle())
        assert native.evaluate('el => el.videoWidth') == 64
        assert set(requests) == {mp4_url}, requests
        expect(first_answer).to_have_value('The MP4 might fail, but this answer must survive.')
        collapse.press('Enter')
        expect(native).to_be_hidden()
        assert native.evaluate('el => el.paused && el.__pausedByUi')
        expect(native.locator('source')).not_to_have_attribute('src', re.compile('.+'))
        expect(pane.get_by_role('link')).to_have_count(0)
        expect(toggle).to_be_focused()
        assert_centered_play(toggle)
        print('PASS GitHub native MP4: centered Play/Retry, one trusted Play after 503, no early request/download, hide pauses, draft intact')

        # A rejected scripted play still leaves the native controls available.
        # Chrome's native control pixels vary by platform. Use a trusted click
        # into a test-only control calling the media element's intrinsic method
        # (bypassing only the rejection stub, never pressing the app's Retry).
        page.set_viewport_size({'width': 1440, 'height': 900})
        requests.clear()
        native.evaluate("""el => {
          el.__sourceLoads = 0;
          const load = el.load.bind(el);
          el.load = () => { el.__sourceLoads++; return load(); };
          el.play = () => Promise.reject(new DOMException('Synthetic activation blocked', 'NotAllowedError'));
        }""")
        toggle.click()
        expect(pane.get_by_role('status')).to_contain_text('Trình duyệt chưa phát video')
        expect(retry).to_be_focused()
        page.wait_for_function('el => el.currentSrc && el.readyState >= 2 && el.paused', arg=native.element_handle())
        # A hidden/late event must not turn the error into a success while paused.
        native.dispatch_event('playing')
        expect(retry).to_be_visible()
        native.evaluate('''el => {
          const control = document.createElement('button');
          control.type = 'button';
          control.textContent = 'Native playback test control';
          control.onclick = () => { void HTMLMediaElement.prototype.play.call(el); };
          el.parentElement.after(control);
        }''')
        manual_control = pane.get_by_role('button', name='Native playback test control')
        manual_control.click()
        page.wait_for_function('el => el.currentTime > 0.05 && !el.paused', arg=native.element_handle())
        expect(retry).to_have_count(0)
        expect(pane.get_by_role('status')).to_have_count(0)
        assert native.evaluate('el => el.__sourceLoads') == 1
        assert native.evaluate('el => el.currentSrc') == mp4_url
        expect(first_answer).to_have_value('The MP4 might fail, but this answer must survive.')
        collapse.click()
        expect(toggle).to_be_focused()
        expect(native).to_be_hidden()
        # Events queued before Hide must not change the next idle view.
        native.dispatch_event('playing')
        expect(toggle).to_be_visible()
        expect(retry).to_have_count(0)
        manual_control.evaluate("button => button.remove()")
        print('PASS native controls recover from NotAllowed without a stuck Retry overlay, source reload, or draft loss')

        requests.clear()
        assignment['video_url'] = 'https://invalid.example/never-request'
        open_prepared_room()
        expect(worksheet).to_have_attribute('data-layout', 'single')
        expect(worksheet.get_by_text('Liên kết video không hợp lệ. Em có thể báo giáo viên.', exact=True)).to_be_visible()
        expect(pane).to_have_count(0)
        expect(work.get_by_text('While you watch', exact=True)).to_be_visible()
        assert not requests, requests
        print('PASS external-only fallback and invalid link single-column, neither requests external media')

        saved = None
        assignment.update({
            'title': 'Synthetic questions in the worksheet',
            'video_url': 'https://www.youtube.com/watch?v=abCDef123_4',
            'instructions': '# Plant a garden\n\n1. Which seeds are useful? [[answer]]\n\n| Group | Plan |\n| --- | --- |\n| Helpers | [[answer]] |\n\nWhat happened later? [[answer]]',
            'questions': ['Which seeds are useful?', 'Plan · Helpers', 'What happened later?'],
        })
        open_prepared_room()
        form = worksheet.locator('form')
        document_view = form.get_by_test_id('video-worksheet-markdown')
        expect(form.locator('textarea')).to_have_count(3)
        expect(form.get_by_test_id('video-worksheet-standalone-answers')).to_have_count(0)
        expect(form.get_by_text('Which seeds are useful?', exact=True)).to_have_count(1)
        expect(form.get_by_text('What happened later?', exact=True)).to_have_count(1)
        expect(document_view.get_by_role('cell').filter(has=page.locator('#worksheet-answer-1'))).to_have_count(1)
        expect(document_view.get_by_text('[[answer]]', exact=False)).to_have_count(0)
        expect(document_view).to_be_visible()
        pane.get_by_role('button', name='Đến phần trả lời').press('Enter')
        expect(form.get_by_role('heading', name='Câu trả lời của em')).to_be_focused()
        for i in range(3):
            form.locator(f'#worksheet-answer-{i}').fill(f'Inline answer {i+1}')
        form.get_by_role('button', name='Nộp bài cho giáo viên').click()
        expect(form.get_by_role('alert')).to_contain_text('Chưa xác nhận được bài đã nộp')
        form.get_by_role('button', name='Thử nộp lại').click()
        expect(form.get_by_role('heading', name='Đã nộp cho giáo viên')).to_be_focused()
        assert attempts[-1] == ['Inline answer 1', 'Inline answer 2', 'Inline answer 3']
        expect(form.locator('#worksheet-answer-1')).to_have_attribute('readonly', '')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        print('PASS inline original prompts/table, no duplicate list, preserved ordered payload and acknowledged receipt')
        saved = None
        original = assignment.copy()
        questions = ['[type: true_false] It is winter.', '[type: true_false_correction] Mia ran.',
                     '[type: true_false_correction] It is raining.']
        assignment.update(title='True or False', questions=questions,
                          instructions='\n\n'.join(q + ' [[answer]]' for q in questions))
        open_prepared_room()
        expect(form.get_by_text('[type:', exact=False)).to_have_count(0)
        plain, rewrite, last = [form.locator(f'#worksheet-answer-{i}') for i in range(3)]
        plain.get_by_role('button', name='False').click()
        expect(plain.locator('textarea')).to_have_count(0)
        last.get_by_role('button', name='True').click()
        rewrite.get_by_role('button', name='False').click()
        send = form.get_by_role('button', name='Nộp bài cho giáo viên')
        expect(send).to_be_disabled()
        rewrite.locator('textarea').fill('   ')
        expect(send).to_be_disabled()
        rewrite.locator('textarea').fill('Mia ran.')
        expect(send).to_be_disabled()
        rewrite.locator('textarea').fill('Mia walked.')
        expect(send).to_be_enabled()
        rewrite.get_by_role('button', name='True').click()
        expect(rewrite.locator('textarea')).to_have_count(0)
        rewrite.get_by_role('button', name='False').click()
        expect(rewrite.locator('textarea')).to_have_value('Mia walked.')
        send.click()
        expect(form.get_by_role('alert')).to_contain_text('Chưa xác nhận được bài đã nộp')
        assert attempts[-1] == ['False', 'False\nMia walked.', 'True']
        form.get_by_role('button', name='Thử nộp lại').click()
        expect(rewrite).to_contain_text('Mia walked.')
        print('PASS both True/False templates, required correction and review')
        assignment.update(original)
        rollout = True
        saved = None
        assignment['title'] = 'Synthetic rollout with v1 RPC only'
        open_prepared_room()
        expect(worksheet.get_by_role('heading', name=assignment['title'])).to_be_visible()
        for i in range(3):
            worksheet.locator(f'#worksheet-answer-{i}').fill(f'v1 answer {i+1}')
        before_submit = len(seen_rpc)
        worksheet.get_by_role('button', name='Nộp bài cho giáo viên').click()
        expect(worksheet.get_by_role('heading', name='Đã nộp cho giáo viên')).to_be_focused()
        # The grading read may finish before the receipt takes focus.
        # Check every write since the click, including duplicate or out-of-order submits.
        calls = seen_rpc[before_submit:]
        writes = [name for name in calls if name.startswith('video_worksheet_student_submit')]
        assert writes == ['video_worksheet_student_submit_revision', 'video_worksheet_student_submit'], calls
        assert saved is not None and saved['answers'] == ['v1 answer 1', 'v1 answer 2', 'v1 answer 3']
        print('PASS app-first rollout: definitive absent RPC uses legacy v1; explicit v2 is never downgraded')
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('configured_build', type=Path)
    parser.add_argument('--screenshots', type=Path)
    args = parser.parse_args()
    run(args.configured_build, args.screenshots)
