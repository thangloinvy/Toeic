"""Smoke the student Today editorial layout with synthetic RPCs and teacher cover URLs."""
import argparse
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:4277'
DB = 'http://127.0.0.1:54321'
SID = '92000000-0000-4000-8000-000000000001'
TOKEN = '2' * 64
STUDENT = dict(id=SID, name='Học sinh Minh', is_test_student=True, active_tracks=['toeic'], current_listening=150,
               current_reading=150, target_score=600)
COVER = ORIGIN + '/fixtures/teacher-cover.svg'
EXAMS = [
    dict(id=f'92000000-0000-4000-8000-00000000001{index}', code=f'DESIGN-{index}',
         title=title, type='mini_test', track='toeic', status='published',
         time_limit_minutes=index+3, question_count=index+6,
         due_at=(datetime.now(timezone.utc)+timedelta(hours=2)).isoformat() if index==0 else None,
         progress_status=('needs_redo' if index==2 else 'completed' if index==3 else 'not_started'))
    for index, title in enumerate((
        '4 bức tường ngữ pháp', 'Đối chiếu bằng chứng · Part 7',
        'Bẫy lặp từ', 'Đọc trước và diễn đạt lại'))
]

def summary(number, title, cover):
    return dict(book=dict(id=f'92000000-0000-4000-8000-00000000000{number}', title=title,
                          status='published', level='B1', cover_url=cover, assigned_student_ids=[SID]),
                total_sections=3, completed_sections=1, in_progress_sections=0)


FEEDBACK = [
    dict(id='note-1', module_type='exam', source_id='first', student_id=SID,
         sent_at='2026-01-02T10:00:00Z', seen_at=None, requires_redo=False,
         title='Bài đọc số 1', summary_preview='Em đã xác định đúng ý chính.'),
    dict(id='note-2', module_type='writing', source_id='second', student_id=SID,
         sent_at='2026-01-03T10:00:00Z', seen_at='2026-01-03T11:00:00Z', requires_redo=True,
         title='Đoạn văn số 2', summary_preview='Em sửa lại thì quá khứ nhé.'),
]


def check_search(page, feed, filters):
    toggle = feed.get_by_role('button', name='Tìm bài', exact=True)
    toggle.click()
    box = feed.get_by_role('searchbox', name='Tìm bài tập')
    expect(box).to_be_focused()
    order = feed.get_by_role('combobox', name='Sắp xếp bài tập', exact=True)
    order.select_option('due')
    expect(feed.locator('.today-ledger li').first).to_contain_text(EXAMS[0]['title'])
    order.select_option('title')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    box.fill('lap BAY')
    expect(filters.get_by_role('button', name='Cần sửa 1')).to_have_attribute('aria-pressed', 'true')
    expect(feed.locator('.today-ledger li')).to_contain_text(EXAMS[2]['title'])
    box.fill('design-3')
    expect(filters.get_by_role('button', name='Đã xong 1')).to_have_attribute('aria-pressed', 'true')
    expect(feed.get_by_role('progressbar')).to_have_attribute('aria-valuemax', '4')
    box.fill('khong-co-bai-nay')
    expect(feed.get_by_text('Không tìm thấy bài', exact=False)).to_be_visible()
    box.press('Escape')
    expect(box).to_have_value('')
    expect(filters.get_by_role('button', name='Cần làm 2')).to_have_attribute('aria-pressed', 'true')
    box.press('Escape')
    expect(toggle).to_be_focused()


def check_feedback(page, resources, mobile):
    bell = page.get_by_role('button', name='Phản hồi, 1 nhận xét mới', exact=True)
    expect(bell.locator('.student-feedback-count')).to_have_text('1')
    expect(bell.locator('.student-feedback-count')).to_be_in_viewport(ratio=1)
    before = bell.bounding_box()
    assert before['width'] >= 44 and before['height'] >= 44
    refresh = page.get_by_role('button', name='Làm mới dữ liệu', exact=True)
    # Header rules must not mask the unread color on either surface.
    def background(button):
        return button.evaluate('el => getComputedStyle(el).backgroundColor')
    assert background(bell) != background(refresh)
    icon = bell.locator('svg')
    expect(icon).to_have_css('animation-name', 'fc-feedback-ring')
    expect(icon).to_have_css('animation-iteration-count', '1')
    page.emulate_media(reduced_motion='reduce')
    expect(icon).to_have_css('animation-name', 'none')
    page.evaluate("document.documentElement.classList.add('fc-reduce-motion', 'fc-explore-light')")
    page.emulate_media(reduced_motion='no-preference')
    expect(icon).to_have_css('animation-name', 'none')
    assert background(bell) != background(refresh)
    assert bell.bounding_box() == before
    if not mobile:
        expect(bell.get_by_text('Nhận xét mới', exact=True)).to_be_visible()
        page.evaluate("document.documentElement.classList.remove('fc-explore-light')")
        bell.press('Enter')
    else:
        bell.tap()
    panel = page.get_by_test_id('student-feedback-bell-popover')
    box = panel.get_by_role('searchbox', name='Tìm nhận xét')
    expect(box).to_be_in_viewport()
    # The most recent comment has already been read. Unread feedback comes first.
    assert panel.get_by_text('Bài đọc số 1').bounding_box()['y'] < panel.get_by_text('Đoạn văn số 2').bounding_box()['y']
    unread = panel.get_by_role('button', name='Chưa xem 1')
    unread.click()
    # Mobile header colors must not cover the sliding indicator or obscure selection.
    assert unread.evaluate("""el => {
        const other = el.parentElement.querySelector('button[aria-pressed="false"]');
        const style = getComputedStyle(el);
        return style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.color !== getComputedStyle(other).color;
    }""")
    expect(panel.get_by_text('Bài đọc số 1')).to_be_visible()
    expect(panel.get_by_text('Đoạn văn số 2')).to_have_count(0)
    unread.press('ArrowRight')
    expect(panel.get_by_role('button', name='Cần sửa 1')).to_be_focused()
    box.fill('QUA khu')
    expect(panel.get_by_text('Đoạn văn số 2')).to_be_visible()
    expect(panel.get_by_role('button', name='Chưa xem 0')).to_be_visible()
    box.fill('zzz')
    expect(panel.get_by_role('button', name='Xem tất cả nhận xét')).to_be_visible()
    box.press('Escape')
    expect(box).to_have_value('')
    assert panel.evaluate('el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth')
    box.press('Escape')
    expect(panel).not_to_be_visible()
    expect(bell).to_be_focused()
    assert not any('mark_student_feedback' in url for url in resources)
    bell.click()
    panel.get_by_role('button', name='Mở xem chi tiết').first.click()
    detail = page.get_by_test_id('student-feedback-detail-modal')
    expect(detail).to_be_visible()
    expect(bell).to_be_visible()
    quiet = page.get_by_role('button', name='Phản hồi', exact=True)
    expect(quiet).to_be_visible()
    expect(quiet.locator('.student-feedback-count')).to_have_count(0)
    assert quiet.bounding_box() == before
    assert background(quiet) == background(refresh)
    assert sum('mark_student_feedback_seen' in url for url in resources) == 1
    detail.get_by_text('Đóng', exact=True).click()
    expect(detail).not_to_be_visible()


def check_task_switching(page, filters, mobile, screenshots):
    buttons = filters.get_by_role('button')
    tasks = page.locator('#student-today-task-list')
    buttons.first.press('ArrowRight')
    expect(buttons.nth(1)).to_be_focused()
    expect(buttons.nth(1)).to_have_attribute('aria-pressed', 'true')
    buttons.nth(1).press('End')
    expect(buttons.last).to_have_attribute('aria-pressed', 'true')
    buttons.last.press('Home')
    expect(buttons.first).to_be_focused()
    if not mobile:
        return

    session = page.context.new_cdp_session(page)
    tasks.evaluate("el => el.scrollIntoView({block:'center', behavior:'instant'})")
    y = filters.bounding_box()['y']

    def swipe(distance, cancel=False, reduced=False):
        box = tasks.bounding_box()
        x = box['x'] + box['width'] * (0.75 if distance > 0 else 0.25)
        def touch(kind, offset=0):
            points = [] if kind in ('touchEnd', 'touchCancel') else [
                {'x': x - offset, 'y': box['y'] + 40}]
            session.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})
        touch('touchStart')
        for step in (0.5, 0.75, 1):
            touch('touchMove', distance * step)
        expect(page.locator('.today-task-switcher[data-dragging]')).to_have_count(1)
        # Chrome can coalesce the last touchMove until the next paint.
        page.wait_for_function("""x => Math.abs(document.querySelector('.today-task-page:not([inert])')
            .getBoundingClientRect().x - x) < 2""", arg=box['x'] - (0 if reduced else distance), timeout=2000)
        touch('touchCancel' if cancel else 'touchEnd')
        expect(tasks.locator('[inert]')).to_have_count(0)
        assert abs(filters.bounding_box()['y'] - y) <= 1

    swipe(22)
    expect(buttons.first).to_have_attribute('aria-pressed', 'true')
    swipe(128, cancel=True)
    expect(buttons.first).to_have_attribute('aria-pressed', 'true')
    swipe(128)
    expect(buttons.nth(1)).to_have_attribute('aria-pressed', 'true')
    expect(buttons.nth(1)).to_be_focused()
    expect(tasks.get_by_role('heading', name='Bẫy lặp từ')).to_be_visible()
    if screenshots:
        page.screenshot(path=screenshots/'tasks-390.png', animations='disabled')
    page.emulate_media(reduced_motion='reduce')
    swipe(-128, reduced=True)
    expect(buttons.first).to_have_attribute('aria-pressed', 'true')
    assert filters.evaluate("el => getComputedStyle(el, '::after').transform") == 'matrix(1, 0, 0, 1, 0, 0)'
    page.emulate_media(reduced_motion='no-preference')
    session.detach()


def check_primary_navigation(page, width, screenshots):
    mobile = width < 768
    nav = page.locator('.fc-dock' if mobile else '.student-topbar-nav')
    marker = nav.locator('.fc-dock-marker' if mobile else '.fc-pill-thumb')
    buttons = nav.get_by_role('button' if mobile else 'tab')
    selected = 'aria-current' if mobile else 'aria-selected'
    value = 'page' if mobile else 'true'
    def centers():
        return buttons.evaluate_all('els => els.map(el => {const r = el.getBoundingClientRect(); return r.x + r.width/2})')
    def aligned(index):
        expect(buttons.nth(index)).to_have_attribute(selected, value)
        marker.evaluate('el => Promise.all(el.getAnimations().map(a => a.finished))')
        box = marker.bounding_box()
        assert abs(box['x'] + box['width']/2 - centers()[index]) <= 1, (box, centers())
    aligned(1)
    before = centers()
    if mobile:
        buttons.first.tap()
    else:
        buttons.nth(1).press('Home')
        expect(buttons.first).to_be_focused()
    aligned(0)
    assert all(abs(a - b) <= 1 for a, b in zip(before, centers())), (before, centers())
    page.evaluate("document.documentElement.classList.add('fc-reduce-motion', 'fc-explore-light')")
    buttons.first.press('ArrowRight')
    expect(buttons.nth(1)).to_be_focused()
    aligned(1)
    assert marker.evaluate("el => el.getAnimations().length") == 0
    if screenshots:
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=screenshots/f'reading-light-{width}.png', animations='disabled')
    page.go_back()
    aligned(0)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print(f'PASS navigation {width}px: fixed controls, indicator alignment, keyboard, Back and reduced motion')


def run(build, screenshots, check_3d=False, check_ripple=False):
    build = build.resolve()
    headers = {'access-control-allow-origin': ORIGIN, 'access-control-allow-headers': '*',
               'access-control-allow-methods': 'GET,POST,OPTIONS,HEAD'}
    broken = summary(3, 'Sách có ảnh lỗi', ORIGIN + '/fixtures/broken.svg')
    missing = summary(4, 'Sách chưa có bìa', None)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True,
            args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] if check_3d else [])
        sizes = [(1440, 1024), (820, 1000), (390, 850), (320, 740)]
        if check_3d or check_ripple: sizes.insert(1, (1280, 800))
        cases = [(w, h, 'opening' if check_3d and not check_ripple else 'exam') for w,h in sizes]
        if not check_ripple and not check_3d:
            cases.extend([(1440,900,'feedback'), (320,640,'feedback')])
            cases.extend([(1440,900,'layered'), (1280,720,'static'), (390,844,'layered')])
        bp01 = json.loads((Path(__file__).resolve().parents[1] / 'tests/design-system/figma-baseline.json').read_text())['frames']['BP01']
        for width, height, case in cases:
            reading = case not in ('exam', 'feedback')
            book = summary(2, 'Robin Hood' if reading else 'Bìa do giáo viên cung cấp', COVER)
            if case == 'static':
                book['book'].update(story_scene_url=ORIGIN+'/fixtures/art.svg', story_scene_layers={'mode':'static'})
            elif case == 'layered':
                book['book'].update(story_scene_layers=dict(mode='layered', base_url=ORIGIN+'/fixtures/art.svg',
                                                            light_url=ORIGIN+'/fixtures/light.svg'))
            elif case == 'exam':
                book['book'].update(story_scene_url=ORIGIN+'/fixtures/art.svg')
            if case == 'opening':
                book['book']['story_scene_layers'] = {'mode': 'book3d' if width == 1440 else 'hybrid'}
            ctx = browser.new_context(viewport={'width': width, 'height': height},
                                      locale='vi-VN', service_workers='block', has_touch=width < 768)
            page = ctx.new_page()
            if check_ripple:
                # A synthetic draft only; never touch a real student's saved work.
                page.add_init_script(f"localStorage.setItem('toeic_exam_draft_DESIGN-2', JSON.stringify({{studentId:'{SID}', updatedAt:Date.now()}}))")

            errors = []
            resources = []
            unread_note = FEEDBACK[0].copy()
            page.on('request', lambda request: resources.append(request.url))
            if check_3d:
                page.add_init_script("Object.defineProperty(navigator, 'hardwareConcurrency', {value:8})")
            page.on('pageerror', lambda err: errors.append(str(err)))
            def dispatch(route):
                url = route.request.url
                path = urlparse(url).path
                if path in ('/fixtures/art.svg', '/fixtures/light.svg'):
                    # Separate top and bottom planes catch independent scaling or a base-only crop.
                    rect = 'x="120" y="40" width="760" height="100"' if 'light' in path else 'x="100" y="140" width="800" height="400"'
                    return route.fulfill(content_type='image/svg+xml',
                        body=f'<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect {rect}/></svg>')
                if url == COVER:
                    return route.fulfill(content_type='image/svg+xml',
                        body='<svg xmlns="http://www.w3.org/2000/svg" width="60" height="120"><rect width="60" height="120" fill="#4d638e"/></svg>')
                if path == '/fixtures/broken.svg': return route.fulfill(status=404)
                if url.startswith(ORIGIN + '/'):
                    file = (build / ('index.html' if path == '/student' or path.startswith('/exam/') else path.lstrip('/'))).resolve()
                    if build in file.parents and file.is_file():
                        return route.fulfill(path=file)
                    return route.abort()
                if not url.startswith(DB + '/'): return route.abort()
                if route.request.method == 'OPTIONS':
                    return route.fulfill(status=204, headers=headers)
                rpc = path.rsplit('/', 1)[-1]
                result = []
                if rpc == 'login_student_hub':
                    result = dict(student=STUDENT, classes=[], assignments=[] if reading else EXAMS, vocab_cards=[],
                                  session_token=TOKEN, session_expires_at='2099-01-01T00:00:00Z',
                                  recent_game_sessions=[], pedagogy_settings={'mastery_streak_threshold': 3})
                if rpc == 'get_student_feedback_notifications' and case == 'feedback':
                    result = [FEEDBACK[1], unread_note]
                if rpc == 'mark_student_feedback_seen' and case == 'feedback':
                    assert route.request.post_data_json['p_source_id'] == unread_note['source_id']
                    unread_note['seen_at'] = datetime.now(timezone.utc).isoformat()
                    result = unread_note
                if rpc == 'get_student_reading_books':
                    result = [book] if reading else [book, broken, missing]
                if rpc == 'get_student_weakness_profile':
                    result = dict(student=STUDENT, error_items=[], part_stats=[], recent_time_logs=[],
                                  vocab_summary=dict(due_count=0, approved_total=0, top_missed_words=[]), pending_assignments=[])
                if rpc == 'get_student_speed_reading_hub':
                    result = dict(student=STUDENT, assigned_tasks=[], self_practice_tasks=[], attempts=[])
                return route.fulfill(headers=headers, json=result)
            page.route('**/*', dispatch)
            page.goto(ORIGIN + '/student')
            page.get_by_label('Mã PIN học sinh', exact=True).fill('920024')
            assert not any('three-stage-' in url or url.endswith('.glb') for url in resources)
            page.get_by_text('Vào Cổng Học sinh', exact=True).click()
            hero = page.get_by_test_id('daily-guided-session-hero')
            expect(hero.get_by_text(re.compile(r'Chào Minh\b'))).to_be_visible()
            expect(hero.get_by_role('heading', level=1, name='Robin Hood' if reading else 'Bẫy lặp từ', exact=True)).to_be_visible()
            expect(hero.get_by_test_id('recommended-task')).to_have_count(1)
            expect(hero.get_by_test_id('recommended-task')).to_be_in_viewport(ratio=1)
            cta = hero.get_by_test_id('recommended-task')
            if case == 'feedback':
                check_feedback(page, resources, width < 768)
                assert not errors, errors
                print(f'PASS Feedback {width}px filters, search and read state')
                ctx.close()
                continue
            if not reading:
                expect(hero.locator('.today-panorama')).to_be_visible()
            if case in ('layered', 'static'):
                page.emulate_media(reduced_motion='reduce')
                scene = hero.locator('.fc-story-scene')
                planes = scene.locator('.fc-scene-layer')
                expect(planes).to_have_count(2 if case == 'layered' else 1)
                planes.evaluate_all('imgs => Promise.all(imgs.map(img => img.decode()))')
                expect(scene).to_have_attribute('style', re.compile('--fc-art-width'))
                frame = scene.bounding_box()
                target = bp01['artworkPx'][f'{width}x{height}'][0]
                assert abs(frame['width'] - target) < 1, frame
                img = planes.first.bounding_box()
                assert all(el.bounding_box() == img for el in planes.all())
                assert img['width'] * .8 >= target * .84, (img, frame)
                assert img['y'] + img['height'] * (.0667 if case == 'layered' else .2334) >= frame['y'] - 1
                assert img['y'] + img['height'] * .9 <= frame['y'] + frame['height'] + 1
                assert frame['y'] + frame['height'] <= hero.locator('h1').bounding_box()['y'] + 1
                expect(cta).to_be_in_viewport(ratio=1)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not errors, errors
                print(f'PASS Explore {case} {width}px: bounds, alignment and visible CTA')
                ctx.close()
                continue
            if check_ripple:
                expect(cta).to_have_text('Tiếp tục làm bài')
                box = cta.bounding_box()
                expect(cta).to_have_attribute('data-cta-ripple', 'active', timeout=20000)
                assert hero.locator('[data-opening-pending="true"]').count() == 0
                assert cta.evaluate("el => getComputedStyle(el, '::after').animationName") == 'fc-cta-ripple'
                assert cta.evaluate("el => getComputedStyle(el, '::after').animationIterationCount") == '2'
                assert cta.evaluate("el => getComputedStyle(el, '::after').animationDuration") == '1.5s'
                assert cta.evaluate("el => getComputedStyle(el, '::after').pointerEvents") == 'none'
                assert cta.evaluate("el => getComputedStyle(el).minHeight") == '48px'
                if width == 1440:
                    page.evaluate("document.documentElement.classList.remove('fc-explore-light')")
                    assert cta.evaluate("el => getComputedStyle(el).getPropertyValue('--fc-cta-ripple-color').trim().toUpperCase()") == '#FFDA79'
                    page.evaluate("document.documentElement.classList.add('fc-explore-light')")
                    assert cta.evaluate("el => getComputedStyle(el).getPropertyValue('--fc-cta-ripple-color').trim().toUpperCase()") == '#4F52C8'
                    page.evaluate("document.documentElement.classList.remove('fc-explore-light')")
                elif width == 1280:
                    # A shorter viewport simulates the CTA leaving the visible area.
                    page.set_viewport_size({'width': width, 'height': 100})
                    page.evaluate('window.scrollTo(0,0)')
                    expect(cta).not_to_be_in_viewport(ratio=0.95)
                elif width == 820:
                    page.emulate_media(reduced_motion='reduce')
                elif width == 390:
                    page.evaluate("document.documentElement.classList.add('fc-reduce-motion')")
                elif width == 320:
                    cta.focus()
                    expect(cta).to_be_focused()
                expect(cta).not_to_have_attribute('data-cta-ripple', 'active', timeout=5000)
                assert cta.evaluate("el => getComputedStyle(el, '::after').animationName") == 'none'
                if width == 1280:
                    page.set_viewport_size({'width': width, 'height': height})
                    cta.scroll_into_view_if_needed()
                    expect(cta).not_to_have_attribute('data-cta-ripple', 'active')
                new_box = cta.bounding_box()
                assert (new_box['width'], new_box['height']) == (box['width'], box['height']), (width, box, new_box)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not errors, errors
                cta.click()
                expect(page).to_have_url(re.compile(r'/exam/DESIGN-2'))
                print(f'PASS Resume CTA {width}px: finite ring, stable geometry, cancellation, routing')
                ctx.close()
                continue
            assert cta.evaluate("el => getComputedStyle(el, '::after').animationName") != 'fc-cta-ripple'

            if not reading:
                expect(page.get_by_role('heading', name='Bài tập của em', exact=True)).to_be_visible()
            expect(page.get_by_role('heading', name='Đọc mở rộng', exact=True)).to_be_visible()
            if check_3d and width == 1440:
                opened = hero.locator('.fc-book-opening[data-phase="open"] canvas')
                expect(opened).to_be_visible(timeout=15000)
                # Transparent padding must not make a large canvas look like a small book.
                art = opened.evaluate('''el => {
                    const {width, height} = el;
                    const data = el.getContext('2d').getImageData(0, 0, width, height).data;
                    let left = width, top = height, right = 0, bottom = 0;
                    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
                        if (data[(y * width + x) * 4 + 3] < 200) continue;
                        left = Math.min(left, x); right = Math.max(right, x);
                        top = Math.min(top, y); bottom = Math.max(bottom, y);
                    }
                    const scale = Math.min(el.clientWidth / width, el.clientHeight / height);
                    return {w: (right - left + 1) * scale, h: (bottom - top + 1) * scale,
                        inset: Math.min(left, top, width - right - 1, height - bottom - 1)};
                }''')
                assert art['w'] >= 490 and art['h'] >= 300 and art['inset'] > 0, art
                print('PASS visible open 3D book', art)
                expect(hero.get_by_test_id('recommended-task')).to_be_in_viewport(ratio=1)
                assert len([url for url in resources if url.endswith('.glb')]) == 1
                assert not any('audition-vrm-' in url for url in resources)
                page.emulate_media(reduced_motion='reduce')
                expect(opened).to_have_count(0)
                expect(hero.locator('.today-hero-art')).to_be_visible()
                cover_box = hero.locator('.fc-story-cover').bounding_box()
                assert abs(cover_box['width'] / cover_box['height'] - 2/3) < .01, cover_box
                page.emulate_media(reduced_motion='no-preference')
                expect(opened).to_be_visible(timeout=10000)
                page.evaluate("document.documentElement.classList.add('fc-reduce-motion')")
                expect(opened).to_have_count(0)
                page.evaluate("document.documentElement.classList.remove('fc-reduce-motion')")
            if check_3d and width == 1280:
                scene = hero.locator('[data-hybrid]')
                expect(scene.locator('[data-phase="opening"] canvas')).to_be_visible()
                expect(scene.locator('[data-phase="settled"]')).to_have_count(1)
                expect(scene.locator('canvas')).to_have_count(0)
                expect(scene.locator('.fc-scene-layer')).to_have_count(5)
                assert scene.locator('.fc-scene-layer').evaluate_all('els => els.every(el => el.naturalWidth > 0)')
                assert not any(url.endswith('.glb') for url in resources)
                page.emulate_media(reduced_motion='reduce')
                expect(scene.locator('.fc-scene-layer--clouds')).to_have_css('animation-name', 'none')
                page.emulate_media(reduced_motion='no-preference')
                expect(scene.locator('[data-phase="settled"]')).to_have_count(1)
            if width < 960:
                assert not any('renderBook-' in url or url.endswith('.glb') for url in resources)
            if case == 'opening':
                assert not errors, errors
                ctx.close()
                continue
            filters = page.get_by_role('group', name='Lọc bài tập theo trạng thái')
            for label in ('Cần làm 2', 'Cần sửa 1', 'Đã xong 1'):
                expect(filters.get_by_role('button', name=label, exact=True)).to_be_visible()
            feed = page.get_by_role('region', name='Bài tập của em', exact=True)
            expect(feed.get_by_role('button', name='Làm bài Đối chiếu bằng chứng · Part 7', exact=True)).to_be_visible()
            expect(feed.get_by_text('6 câu · Khoảng 3 phút', exact=True)).to_be_visible()
            expect(feed.get_by_text(re.compile(r'^Hạn:'))).to_be_visible()
            # Explore v4.1 full-stage hero occupies top fold; primary CTA stays in viewport, feed begins cleanly right below.
            if width >= 768:
                assert feed.get_by_role('heading').first.bounding_box()['y'] < 1200
            else:
                assert feed.get_by_role('heading').first.bounding_box()['y'] < 1050

            shelf = page.get_by_test_id('student-reading-shelf')
            cover = shelf.get_by_role('img',name='Bìa sách Bìa do giáo viên cung cấp')
            cover.scroll_into_view_if_needed()
            expect(cover).to_have_attribute('src',COVER)
            expect(cover).to_be_visible()
            cover.evaluate('img => img.decode()')
            assert cover.evaluate('img => getComputedStyle(img).objectFit') == 'contain'
            shelf.get_by_test_id(f"reading-shelf-book-{broken['book']['id']}").scroll_into_view_if_needed()
            expect(shelf.get_by_role('img',name='Bìa sách Sách có ảnh lỗi')).to_have_count(0)
            expect(shelf.get_by_text('Sách có ảnh lỗi',exact=True).first).to_be_visible()
            expect(shelf.get_by_role('img',name='Bìa sách Sách chưa có bìa')).to_have_count(0)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            if width >= 768:
                assert page.locator('.today-hero-art').evaluate('img => img.complete && img.naturalWidth > 0')
                left = feed.bounding_box()
                right = shelf.bounding_box()
                assert right['x'] >= left['x'] + left['width'] and abs(right['y'] - left['y']) <= 12, (width, left, right)
            if screenshots:
                page.evaluate('window.scrollTo(0,0)')
                page.screenshot(path=screenshots/f'p{width}.png',animations='disabled')
            shortcut = hero.get_by_role('button', name='Đến Bài tập của em', exact=True)
            expect(shortcut).to_contain_text('1/4')
            assert shortcut.bounding_box()['height'] >= 44
            assert shortcut.locator('.fc-session-fill').evaluate(
                'el => Math.abs(el.getBoundingClientRect().width / el.parentElement.clientWidth - 0.25) < 0.01')
            if width < 768:
                shortcut.tap()
            else:
                shortcut.press('Enter')
            expect(page.get_by_role('heading',name='Bài tập của em',exact=True)).to_be_focused()
            if width in (390, 1440):
                check_task_switching(page, filters, width == 390, screenshots)
            if width in (320, 390, 1440):
                check_search(page, feed, filters)
                print(f'PASS Search {width}px with keyboard and task counts')
            redo = filters.get_by_role('button', name='Cần sửa 1', exact=True)
            redo.click()
            expect(redo).to_have_attribute('aria-pressed', 'true')
            feed.get_by_role('button', name='Làm lại theo góp ý GV Bẫy lặp từ', exact=True).click()
            expect(page).to_have_url(re.compile(r'/exam/DESIGN-2'))
            page.go_back()
            expect(redo).to_have_attribute('aria-pressed', 'true')
            expect(feed.get_by_role('heading', name='Bẫy lặp từ', exact=True)).to_be_visible()
            completed = filters.get_by_role('button', name='Đã xong 1', exact=True)
            completed.click()
            expect(feed.get_by_role('heading', name='Đọc trước và diễn đạt lại', exact=True)).to_be_visible()
            if width < 768:
                assert feed.bounding_box()['y'] < shelf.bounding_box()['y']

            shelf.get_by_role('button',name='Mở tủ sách',exact=True).click()
            expect(page).to_have_url(re.compile(r'tab=reading'))
            search = page.get_by_role('searchbox', name='Tìm sách')
            grid = page.get_by_test_id('reading-shelf-grid')
            expected = 6 if width >= 1440 else 5 if width >= 1024 else 3 if width >= 768 else 2
            columns = grid.evaluate('el => getComputedStyle(el).gridTemplateColumns.split(" ").length')
            assert columns == expected, (width, columns, expected)
            print(f'PASS BP02 {width}px: {columns} columns')
            search.fill('chua co BIA' if width < 768 else 'chưa có bìa')
            tiles = page.locator('.reading-shelf-tile')
            expect(tiles).to_have_count(1)
            expect(tiles.first).to_contain_text('Sách chưa có bìa')
            search.fill('không có kết quả')
            expect(page.get_by_text('Không tìm thấy sách phù hợp.')).to_be_visible()
            page.get_by_role('button', name='Xóa bộ lọc').click()
            expect(tiles).to_have_count(2)
            page.get_by_label('Trạng thái đọc', exact=True).select_option('reading')
            expect(tiles).to_have_count(3)
            check_primary_navigation(page, width, screenshots)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert not errors, errors
            print(f'PASS Today {width}px: task counts, duration + deadline, named actions, filter on return, teacher covers and bookshelf')
            ctx.close()

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('build', type=Path)
    parser.add_argument('--screenshots',type=Path)
    parser.add_argument('--check-3d', action='store_true', help='Exercise WebGL via the Chrome software renderer')
    parser.add_argument('--check-ripple', action='store_true', help='Exercise the resume CTA cue with synthetic saved draft')
    args = parser.parse_args()
    if args.screenshots: args.screenshots.mkdir(parents=True,exist_ok=True)
    run(args.build, args.screenshots, args.check_3d, args.check_ripple)

