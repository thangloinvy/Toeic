"""The approved A/B release, isolated demo fixtures only; never writes to production."""
import argparse
import re
from pathlib import Path
from urllib.parse import unquote, urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://toeic-demo.test'

def run(root: Path, configured: Path, shots: Path):
    shots.mkdir(parents=True, exist_ok=True)
    def capture(page, name):
        original = page.viewport_size
        for width, height in [(1366, 820), (390, 844)]:
            page.set_viewport_size({'width': width, 'height': height})
            page.evaluate("document.fonts.ready")
            page.screenshot(path=shots / f'{name}-{width}.png', animations='disabled')
            overflow = page.evaluate('document.documentElement.scrollWidth - innerWidth')
            assert overflow <= 1, (name, width, overflow)
        page.set_viewport_size(original)

    def context_for(browser, build, width=1366, height=820):
        context = browser.new_context(viewport={'width': width, 'height': height}, service_workers='block', reduced_motion='reduce', locale='vi-VN')
        def serve(route):
            url = urlparse(route.request.url)
            file = (build / unquote(url.path).lstrip('/')).resolve()
            if route.request.method != 'GET' or url.netloc != 'toeic-demo.test' or not file.is_relative_to(build):
                return route.abort()
            return route.fulfill(path=file if file.is_file() else build/'index.html')
        context.route('**/*', serve)
        return context
    with sync_playwright() as p:
        b=p.chromium.launch(channel='chrome',headless=True)
        auth=context_for(b,configured); page=auth.new_page(); page.goto(ORIGIN+'/')
        role=page.get_by_test_id('portal-role-select'); expect(role).to_be_visible();capture(page,'15A')
        role.get_by_role('button',name='Giáo viên').press('Enter');expect(page.locator('#teacher-email')).to_be_visible();capture(page,'17B')
        page.get_by_role('button',name='Hiện mật khẩu').click();expect(page.locator('#teacher-password')).to_have_attribute('type','text')
        page.get_by_role('button',name='Chọn lại vai trò').click();role.get_by_role('button',name='Học sinh').press('Enter');expect(page.locator('#student-hub-pin')).to_be_visible()
        capture(page,'16B');page.locator('#student-hub-pin').fill('0123');expect(page.locator('#student-hub-pin')).to_have_value('0123');page.locator('#student-hub-pin').fill('')
        page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth')<=390;auth.close();print('PASS 15A–17B role, PIN, password visibility & mobile')
        teacher=context_for(b,root); page=teacher.new_page(); errs=[]; page.on('pageerror',lambda exc:errs.append(str(exc)))
        page.goto(ORIGIN+'/'); page.get_by_role('button',name='Vào ngay Cổng Giáo viên (Demo)').click();expect(page.get_by_test_id('teacher-work-center')).to_be_visible()
        page.get_by_test_id('teacher-open-queue').click();queue=page.get_by_test_id('teacher-flat-queue'); titles=queue.locator('button.fc-context-workbench__select');expect(titles.first).to_be_visible();titles.last.click();expect(page.get_by_test_id('inbox-context-preview').get_by_role('heading',level=3)).to_have_text(titles.last.inner_text());capture(page,'02B'); print('PASS 02B selection stays on corresponding submission')
        def navigate(label):
            page.get_by_text(label,exact=True).first.click()
        navigate('Kho câu yếu');expect(page.get_by_test_id('error-bank-coaching-preview')).to_be_visible();page.get_by_role('button',name='Xem câu',exact=True).last.click();capture(page,'01B');print('PASS 01B question preview and existing list')
        navigate('Lớp học & Học viên');expect(page.get_by_test_id('roster-profile-preview')).to_be_visible();capture(page,'03B');print('PASS 03B scoped profile preview');
        navigate('Phân tích & Lộ trình');expect(page.get_by_test_id('analytics-period-comparison')).to_be_visible();page.get_by_role('button',name='7 ngày',exact=True).first.click();capture(page,'04B');print('PASS 04B period comparison')
        navigate('Đọc mở rộng');expect(page.get_by_test_id('reading-chapter-preview')).to_be_visible();capture(page,'05B');print('PASS 05B chapter tracking')
        navigate('Từ vựng SRS');page.get_by_text('Chờ duyệt từ HS',exact=True).click();expect(page.get_by_text(re.compile('Hàng đợi Từ đề xuất từ Học sinh'))).to_be_visible();capture(page,'06A');print('PASS 06A pending cards queue')
        navigate('IELTS Writing Studio');expect(page.get_by_text('Chưa có bài Writing nào trong bộ lọc hiện tại.',exact=True)).to_be_visible();capture(page,'07B');print('PASS 07B empty queue; graded records require fixture harness')
        navigate('Speaking & Shadowing');expect(page.get_by_text(re.compile('Chưa có bài Speaking|Chưa có bản thu')).first).to_be_visible();capture(page,'08B');print('PASS 08B empty queue; recording notes require fixture harness')
        navigate('Đọc nhanh (Speed Lab)');expect(page.locator('main')).to_contain_text('Đọc nhanh');capture(page,'09B');print('PASS 09B teacher speed reading entry');assert not errs,errs;teacher.close()
        student=context_for(b,root);page=student.new_page();page.set_default_timeout(12000);reqs=[];page.on('request',lambda r:reqs.append(r.url));page.goto(ORIGIN+'/student');page.get_by_label('Mã PIN học sinh',exact=True).fill('5678');page.get_by_role('button',name='Vào Cổng Học sinh',exact=True).click()
        page.get_by_role('tab',name=re.compile('^Từ vựng')).click();page.get_by_role('tab',name='Trò chơi Từ vựng',exact=True).click();picker=page.get_by_test_id('arcade-goal-picker');expect(picker).to_be_visible();reqs.clear();picker.get_by_role('button',name=re.compile('Tăng phản xạ theo nhịp')).click();expect(picker.get_by_test_id('arcade-confirm-play')).to_contain_text('Audition');assert not any(re.search(r'three-stage|audition-vrm|\.(?:vrm|vrma|fbx)(?:\?|$)',url) for url in reqs),reqs;picker.get_by_role('button',name=re.compile('Viết đúng chính tả')).click();capture(page,'13B');print('PASS 13B choose goal without loading 3D')
        page.get_by_role('tab',name=re.compile('^Flashcard SRS')).click();page.get_by_role('button',name=re.compile('^Ôn (\d+ từ|tự do)$')).first.click();expect(page.get_by_test_id('context-vocab-review')).to_be_visible();capture(page,'11B');print('PASS 11B context fallback')
        page.get_by_role('tab',name='Bản đồ Paraphrase',exact=True).click();expect(page.get_by_role('heading',name='Bản đồ Paraphrase')).to_be_visible();
        compare = page.get_by_role('region', name='Đối chiếu theo ngữ cảnh')
        compare.get_by_label('borrow money').check()
        check = compare.get_by_role('button', name='Đối chiếu', exact=True)
        check.click()
        expect(compare.get_by_role('status')).to_contain_text('để dành')
        compare.get_by_label('put money aside').check()
        expect(compare.get_by_role('status')).to_be_empty()
        check.click()
        expect(compare.get_by_role('status')).to_contain_text('Đúng ý')
        capture(page,'12B')
        print('PASS 12B contextual choice, retry and explanation')
        page.get_by_role('tab',name=re.compile('^Writing$|^Writing,')).first.click();page.get_by_role('tab',name='Đọc nhanh',exact=True).click();expect(page.get_by_role('heading',name='Đọc nhanh',exact=True)).to_be_visible();capture(page,'10A');print('PASS 10A reading journey');student.close();b.close()

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('build',type=Path);p.add_argument('configured',type=Path);p.add_argument('screenshots',type=Path);a=p.parse_args();run(a.build.resolve(),a.configured.resolve(),a.screenshots.resolve())
