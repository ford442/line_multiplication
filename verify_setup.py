from playwright.sync_api import expect, sync_playwright


def verify(page):
    page.add_init_script("Object.defineProperty(navigator, 'gpu', { value: undefined });")
    page.goto("http://localhost:5173")

    expect(page.locator(".sidebar")).to_be_visible()
    expect(page.locator("#num-a")).to_be_visible()
    expect(page.locator("#num-b")).to_be_visible()
    expect(page.locator("#renderer-tag")).to_have_text("2D mode")
    canvas = page.locator("#canvas")
    expect(canvas).to_be_visible()
    assert canvas.evaluate("el => !!el.getContext('2d')")


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            verify(browser.new_page())
        finally:
            browser.close()
