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
    page.get_by_role('navigation', name='Loại bài tập').get_by_role('button', name='Video', exact=True).click()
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
    expect(page.get_by_role('region', name='Bài tập của em', exact=True)).to_be_visible()


def check_copy_recovery(page, row):
    # Block both clipboard paths only in this isolated tab. Never use the system clipboard.
    page.evaluate("""() => {
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
          writeText: async text => {window.qaInvite = text; throw Error('blocked')}
        }});
        document.execCommand = () => {throw Error('blocked')};
    }""")
    invite = row.get_by_role('button', name='Sao chép lời mời gửi Zalo')
    invite.click()
    dialog = page.get_by_role('dialog', name='Sao chép lời mời Zalo')
    text = dialog.get_by_label('Lời mời kèm liên kết')
    expect(dialog).to_contain_text('Bài đang ở bản nháp')
    payload = text.input_value()
    assert payload == page.evaluate('window.qaInvite')
    assert TITLE in payload and 'videoId=' in payload and 'Mã PIN của em:' not in payload
    dialog.get_by_role('button', name='Chọn tất cả').click()
    assert text.evaluate('el => el.selectionStart === 0 && el.selectionEnd === el.value.length')
    text.press('Escape')
    expect(invite).to_be_focused()
    expect(page.locator('body > textarea')).to_have_count(0)
    page.evaluate("""() => {
        navigator.clipboard.writeText = async text => {window.qaLink = text};
    }""")
    row.get_by_role('button', name='Copy link').click()
    expect(row.get_by_text('Đã chép')).to_be_visible()
    assert page.evaluate('window.qaLink') in payload
    page.evaluate('() => {delete navigator.clipboard; delete document.execCommand}')
    print('PASS clipboard success and manual recovery of the complete draft invitation')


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
        expect(title).to_be_focused()
        expect(title).to_have_value(TITLE)
        class_picker.select_option(CLASS_ID)

        markdown = form.get_by_label('Nội dung Markdown')
        markdown.fill('Nội dung gõ thử không mất khi tải tệp sai.')
        expect(markdown).to_be_focused()
        expect(markdown).to_have_value('Nội dung gõ thử không mất khi tải tệp sai.')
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

        check_copy_recovery(page, row)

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
        expect(row.get_by_role('button', name='Chỉnh sửa', exact=True)).to_have_count(1)
        expect(row.get_by_role('button', name='Sửa Markdown', exact=True)).to_have_count(0)
        edit.click()
        expect(editing.get_by_label('Lớp nhận bài')).to_be_disabled()
        meta_tab = editing.get_by_role('tab', name='Thông tin & video', exact=True)
        body_tab = editing.get_by_role('tab', name='Nội dung bài', exact=True)
        expect(meta_tab).to_be_focused()
        expect(meta_tab).to_have_attribute('aria-selected', 'true')
        # Manual tab activation: Arrow / Home / End move focus; Enter / Space activate.
        page.keyboard.press('End')
        expect(body_tab).to_be_focused()
        expect(meta_tab).to_have_attribute('aria-selected', 'true')
        page.keyboard.press('Home')
        expect(meta_tab).to_be_focused()
        page.keyboard.press('ArrowRight')
        expect(body_tab).to_be_focused()
        page.keyboard.press('Enter')
        expect(body_tab).to_have_attribute('aria-selected', 'true')
        body_panel = editing.get_by_role('tabpanel', name='Nội dung bài', exact=True)
        expect(body_panel.get_by_text('Phiếu cũ dùng câu hỏi riêng.', exact=False)).to_be_visible()
        body_panel.get_by_text('Câu hỏi đã giao', exact=True).click()
        expect(body_panel.get_by_text('What did the neighbour do?', exact=True)).to_be_visible()
        expect(body_panel.get_by_label('Nội dung Markdown', exact=True)).to_have_count(0)
        expect(editing.get_by_role('button', name='Giao cho lớp')).to_have_count(0)
        # First Đóng is the visible top-right ×; verify pointer close restores the row action.
        editing.get_by_role('button', name='Đóng', exact=True).first.click()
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
        submission = reviews.locator('summary').filter(has_text='Học viên Video QA')
        expect(submission).to_contain_text('Chờ xác nhận 2 tự luận')
        submission.click()
        expect(reviews).to_contain_text('They shared groceries.')
        expect(reviews).to_contain_text('It helped a neighbour.')
        # Both selection tools must open above the native video dialog and preserve the submission.
        answer = reviews.locator('[data-reading-answer]').filter(has_text='They shared groceries.').first
        for action, title, label in [
            ('SRS', 'Thêm từ vựng SRS', 'Từ hoặc cụm từ'),
            ('Paraphrase', 'Trích Paraphrase', 'Cụm gốc'),
        ]:
            answer.scroll_into_view_if_needed()
            answer.evaluate("""el => {
                const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
                const start = node.textContent.indexOf('shared');
                const selection = getSelection();
                selection.setBaseAndExtent(node, start, node, start + 6);
                el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
            }""")
            reviews.get_by_test_id('reading-selection-bar').get_by_role('button', name=action).click()
            editor = page.get_by_role('dialog', name=title)
            expect(editor.get_by_label(label)).to_have_value('shared')
            if action == 'SRS':
                expect(editor.get_by_role('combobox')).to_have_value(STUDENT_ID)
            page.keyboard.press('Escape')
            expect(editor).not_to_be_visible()
            expect(reviews).to_be_visible()
        print('PASS video selection opens SRS and Paraphrase for the current learner')
        reviews.get_by_role('button', name='Xem phiếu gắn với bài nộp', exact=False).click()
        actual = reviews.get_by_role('region', name='Phiếu gắn với bài nộp')
        expect(actual).to_be_visible()
        expect(actual.get_by_test_id('video-worksheet-markdown')).to_be_visible()
        feedback = reviews.get_by_label('Nhận xét cho Học viên Video QA')
        feedback.fill('Nice explanation. Add one concrete example.')
        reviews.get_by_role('button', name='Đóng danh sách').click()
        reviews.get_by_role('button', name='Tiếp tục nhận xét').click()
        expect(feedback).to_have_value('Nice explanation. Add one concrete example.')
        reviews.get_by_role('button', name='Gửi nhận xét').click()
        expect(reviews.get_by_text('Đã lưu nhận xét.', exact=True)).to_be_visible()
        assert page.evaluate("k => JSON.parse(localStorage.getItem(k)).submissions[0].feedback", DEMO_KEY) == 'Nice explanation. Add one concrete example.'
        reviews.get_by_role('button', name='Đóng danh sách').click()

        expect(reviews).not_to_be_visible()

        # A real link can be added after publication, leaving exact questions and class untouched.
        edit.click()
        editing.get_by_label('Liên kết video (không bắt buộc)').fill('https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4')
        editing.get_by_role('button', name='Lưu thông tin & video').click()
        expect(editing.get_by_role('status')).to_contain_text('Đã lưu thông tin & video')
        expect(editing).to_be_visible()
        expect(editing.get_by_role('button', name='Lưu thông tin & video')).to_be_disabled()
        editing.get_by_role('button', name='Đóng', exact=True).last.click()
        expect(editing).not_to_be_visible()
        expect(row).not_to_contain_text('Chưa có liên kết video')
        stored = page.evaluate("k => JSON.parse(localStorage.getItem(k)).worksheets[0]", DEMO_KEY)
        assert stored['class_id'] == CLASS_ID and stored['instructions'] == INSTRUCTIONS
        assert stored['questions'] == ['What did the neighbour do?', 'Why does this matter?']
        assert stored['video_url'] == 'https://github.com/thangloinvy/toeic-vocabulary-gif/releases/download/%C4%90%E1%BB%81%2Fvideo/Fake-board.mp4'
        print('PASS teacher explicit IELTS-class delivery, draft/other-class hidden, student submit, manual feedback and late video update')

        page.set_viewport_size({'width': 320, 'height': 680})
        edit.click()
        expect(editing).to_be_visible()
        assert editing.evaluate('el => el.scrollWidth <= el.clientWidth')
        for label in ['Lưu thông tin & video', 'Đóng']:
            button = editing.get_by_role('button', name=label, exact=True).last
            assert button.bounding_box()['height'] >= 44
        for label in ['Thông tin & video', 'Nội dung bài']:
            assert editing.get_by_role('tab', name=label, exact=True).bounding_box()['height'] >= 44
        editing.get_by_role('button', name='Đóng', exact=True).last.click()
        expect(editing).not_to_be_visible()
        print('PASS teacher dialog at 320px: no horizontal overflow, controls at least 44px')
        assert not errors, errors

        page.set_viewport_size({'width': 1440, 'height': 900})
        start.click()
        expect(form).to_be_visible()
        form.get_by_label('Tên bài tập').fill('Synthetic inline placement')
        form.get_by_label('Lớp nhận bài').select_option(CLASS_ID)
        text = form.get_by_label('Nội dung Markdown')
        form.get_by_text('Câu hỏi bổ sung ngoài phiếu', exact=True).click()
        form.get_by_label('Câu hỏi 1', exact=True).fill('Manual draft must not be removed without confirmation')
        raw = INSTRUCTIONS.replace('Write why it matters.', 'What happened to the toolbox?') + (
            '| Group | Action |\n| --- | --- |\n| Example | [[answer]] |'
        )
        text.fill(raw)
        text.evaluate("""el => {
          const prompt = 'What happened to the toolbox?';
          const i = el.value.indexOf(prompt) + prompt.length;
          el.setSelectionRange(i, i);
        }""")
        form.get_by_role('button', name='Chèn ô trả lời').click()
        expect(text).to_be_focused()
        expect(text).to_have_value(raw.replace('toolbox?', 'toolbox? [[answer]]'))
        expect(form.get_by_text('2 ô trả lời ngay trong phiếu.', exact=False)).to_be_visible()
        expect(form.get_by_text('Câu hỏi bổ sung ngoài phiếu', exact=True)).to_have_count(0)
        form.get_by_role('button', name='Xem trước', exact=True).click()
        expect(form.get_by_test_id('teacher-inline-answer-preview')).to_have_count(2)
        expect(form.get_by_role('table').filter(has_text='Example').get_by_text('Ô trả lời 2', exact=True)).to_be_visible()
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
            'button', name='Mở phiếu video Synthetic inline placement', exact=True
        ).click()
        updated_worksheet = learner.get_by_test_id('student-video-worksheet')
        first_answer = updated_worksheet.locator('#worksheet-answer-0')
        first_answer.fill('Retain my offline draft.')
        url1 = 'https://youtu.be/QA_sample_1'
        url2 = 'https://youtu.be/QA_sample_2'
        revise = inline_row.get_by_role('button', name='Chỉnh sửa', exact=True)
        for width, guidance, proposed_url, known_url in [
            (1440, 'Read the **first** line carefully.', url1, None),
            (320, 'Compare your notes before you answer.', url2, url1),
        ]:
            page.set_viewport_size({'width': width, 'height': 850 if width == 1440 else 640})
            revise.focus()
            page.keyboard.press('Enter')
            revision = page.get_by_role('dialog', name='Chỉnh sửa bài tập Video')
            expect(revision).to_be_visible()
            meta_tab = revision.get_by_role('tab', name='Thông tin & video', exact=True)
            body_tab = revision.get_by_role('tab', name='Nội dung bài', exact=True)
            meta_panel = revision.get_by_role('tabpanel', name='Thông tin & video', exact=True)
            body_panel = revision.get_by_role('tabpanel', name='Nội dung bài', exact=True)
            url = meta_panel.get_by_label('Liên kết video (không bắt buộc)')
            expect(url).to_have_value(known_url or '')
            url.fill(proposed_url)
            body_tab.click()
            content = body_panel.get_by_label('Nội dung Markdown', exact=True)
            source = content.input_value()
            change = ('What happened to the toolbox?', 'What happened to the toolbox, exactly?') if width == 1440 else (
                'What happened to the toolbox, exactly?', 'What exactly happened to the toolbox?')
            assert change[0] in source
            if width == 1440:
                invalid = source.replace('[[answer:1]]', '', 1)
                assert invalid != source
                content.fill(invalid)
                revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
                expect(revision.get_by_role('alert')).to_contain_text('Giữ nguyên mã ô trả lời')
                expect(content).to_have_value(invalid)
            content.fill(source.replace(*change))
            body_panel.get_by_label('Lời dặn bổ sung (Markdown)', exact=True).fill(guidance)
            body_panel.get_by_role('button', name='Xem trước Markdown', exact=True).click()
            preview = body_panel.get_by_role('region', name='Xem trước phiên bản')
            expect(preview).to_contain_text(guidance.replace('**', ''))
            expect(preview).to_contain_text(change[1])
            expect(preview.get_by_text('Ô trả lời 2', exact=True)).to_be_visible()
            expect(preview.get_by_role('img')).to_have_count(5)
            assert preview.get_by_role('table').count() == 2
            assert revision.evaluate('el => el.scrollWidth <= el.clientWidth + 1')

            # Both drafts are dirty. Escape names them and safely defaults to continue.
            if width == 1440:
                content.focus()
                page.keyboard.press('Escape')
            else:
                revision.get_by_role('button', name='Đóng', exact=True).first.click()
            keep = revision.get_by_role('button', name='Tiếp tục sửa')
            expect(keep).to_be_focused()
            expect(revision.get_by_role('status')).to_contain_text('Thông tin & video, Nội dung bài')
            expect(meta_tab).to_be_disabled()
            keep.click()
            expect(content if width == 1440 else revision.get_by_role('button', name='Đóng', exact=True).first).to_be_focused()
            expect(content).to_have_value(source.replace(*change))

            def snapshot():
                return page.evaluate("k => JSON.parse(localStorage.getItem(k))", DEMO_KEY)

            before = snapshot()
            assignment_id = saved_inline['id']
            if width == 1440:
                meta_tab.click()
                url.fill('javascript:alert(1)')
                revision.get_by_role('button', name='Lưu thông tin & video', exact=True).click()
                expect(revision.get_by_role('alert')).to_contain_text('HTTPS')
                expect(url).to_be_focused()
                assert snapshot() == before
                body_tab.click()
                expect(content).to_have_value(source.replace(*change))
                meta_tab.click()
                url.fill(proposed_url)

            def save_url():
                meta_tab.click()
                expect(url).to_have_value(proposed_url)
                expect(revision.get_by_role('button', name='Lưu nội dung bài', exact=True)).to_have_count(0)
                revision.get_by_role('button', name='Lưu thông tin & video', exact=True).click()
                expect(revision.get_by_role('status')).to_contain_text('Đã lưu thông tin & video')

            def save_body():
                body_tab.click()
                expect(content).to_have_value(source.replace(*change))
                expect(revision.get_by_role('button', name='Lưu thông tin & video', exact=True)).to_have_count(0)
                revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
                expect(revision.get_by_role('status')).to_contain_text('Đã lưu nội dung bài cho cả lớp')

            if width == 1440:
                save_url()
                url_only = snapshot()
                assert url_only.get('revisions') == before.get('revisions')
                assert next(v for v in url_only['worksheets'] if v['id'] == assignment_id)['video_url'] == proposed_url
                save_body()
            else:
                save_body()
                body_only = snapshot()
                assert body_only['worksheets'] == before['worksheets']
                assert body_only['revisions'][assignment_id][-1]['instructions'] == source.replace(*change)
                save_url()

            after = snapshot()
            stored = next(v for v in after['worksheets'] if v['id'] == assignment_id)
            assert stored['id'] == assignment_id and stored['video_url'] == proposed_url
            assert stored['class_id'] == saved_inline['class_id'] and stored['questions'] == saved_inline['questions']
            assert stored['title'] == saved_inline['title'] and stored['instructions'] == saved_inline['instructions']
            assert after['revisions'][assignment_id][-1]['instructions'] == source.replace(*change)
            assert after['revisions'][assignment_id][-1]['guidance'] == guidance
            assert after['submissions'] == before['submissions']
            assert after.get('pins') == before.get('pins')

            # Discard is explicit and tests hidden dirty state from the other tab.
            expect(revision).to_be_visible()
            meta_tab.click()
            url.fill('https://youtu.be/Not_saved_0')
            body_tab.click()
            expect(content).to_have_value(source.replace(*change))
            revision.get_by_role('button', name='Đóng', exact=True).first.click()
            expect(revision.get_by_role('status')).to_contain_text('Chưa lưu: Thông tin & video.')
            revision.get_by_role('button', name='Bỏ thay đổi').click()
            expect(revision).not_to_be_visible()
            expect(revise).to_be_focused()
            assert snapshot() == after

            learner.bring_to_front()
            learner.evaluate("window.dispatchEvent(new Event('focus'))")
            expect(updated_worksheet).to_contain_text(change[1])
            expect(updated_worksheet).to_contain_text(guidance.replace('**', ''))
            expect(first_answer).to_have_value('Retain my offline draft.')
            page.bring_to_front()
        print('PASS unified teacher edit keeps both tab drafts, handles keyboard/focus and explicit discard, saves independently in both orders, preserves current learner and receipts')
        # Simple formatting and rewording must not be blocked by physical line checks.
        revise.click()
        body_tab = revision.get_by_role('tab', name='Nội dung bài', exact=True)
        body_tab.click()
        formatted = revision.get_by_label('Nội dung Markdown', exact=True)
        original = formatted.input_value()
        changed = original.replace('# A synthetic lesson', '# Renamed worksheet\n').replace(
            'What exactly happened to the toolbox? [[answer:1]]', '**What happened exactly? [[answer:1]]**.'
        ).replace('| Example |', '| Corrected row name |')
        assert changed != original
        formatted.fill(changed)
        revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
        expect(revision.get_by_role('status')).to_contain_text('Đã lưu nội dung bài cho cả lớp')
        canonical = changed.replace('**What happened exactly? [[answer:1]]**.', '**What happened exactly?**. [[answer:1]]')
        assert snapshot()['revisions'][assignment_id][-1]['instructions'] == canonical
        expect(formatted).to_have_value(canonical)
        revision.get_by_role('button', name='Đóng', exact=True).first.click()
        expect(revise).to_be_focused()

        # Simulate the store committing the real revision and its acknowledgement
        # never arriving. Import the same built module used by the teacher screen;
        # only this isolated browser's demo store is ever written.
        svc_chunk, = (build / 'assets').glob('videoWorksheetService-*.js')
        page.evaluate("""async asset => {
          const svc = Object.values(await import(asset)).find(value => value && typeof value.saveTeacherRevision === 'function');
          const save = svc.saveTeacherRevision.bind(svc);
          const originalTimer = window.setTimeout;
          const state = window.qaVideoSave = { attempts: [], hold: true, shortTimer: false, release: null };
          window.setTimeout = (fn, ms, ...args) => originalTimer(fn, state.shortTimer && ms === 12000 ? 75 : ms, ...args);
          svc.saveTeacherRevision = async (...args) => {
            const attempt = { revision: args[1], request: args[2], instructions: args[3], guidance: args[4], aborted: false };
            state.attempts.push(attempt);
            args[5].addEventListener('abort', () => { attempt.aborted = true; });
            const saved = await save(...args);
            if (!state.hold) return saved;
            state.hold = false;
            return await new Promise(resolve => { state.release = () => resolve(saved); });
          };
        }""", '/assets/' + svc_chunk.name)
        revise.click()
        body_tab = revision.get_by_role('tab', name='Nội dung bài', exact=True)
        body_tab.click()
        guidance = revision.get_by_label('Lời dặn bổ sung (Markdown)', exact=True)
        retry = revision.get_by_role('button', name='Thử lại lần lưu', exact=True)
        for stop_by_pointer in [True, False]:
            value = 'Synthetic: cancelled wait' if stop_by_pointer else 'Synthetic: deadline exceeded'
            page.evaluate("(shortTimer) => Object.assign(window.qaVideoSave, {hold: true, shortTimer, release: null})", not stop_by_pointer)
            guidance.fill(value)
            revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
            page.wait_for_function('window.qaVideoSave.release !== null')
            if stop_by_pointer:
                expect(revision.get_by_role('status').filter(has_text='Đang lưu nội dung bài')).to_be_visible()
                revision.get_by_role('button', name='Đóng', exact=True).first.click()
                expect(revision.get_by_text('Đóng chỉ bỏ bản nháp trong cửa sổ này.', exact=False)).to_be_visible()
                revision.get_by_role('button', name='Tiếp tục sửa').click()
            expect(revision.get_by_role('alert')).to_contain_text('Máy chủ có thể đã lưu.')
            expect(guidance).to_have_value(value)
            expect(guidance).to_have_attribute('readonly', '')
            expect(retry).to_be_enabled()
            revision.get_by_role('button', name='Đóng', exact=True).first.click()
            expect(revision.get_by_text('Đóng chỉ bỏ bản nháp trong cửa sổ này.', exact=False)).to_be_visible()
            revision.get_by_role('button', name='Tiếp tục sửa').click()
            page.evaluate("window.qaVideoSave.release()")
            expect(retry).to_be_enabled()  # Late acknowledgement couldn't replace uncertain state.
            retry.click()
            expect(revision.get_by_role('status')).to_contain_text('Đã lưu nội dung bài cho cả lớp')
            expect(guidance).not_to_have_attribute('readonly', '')
            attempted = page.evaluate("window.qaVideoSave.attempts.slice(-2)")
            assert attempted[0].pop('aborted') and not attempted[1].pop('aborted')
            assert attempted[0] == attempted[1]
            revisions = snapshot()['revisions'][assignment_id]
            assert len([v for v in revisions if v['guidance'] == value]) == 1
        revision.get_by_role('button', name='Đóng', exact=True).first.click()
        expect(revision).not_to_be_visible()
        expect(revise).to_be_focused()
        print('PASS top-right close and deadline stop hung save; late ack is ignored, retry reuses exact write and creates no duplicate')
        # An exact older body can remain readable even though the new rules
        # prohibit authoring markers inside tagged fences. Guidance alone must save.
        page.set_viewport_size({'width': 1440, 'height': 900})
        start.click()
        form.get_by_label('Tên bài tập').fill('Synthetic older fenced worksheet')
        form.get_by_label('Lớp nhận bài').select_option(CLASS_ID)
        form.get_by_label('Nội dung Markdown').fill('# Historical worksheet\n\n```md\nLegacy prompt [[answer]]\n```')
        form.get_by_role('button', name='Giao cho lớp').click()
        expect(form).not_to_be_visible()
        old_row = page.get_by_test_id('teacher-video-row').filter(has_text='Synthetic older fenced worksheet')
        old_row.get_by_role('button', name='Chỉnh sửa', exact=True).click()
        revision.get_by_role('tab', name='Nội dung bài', exact=True).click()
        old_body = revision.get_by_label('Nội dung Markdown', exact=True)
        unchanged = old_body.input_value()
        assert 'Legacy prompt [[answer:1]]' in unchanged
        revision.get_by_label('Lời dặn bổ sung (Markdown)', exact=True).fill('Publish this guidance without changing the old body.')
        revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
        expect(revision.get_by_role('status')).to_contain_text('Đã lưu nội dung bài cho cả lớp')
        expect(old_body).to_have_value(unchanged)
        forbidden = unchanged.replace('Legacy prompt', 'Changed prompt')
        old_body.fill(forbidden)
        revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
        expect(revision.get_by_role('alert')).to_contain_text('khối mã')
        expect(old_body).to_have_value(forbidden)
        print('PASS unchanged historical fenced body permits guidance-only; an altered fenced body is rejected with its draft retained')
        revision.get_by_role('button', name='Đóng', exact=True).first.click()
        revision.get_by_role('button', name='Bỏ thay đổi').click()
        expect(revision).not_to_be_visible()
        revise.click()
        revision.get_by_role('tab', name='Nội dung bài', exact=True).click()
        page.set_viewport_size({'width': 320, 'height': 568})
        body = revision.get_by_label('Nội dung Markdown', exact=True)
        source_before_hide = body.input_value()
        entry = revision.get_by_role('button', name='Ẩn hoặc hiện câu hỏi', exact=True)
        questions = revision.get_by_role('region', name='Quản lý câu hỏi')
        preview = revision.get_by_role('region', name='Xem trước phiên bản')
        first_visibility = questions.get_by_test_id('worksheet-slot-visibility-0')
        second_visibility = questions.get_by_test_id('worksheet-slot-visibility-1')

        # The controls must show up in the viewport without Playwright's
        # scroll-into-view-on-click hiding a discoverability regression.
        expect(entry).to_be_in_viewport(ratio=1)
        expect(questions).not_to_be_visible()
        entry.focus()
        page.keyboard.press('Enter')
        first_action = first_visibility.get_by_role('button', name='Ẩn câu khỏi đề', exact=False)
        expect(first_action).to_be_focused()
        expect(first_action).to_be_in_viewport()
        expect(body).not_to_be_visible()
        first_action.click()
        expect(first_visibility).to_contain_text('Đã ẩn trong đề')
        expect(second_visibility.get_by_role('button', name='Ẩn câu khỏi đề', exact=False)).to_be_disabled()
        questions.get_by_role('button', name='Xem đề học viên', exact=True).click()
        expect(preview).to_be_focused()
        expect(preview).not_to_contain_text('What happened exactly?')
        expect(preview.get_by_role('table').filter(has_text='Corrected row name')).to_be_visible()
        expect(preview.get_by_text('Ô trả lời 2', exact=True)).to_be_visible()
        preview.get_by_role('button', name='Quay lại chỉnh câu hỏi', exact=True).click()
        first_visibility.get_by_role('button', name='Hiện lại', exact=False).click()
        second_visibility.get_by_role('button', name='Ẩn câu khỏi đề', exact=False).click()

        # Removing an existing marker used to make every hide control vanish.
        # The saved slot list is now still usable; nothing is silently discarded
        # or saved while the teacher switches between views to repair the draft.
        revision.get_by_role('button', name='Sửa Markdown', exact=True).click()
        expect(body).to_be_focused()
        invalid_body = source_before_hide.replace('[[answer:1]]', '', 1)
        assert invalid_body != source_before_hide
        body.fill(invalid_body)
        before_hide = snapshot()
        entry.click()
        expect(questions.get_by_role('alert')).to_contain_text('mã ô chưa hợp lệ')
        expect(first_visibility.get_by_role('button', name='Ẩn câu khỏi đề', exact=False)).to_be_disabled()
        expect(second_visibility.get_by_role('button', name='Hiện lại', exact=False)).to_be_enabled()
        expect(questions.get_by_role('button', name='Quay lại sửa mã trong Markdown', exact=True)).to_be_focused()
        expect(questions.get_by_role('alert')).to_contain_text('Phần đang gõ được giữ nguyên')
        revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
        expect(revision.locator('footer').get_by_role('alert')).to_contain_text('Giữ nguyên mã ô trả lời')
        assert snapshot() == before_hide
        questions.get_by_role('button', name='Xem đề học viên', exact=True).click()
        expect(preview).to_contain_text('Đang xem bản Markdown đã lưu')
        expect(preview.get_by_text('Ô trả lời 1', exact=True)).to_be_visible()
        expect(preview.get_by_text('Ô trả lời 2', exact=True)).to_have_count(0)
        expect(preview.get_by_role('table').filter(has_text='Corrected row name')).to_be_visible()
        preview.get_by_role('button', name='Quay lại chỉnh câu hỏi', exact=True).click()
        questions.get_by_role('button', name='Quay lại sửa mã trong Markdown', exact=True).click()
        expect(body).to_be_focused()
        expect(body).to_have_value(invalid_body)
        body.fill(source_before_hide)
        entry.click()
        expect(questions.get_by_role('alert')).to_have_count(0)
        revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
        expect(revision.get_by_role('status')).to_contain_text('Câu trả lời đã có và bài đã nộp vẫn được giữ.')
        after_hide = snapshot()
        assert after_hide['worksheets'] == before_hide['worksheets']
        assert after_hide['submissions'] == before_hide['submissions']
        assert after_hide['revisions'][assignment_id][-1]['hiddenIndexes'] == [1]
        assert after_hide['revisions'][assignment_id][-1]['instructions'] == source_before_hide
        revision.get_by_role('button', name='Đóng', exact=True).first.click()
        expect(revise).to_be_focused()
        revise.click()
        revision.get_by_role('tab', name='Nội dung bài', exact=True).click()
        expect(entry).to_be_in_viewport(ratio=1)
        entry.click()
        expect(second_visibility).to_contain_text('Đã ẩn trong đề')
        second_visibility.get_by_role('button', name='Hiện lại', exact=False).click()
        revision.get_by_role('button', name='Lưu nội dung bài', exact=True).click()
        expect(revision.get_by_role('status')).to_contain_text('Câu trả lời đã có và bài đã nộp vẫn được giữ.')
        assert snapshot()['revisions'][assignment_id][-1]['hiddenIndexes'] == []
        print('PASS discoverable keyboard entry, invalid draft recovery without losing draft, unchanged table/receipts, hide and restore')
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path, help='Offline Vite demo build')
    check(parser.parse_args().build.resolve())
