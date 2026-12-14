"""Browser checks for the times-table circle view.

Needs a running dev server (`npm run dev`) and Python Playwright with Chromium:

    pip install playwright && playwright install chromium
    python verify_circle.py

Set BASE_URL if the dev server is not at the default, and CHROMIUM_PATH to use an existing binary.

Three groups run against the real page:
  * WebGPU: one device across view switches, the 16-byte uniform (multiplier, pointCount, aspect), one draw call
    of pointCount * 2 vertices, uniform written only on change, resize tracked, device-loss recovery in both views.
  * Canvas 2D fallback: the same view renders and resizes without WebGPU.
  * Both: the circle stays round.
The WebGPU group is skipped (not failed) when this browser cannot create a WebGPU device. In a software-only
container, `--use-angle=swiftshader` can create a device but not a canvas swapchain, so the device dies on the
first present; the Vulkan/SwiftShader flags below work there.
"""
import base64
import os
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE_URL", "http://localhost:5173/line-multiplication/")
WEBGPU_ARGS = [
    "--enable-unsafe-webgpu", "--enable-features=Vulkan,UseSkiaRenderer", "--use-vulkan=swiftshader",
    "--use-angle=vulkan", "--disable-vulkan-surface", "--ignore-gpu-blocklist",
]
# Only these overlay-free pixels should be compared, so hide everything drawn on top of the canvas.
HIDE_OVERLAYS = "#overlay,.hud,.lesson,.camera-home,.drag-hint,.celebrate{visibility:hidden!important}"

# Test-only instrumentation, installed before the app runs. Records devices, the circle uniform (the only
# 16-byte ArrayBuffer written to a queue), draw sizes and submits; and measures lit pixels of a 2D canvas.
HOOKS = """
(() => {
  const H = window.__h = { devices: 0, lost: [], uniforms: [], writes: 0, submits: 0, lastDraw: 0, draws: 0 };
  if (window.GPUAdapter) {
    const rd = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) {
      const d = await rd.apply(this, a); H.devices++; d.lost.then(i => H.lost.push(i.reason)); return d;
    };
    const wb = GPUQueue.prototype.writeBuffer;
    GPUQueue.prototype.writeBuffer = function (buf, off, data, ...rest) {
      if (data instanceof ArrayBuffer && data.byteLength === 16) {
        const f = new Float32Array(data), u = new Uint32Array(data);
        H.writes++; H.uniforms.push({ m: f[0], n: u[1], aspect: f[2], phase: f[3] });
        if (H.uniforms.length > 2000) H.uniforms.shift();
      }
      return wb.call(this, buf, off, data, ...rest);
    };
    const dr = GPURenderPassEncoder.prototype.draw;
    GPURenderPassEncoder.prototype.draw = function (n, ...r) { H.lastDraw = n; H.draws++; return dr.call(this, n, ...r); };
    const sub = GPUQueue.prototype.submit;
    GPUQueue.prototype.submit = function (...a) { H.submits++; return sub.apply(this, a); };
  }
  window.__stats = async (b64) => {      // lit pixels and bounding box of a PNG
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let lit = 0, x0 = c.width, x1 = -1, y0 = c.height, y1 = -1, sum = 0;
    for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) {
      const i = (y * c.width + xx) * 4, v = d[i] + d[i + 1] + d[i + 2]; sum += v;
      if (v > 60) { lit++; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    return { lit, w: x1 - x0 + 1, h: y1 - y0 + 1, mean: sum / (c.width * c.height) / 3 };
  };
})();
"""

failures = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        failures.append(msg)
    return cond


def open_page(browser, query, fallback=False, size=(1400, 900)):
    page = browser.new_page(viewport={"width": size[0], "height": size[1]})
    page.logs = []
    page.on("pageerror", lambda e: page.logs.append("pageerror: " + str(e)))
    page.on("console", lambda m: page.logs.append(m.text) if m.type == "error" else None)
    if fallback:
        page.add_init_script("Object.defineProperty(navigator, 'gpu', { value: undefined });")
    page.add_init_script(HOOKS)
    page.goto(BASE + query)
    page.add_style_tag(content=HIDE_OVERLAYS)
    return page


def canvas_stats(page):
    png = base64.b64encode(page.locator("#canvas").screenshot()).decode()
    return page.evaluate("b64 => window.__stats(b64)", png)


def set_number(page, selector, value):
    page.fill(selector, str(value))


def wait_uniform(page, m=None, n=None):
    page.wait_for_function(
        "([m, n]) => { const u = window.__h.uniforms.at(-1); return u && (m === null || Math.abs(u.m - m) < 1e-3) && (n === null || u.n === n); }",
        arg=[m, n], timeout=15000)
    page.wait_for_timeout(300)


def has_webgpu(browser):
    page = browser.new_page()
    page.route("**/blank", lambda r: r.fulfill(content_type="text/html", body="<!doctype html>"))
    page.goto(BASE.rsplit("/", 2)[0] + "/blank")
    try:
        return page.evaluate("async () => { const a = await navigator.gpu?.requestAdapter(); return !!a && !!(await a.requestDevice()); }")
    except Exception:
        return False
    finally:
        page.close()


def verify_webgpu(browser):
    print("== WebGPU ==")
    page = open_page(browser, "?view=circle&m=2&n=200")
    page.wait_for_function("window.__h.submits > 5")
    check(page.text_content("#renderer-tag") == "WebGPU · circle", "renderer tag reads WebGPU · circle")

    # Switching views never recreates the device.
    states = []
    for _ in range(4):
        page.click("#view-sticks"); page.wait_for_timeout(200)
        states.append(page.evaluate("[document.body.dataset.view, window.__h.devices]"))
        page.click("#view-circle"); page.wait_for_timeout(200)
        states.append(page.evaluate("[document.body.dataset.view, window.__h.devices]"))
    check(all(s[1] == 1 for s in states), "device count stays 1 across 8 view switches")
    check([s[0] for s in states] == ["sticks", "circle"] * 4, "each switch lands in the requested view")
    check(page.evaluate("window.__h.lost.length") == 0, "no device lost while switching")

    # The uniform: multiplier, pointCount (u32), aspect and phase, and only written when something changed.
    u = page.evaluate("window.__h.uniforms.at(-1)")
    c = page.evaluate("(() => { const c = document.querySelector('#canvas'); return [c.width, c.height]; })()")
    check(u["m"] == 2 and u["n"] == 200, f"uniform carries multiplier 2 and pointCount 200: {u}")
    check(abs(u["aspect"] - c[0] / c[1]) < 1e-5, f"uniform aspect {u['aspect']:.5f} equals canvas {c[0]}x{c[1]}")
    before = page.evaluate("[window.__h.writes, window.__h.submits]")
    page.wait_for_timeout(1000)
    after = page.evaluate("[window.__h.writes, window.__h.submits]")
    check(after[1] - before[1] > 5 and after[0] == before[0], f"idle: {after[1] - before[1]} frames, {after[0] - before[0]} uniform writes")

    # Scrubbing the multiplier reaches the shader, fractions included.
    page.evaluate("(() => { const r = document.querySelector('#circle-m'); r.value = '51'; r.dispatchEvent(new Event('input', { bubbles: true })); })()")
    wait_uniform(page, m=51)
    set_number(page, "#circle-m-num", "51.37")
    wait_uniform(page, m=51.37)
    check(True, "multiplier 51 and 51.37 reach the uniform")

    # 10,000 points is one draw of pointCount * 2 vertices per frame.
    set_number(page, "#circle-n-num", 10000)
    wait_uniform(page, n=10000)
    d0, s0 = page.evaluate("[window.__h.draws, window.__h.submits]")
    page.wait_for_timeout(1000)
    d1, s1 = page.evaluate("[window.__h.draws, window.__h.submits]")
    check(page.evaluate("window.__h.lastDraw") == 20000, "10,000 points draws 20,000 vertices")
    check(s1 > s0 and d1 - d0 == s1 - s0, f"one draw call per frame ({d1 - d0} draws, {s1 - s0} frames)")
    check(canvas_stats(page)["lit"] > 100000, "10,000 points are rasterised")

    # Resize updates the aspect uniform and keeps the circle round.
    set_number(page, "#circle-n-num", 200); set_number(page, "#circle-m-num", 2); wait_uniform(page, m=2, n=200)
    for w, h in [(900, 900), (700, 1000), (1300, 500), (1400, 900)]:
        page.set_viewport_size({"width": w, "height": h}); page.wait_for_timeout(400)
        c = page.evaluate("(() => { const c = document.querySelector('#canvas'); return [c.width, c.height]; })()")
        u = page.evaluate("window.__h.uniforms.at(-1)")
        s = canvas_stats(page)
        diameter = round(0.92 * min(c))
        check(abs(u["aspect"] - c[0] / c[1]) < 1e-5, f"viewport {w}x{h}: aspect uniform {u['aspect']:.4f} tracks canvas {c[0]}x{c[1]}")
        check(abs(s["w"] - s["h"]) <= 2 and abs(s["w"] - diameter) <= 3, f"viewport {w}x{h}: circle {s['w']}x{s['h']} is round and fits (~{diameter})")
    check(not page.logs, f"no console errors {page.logs}")
    page.close()


def crash_gpu(browser, page):
    cdp = browser.new_browser_cdp_session()
    cdp.send("Browser.crashGpuProcess")
    page.wait_for_function("window.__h.lost.length > 0", timeout=15000)
    page.wait_for_function("window.__h.devices > 1", timeout=20000)
    page.wait_for_timeout(1500)


def verify_recovery(browser):
    print("== WebGPU device loss ==")
    # Reference picture from a browser whose device was never lost.
    ref = open_page(browser, "?view=circle&m=3&n=200")
    ref.wait_for_function("window.__h.submits > 5"); ref.wait_for_timeout(500)
    expected = canvas_stats(ref)
    ref.close()

    def same(a):
        return a["lit"] == expected["lit"] and abs(a["mean"] - expected["mean"]) < 1e-9

    # Lost while in the circle view. Move the multiplier afterwards so a stale frame cannot pass.
    page = open_page(browser, "?view=circle&m=2&n=200")
    page.wait_for_function("window.__h.submits > 5")
    before = canvas_stats(page)
    crash_gpu(browser, page)
    check(page.evaluate("window.__h.devices") == 2, "circle view: a new device was created after the loss")
    set_number(page, "#circle-m-num", 3); wait_uniform(page, m=3); page.wait_for_timeout(400)
    after = canvas_stats(page)
    check(after["lit"] != before["lit"], "circle view: the recovered device draws the new multiplier (not a stale frame)")
    check(same(after), "circle view: recovered picture equals a never-lost render")
    page.click("#view-sticks"); page.wait_for_timeout(1200)
    check(canvas_stats(page)["lit"] > 20000, "circle view: stick diagram also draws on the recovered device")
    page.click("#view-circle"); page.wait_for_timeout(500)
    check(same(canvas_stats(page)) and page.evaluate("window.__h.devices") == 2, "circle view: switching afterwards creates no more devices")
    page.close()

    # Lost while in the stick view, then open the circle.
    page = open_page(browser, "?a=12&b=3")
    page.wait_for_function("window.__h.submits > 5"); page.wait_for_timeout(1500)
    crash_gpu(browser, page)
    check(page.evaluate("window.__h.devices") == 2, "stick view: a new device was created after the loss")
    check(canvas_stats(page)["lit"] > 1000, "stick view: still drawing after recovery")
    page.click("#view-circle"); page.wait_for_timeout(500)
    set_number(page, "#circle-m-num", 3); wait_uniform(page, m=3); page.wait_for_timeout(400)
    check(same(canvas_stats(page)), "stick view: circle opened after recovery equals a never-lost render")
    page.close()


def verify_fallback(browser):
    print("== Canvas 2D fallback ==")
    page = open_page(browser, "?view=circle&m=2&n=200", fallback=True)
    page.wait_for_timeout(800)
    check(page.text_content("#renderer-tag") == "2D mode", "renderer tag reads 2D mode")
    check(page.evaluate("!!document.querySelector('#canvas').getContext('2d')"), "canvas has a 2D context")
    s = canvas_stats(page)
    check(s["lit"] > 5000, f"the circle is drawn (lit pixels {s['lit']})")
    diameter = round(0.92 * min(page.evaluate("[document.querySelector('#canvas').clientWidth, document.querySelector('#canvas').clientHeight]")))
    check(abs(s["w"] - s["h"]) <= 3 and abs(s["w"] - diameter) <= 4, f"circle {s['w']}x{s['h']} is round and fits (~{diameter})")
    page.click("#view-sticks"); page.wait_for_timeout(300)
    check(page.text_content("#renderer-tag") == "2D mode" and page.evaluate("document.body.dataset.view") == "sticks", "switching to sticks keeps 2D mode")
    page.click("#view-circle"); page.wait_for_timeout(300)
    set_number(page, "#circle-n-num", 10000); page.wait_for_timeout(600)
    check(canvas_stats(page)["lit"] > 50000, "10,000 points draw in the 2D fallback too")
    page.set_viewport_size({"width": 700, "height": 1000}); page.wait_for_timeout(500)
    s = canvas_stats(page)
    check(abs(s["w"] - s["h"]) <= 3, f"after resize the circle is still round ({s['w']}x{s['h']})")
    check(not page.logs, f"no console errors {page.logs}")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        launch = {"headless": True, "args": WEBGPU_ARGS}
        if os.environ.get("CHROMIUM_PATH"):
            launch["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**launch)
        try:
            if has_webgpu(browser):
                verify_webgpu(browser)
                verify_recovery(browser)
            else:
                print("SKIP WebGPU checks: this browser cannot create a WebGPU device")
            verify_fallback(browser)
        finally:
            browser.close()
    if failures:
        print(f"\n{len(failures)} check(s) failed")
        sys.exit(1)
    print("\nAll checks passed")
