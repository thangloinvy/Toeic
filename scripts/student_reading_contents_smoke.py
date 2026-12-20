"""Regression: the student book contents follows chapter clicks after a feedback deep link."""
import os
from playwright.sync_api import expect, sync_playwright

ORIGIN = os.environ.get('READING_TOC_ORIGIN', 'http://127.0.0.1:4738').rstrip('/')

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 960}, service_workers='block', locale='vi-VN')
    page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(ORIGIN + '/') else route.abort())
    page.goto(ORIGIN + '/student')
    pin = page.evaluate("""async () => {
      const demo = await import('/src/services/demoStore.ts');
      const student = demo.demoCreateQuickTestStudent();
      if (!student.is_test_student) throw Error('Only test students');
      const book = demo.demoSeedEllisIslandBook();
      const snap = demo.loadDemoSnapshot();
      const sections = snap.readingSections.filter(s => s.book_id === book.id).sort((a,b) => a.sort_order-b.sort_order);
      Object.assign(sections[1], {title:'Chapter 1 – The Red Sketchbook', is_unlocked:true, content_markdown:'Rosalia finds a red sketchbook.'});
      Object.assign(sections[2], {title:'Chapter 2 – The Harbor', is_unlocked:true, content_markdown:'The family watches a ship arrive.'});
      Object.assign(sections[3], {title:'Chapter 3 – Locked Destination', is_unlocked:false});
      demo.saveDemoSnapshot(snap);
      const now = new Date().toISOString();
      localStorage.setItem('toeic_cbt_feedback_notifications_demo_v1', JSON.stringify([{
        id:'toc-feedback', student_id:student.id, module_type:'reading', source_id:'demo-toc-submission',
        container_id:book.id, section_key:sections[1].id, title:'TOC feedback example',
        summary_preview:'Feedback for the first chapter.', requires_redo:false,
        sent_at:now, seen_at:null, created_at:now, updated_at:now
      }]));
      return student.pin_code;
    }""")
    page.get_by_label('Mã PIN học sinh', exact=True).fill(pin)
    page.get_by_role('button', name='Vào Cổng Học sinh', exact=True).click()
    page.get_by_role('button', name='Xem nhận xét', exact=True).click()

    menu = page.locator('.edition-book-menu')
    summary = menu.locator('summary')
    strip = menu.get_by_test_id('reading-horizontal-progress-strip')
    chapter1 = strip.get_by_role('button', name='Chapter 1 – The Red Sketchbook', exact=False)
    chapter2 = strip.get_by_role('button', name='Chapter 2 – The Harbor', exact=False)

    expect(page.get_by_role('heading', name='The Red Sketchbook', exact=True)).to_be_visible()
    summary.click()
    expect(strip.get_by_role('button', name='Chapter 3 – Locked Destination', exact=False)).to_be_disabled()
    # A null focus destination on pointer down models WebKit's non-focusable mouse click.
    chapter2.evaluate("""button => button.addEventListener('pointerdown', () => {
      document.activeElement?.blur();
    }, {once:true})""")
    chapter2.click()
    expect(page.get_by_role('heading', name='The Harbor', exact=True)).to_be_focused()
    expect(menu).not_to_have_attribute('open', '')
    summary.click()
    expect(chapter2).to_have_attribute('aria-current', 'step')
    page.keyboard.press('Escape')
    expect(summary).to_be_focused()

    page.set_viewport_size({'width': 390, 'height': 844})
    page.locator('.edition-mobile-switch button').last.click()
    summary.click()
    chapter1.click()
    expect(page.get_by_role('heading', name='The Red Sketchbook', exact=True)).to_be_focused()
    expect(page.locator('.edition-mobile-switch button').first).to_have_attribute('aria-pressed', 'true')
    expect(page.get_by_test_id('reading-exercise-bar')).to_be_in_viewport(ratio=.9)
    summary.click()
    chapter2.click()
    expect(page.get_by_role('heading', name='The Harbor', exact=True)).to_be_focused()
    print('PASS: feedback entry, desktop/mobile chapter jumps, active highlight, locked chapter, keyboard and reading pane')
    browser.close()
