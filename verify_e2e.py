"""Production-preview browser tests for both renderers.

Optional tooling only; no npm dependencies are needed. Tested with Python 3.12.3
and Playwright 1.66.1. From the repository root:

    python -m pip install playwright==1.66.1
    python -m playwright install --with-deps chromium
    npm run build
    npm run preview -- --host 127.0.0.1 --port 4173
    BASE_URL=http://127.0.0.1:4173/line-multiplication/ E2E_RENDERER=both python verify_e2e.py

Set CHROMIUM_PATH to use a system Chromium instead. The WebGPU lane requests a
SwiftShader Vulkan adapter. WebGPU checks fail (rather than silently passing)
when the configured browser cannot create a device.
"""
import base64
import os
import sys
from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get(
    "BASE_URL", "http://127.0.0.1:4173/line-multiplication/"
)
WEBGPU_ARGS = [
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan,UseSkiaRenderer",
    "--use-vulkan=swiftshader",
    "--use-angle=vulkan",
    "--disable-vulkan-surface",
    "--ignore-gpu-blocklist",
]
VIEWPORT = {"width": 1400, "height": 900}

# The reference metrics are intentionally compared with broad percentage
# tolerances rather than exact screenshots: software rasterizers and GPU drivers
# differ in blending and antialiasing.
GOLDENS = {
    # Canvas 2D reference signatures at 1000×900. The tolerances below allow
    # for GPU/Canvas antialiasing and device scaling while rejecting blank or
    # substantially reframed scenes.
    "12x3": {"lit": 21595, "extent": (0.846, 0.851), "zone_pixels": (25, 12)},
    "47x36": {"lit": 58998, "extent": (0.845, 0.851), "zone_pixels": (50, 50)},
    "105x24": {"lit": 38484, "extent": (0.853, 0.851), "zone_pixels": (25, 10)},
}

PIXEL_STATS = """
async b64 => {
  const image = new Image();
  image.src = 'data:image/png;base64,' + b64;
  await image.decode();
  const c = document.createElement('canvas');
  c.width = image.width; c.height = image.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  let lit = 0, x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
  const colors = [[51,217,217], [158,107,255], [255,153,51], [64,255,115]];
  const zones = [0, 0, 0, 0];
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r + g + b > 90) {
        lit++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      let nearest = -1, distance = Infinity;
      for (let z = 0; z < colors.length; z++) {
        const [cr, cg, cb] = colors[z];
        const d = Math.hypot(r - cr, g - cg, b - cb);
        if (d < distance) { nearest = z; distance = d; }
      }
      if (distance < 80 && Math.max(r, g, b) > 85 &&
          Math.max(r, g, b) - Math.min(r, g, b) > 30) zones[nearest]++;
    }
  }
  return { width: c.width, height: c.height, lit,
    bbox_w: x1 - x0 + 1, bbox_h: y1 - y0 + 1, zones };
}
"""

# Installed before app modules execute. Synthetic losses are raced against the
# real GPUDevice.lost promise: real SwiftShader losses are never hidden.
GPU_HOOKS = """
(() => {
  const state = window.__e2eGpu = { devices: 0, injected: [], uncaptured: [] };
  if (!window.GPUAdapter || !window.GPUDevice) return;
  const nativeLost = Object.getOwnPropertyDescriptor(GPUDevice.prototype, 'lost').get;
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (...args) {
    const device = await request.apply(this, args);
    state.devices++;
    let resolveInjected;
    const injected = new Promise(resolve => { resolveInjected = resolve; });
    const actualLost = nativeLost.call(device);
    try { Object.defineProperty(device, 'lost', { configurable: true, value: Promise.race([actualLost, injected]) }); }
    catch (e) { state.hookError = String(e); }
    device.addEventListener('uncapturederror', event => state.uncaptured.push(event.error.message));
    const reason = new URLSearchParams(location.search).get('e2e-loss');
    if (state.devices === 1 && reason) {
      state.injected.push(reason);
      resolveInjected({ reason, message: 'deterministic test loss' });
    }
    return device;
  };
})();
"""

failures = []


def check(condition, message):
    print(("PASS " if condition else "FAIL ") + message)
    if not condition:
        failures.append(message)


def open_page(browser, query="", canvas=False):
    page = browser.new_page(viewport=VIEWPORT)
    page.errors = []
    page.bad_responses = []
    page.on("pageerror", lambda error: page.errors.append(str(error)))
    page.on(
        "console",
        lambda message: page.errors.append(message.text)
        if message.type == "error"
        else None,
    )
    page.on(
        "response",
        lambda response: page.bad_responses.append(
            f"{response.status} {response.url}"
        )
        if response.status >= 400 and BASE_URL.split("/line-multiplication/")[0]
        in response.url
        else None,
    )
    if canvas:
        page.add_init_script(
            "Object.defineProperty(navigator, 'gpu', { configurable:true, value:undefined });"
        )
    else:
        page.add_init_script(GPU_HOOKS)
    page.goto(BASE_URL + query, wait_until="networkidle")
    page.locator("#renderer-tag").wait_for()
    return page


def hide_overlays(page):
    page.add_style_tag(
        content="#overlay,.hud,.lesson,.camera-home,.drag-hint,.celebrate,.quiz-card"
        "{visibility:hidden!important}"
    )


def screenshot_stats(page):
    png = page.locator("#canvas").screenshot()
    b64 = base64.b64encode(png).decode("ascii")
    return page.evaluate(PIXEL_STATS, b64)


def assert_golden(page, renderer, problem):
    hide_overlays(page)
    stats = screenshot_stats(page)
    signature = GOLDENS[problem]
    # ±65% pixel-area tolerance and ±18 percentage points in extent leave room
    # for real rasterizer differences, while the independent color floors keep
    # an unrendered dark background from passing.
    check(
        signature["lit"] * 0.35 <= stats["lit"] <= signature["lit"] * 1.65,
        f"{renderer} {problem}: tolerant pixel golden ({stats['lit']} vs {signature['lit']} reference)",
    )
    check(
        abs(stats["bbox_w"] / stats["width"] - signature["extent"][0]) <= 0.18
        and abs(stats["bbox_h"] / stats["height"] - signature["extent"][1]) <= 0.18,
        f"{renderer} {problem}: extent golden {stats['bbox_w']}×{stats['bbox_h']} "
        f"of {stats['width']}×{stats['height']}",
    )
    colors = signature["zone_pixels"]
    check(
        all(stats["zones"][z] >= minimum for z, minimum in enumerate(colors)),
        f"{renderer} {problem}: rendered cyan/purple zone colours {stats['zones']}",
    )
    expected_swatches = [[51, 217, 217], [158, 107, 255], [255, 153, 51], [64, 255, 115]]
    for zone, minimum in enumerate(colors):
        if not minimum:
            continue
        rgb = expected_swatches[zone]
        actual = page.locator("#legend .legend-item i").nth(zone).evaluate(
            "el => getComputedStyle(el).backgroundColor"
        )
        check(
            actual == f"rgb({rgb[0]}, {rgb[1]}, {rgb[2]})",
            f"{renderer} {problem}: zone {zone} legend colour {actual}",
        )
    check(
        stats["lit"] > 500,
        f"{renderer} {problem}: excludes static dark background from nonblank test",
    )
    return stats


def assert_clean_page(page, context):
    check(not page.errors, f"{context}: no page/console errors ({page.errors})")
    check(not page.bad_responses, f"{context}: no failed production requests ({page.bad_responses})")
    if page.evaluate("!!window.__e2eGpu"):
        check(
            page.evaluate("window.__e2eGpu.uncaptured.length") == 0,
            f"{context}: no uncaptured WebGPU errors",
        )


def final_sticks(page, answer):
    page.locator("#lesson-progress button").last.click()
    page.wait_for_function(
        f"document.querySelector('#equation .ans')?.textContent === '{answer:,}'",
        timeout=5000,
    )
    page.wait_for_timeout(1800)


def assert_preview_base(page):
    paths = page.evaluate(
        """() => ({
          script: [...document.scripts].map(s => s.src).filter(Boolean),
          links: [...document.querySelectorAll('link[rel=stylesheet]')].map(l => l.href)
        })"""
    )
    check(
        bool(paths["script"])
        and all("/line-multiplication/" in url for url in paths["script"]),
        "production page loads its module from the configured subpath",
    )
    check(
        all(
            "/line-multiplication/" in url or url.startswith("https://fonts.googleapis.com/")
            for url in paths["links"]
        ),
        "production stylesheets use the configured subpath",
    )
    check(not page.bad_responses, f"production assets respond successfully: {page.bad_responses}")


def verify_goldens(browser, renderer):
    print(f"== {renderer} 12×3, 47×36 and 105×24 visual goldens ==")
    fallback = renderer == "canvas"
    for problem, answer in (("12x3", 36), ("47x36", 1692), ("105x24", 2520)):
        a, b = problem.split("x")
        page = open_page(browser, f"?a={a}&b={b}", canvas=fallback)
        if fallback:
            page.wait_for_function(
                "document.querySelector('#renderer-tag').textContent === '2D mode'",
                timeout=5000,
            )
        else:
            page.wait_for_function(
                "document.querySelector('#renderer-tag').textContent === '2D mode' || "
                "document.querySelector('#renderer-tag').textContent.startsWith('WebGPU')",
                timeout=15000,
            )
            check(
                (page.locator("#renderer-tag").text_content() or "").startswith("WebGPU"),
                f"WebGPU {problem}: WebGPU stays active on the SwiftShader canvas",
            )
        assert_preview_base(page)
        final_sticks(page, answer)
        if not fallback:
            check(
                (page.locator("#renderer-tag").text_content() or "").startswith("WebGPU"),
                f"WebGPU {problem}: WebGPU stays active through the final lesson frame",
            )
        assert_golden(page, renderer, problem)
        check(page.locator(".digit-label").count() > 0, f"{renderer} {problem}: digit labels are projected")
        assert_clean_page(page, f"{renderer} {problem}")
        page.close()


def verify_lesson_quiz(browser, fallback):
    renderer = "Canvas" if fallback else "WebGPU"
    page = open_page(browser, "?a=12&b=3", canvas=fallback)
    page.wait_for_function(
        "document.querySelector('#renderer-tag').textContent === '2D mode'"
        if fallback
        else "document.querySelector('#renderer-tag').textContent.startsWith('WebGPU') || "
             "document.querySelector('#renderer-tag').textContent === '2D mode'",
        timeout=15000,
    )
    assert_preview_base(page)
    page.locator("#num-a").fill("13")
    page.wait_for_function("new URLSearchParams(location.search).get('a') === '13'", timeout=5000)
    page.locator("#num-a").fill("12")
    page.wait_for_function("new URLSearchParams(location.search).get('a') === '12'", timeout=5000)
    check(True, f"{renderer}: changing operands updates the shareable problem URL")
    page.locator("#lesson-progress button").nth(2).click()
    check(page.locator("#lesson-title").inner_text() != "", f"{renderer}: lesson navigation selects a step")
    check(page.locator(".digit-label").count() > 0, f"{renderer}: lesson has projected digit labels")
    page.locator("#btn-next").click()
    check(page.locator("#lesson-progress button.cur").count() == 1, f"{renderer}: Next updates lesson progress")
    page.locator("#btn-quiz").click()
    page.wait_for_function("document.querySelector('#quiz-card').hidden === false")
    a = int(page.locator("#num-a").input_value())
    b = int(page.locator("#num-b").input_value())
    answer = a * b
    page.locator("#quiz-input").fill(str(answer + 1))
    page.locator("#quiz-form button[type=submit]").click()
    check("Not quite" in page.locator("#quiz-feedback").inner_text(), f"{renderer}: quiz rejects a wrong answer")
    page.locator("#quiz-input").fill(str(answer))
    page.locator("#quiz-form button[type=submit]").click()
    check(
        "Correct!" in page.locator("#quiz-feedback").inner_text()
        and page.locator("#quiz-streak").inner_text() == "1",
        f"{renderer}: quiz accepts a correct answer",
    )
    page.locator("#btn-quiz").click()
    page.locator("#view-circle").click()
    page.locator("#circle-m-num").fill("3")
    page.locator("#circle-n-num").fill("200")
    page.wait_for_function(
        "location.search.includes('view=circle') && location.search.includes('m=3') && location.search.includes('n=200')",
        timeout=5000,
    )
    page.wait_for_function(
        "document.querySelector('#renderer-tag').textContent === '2D mode'"
        if fallback else
        "document.querySelector('#renderer-tag').textContent === '2D mode' || "
        "document.querySelector('#renderer-tag').textContent === 'WebGPU · circle'",
        timeout=5000,
    )
    tag = page.locator("#renderer-tag").text_content() or ""
    check(tag == ("2D mode" if fallback else "WebGPU · circle"),
          f"{renderer}: shareable circle URL selects the expected renderer (tag={tag})")
    page.locator("#view-sticks").click()
    page.wait_for_function(
        "document.body.dataset.view === 'sticks' && !new URLSearchParams(location.search).has('view')"
    )
    if not fallback and (page.locator("#renderer-tag").text_content() or "").startswith("WebGPU"):
        check(page.evaluate("window.__e2eGpu.devices") == 1, "WebGPU view switches keep one device")
    assert_clean_page(page, renderer)
    page.close()


def verify_device_losses(browser):
    print("== SwiftShader loss recovery, triggered on first device from sticks ==")
    for reason in ("unknown", "destroyed"):
        page = open_page(browser, f"?a=12&b=3&e2e-loss={reason}")
        page.wait_for_function(
            "window.__e2eGpu?.injected.includes('" + reason + "')",
            timeout=15000,
        )
        page.wait_for_function(
            "document.querySelector('#renderer-tag').textContent === '2D mode' || "
            "document.querySelector('#renderer-tag').textContent.startsWith('WebGPU')",
            timeout=15000,
        )
        # Show all crossing dots after recovery/fallback; the dark clear color
        # alone cannot satisfy the pixel threshold below.
        final_sticks(page, 36)
        hide_overlays(page)
        stats = screenshot_stats(page)
        check(
            stats["lit"] > 500 and all(value > 0 for value in stats["zones"][:2]),
            f"{reason} loss from sticks leaves nonblank, coloured output ({stats['lit']} lit; zones={stats['zones']})",
        )
        tag = page.locator("#renderer-tag").text_content() or ""
        check(
            tag == "2D mode" or page.evaluate("window.__e2eGpu.devices") > 1,
            f"{reason} loss recovers a device or falls back (tag={tag})",
        )
        assert_clean_page(page, f"{reason} loss")
        page.close()


def verify_deep_links(browser, fallback):
    print("== Production deep links ==")
    page = open_page(browser, "?view=circle&m=51.37&n=2000", canvas=fallback)
    page.wait_for_function(
        "document.querySelector('#renderer-tag').textContent === '2D mode'"
        if fallback
        else "window.__e2eGpu?.devices > 0",
        timeout=15000,
    )
    assert_preview_base(page)
    check(
        page.locator("#circle-m-num").input_value() == "51.37"
        and page.locator("#circle-n-num").input_value() == "2000",
        "circle query parameters initialize exact controls",
    )
    assert_clean_page(page, "circle deep link")
    page.close()
    page = open_page(browser, "#47x36", canvas=fallback)
    page.wait_for_function(
        "document.querySelector('#renderer-tag').textContent === '2D mode'"
        if fallback
        else "window.__e2eGpu?.devices > 0",
        timeout=15000,
    )
    check(
        page.locator("#num-a").input_value() == "47"
        and page.locator("#num-b").input_value() == "36",
        "legacy multiplication hash initializes its problem",
    )
    assert_clean_page(page, "legacy deep link")
    page.close()


PI_100 = "3141592653589793238462643383279502884197169399375105820974944592307816406286208998628034825342117067"
E_100 = "2718281828459045235360287471352662497757247093699959574966967627724076630353547594571382178525166427"


def last_step(page):
    page.locator("#lesson-progress button").last.click()
    page.wait_for_function(
        "document.querySelector('#equation .ans')?.classList.contains('shown')", timeout=10000
    )


def verify_modes(browser, fallback):
    print("== Number modes: base, polynomial, big ==")
    ready = (
        "document.querySelector('#renderer-tag').textContent === '2D mode'"
        if fallback
        else "window.__e2eGpu?.devices > 0"
    )
    page = open_page(browser, "?mode=base&radix=2&a=1011&b=110", canvas=fallback)
    page.wait_for_function(ready, timeout=15000)
    last_step(page)
    check(page.locator("#mode-select").input_value() == "base"
          and page.locator("#radix-select").input_value() == "2", "base deep link selects base 2")
    check(page.locator("#equation .ans").text_content() == "1000010₂", "1011₂ × 110₂ = 1000010₂")
    assert_clean_page(page, "base mode")
    page.close()

    page = open_page(browser, "?mode=poly&a=2,3,1&b=1,4", canvas=fallback)
    page.wait_for_function(ready, timeout=15000)
    last_step(page)
    check(page.locator("#equation .ans").text_content() == "2x³ + 11x² + 13x + 4",
          "(2x² + 3x + 1)(x + 4) has coefficients 2, 11, 13, 4 with no carrying")
    check(page.locator("#view-lattice").get_attribute("aria-disabled") == "true",
          "polynomials disable the lattice tab")
    assert_clean_page(page, "polynomial mode")
    page.close()

    page = open_page(browser, f"?mode=big&a={PI_100}&b={E_100}", canvas=fallback)
    page.wait_for_function(ready, timeout=20000)
    last_step(page)
    caption = page.locator("#lesson-text").text_content().replace(",", "")
    check(str(int(PI_100) * int(E_100)) in caption, "π₁₀₀ × e₁₀₀ matches Python's integer product")
    check("✓" in page.locator("#equation .answer-check").text_content(), "big answer passes the BigInt check")
    note = page.locator("#draw-note")
    if fallback:
        check(note.is_visible() and "WebGPU" in note.text_content(),
              "Canvas 2D says it draws patches and points to WebGPU")
    else:
        check(not note.is_visible(), "WebGPU draws all 100-digit dots without a note")
    assert_clean_page(page, "big mode")
    page.close()


def main():
    if not BASE_URL.endswith("/"):
        print("BASE_URL must end in /line-multiplication/ (including trailing slash)", file=sys.stderr)
        return 2
    lane = os.environ.get("E2E_RENDERER", "both").lower()
    if lane not in ("both", "webgpu", "canvas"):
        print("E2E_RENDERER must be webgpu, canvas, or both", file=sys.stderr)
        return 2
    with sync_playwright() as playwright:
        launch = {"headless": True, "args": WEBGPU_ARGS}
        if os.environ.get("CHROMIUM_PATH"):
            launch["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = playwright.chromium.launch(**launch)
        try:
            for renderer in (("webgpu", "canvas") if lane == "both" else (lane,)):
                fallback = renderer == "canvas"
                try:
                    verify_goldens(browser, renderer)
                    verify_lesson_quiz(browser, fallback)
                    if not fallback:
                        verify_device_losses(browser)
                    verify_deep_links(browser, fallback)
                    verify_modes(browser, fallback)
                except Exception as error:
                    failures.append(f"{renderer} lane exception: {error}")
                    print(f"FAIL {renderer} lane: {error}", file=sys.stderr)
        finally:
            browser.close()
    if failures:
        print(f"\n{len(failures)} check(s) failed")
        return 1
    print("\nAll browser E2E checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
