"""Exercise teacher video authoring/feedback and exact class delivery in an offline demo."""
import argparse
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://localhost:47129'
DEMO_KEY = 'toeic_cbt_video_worksheet_demo_v1'
TITLE = 'Phiếu Video QA: một việc tốt'
CLASS_ID = '7011e111-333a-4b4f-8db9-091888111111'
ARCHIVED_ID = '7011e111-333a-4b4f-8db9-091888222222'
STUDENT_ID = '7011e111-333a-4b4f-8db9-091888333333'
SYNTHETIC_PIN = '9561'
PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X1cAAAAASUVORK5CYII='
INSTRUCTIONS = ('# A synthetic lesson\n\n## Before watching\n\n'
                + '\n\n'.join(f'![Synthetic image {i}](data:image/png;base64,{PNG})' for i in range(1, 6))
                + '\n\n## While watching\n\n| Who? | What? |\n| --- | --- |\n| QA Group | Helps a neighbour |'
                + '\n\n## After watching\n\nWrite why it matters.\n\n')


def teacher_start(page):
    page.goto(ORIGIN + '/')
    demo = page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)')
    if demo.is_visible():
        demo.click()
    page.get_by_text('Giao bài & Kho đề', exact=True).click()
    section = page.get_by_test_id('teacher-video-assignments')
    expect(section).to_be_visible()
    return section


def student_start(page, pin):
    page.goto(ORIGIN + '/student')
    page.evaluate("""() => {
      const keys = ['toeic_student_session', 'student_session', 'active_student',
        'current_student', 'pin_student', 'toeic_active_student'];
      for (const key of keys) { localStorage.removeItem(key); sessionStorage.removeItem(key); }
    }""")
    page.reload()
    pin_input = page.get_by_label('Mã PIN học sinh', exact=True)
    expect(pin_input).to_be_visible()
    pin_input.fill(pin)
    page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
    page.get_by_test_id('show-all-today-tasks').click()


def check(build):
    def serve(route):
        url = urlparse(route.request.url)
        asset = (build / unquote(url.path).lstrip('/')).resolve()
        if route.request.method != 'GET' or url.netloc != 'localhost:47129' or not asset.is_relative_to(build):
            return route.abort()
        return route.fulfill(path=str(asset if asset.is_file() else build / 'index.html'))

    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
        ctx.route('**/*', serve)
        page = ctx.new_page()
        page.set_default_timeout(15000)
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.goto(ORIGIN + '/')
        page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
        page.wait_for_function("localStorage.getItem('toeic_cbt_platform_demo_v1') !== null")
        page.evaluate("""([active, archived, student, pin]) => {
          const key = 'toeic_cbt_platform_demo_v1';
          const workspace = JSON.parse(localStorage.getItem(key));
          const created_at = '2026-12-10T10:00:00.000Z';
          workspace.classes.push({id: active, name: 'Lớp QA Video 6.5', teacher_id: 'demo-teacher-01',
            primary_track: 'ielts', supported_tracks:['ielts'], color:'blue', is_archived:false, created_at});
          workspace.classes.push({id: archived, name: 'Lớp QA đã đóng', teacher_id: 'demo-teacher-01',
            primary_track: 'ielts', supported_tracks:['ielts'], color:'blue', is_archived:true, created_at});
          workspace.students.push({id:student, name:'Học viên Video QA', pin_code:pin, teacher_id:'demo-teacher-01',
            current_listening:0, current_reading:0, target_score:600, active_tracks:['ielts'], created_at});
          workspace.classMembers.push({id:'video-qa-member', class_id:active, student_id:student, joined_at:created_at});
          localStorage.setItem(key, JSON.stringify(workspace));
        }""", [CLASS_ID, ARCHIVED_ID, STUDENT_ID, SYNTHETIC_PIN])
        section = teacher_start(page)
        start = section.get_by_role('button', name='Tạo bài tập Video', exact=True)
        start.click()
        form = page.get_by_role('dialog', name='Tạo bài tập Video')
        title = form.get_by_label('Tên bài tập')
        expect(title).to_be_focused()
        class_picker = form.get_by_label('Lớp nhận bài')
        expect(class_picker).to_have_value('')
        expect(class_picker.locator('option').filter(has_text='Lớp QA đã đóng')).to_have_count(0)
        expect(class_picker.locator('option').filter(has_text='Tất cả lớp')).to_have_count(0)
        title.fill(TITLE)
        page.keyboard.press('Escape')
        expect(form.get_by_role('button', name='Tiếp tục soạn')).to_be_focused()
        form.get_by_role('button', name='Tiếp tục soạn').click()
        expect(title).to_have_value(TITLE)
        class_picker.select_option(CLASS_ID)

        markdown = form.get_by_label('Nội dung Markdown')
        markdown.fill('Nội dung gõ thử không mất khi tải tệp sai.')
        file = form.locator('input[type=file]')
        file.set_input_files({'name': 'sai.md', 'mimeType': 'text/markdown',
                              'buffer': b'# wrong\n\n![Remote](https://example.test/leak.png)'})
        expect(form.get_by_role('alert')).to_contain_text('không dùng ảnh từ xa')
        expect(markdown).to_have_value('Nội dung gõ thử không mất khi tải tệp sai.')
        file.set_input_files({'name': 'qa-video.md', 'mimeType': 'text/markdown',
                              'buffer': INSTRUCTIONS.encode()})
        expect(form.get_by_role('status').filter(has_text='Thay nội dung')).to_be_visible()
        expect(markdown).to_have_value('Nội dung gõ thử không mất khi tải tệp sai.')
        form.get_by_role('button', name='Dùng nội dung từ tệp').click()
        expect(markdown).to_have_value(INSTRUCTIONS)
        form.get_by_role('button', name='Xem trước', exact=True).click()
        preview = form.get_by_test_id('video-worksheet-markdown')
        expect(preview.get_by_role('heading', name='Before watching')).to_be_visible()
        expect(preview.get_by_role('heading', name='While watching')).to_be_visible()
        expect(preview.get_by_role('heading', name='After watching')).to_be_visible()
        expect(preview.get_by_role('img')).to_have_count(5)
        expect(preview.get_by_role('table')).to_contain_text('Helps a neighbour')
        form.get_by_role('button', name='Ẩn bản xem trước').click()

        form.get_by_text('Câu hỏi bổ sung ngoài phiếu', exact=True).click()
        form.get_by_text('Dán nhiều câu hỏi', exact=True).click()
        form.get_by_label('Mỗi dòng một câu hỏi').fill('What did the neighbour do?\nWhy does this matter?')
        form.get_by_role('button', name='Thêm các dòng vào danh sách').click()
        expect(form.get_by_label('Câu hỏi 1', exact=True)).to_have_value('What did the neighbour do?')
        expect(form.get_by_label('Câu hỏi 2', exact=True)).to_have_value('Why does this matter?')
        form.get_by_role('button', name='Thêm câu hỏi', exact=True).click()
        expect(form.get_by_label('Câu hỏi 3', exact=True)).to_be_focused()
        form.get_by_role('button', name='Xóa câu hỏi 3').click()
        expect(form.get_by_label('Câu hỏi 2', exact=True)).to_be_focused()

        url = form.get_by_label('Liên kết video (không bắt buộc)')
        url.fill('javascript:alert(1)')
        form.get_by_role('button', name='Lưu nháp').click()
        expect(form.get_by_role('alert')).to_contain_text('HTTPS')
        expect(url).to_be_focused()
        url.clear()
        page.evaluate("""key => {
          const previous = Storage.prototype.setItem;
          Storage.prototype.setItem = function(k, v) {
            previous.call(this, k, v);
            if (k === key) {
              Storage.prototype.setItem = previous;
              throw new Error('synthetic acknowledgement loss');
            }
          };
        }""", DEMO_KEY)
        form.get_by_role('button', name='Lưu nháp').click()
        expect(form.get_by_role('alert')).to_contain_text('Lần lưu trước đã tạo một bài')
        expect(title).to_have_value(TITLE)
        # Retry the same form instance: no duplicated record after the ambiguous first save.
        form.get_by_role('button', name='Lưu nháp').click()
        expect(form).not_to_be_visible()
        expect(start).to_be_focused()
        row = section.get_by_test_id('teacher-video-row').filter(has_text=TITLE)
        expect(row).to_have_count(1)
        expect(row).to_contain_text('Bản nháp')
        assert page.evaluate("k => JSON.parse(localStorage.getItem(k)).worksheets.length", DEMO_KEY) == 1
        assert page.evaluate("k => JSON.parse(localStorage.getItem(k)).worksheets[0].instructions", DEMO_KEY) == INSTRUCTIONS
        print('PASS teacher draft explicit class, HTTPS, exact Markdown/5 images/table, bulk prompts, lost ACK without duplicate')

        # Draft is absent for its actual student. Tab shares only the isolated browser fixture.
        learner = ctx.new_page()
        learner.set_default_timeout(15000)
        learner.on('pageerror', lambda exc: errors.append(str(exc)))
        student_start(learner, SYNTHETIC_PIN)
        expect(learner.get_by_text(TITLE, exact=True)).to_have_count(0)
        learner.close()

        edit = row.get_by_role('button', name='Chỉnh sửa')
        edit.click()
        editing = page.get_by_role('dialog', name='Chỉnh sửa bài tập Video')
        expect(editing.get_by_label('Lớp nhận bài')).to_have_value(CLASS_ID)
        expect(editing.get_by_label('Nội dung Markdown')).to_have_value(INSTRUCTIONS)
        editing.get_by_role('button', name='Giao cho lớp').click()
        expect(editing).not_to_be_visible()
        expect(row).to_contain_text('Đã giao')
        expect(row).to_contain_text('Chưa có liên kết video')
        edit.click()
        expect(editing.get_by_label('Lớp nhận bài')).to_be_disabled()
        expect(editing.get_by_label('Nội dung Markdown')).to_have_attribute('readonly', '')
        expect(editing.get_by_label('Câu hỏi 1', exact=True)).to_have_attribute('readonly', '')
        expect(editing.get_by_role('button', name='Giao cho lớp')).to_have_count(0)
        editing.get_by_role('button', name='Đóng', exact=True).last.click()
        expect(editing).not_to_be_visible()
        expect(edit).to_be_focused()

        other = ctx.new_page()
        other.set_default_timeout(15000)
        other.on('pageerror', lambda exc: errors.append(str(exc)))
        student_start(other, '7003')
        expect(other.get_by_text(TITLE, exact=True)).to_have_count(0)
        other.close()
        learner = ctx.new_page()
        learner.set_default_timeout(15000)
        learner.on('pageerror', lambda exc: errors.append(str(exc)))
        student_start(learner, SYNTHETIC_PIN)
        hero = learner.get_by_test_id('daily-guided-session-hero')
        expect(hero).to_contain_text(TITLE)
        hero.get_by_role('button', name='Mở phiếu video', exact=True).click()
        worksheet = learner.get_by_test_id('student-video-worksheet')
        expect(worksheet).to_contain_text('Giáo viên chưa thêm liên kết video.')
        worksheet.locator('textarea').nth(0).fill('They shared groceries.')
        worksheet.locator('textarea').nth(1).fill('It helped a neighbour.')
        worksheet.get_by_role('button', name='Nộp bài cho giáo viên').click()
        expect(worksheet.get_by_text('Đã nộp cho giáo viên', exact=True)).to_be_visible()

        row.get_by_role('button', name='Bài nộp', exact=True).click()
        reviews = page.get_by_role('dialog', name='Bài nộp và nhận xét')
        reviews.get_by_text('Học viên Video QA · Chờ nhận xét', exact=True).click()
        expect(reviews).to_contain_text('They shared groceries.')
        expect(reviews).to_contain_text('It helped a neighbour.')
        reviews.get_by_role('button', name='Xem phiếu gắn với bài nộp', exact=False).click()
        actual = reviews.get_by_role('region', name='Phiếu gắn với bài nộp')
        expect(actual).to_be_visible()
        expect(actual.get_by_test_id('video-worksheet-markdown')).to_be_visible()
        feedback = reviews.get_by_label('Nhận xét cho Học viên Video QA')
        feedback.fill('Nice explanation. Add one concrete example.')
        reviews.get_by_role('button', name='Gửi nhận xét').click()
        expect(reviews.get_by_text('Đã lưu nhận xét.', exact=True)).to_be_visible()
        assert page.evaluate("k => JSON.parse(localStorage.getItem(k)).submissions[0].feedback", DEMO_KEY) == 'Nice explanation. Add one concrete example.'
        reviews.get_by_role('button', name='Đóng danh sách').click()

        # A real link can be added after publication, leaving exact questions and class untouched.
        edit.click()
        editing.get_by_label('Liên kết video (không bắt buộc)').fill('https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4')
        editing.get_by_role('button', name='Lưu cập nhật').click()
        expect(editing).not_to_be_visible()
        expect(row).not_to_contain_text('Chưa có liên kết video')
        stored = page.evaluate("k => JSON.parse(localStorage.getItem(k)).worksheets[0]", DEMO_KEY)
        assert stored['class_id'] == CLASS_ID and stored['instructions'] == INSTRUCTIONS
        assert stored['questions'] == ['What did the neighbour do?', 'Why does this matter?']
        assert stored['video_url'] == 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4'
        print('PASS teacher explicit IELTS-class delivery, draft/other-class hidden, student submit, manual feedback and late video update')

        page.set_viewport_size({'width': 360, 'height': 760})
        edit.click()
        expect(editing).to_be_visible()
        assert editing.evaluate('el => el.scrollWidth <= el.clientWidth')
        for label in ['Lưu cập nhật', 'Đóng']:
            button = editing.get_by_role('button', name=label, exact=True).last
            assert button.bounding_box()['height'] >= 44
        editing.get_by_role('button', name='Đóng', exact=True).last.click()
        expect(editing).not_to_be_visible()
        print('PASS teacher dialog at 360px: no horizontal overflow, controls at least 44px')
        assert not errors, errors

        page.set_viewport_size({'width': 1440, 'height': 900})
        start.click()
        expect(form).to_be_visible()
        form.get_by_label('Tên bài tập').fill('Synthetic inline placement')
        form.get_by_label('Lớp nhận bài').select_option(CLASS_ID)
        text = form.get_by_label('Nội dung Markdown')
        form.get_by_text('Câu hỏi bổ sung ngoài phiếu', exact=True).click()
        form.get_by_label('Câu hỏi 1', exact=True).fill('Manual draft must not be removed without confirmation')
        raw = 'What happened to the toolbox?\n\n| Group | Action |\n| --- | --- |\n| Example | [[answer]] |'
        text.fill(raw)
        text.evaluate("""el => { const i = el.value.indexOf('\\n'); el.setSelectionRange(i, i); }""")
        form.get_by_role('button', name='Chèn ô trả lời').click()
        expect(text).to_be_focused()
        expect(text).to_have_value(raw.replace('toolbox?', 'toolbox? [[answer]]'))
        expect(form.get_by_text('2 ô trả lời ngay trong phiếu.', exact=False)).to_be_visible()
        expect(form.get_by_text('Câu hỏi bổ sung ngoài phiếu', exact=True)).to_have_count(0)
        form.get_by_role('button', name='Xem trước', exact=True).click()
        expect(form.get_by_test_id('teacher-inline-answer-preview')).to_have_count(2)
        expect(form.get_by_role('table').get_by_text('Ô trả lời 2', exact=True)).to_be_visible()
        form.get_by_role('button', name='Giao cho lớp').click()
        expect(form.get_by_role('alert')).to_contain_text('Xác nhận')
        replace = form.get_by_role('checkbox', name='Dùng ô trong phiếu thay cho câu hỏi bổ sung đang soạn.', exact=False)
        expect(replace).to_be_focused()
        replace.check()
        form.get_by_role('button', name='Giao cho lớp').click()
        expect(form).not_to_be_visible()
        saved_inline = page.evaluate("k => JSON.parse(localStorage.getItem(k)).worksheets.find(v => v.title === 'Synthetic inline placement')", DEMO_KEY)
        assert saved_inline['questions'] == ['What happened to the toolbox?', 'Action · Example']
        assert saved_inline['class_id'] == CLASS_ID and saved_inline['video_url'] is None
        print('PASS author places fields in original Markdown and table; preview and publish without a second question list')
        inline_row = page.get_by_test_id('teacher-video-row').filter(has_text='Synthetic inline placement')
        student_start(learner, SYNTHETIC_PIN)
        learner.get_by_role('listitem').filter(has_text='Synthetic inline placement').get_by_role(
            'button', name='Mở phiếu video', exact=True
        ).click()
        updated_worksheet = learner.get_by_test_id('student-video-worksheet')
        first_answer = updated_worksheet.locator('#worksheet-answer-0')
        first_answer.fill('Retain my offline draft.')
        for width, guidance in [(1440, 'Read the **first** line carefully.'), (360, 'Compare your notes before you answer.')]:
            page.set_viewport_size({'width': width, 'height': 900})
            revise = inline_row.get_by_role('button', name='Sửa Markdown', exact=True)
            revise.focus()
            page.keyboard.press('Enter')
            revision = page.get_by_role('dialog', name='Sửa Markdown bài đã giao')
            expect(revision).to_be_visible()
            content = revision.get_by_label('Nội dung Markdown', exact=True)
            source = content.input_value()
            change = ('What happened to the toolbox?', 'What happened to the toolbox, exactly?') if width == 1440 else (
                'What happened to the toolbox, exactly?', 'What exactly happened to the toolbox?')
            assert change[0] in source
            if width == 1440:
                invalid = source.replace('[[answer:1]]', '', 1)
                assert invalid != source
                content.fill(invalid)
                revision.get_by_role('button', name='Lưu phiên bản mới').click()
                expect(revision.get_by_role('alert')).to_contain_text('Giữ nguyên vị trí và số ô trả lời')
                expect(content).to_have_value(invalid)
            content.fill(source.replace(*change))
            revision.get_by_label('Lời dặn bổ sung (Markdown)', exact=True).fill(guidance)
            revision.get_by_role('button', name='Xem trước Markdown', exact=True).click()
            expect(revision.get_by_role('region', name='Xem trước phiên bản')).to_contain_text(
                guidance.replace('**', ''))
            expect(revision.get_by_role('region', name='Xem trước phiên bản')).to_contain_text(change[1])
            expect(revision.get_by_role('region', name='Xem trước phiên bản').get_by_text('Ô trả lời 2', exact=True)).to_be_visible()
            assert revision.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
            revision.get_by_role('button', name='Lưu phiên bản mới').click()
            expect(revision).not_to_be_visible()
            expect(revise).to_be_focused()
            now = page.evaluate("k => JSON.parse(localStorage.getItem(k)).worksheets.filter(v => v.title === 'Synthetic inline placement')", DEMO_KEY)
            assert len(now) == 1 and now[0]['id'] == saved_inline['id']
            assert now[0]['class_id'] == saved_inline['class_id'] and now[0]['questions'] == saved_inline['questions']
            learner.bring_to_front()
            learner.evaluate("window.dispatchEvent(new Event('focus'))")
            expect(updated_worksheet).to_contain_text(change[1])
            expect(updated_worksheet).to_contain_text(guidance.replace('**', ''))
            expect(first_answer).to_have_value('Retain my offline draft.')
            page.bring_to_front()
        print('PASS teacher Save updates an open learner; draft, slot structure, and assignment identity are preserved')
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path, help='Offline Vite demo build')
    check(parser.parse_args().build.resolve())
