# Japanese Multiplication Visualizer

An interactive lesson in stick multiplication: digit bundles cross to form dots,
which are grouped by place value and counted with carries. A second view, the
times-table circle, joins point `i` to point `i × m` (mod N) on a circle and
traces cardioids and their relatives. The sticks and the circle use WebGPU when
available and fall back to Canvas 2D. Two more pictures show the same product:
an **area (box) model** and a **lattice (gelosia) grid**, both drawn as SVG.

Enter numbers from 1 to 9999, choose a preset (try 12 × 3), or generate a
problem. Play or step through the drawing and column breakdown, or try quiz
mode. Drag to orbit, scroll to zoom, and use Reset view or double-click to
reframe. The arrow keys, Space, and R control the lesson. Problems can be
shared using `?a=25&b=25`; older `#47x36` links also work.

## Multiplication is a convolution

Each colour of dots counts the digit pairs whose places add up to that colour's
place: the crossing picture is a convolution, and carrying is a separate step.
The **Multiply** menu uses that to multiply more than whole numbers:

- **Whole numbers** from 1 to 9,999, the original lesson.
- **Another base** (2 to 16): digits above 9 are written as letters, and a place
  carries when it reaches the base (`?mode=base&radix=2&a=1011&b=110`).
- **Polynomials** with up to 6 terms and coefficients 0 to 15, typed as
  `2x^2 + 3x + 1` or `2,3,1`. Nothing carries: each colour's count is a
  coefficient of the product (`?mode=poly&a=2,3,1&b=1,4`).
- **Long numbers** of up to 200 digits, checked against JavaScript BigInt
  (`?mode=big&a=…&b=…`; try π × e to 100 digits). With WebGPU every dot is drawn
  up to 2 million dots; beyond that, and above 20,000 dots on Canvas 2D, each
  digit pair is drawn as one shaded patch, and a note under the picture says so.
  The lesson counts every place in one sweep, and the area model and lattice,
  which need a box per digit pair, are available up to 144 pairs.

Add `?perf` to any link to record build and frame timings in
`window.__perf` (and the GPU pass time where the browser offers
`timestamp-query`); `verify_perf.py` collects them. The measurements and the
decision to keep the geometry on the CPU are in `plan.md`.

## Four ways to see one product

The tabs at the top of the sidebar switch pictures: **Sticks**, **Area**,
**Lattice** and **Circle** (`?view=sticks|area|lattice|circle`; sticks is the
default and is left out of the URL). Switching never loses the problem or the
lesson step: the sticks, the boxes and the lattice all animate from the same
lesson timeline, and only the words change (47 × 36 is "count the dots" in the
sticks, "fill the boxes" in the area model, "add the diagonal" in the lattice).

Hover or keyboard-focus a **partial product** (for example 4 × 6 = 24 tens) in
any picture, in the "Made of" row of the table, or in the "Why does it work?"
formula, and the matching dot cluster, area box, lattice box and table column
light up together. On wide screens (1280 px and up) **Compare side by side
with** shows a second picture beside the first (`?view=area&compare=sticks`).

Accessibility: every box is focusable and labelled in words ("4 tens times 3
tens equals 12 hundreds, which is 1,200"); a real, screen-reader-only table
lists the partial products and the lattice diagonals; the **Colour-blind-safe
colours** checkbox in the sidebar switches the place-value colours to an
Okabe–Ito palette; and playback follows `prefers-reduced-motion` (steps show at
once, no confetti, no autoplay on load).

### Times-table circle

Switch to **Circle** at the top of the sidebar. Drag the
multiplier (fractions are allowed, so the curve morphs smoothly), set 2 to
10,000 points, pick a preset, or press Animate to sweep the multiplier up and
down. Share a setup with `?view=circle&m=51&n=2000`. Both views share one
canvas and one WebGPU device, so switching does not rebuild anything.

In the circle view WebGPU draws every point and colour in the vertex shader
from `vertex_index` and a single 16-byte uniform, as one `line-list` draw, so
10,000 points is one 20,000-vertex draw call with nothing uploaded per frame
but that uniform. Lines are one pixel wide by design. The Canvas 2D fallback
draws the same picture but only redraws when something changes, and at very
high point counts it is slower and dimmer than WebGPU (a 2D canvas rasterises
every chord, and 8-bit blending rounds very faint lines away).

## Getting started

Use Node.js `^20.19.0 || >=22.12.0` and npm, plus a modern browser. `.nvmrc`
selects Node.js 22.12.0 for nvm users. WebGPU support is optional.

```sh
npm ci
npm run dev
```

Other commands:

- `npm test` runs unit tests and reports coverage.
- `npm run lint` checks TypeScript and formatting.
- `npm run typecheck` checks application and Vite configuration TypeScript without emitting files.
- `npm run build` typechecks and bundles into `dist/`; it is not a linter.
- `npm run preview` serves the production build locally.

The production build uses `/line-multiplication/` as its base path, matching the
static host's deployment subdirectory. `deploy.py` is an optional SFTP upload
helper and requires Python and Paramiko. Set `DEPLOY_SSH_PASSWORD` in the
environment before running it; never commit the password. `DEPLOY_SSH_HOST`,
`DEPLOY_SSH_USERNAME`, and `DEPLOY_REMOTE_DIRECTORY` must also be set. Optional
environment variables are `DEPLOY_SSH_PORT` (`22`) and
`DEPLOY_LOCAL_DIRECTORY` (`dist`). The previously exposed server password must
be rotated on the server and the old password revoked.

Fredoka and Inter are self-hosted from the `@fontsource/fredoka` and
`@fontsource/inter` packages and are licensed under the SIL Open Font License.
The optional `verify_setup.py` and `verify_visualization.py`
scripts use Python Playwright and a running Vite development server.
Install Playwright and its Chromium browser separately (`pip install playwright`
and `playwright install chromium`), start `npm run dev`, then run
`python verify_setup.py` for an asserting Canvas fallback smoke test. The
visualization script writes screenshots to the system temporary directory;
screenshots alone do not verify rendering correctness.
For the CI browser checks, install `playwright==1.66.1` and its Chromium,
run `npm run build` and `npm run preview`, then run `python verify_e2e.py`.
Set `E2E_RENDERER` to `webgpu` or `canvas` to run a single renderer lane.
`python verify_perf.py`, against the same preview, prints geometry, upload,
frame and GPU times for 4 to 200 digit problems on both renderers and checks
each answer against Python's integers (`PERF_RENDERER`, `PERF_SECONDS`,
`PERF_JSON`).
`python verify_circle.py` checks the times-table circle against the real page:
one WebGPU device across view switches, the 16-byte uniform, one draw of
`pointCount * 2` vertices, `aspect` on resize, device-loss recovery in both views
(by crashing the GPU process) and the Canvas 2D fallback. It skips the WebGPU
group when the browser cannot create a device, and honours `BASE_URL` and
`CHROMIUM_PATH`. In a software-only container use its Vulkan/SwiftShader flags:
`--use-angle=swiftshader` can create a device but not a canvas swapchain, so the
device is lost on the first frame.

## Project structure

```text
.
├── .gitignore
├── AGENTS.md              # Contributor guidance and architecture
├── .nvmrc                 # Node.js version for nvm
├── LICENSE                # ISC license for project code
├── README.md
├── deploy.py              # Optional SFTP deployment helper
├── index.html             # Page and module entry point
├── package-lock.json
├── package.json           # npm scripts and dependencies
├── plan.md                # Current status and future work
├── src/
│   ├── app/
│   │   ├── stage.ts       # Canvas, backend choice and fallback, resize; routes views to WebGPU or Canvas 2D
│   │   ├── loop.ts        # One requestAnimationFrame scheduler, rendering on demand
│   │   ├── playback.ts    # Lesson step engine and scene easing (no DOM)
│   │   ├── lesson-panel.ts # Lesson caption, progress, breakdown, "why" and celebration DOM
│   │   ├── focus.ts       # focusCluster channel: the linked partial product (no DOM)
│   │   ├── linked.ts      # Applies the channel to [data-pid] / [data-z] elements
│   │   ├── hover.ts       # Pointer hover on the stick canvas
│   │   ├── motion.ts      # prefers-reduced-motion
│   │   ├── palette-setting.ts # Opt-in colour-blind-safe palette checkbox
│   │   ├── quiz.ts        # Quiz mode
│   │   ├── perf.ts        # Opt-in ?perf timings (window.__perf)
│   │   ├── drawing-note.ts # Note under the picture when dots are drawn as patches
│   │   ├── camera.ts      # Orbit and zoom input
│   │   ├── circle-mode.ts # Times-table circle state, sweep animation and panel
│   │   ├── view-switch.ts # View tabs and the side-by-side comparison
│   │   └── url-state.ts   # Shareable ?a=&b= / ?view= / ?compare= / circle URLs
│   ├── gpu/
│   │   ├── device.ts      # WebGPU device lifecycle: setup, health check, loss and recovery
│   │   ├── stick-view.ts  # Ground, line, dot and patch pipelines
│   │   ├── timer.ts       # timestamp-query GPU pass timer (profiling only)
│   │   └── circle-view.ts # Times-table circle pipeline
│   ├── views/
│   │   ├── view.ts        # View interface shared by both backends
│   │   ├── sticks.ts      # Stick scene, precomputed model and camera (no DOM, no GPU)
│   │   ├── area.ts, area-svg.ts       # Area-model layout (pure) and its SVG view
│   │   ├── lattice.ts, lattice-svg.ts # Lattice layout (pure) and its SVG view
│   │   ├── grid.ts        # Scene type and SVG helpers shared by the grid views
│   │   ├── stick-canvas.ts # Canvas 2D stick diagram
│   │   └── circle-canvas.ts # Canvas 2D times-table circle
│   ├── circle.ts          # Pure times-table maths mirrored by the circle shader
│   ├── controls.ts        # Number inputs, equation readout and circle panel
│   ├── convolution.ts     # Modes, limits, digits, convolution, carrying, parsing and formatting
│   ├── geometry.ts        # Pure digit bundles, closed-form dot clusters and carries
│   ├── labels.ts          # Digit and place-value overlay projection
│   ├── lesson.ts          # Lesson timeline: typed steps, targets, durations (no copy)
│   ├── lessons/           # Lesson content: schema.ts (typed catalog), en.ts (English), index.ts
│   ├── partials.ts        # Partial products and lattice strips, independent of any view
│   ├── palette.ts         # Place-value colours (default and colour-blind-safe)
│   ├── safe-html.ts       # html`` tag: escapes every interpolation; the only innerHTML path
│   ├── main.ts            # Wiring only
│   ├── math.ts            # Camera matrix and projection math
│   ├── shaders.wgsl       # WebGPU shaders: sticks, dots, patches, ground and circle
│   ├── style.css
│   └── *.test.ts          # Vitest, next to the module each one covers
├── tsconfig.json
├── verify_circle.py       # Optional times-table circle checks (WebGPU and fallback)
├── verify_e2e.py          # Production-preview browser checks for both renderers
├── verify_perf.py         # Profiling harness: build and frame times against digit count
├── verify_setup.py        # Optional browser smoke test
├── verify_visualization.py # Optional visualization checks
└── vite.config.ts         # Production base path
```
