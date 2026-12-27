"""Verify per-student reminders using only local synthetic records and a mock clipboard."""
from pathlib import Path
import re
import sys
from playwright.sync_api import expect, sync_playwright

origin = 'http://127.0.0.1:4726'
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    page = browser.new_page(viewport={'width': 1366, 'height': 768}, service_workers='block', reduced_motion='reduce')
    page.set_default_timeout(18000)
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else r.abort())
    page.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value: {
      writeText: async text => { window.copied = text }
    }})""")
    page.goto(origin)
    page.get_by_role('button', name='Vào ngay Cổng Giáo viên (Demo)').click()
    page.get_by_test_id('teacher-inbox-scope').wait_for()
    page.evaluate("""async () => {
      const store = await import('/src/services/demoStore.ts');
      const s = store.loadDemoSnapshot();
      const roster = s.classMembers.filter(m => m.class_id === 'cls-toeic-600');
      const [a,b] = roster.map(m => m.student_id);
      const now = new Date().toISOString();
      const {VIDEO_WORKSHEET_DEMO_STORAGE_KEY} = await import('/src/services/modules/videoWorksheetService.ts');
      localStorage.setItem(VIDEO_WORKSHEET_DEMO_STORAGE_KEY, JSON.stringify({
        worksheets: [{id:'vid',title:'Video fixture',class_id:'cls-toeic-600',status:'published',created_at:now}],
        submissions:[{assignment_id:'vid',student_id:a,submitted_at:now}]
      }));
      s.readingBooks.push({id:'ws',title:'Demo fixture',status:'published',content_kind:'worksheet',
        assigned_student_ids:[a,b],created_at:now});
      s.readingSections.push(...['Done','Todo','Locked'].map((title,i)=>({
        book_id:'ws',id:'part'+i,title,is_unlocked:i!==2,sort_order:i,category:'chapter_check'
      })));
      s.readingSubmissions.push({id:'sub',section_id:'part0',book_id:'ws',student_id:a,status:'reviewed',
        updated_at:now,answers:{},submitted_at:now,grading_status:'teacher_graded'});
      s.contentDistributions=[{source_id:'ws',source_kind:'worksheet',id:'dist',status:'published',
        target_class_ids:['cls-toeic-600'],assigned_student_ids:[b],excluded_student_ids:[b],
        due_at:'2020-01-01T10:00:00Z'}];
      store.saveDemoSnapshot(s);
      window.sessionStorage.setItem('testRoster',JSON.stringify([a,b]));
    }""")
    a,b = page.evaluate("JSON.parse(sessionStorage.getItem('testRoster'))")
    page.reload()
    page.get_by_role('button',name=re.compile('Lớp: Tất cả')).first.click()
    page.get_by_role('menuitem',name=re.compile('Toeic 600')).click()
    page.get_by_role('tab',name='Ma trận Tiến độ Lớp').click()
    students = page.get_by_label('Theo dõi bài chưa hoàn thành theo học sinh')
    students.select_option(a)
    panel = page.get_by_role('region',name='Bài chưa hoàn thành của học sinh')
    expect(panel).to_contain_text('Demo fixture · Todo')
    expect(panel).not_to_contain_text('Demo fixture · Done')
    expect(panel).not_to_contain_text('Locked')
    expect(panel).not_to_contain_text('Video fixture')
    expect(panel).to_contain_text('Quá hạn')
    panel.get_by_role('button', name='Sao chép lời nhắc riêng').click()
    copied = page.evaluate('window.copied')
    assert 'Demo fixture · Todo' in copied and 'Demo fixture · Done' not in copied and 'Video fixture' not in copied
    if len(sys.argv)>1:
        page.screenshot(path=str(Path(sys.argv[1])/'student-tasks.png'))
    page.set_viewport_size({'width':390,'height':844})
    expect(panel).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    students.select_option(b)
    expect(panel).not_to_contain_text('Demo fixture')
    expect(panel).to_contain_text('Video fixture')
    panel.get_by_role('button', name='Sao chép lời nhắc riêng').click()
    assert 'Demo fixture' not in page.evaluate('window.copied')
    page.get_by_label('Lớp trong sổ tiến độ').select_option('cls-phuc-ngoc')
    expect(students).to_have_value('')
    expect(panel).to_have_count(0)
    expect(page.get_by_label('Lớp trong sổ tiến độ')).to_have_value('cls-phuc-ngoc')
    expect(page.locator('main').last).not_to_contain_text('Demo fixture')
    print('PASS two students, wave exclusions, locked sections, video, individual copy, mobile, class switch')
    browser.close()
