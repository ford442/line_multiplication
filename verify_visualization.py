import time
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

def verify_visualization(executable_path=None, force_fallback=False):
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True, executable_path=executable_path,
            args=["--enable-unsafe-webgpu", "--use-angle=swiftshader"],
        )
        page = browser.new_page(viewport={"width": 1400, "height": 900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if "validation" in msg.text.lower() else None)
        if force_fallback:
            page.add_init_script("Object.defineProperty(navigator, 'gpu', { value: undefined });")
        page.add_init_script("""
            if (window.GPUQueue) {
                const write = GPUQueue.prototype.writeBuffer;
                GPUQueue.prototype.writeBuffer = function(buffer, offset, data, ...rest) {
                    if (data instanceof Float32Array && data.length === 32)
                        window.sceneUniforms = Array.from(data);
                    return write.call(this, buffer, offset, data, ...rest);
                };
            }
        """)

        page.goto("http://localhost:5173/?a=25&b=25")
        page.get_by_role("button", name="Pause", exact=True).wait_for()
        assert page.locator("#num-a").input_value() == "25"
        assert page.locator("#num-b").input_value() == "25"
        page.get_by_role("button", name="Pause", exact=True).click()
        assert page.locator(".zdigit").all_text_contents() == ["?", "?", "?"]
        counts = page.evaluate("""async () => {
            const { buildGeometry } = await import('/src/geometry.ts');
            const g = buildGeometry(25, 25);
            return { counts: g.zones.map(z => z.count), digits: g.carries.map(c => c.digit) };
        }""")
        assert counts == {"counts": [25, 20, 4], "digits": [5, 2, 6]}

        page.get_by_role("button", name="Next step", exact=True).click()
        page.wait_for_timeout(300)
        page.get_by_role("button", name="Play", exact=True).click()
        page.get_by_role("button", name="Pause", exact=True).click()
        page.wait_for_timeout(50)
        gpu = page.evaluate("!!window.sceneUniforms")
        before = page.evaluate("window.sceneUniforms.slice(16, 19)") if gpu else page.locator("#canvas").evaluate("el => el.toDataURL()")
        page.wait_for_timeout(400)
        after = page.evaluate("window.sceneUniforms.slice(16, 19)") if gpu else page.locator("#canvas").evaluate("el => el.toDataURL()")
        assert after == before
        page.get_by_role("button", name="Restart", exact=True).click()
        page.wait_for_function("document.querySelector('#equation .ans').textContent === '625'", timeout=60000)
        page.wait_for_function("document.querySelector('#btn-play').getAttribute('aria-label') === 'Play'")
        assert page.locator(".zcount.on").all_text_contents() == ["4", "20", "25"]
        assert page.locator(".zdigit.on").all_text_contents() == ["6", "2", "5"]
        assert "25 → 5" in page.locator(".zone-badge").first.inner_text()
        assert "carry 2" in page.locator(".zone-badge").first.inner_text().lower()
        page.locator("#lesson-progress button").nth(4).click()
        page.wait_for_function("document.querySelectorAll('.zone-badge.show.focus').length === 1")
        assert "22 → 2" in page.locator(".zone-badge.show.focus").inner_text()
        page.locator("#lesson-progress button").last.click()
        page.wait_for_function("document.querySelectorAll('.zone-badge.show').length === 1 && !document.querySelector('.zone-badge.focus')")

        canvas = page.locator("#canvas")
        label = page.locator(".digit-label").first
        home = label.bounding_box()
        box = canvas.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 120, y + 40, steps=10)
        page.wait_for_timeout(100)
        assert page.locator("#overlay").evaluate("el => el.classList.contains('orbiting')")
        assert "left" not in label.evaluate("el => getComputedStyle(el).transitionProperty")
        assert label.bounding_box() != home
        if page.evaluate("!!window.sceneUniforms"):
            error = page.evaluate("""async () => {
                const { buildGeometry } = await import('/src/geometry.ts');
                const { project } = await import('/src/math.ts');
                const l = buildGeometry(25, 25).labels[0];
                const canvas = document.querySelector('#canvas');
                const p = project([l.x, 0, l.y], new Float32Array(window.sceneUniforms), canvas.clientWidth, canvas.clientHeight);
                const el = document.querySelector('.digit-label');
                return Math.hypot(parseFloat(el.style.left) - p.x, parseFloat(el.style.top) - p.y);
            }""")
            assert error < 0.1
        page.mouse.up()
        assert not page.locator("#overlay").evaluate("el => el.classList.contains('orbiting')")
        page.mouse.wheel(0, 500)
        page.wait_for_timeout(100)
        assert label.bounding_box() != home
        page.get_by_role("button", name="Reset view", exact=True).click()
        page.wait_for_timeout(300)
        restored = label.bounding_box()
        assert abs(restored["x"] - home["x"]) < 0.1
        assert abs(restored["y"] - home["y"]) < 0.1

        page.reload()
        page.get_by_role("button", name="Pause", exact=True).wait_for()
        assert page.locator("#num-a").input_value() == "25"
        assert page.locator("#num-b").input_value() == "25"
        page.locator("#num-a").fill("12")
        page.locator("#num-b").fill("3")
        page.wait_for_function("location.search === '?a=12&b=3'")
        page.reload()
        page.get_by_role("button", name="Pause", exact=True).wait_for()
        assert page.locator("#num-a").input_value() == "12"
        assert page.locator("#num-b").input_value() == "3"
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)
        assert canvas.bounding_box()["width"] == 390
        assert page.locator(".sidebar").bounding_box()["y"] >= canvas.bounding_box()["height"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        page.screenshot(path=str(Path(tempfile.gettempdir()) / "line_multiplication_verification.png"), full_page=True)

        # Also take a specific screenshot of the sidebar SVG to verify animations worked
        svg_element = page.locator("#demo-svg")
        if svg_element.count() > 0:
            time.sleep(5)
            svg_element.screenshot(path=str(Path(tempfile.gettempdir()) / "line_multiplication_svg.png"))

        assert not errors, errors
        browser.close()

if __name__ == "__main__":
    verify_visualization()
