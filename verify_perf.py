"""Profiling harness: geometry build, model upload and frame cost against digit count.

Optional tooling, like verify_e2e.py (same Playwright 1.66.1 and SwiftShader flags). From the repository root:

    npm run build
    npm run preview -- --host 127.0.0.1 --port 4173
    BASE_URL=http://127.0.0.1:4173/line-multiplication/ python verify_perf.py

Each case loads `?perf` with a problem, jumps to the last lesson step (every dot shown), checks the
answer against Python's integer product, then orbits the camera for a few seconds. The page records,
in `window.__perf.samples` (src/app/perf.ts):

    geometry     buildGeometry (the CPU kernel)          one sample per load
    stick-model  stickModel                               one sample per load
    upload       packing the dot (or patch) buffer        one sample per load
    frame        CPU time of one frame (encode + submit)  one per frame
    gpu-pass     GPU time of the stick pass               only with `timestamp-query`; reported from
                                                          single frames drawn 1.5 s apart, before orbiting

The harness adds `interval`: time between animation frames while orbiting, i.e. delivered frame rate.
SwiftShader rasterizes on the CPU, so its frame times are an upper bound for any real GPU. Set
PERF_RENDERER=webgpu|canvas|both (default both), PERF_SECONDS (default 3) and PERF_JSON=path to save the
table as JSON. Results recorded in plan.md.
"""
import json
import os
import random
import statistics
import sys
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("BASE_URL", "http://127.0.0.1:4173/line-multiplication/")
WEBGPU_ARGS = [
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan,UseSkiaRenderer",
    "--use-vulkan=swiftshader",
    "--use-angle=vulkan",
    "--disable-vulkan-surface",
    "--ignore-gpu-blocklist",
]
VIEWPORT = {"width": 1400, "height": 900}
SECONDS = float(os.environ.get("PERF_SECONDS", "3"))


def random_digits(n, rng):
    return str(rng.randint(1, 9)) + "".join(str(rng.randint(0, 9)) for _ in range(n - 1))


def cases():
    if os.environ.get("PERF_ONLY"):  # e.g. PERF_ONLY=157: just n nines²
        n = int(os.environ["PERF_ONLY"])
        yield f"{n} nines", "9" * n, "9" * n
        return
    rng = random.Random(42)
    yield "4 digits", "4729", "3618"
    for n in (25, 50, 100, 150, 200):
        yield f"{n} random", random_digits(n, rng), random_digits(n, rng)
    # 157 nines² = 1,996,569 dots: the most a problem can have and still draw every dot (DOT_BUDGET.webgpu).
    for n in (50, 100, 157, 200):
        yield f"{n} nines", "9" * n, "9" * n


def query(a, b):
    return f"?a={a}&b={b}&perf" if len(a) <= 4 and len(b) <= 4 else f"?mode=big&a={a}&b={b}&perf"


INTERVALS = """
seconds => new Promise(resolve => {
  const canvas = document.querySelector('#canvas');
  const r = canvas.getBoundingClientRect();
  const x0 = r.left + r.width / 2, y = r.top + r.height / 2;
  // The harness holds the real mouse button down (so pointer capture works); moves are dispatched once per frame.
  const pointer = x => canvas.dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1,
  }));
  window.__perf.samples.frame = [];
  window.__perf.samples['gpu-pass'] = [];
  const intervals = [];
  let last = 0, step = 0;
  const start = performance.now();
  const tick = now => {
    if (last) intervals.push(now - last);
    last = now;
    // A small, steady orbit: every frame asks for a redraw.
    pointer(x0 + 120 * Math.sin(++step / 15));
    if (now - start < seconds * 1000) requestAnimationFrame(tick);
    else setTimeout(() => resolve(intervals), 300);
  };
  requestAnimationFrame(tick);
})
"""


GPU_FRAMES = 4

NUDGE = """
step => {
  const canvas = document.querySelector('#canvas');
  const r = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointermove', {
    bubbles: true, clientX: r.left + r.width / 2 + 10 + step, clientY: r.top + r.height / 2,
    pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1,
  }));
}
"""


def median(xs):
    return statistics.median(xs) if xs else None


def p95(xs):
    return sorted(xs)[min(len(xs) - 1, int(len(xs) * 0.95))] if xs else None


def wait_until_still(page, timeout_s=60):
    """The loop draws only while something animates: wait until no frame has run for 600 ms."""
    count = lambda: page.evaluate("window.__perf.counts.frame || 0")
    last, still = -1, 0
    for _ in range(int(timeout_s / 0.3)):
        now = count()
        still = still + 1 if now == last else 0
        if still >= 2:
            return
        last = now
        page.wait_for_timeout(300)
    raise TimeoutError("the reveal never finished")


def run_case(browser, renderer, label, a, b):
    page = browser.new_page(viewport=VIEWPORT)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    if renderer == "canvas":
        page.add_init_script("Object.defineProperty(navigator, 'gpu', { configurable:true, value:undefined });")
    page.goto(BASE_URL + query(a, b), wait_until="networkidle")
    tag = "2D mode" if renderer == "canvas" else "WebGPU · 3D"
    page.wait_for_function(f"document.querySelector('#renderer-tag').textContent === '{tag}'", timeout=20000)
    page.locator("#lesson-progress button").last.click()
    page.wait_for_function("document.querySelector('#equation .ans')?.classList.contains('shown')", timeout=10000)
    wait_until_still(page)  # every dot revealed: the loop has stopped drawing
    expected = int(a) * int(b)
    caption = page.locator("#lesson-text").text_content().replace(",", "")
    check = page.locator("#equation .answer-check").text_content() or ""
    correct = str(expected) in caption and "✗" not in check
    note = page.locator("#draw-note")
    drawing = note.text_content() if note.is_visible() else "every dot"
    box = page.locator("#canvas").bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    # GPU time from single frames drawn well apart, before orbiting: a software GPU falls behind while
    # orbiting, and the timer skips frames whose readback is still pending.
    page.evaluate("window.__perf.samples['gpu-pass'] = []")
    for step in range(GPU_FRAMES):
        page.evaluate(NUDGE, step)
        page.wait_for_timeout(1500)
    gpu_single = page.evaluate("window.__perf.samples['gpu-pass']")
    intervals = page.evaluate(INTERVALS, SECONDS)
    samples = page.evaluate("window.__perf.samples")
    page.mouse.up()
    dots = sum(int(x) * int(y) for x in a for y in b)
    page.close()
    one = lambda name: (samples.get(name) or [None])[0]
    return {
        "renderer": renderer, "case": label, "dots": dots, "correct": correct, "errors": errors,
        "drawing": drawing,
        "geometry_ms": one("geometry"), "stick_model_ms": one("stick-model"), "upload_ms": one("upload"),
        "frame_ms": median(samples.get("frame", [])), "frame_p95_ms": p95(samples.get("frame", [])),
        "gpu_pass_ms": median(gpu_single) or median(samples.get("gpu-pass", [])),
        "interval_ms": median(intervals), "fps": 1000 / median(intervals) if intervals else None,
        "frames": len(intervals),
    }


def fmt(v, digits=1):
    return "–" if v is None else f"{v:,.{digits}f}"


def main():
    lane = os.environ.get("PERF_RENDERER", "both").lower()
    renderers = ("webgpu", "canvas") if lane == "both" else (lane,)
    rows, failures = [], []
    with sync_playwright() as playwright:
        launch = {"headless": True, "args": WEBGPU_ARGS}
        if os.environ.get("CHROMIUM_PATH"):
            launch["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = playwright.chromium.launch(**launch)
        try:
            for renderer in renderers:
                for label, a, b in cases():
                    row = run_case(browser, renderer, label, a, b)
                    rows.append(row)
                    if not row["correct"]:
                        failures.append(f"{renderer} {label}: answer does not match Python's product")
                    if row["errors"]:
                        failures.append(f"{renderer} {label}: page errors {row['errors']}")
                    print(
                        f"{renderer:7} {label:11} {row['dots']:>10,} dots  geometry {fmt(row['geometry_ms'])} ms"
                        f"  model {fmt(row['stick_model_ms'])}  upload {fmt(row['upload_ms'])}"
                        f"  frame {fmt(row['frame_ms'], 2)} (p95 {fmt(row['frame_p95_ms'], 2)})"
                        f"  gpu {fmt(row['gpu_pass_ms'], 2)}  {fmt(row['fps'])} fps"
                        f"  {'ok' if row['correct'] else 'WRONG'}  [{row['drawing'][:40]}]",
                        flush=True,
                    )
        finally:
            browser.close()
    if os.environ.get("PERF_JSON"):
        with open(os.environ["PERF_JSON"], "w") as f:
            json.dump(rows, f, indent=2)
    if failures:
        print("\n" + "\n".join(failures))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
