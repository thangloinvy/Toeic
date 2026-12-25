"""The approved A/B release, isolated demo fixtures only; never writes to production."""
import argparse
import re
from pathlib import Path
from urllib.parse import unquote, urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://toeic-demo.test'

def run(root: Path, configured: Path, shots: Path):
    shots.mkdir(parents=True, exist_ok=True)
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
        role=page.get_by_test_id('portal-role-select'); expect(role).to_be_visible();page.screenshot(path=shots/'15A-desktop.png')
        role.get_by_role('button',name='Giáo viên').press('Enter');expect(page.locator('#teacher-email')).to_be_visible();page.screenshot(path=shots/'17B-desktop.png')
        page.get_by_role('button',name='Hiện mật khẩu').click();expect(page.locator('#teacher-password')).to_have_attribute('type','text')
        page.get_by_role('button',name='Chọn lại vai trò').click();role.get_by_role('button',name='Học sinh').press('Enter');expect(page.locator('#student-hub-pin')).to_be_visible()
        page.screenshot(path=shots/'16B-desktop.png');page.locator('#student-hub-pin').fill('0123');expect(page.locator('#student-hub-pin')).to_have_value('0123');page.locator('#student-hub-pin').fill('')
        page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth')<=390;page.screenshot(path=shots/'16B-mobile.png');auth.close();print('PASS 15A–17B role, PIN, password visibility & mobile')
        teacher=context_for(b,root); page=teacher.new_page(); errs=[]; page.on('pageerror',lambda exc:errs.append(str(exc)))
        page.goto(ORIGIN+'/'); page.get_by_role('button',name='Vào ngay Cổng Giáo viên (Demo)').click();expect(page.get_by_test_id('teacher-work-center')).to_be_visible()
        page.get_by_test_id('teacher-open-queue').click();queue=page.get_by_test_id('teacher-flat-queue'); titles=queue.locator('button.fc-context-workbench__select');expect(titles.first).to_be_visible();titles.last.click();expect(page.get_by_test_id('inbox-context-preview').get_by_role('heading',level=3)).to_have_text(titles.last.inner_text());page.screenshot(path=shots/'02B.png'); print('PASS 02B selection stays on corresponding submission')
        def navigate(label):
            page.get_by_text(label,exact=True).first.click()
        navigate('Kho câu yếu');expect(page.get_by_test_id('error-bank-coaching-preview')).to_be_visible();page.get_by_role('button',name='Xem câu',exact=True).last.click();page.screenshot(path=shots/'01B.png');print('PASS 01B question preview and existing list')
        navigate('Lớp học & Học viên');expect(page.get_by_test_id('roster-profile-preview')).to_be_visible();page.screenshot(path=shots/'03B.png');print('PASS 03B scoped profile preview');
        navigate('Phân tích & Lộ trình');expect(page.get_by_test_id('analytics-period-comparison')).to_be_visible();page.get_by_role('button',name='7 ngày',exact=True).first.click();page.screenshot(path=shots/'04B.png');print('PASS 04B period comparison')
        navigate('Đọc mở rộng');expect(page.get_by_test_id('reading-chapter-preview')).to_be_visible();page.screenshot(path=shots/'05B.png');print('PASS 05B chapter tracking')
        navigate('Từ vựng SRS');page.get_by_text('Chờ duyệt từ HS',exact=True).click();expect(page.get_by_text(re.compile('Hàng đợi Từ đề xuất từ Học sinh'))).to_be_visible();page.screenshot(path=shots/'06A.png');print('PASS 06A pending cards queue')
        navigate('IELTS Writing Studio');expect(page.get_by_text('Chưa có bài Writing nào trong bộ lọc hiện tại.',exact=True)).to_be_visible();page.screenshot(path=shots/'07B-empty.png');print('PASS 07B empty queue; graded records require fixture harness')
        navigate('Speaking & Shadowing');expect(page.get_by_text(re.compile('Chưa có bài Speaking|Chưa có bản thu')).first).to_be_visible();page.screenshot(path=shots/'08B-empty.png');print('PASS 08B empty queue; recording notes require fixture harness')
        navigate('Đọc nhanh (Speed Lab)');print('09B result data checked in the separate synthetic fixture harness');assert not errs,errs;teacher.close()
        student=context_for(b,root);page=student.new_page();page.set_default_timeout(12000);reqs=[];page.on('request',lambda r:reqs.append(r.url));page.goto(ORIGIN+'/student');page.get_by_label('Mã PIN học sinh',exact=True).fill('5678');page.get_by_role('button',name='Vào Cổng Học sinh',exact=True).click()
        page.get_by_role('tab',name=re.compile('^Từ vựng')).click();page.get_by_role('tab',name='Trò chơi Từ vựng',exact=True).click();picker=page.get_by_test_id('arcade-goal-picker');expect(picker).to_be_visible();reqs.clear();picker.get_by_role('button',name=re.compile('Tăng phản xạ theo nhịp')).click();expect(picker.get_by_test_id('arcade-confirm-play')).to_contain_text('Audition');assert not any(re.search(r'three-stage|audition-vrm|\.(?:vrm|vrma|fbx)(?:\?|$)',url) for url in reqs),reqs;picker.get_by_role('button',name=re.compile('Viết đúng chính tả')).click();page.screenshot(path=shots/'13B.png');print('PASS 13B choose goal without loading 3D')
        page.get_by_role('tab',name=re.compile('^Flashcard SRS')).click();page.get_by_role('button',name=re.compile('^Ôn (\d+ từ|tự do)$')).first.click();expect(page.get_by_test_id('context-vocab-review')).to_be_visible();page.screenshot(path=shots/'11B.png');print('PASS 11B context fallback')
        page.get_by_role('tab',name='Bản đồ Paraphrase',exact=True).click();expect(page.get_by_role('heading',name='Bản đồ Paraphrase')).to_be_visible();print('PASS 12B paraphrase library')
        page.get_by_role('tab',name=re.compile('^Writing$|^Writing,')).first.click();page.get_by_role('tab',name='Đọc nhanh',exact=True).click();expect(page.get_by_role('heading',name='Đọc nhanh',exact=True)).to_be_visible();page.screenshot(path=shots/'10A.png');print('PASS 10A reading journey');student.close();b.close()

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('build',type=Path);p.add_argument('configured',type=Path);p.add_argument('screenshots',type=Path);a=p.parse_args();run(a.build.resolve(),a.configured.resolve(),a.screenshots.resolve())
