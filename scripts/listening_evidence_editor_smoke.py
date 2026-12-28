"""Teacher-only listening editor; synthetic demo worksheet and silent audio fixture."""
import io
import json
import os
import wave
from playwright.sync_api import expect, sync_playwright

ORIGIN = 'http://127.0.0.1:' + os.getenv('WORKSHEET_PORT', '4726')
TITLE = 'Synthetic listening clip worksheet'
URL = ORIGIN + '/synthetic-listening.wav'
FIXTURE = dict(title=TITLE, level='B1', sections=[dict(title='Listening', activities=[
    dict(title='Evidence', instruction='Listen and decide.', activity_type='true_false',
         grading_mode='auto', answer_key={'q1': True, 'q2': False},
         payload=dict(audio_url=URL, items=[
            dict(id='q1', text='First statement', evidenceStartSec=1, evidenceEndSec=2),
            dict(id='q2', text='Second statement', evidenceStartSec=3, evidenceEndSec=4)]))
])])

def run():
    stream = io.BytesIO()
    with wave.open(stream, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(8000)
        wav.writeframes(bytes(8000*2*6))
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport=dict(width=1440,height=930),service_workers='block')
        def handle(route):
            if route.request.url == URL:
                data=stream.getvalue()
                bounds=route.request.headers.get('range')
                if bounds and bounds.startswith('bytes='):
                    first,last=bounds[6:].split('-',1)
                    a=int(first or 0); b=min(int(last) if last else len(data)-1,len(data)-1)
                    route.fulfill(status=206,content_type='audio/wav',body=data[a:b+1],
                        headers={'Accept-Ranges':'bytes','Content-Range':f'bytes {a}-{b}/{len(data)}'})
                else:
                    route.fulfill(status=200,content_type='audio/wav',body=data,headers={'Accept-Ranges':'bytes'})
            elif route.request.url.startswith(ORIGIN + '/'): route.continue_()
            else: route.abort()
        context.route('**/*', handle)
        page=context.new_page()
        page.set_default_timeout(20000)
        page.goto(ORIGIN+'/')
        page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
        page.get_by_text('Giao bài & Kho đề', exact=True).wait_for()
        page.evaluate("""async ({input,url}) => {
           const store=await import('/src/services/demoStore.ts');
           const {parseReadingBulkInput}=await import('/src/utils/readingBulkParser.ts');
           const result=store.demoImportReadingBookBulk(parseReadingBulkInput(input),null,
             {worksheet:{classId:'cls-toeic-600',studentIds:['stu-01']}});
           const snap=store.loadDemoSnapshot();
           const activity=snap.readingActivities.find(a=>a.section_id===result.firstSectionId);
           activity.payload={...activity.payload,audio_url:url,items:[
             {id:'q1',text:'First statement',evidenceStartSec:1,evidenceEndSec:2},
             {id:'q2',text:'Second statement',evidenceStartSec:3,evidenceEndSec:4}]};
           store.saveDemoSnapshot(snap);
        }""", dict(input=json.dumps(FIXTURE),url=URL))
        page.reload()
        page.get_by_text('Giao bài & Kho đề', exact=True).click()
        page.get_by_role('navigation',name='Loại bài tập').get_by_role('button',name='Phiếu bài tập',exact=True).click()
        expect(page.get_by_text(TITLE,exact=True)).to_be_visible()
        page.get_by_role('button',name=TITLE,exact=True).click()
        expect(page.get_by_role('heading',name=TITLE,level=1,exact=True)).to_be_visible()
        if page.get_by_text('Chỉnh sửa phiếu & đáp án',exact=True).count():
            page.get_by_text('Chỉnh sửa phiếu & đáp án',exact=True).last.click()
        expect(page.get_by_role('button',name='Làm thử như học sinh')).to_be_visible()
        expect(page.get_by_role('button',name='Xem lời giải')).to_be_visible()
        page.get_by_role('button',name='Làm thử như học sinh').click()
        full=page.get_by_test_id('worksheet-full-preview-modal')
        expect(full.get_by_role('button',name='Hiện đáp án')).to_have_attribute('aria-pressed','false')
        full.get_by_role('button',name='Đóng xem trước').click()
        page.get_by_role('button',name='Xem lời giải').click()
        expect(page.get_by_role('dialog').get_by_text('Xem lời giải — Listening')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_text('Audio riêng trong 1 bài tập',exact=True)).to_be_visible()
        page.get_by_role('button',name='Sửa nội dung bài tập').first.click()
        p1=page.get_by_role('button',name='Chọn đoạn audio bằng chứng câu 1')
        p1.click()
        editor=page.get_by_test_id('listening-evidence-editor')
        play=editor.get_by_role('button',name='Nghe thử đoạn')
        expect(play).to_be_enabled(timeout=20000)
        play.click()
        audio=editor.locator('audio')
        try:
            page.wait_for_function("document.querySelector('[data-testid=listening-evidence-editor] audio').currentTime >= 1.05",timeout=8000)
        except Exception:
            print('player state:',audio.evaluate('(a)=>({time:a.currentTime,paused:a.paused,seeking:a.seeking,ready:a.readyState,error:a.error?.message,seekable:[...Array(a.seekable.length)].map((_,i)=>[a.seekable.start(i),a.seekable.end(i)])})'),editor.inner_text(),flush=True)
            raise
        page.wait_for_function("document.querySelector('[data-testid=listening-evidence-editor] audio').paused")
        assert abs(audio.evaluate('(a)=>a.currentTime')-2)<0.15
        page.get_by_role('button',name='Chọn đoạn audio bằng chứng câu 2').click()
        expect(editor).to_have_count(1)
        expect(editor.get_by_text('Đoạn bằng chứng · Câu 2')).to_be_visible()
        expect(editor.get_by_role('button',name='Nghe thử đoạn')).to_be_enabled(timeout=20000)
        editor.get_by_role('button',name='Nghe thử đoạn').click()
        page.wait_for_function("document.querySelector('[data-testid=listening-evidence-editor] audio').currentTime >= 3.05")
        page.wait_for_function("document.querySelector('[data-testid=listening-evidence-editor] audio').paused")
        assert abs(editor.locator('audio').evaluate('(a)=>a.currentTime')-4)<0.15
        editor.get_by_role('button',name='Lấy mốc bắt đầu').click()
        expect(page.get_by_placeholder('Bắt đầu (s)').nth(1)).to_have_value('4')
        expect(editor.get_by_role('button',name='Nghe thử đoạn')).to_be_disabled()
        page.get_by_placeholder('Bắt đầu (s)').nth(1).fill('3')
        page.get_by_placeholder('Kết thúc (s)').nth(1).fill('7')
        expect(editor.get_by_role('button',name='Nghe thử đoạn')).to_be_disabled()
        page.get_by_placeholder('Kết thúc (s)').nth(1).fill('4')
        expect(editor.get_by_role('button',name='Nghe thử đoạn')).to_be_enabled()
        page.set_viewport_size(dict(width=390,height=844))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        print('PASS preview modes, exercise audio status, two evidence ranges, mobile width')
        browser.close()

if __name__=='__main__':
    run()
