"""Exercise the student's in-progress exam, without submitting or changing answers."""
from playwright.sync_api import expect


def check_navigation(page, count, width, height):
    """Use the single-question Part 5 demo just after answering its first question."""
    nav = page.get_by_role("navigation", name="Điều hướng bài thi")
    next_button = nav.get_by_role("button", name="Câu tiếp theo", exact=True)
    submit = page.get_by_role("banner").get_by_role("button", name="Nộp bài", exact=True)
    dialog = page.get_by_role("dialog", name="Xác nhận nộp bài?", exact=True)
    review = dialog.get_by_role("button", name="Quay lại câu chưa làm", exact=True)
    first_options = page.locator('[data-testid^="question-options-grid-"]').first
    first_id = first_options.get_attribute("data-testid")

    if width < 640:
        expect(next_button).to_be_in_viewport(ratio=1)
        box = next_button.bounding_box()
        assert box["height"] >= 44 and box["y"] + box["height"] <= height
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert next_button.evaluate("""el => {
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }""")

    next_button.click()
    expect(first_options).not_to_have_attribute("data-testid", first_id)
    second_id = first_options.get_attribute("data-testid")
    next_button.click()
    expect(first_options).not_to_have_attribute("data-testid", second_id)
    submit.click()
    expect(dialog).to_contain_text(f"Còn {count - 1} câu chưa làm.")
    expect(review).to_be_focused()
    page.keyboard.press("Escape")
    expect(dialog).not_to_be_visible()
    expect(submit).to_be_focused()
    submit.click()
    review.click()
    expect(dialog).not_to_be_visible()
    expect(first_options).to_have_attribute("data-testid", second_id)
    expect(page.locator('[role="group"][tabindex="-1"]')).to_be_focused()
    nav.get_by_role("button", name="Câu trước", exact=True).click()
    expect(first_options).to_have_attribute("data-testid", first_id)
    expect(page.get_by_text(f"Đã làm 1/{count}", exact=False).first).to_be_visible()
    print(f"PASS  {width}x{height} navigation, skip, count, Escape, focus, return to first blank")
