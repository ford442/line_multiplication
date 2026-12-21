# Project plan

## Shipped: stick-multiplication lesson

- [x] Generate digit bundles, intersections, place-value counts and carries.
- [x] Render the 3D diagram with WebGPU and provide a Canvas 2D fallback.
- [x] Add lesson playback, projected labels, camera controls and quiz mode.
- [x] Separate geometry, rendering, shaders, labels and number controls.
- [x] Configure the production deployment subdirectory and TypeScript checks.

## Shipped: times-table circle

- [x] Second view, switched from the sidebar, on the same canvas, device and
  resize path. Switching views does not recreate the device.
- [x] Point `i` joins `(i * multiplier) mod pointCount`; the multiplier can be
  fractional, so scrubbing or animating it morphs the cardioid smoothly.
- [x] GPU: one `line-list` draw of `pointCount * 2` vertices. Positions and
  colours come from `@builtin(vertex_index)` and a single 16-byte uniform
  (multiplier, pointCount, aspect, phase); no CPU positions, no vertex buffer.
  The uniform is written only when a value changes.
- [x] Canvas 2D fallback draws the same picture with bucketed strokes.
- [x] Resize updates `aspect`; a lost device is rebuilt in either view.
- [x] Controls: multiplier and point count (slider plus exact number), presets,
  animate and speed. Shareable as `?view=circle&m=51&n=2000`.

## Shipped: foundation (#26)

- [x] `View` interface with a WebGPU and a Canvas 2D implementation per view;
  `src/app/stage.ts` routes to the active backend.
- [x] `src/gpu/device.ts` owns the device lifecycle and knows nothing about
  views; one device is shared by both views and survives view switches.
- [x] Every device loss, including one during the first setup, ends in a
  rebuilt device or Canvas 2D.
- [x] Render on demand: frames only while animating, dragging or after a
  state change; nothing while the page is hidden.
- [x] `main.ts` is wiring; playback, quiz, camera, URL state and the lesson
  panel are separate modules. No per-frame scans or array allocations in
  `render()`; uniform layouts are tested against the WGSL.

## Shipped: multiple representations

- [x] `src/partials.ts`: one view-independent partial-product model (digit
  pair, place value, count, id). Tests: partials sum to `a * b`; lattice
  diagonal products equal the `computeCarries` input; lattice strips read the
  same answer.
- [x] Typed lesson schema (`StepSpec` + a `Catalog` of template functions)
  with English content in `src/lessons/`. Captions differ per picture, the
  step list does not. Markup is built only with the escaping `html` tag.
- [x] Area-model and lattice views (SVG) on the same reveal state as the
  sticks: one timeline, no second one.
- [x] `focusCluster` channel: hover or focus a partial product anywhere and it
  lights up in every visible picture, the table's "Made of" row and the live
  "why" formula. Cells are focusable with spoken `aria-label`s.
- [x] View tabs, `?view=sticks|area|lattice|circle`, and a side-by-side
  `?compare=` layout on wide screens.
- [x] Accessibility: screen-reader tables, opt-in Okabe–Ito palette,
  `prefers-reduced-motion` for step timing and confetti.

## Shipped: multiplication is a convolution

The crossing picture is a discrete convolution: zone `z` holds the sum of
`a_i × b_j` over digit pairs with `i + j = z`, and carrying is a separate
step. Changing what carries gives three more modes on the same lesson, views
and timeline (`?mode=decimal|base|poly|big`, `src/convolution.ts`).

- [x] **Closed-form kernel.** Lines of A at offset `oa` and of B at `ob` meet
  at `(√½(oa+ob), √½(oa−ob))`, always inside both segments, so the geometry no
  longer intersects lines or stores dots. It keeps one cluster per digit pair
  (`oa, ob, first`) and the GPU, Canvas 2D and reveal search derive each dot
  from it (`forEachDot`, `dotX`/`dotY`). `intersect()` stays as the oracle:
  `src/geometry-oracle.test.ts` checks every dot against it for 1–4 digit
  inputs, plus per-zone counts and the answer against BigInt at 100–200 digits.
- [x] **Big numbers** (WebGPU-first): `buildGeometry` takes `number | bigint |
  string | digit[]`; values, products and partial values are BigInt. Up to 200
  digits per operand (`LIMITS`). Palette cycles 16 colours (8 hand-picked, 8
  generated) for any number of places. Camera near/far scale with the
  picture. f32 is enough: geometry is centred on the origin and coordinates
  stay within ±335 units at 200 digits, where f32 resolves about 0.00003;
  neighbouring dots are 0.106 apart.
- [x] **Budgets.** Every dot is drawn while the problem has at most
  `DOT_BUDGET.webgpu` = 2,000,000 dots (56 MB of instances, under WebGPU's
  256 MiB default buffer limit) or `DOT_BUDGET.canvas` = 20,000 on Canvas 2D.
  Above that each digit pair is drawn as one shaded patch (density rendering)
  and `#draw-note` says so, on Canvas 2D pointing to WebGPU. Overlays, grid
  views (≤ 144 digit pairs), per-place lesson steps (≤ 16 places; else one
  `count-all` sweep of about 6 s) and per-product table rows are capped too.
- [x] **Base b** (2–16): digits above 9 are letters, carries use the base,
  places are named by value (`8s`), and the answer is checked in base ten.
- [x] **Polynomials**: coefficient inputs (`2x^2 + 3x + 1`, superscripts or
  `2,3,1`), at most 6 terms with coefficients 0–15. Nothing carries; each
  colour's count is a coefficient. The area model shows terms; the lattice is
  unavailable (it needs digit boxes). The lesson checks the result at x = 10.
- [x] **Profiling**: `?perf` records `window.__perf.samples` (geometry,
  stick-model, upload, frame CPU time and, where the adapter offers
  `timestamp-query`, the stick pass's GPU time via `requiredFeatures`).
  `verify_perf.py` drives it in Chromium for both renderers.

### Measurements

Node (the old kernel, before this work): the per-zone and per-cluster `filter`
passes made it O(n⁴). At 32 digits: intersect 4.7 ms, zones+sort 13.7 ms,
clusters 82 ms; at 64 digits zones+sort alone took 122 ms. Extrapolated to
200 digits it would take minutes.

Browser, production build, `verify_perf.py` in this repository's cloud
container: Chromium headless, SwiftShader (CPU) Vulkan adapter for WebGPU,
1400×900, every dot revealed, then orbiting for 3 s. Per-problem costs (paid
once when the problem changes) and median CPU time per frame, in ms:

| Problem | Dots | Geometry | Model | Upload (WebGPU) | Frame, WebGPU | Frame, Canvas 2D |
|---|---:|---:|---:|---:|---:|---:|
| 4 digits | 396 | 1.3 | 0.2 | 0.6 | 0.4 | 0.8 |
| 25 random | 9,702 | 3.0 | 2.0 | 2.6 | 0.3 | 11.9 |
| 50 random | 49,920 | 6.5 | 1.7 | 7.2 | 0.5 | 1.3 * |
| 100 random | 189,550 | 14.3 | 2.2 | 17.4 | 0.5 | 4.0 * |
| 150 random | 458,796 | 24.6 | 2.3 | 20.9 | 0.5 | 10.4 * |
| 200 random | 905,350 | 45.3 | 5.0 | 46.6 | 0.4 | 28.0 * |
| 100 nines | 810,000 | 20.4 | 3.1 | 42.9 | 0.4 | 6.4 * |
| 157 nines | 1,996,569 | 30.0 | 6.4 | 68.5 | 0.5 | 19.0 * |
| 200 nines | 3,240,000 | 50.0 | 3.4 | 15.7 * | 0.4 | 32.1 * |

\* drawn as one patch per digit pair (over `DOT_BUDGET`). Every case's answer
matched Python's integer product on both renderers. The Canvas 2D column
dropped from 162 ms to 32 ms at 200 nines once lines were stroked as one path
per set and patches filled as one path per place (399 fills instead of
40,000); the 25-digit case draws every dot with a glow, which costs more than
patches.

Reading the numbers:

- **The CPU kernel is not the bottleneck.** WebGPU frame CPU time is flat at
  about 0.4 ms from 4 to 200 digits: no per-frame CPU work grows with the
  dots. The per-problem work (geometry, model, instance packing) is paid once
  when the problem changes: about 105 ms for the largest problem that still
  draws every dot (157 nines), and about 95 ms for 200 random digits.
- **GPU cost is fill rate, which compute would not change.** With the lines
  drawn and no dots yet (step 2), 100 nines took 95 ms of a 130 ms SwiftShader
  pass: 1,800 full-length line quads, blended. SwiftShader rasterizes on the
  CPU; a real GPU fills those pixels in about a millisecond. Generating
  instances in WGSL compute would remove only the upload column, which is
  paid once per problem, and add nothing per frame.
- **Not measured here: GPU time on real hardware.** With every dot revealed,
  SwiftShader's timestamps were sparse and erratic (27 ms to 1.2 s, no
  consistent trend), and the headless page's frame rate is not tied to
  presentation. So "interactive on WebGPU" for 100+ digits is inferred from
  the flat frame CPU time and the fill-rate argument, not measured. Run
  `verify_perf.py` on a machine with a GPU (its `gpu` column) to record it.

### Decision: CPU kernel, no WGSL compute

Keep instance generation in TypeScript. Revisit WGSL compute (generating the
dot instances from the cluster buffer, no readback) only if one of these
becomes true on target hardware:

- per-problem CPU time (geometry + model + upload) exceeds about 100 ms for a
  problem within the dot budget on target hardware: in this container it is
  about 105 ms at the 2M budget, a one-off pause when the problem changes,
  with instance packing (about 35 ns a dot) the largest part. Raising
  `DOT_BUDGET.webgpu` is the most likely trigger;
- the dot instance buffer approaches the device's `maxBufferSize`, so that
  `requiredLimits` must be raised: 2M dots × 28 B = 56 MB, against 256 MiB;
- per-frame CPU time grows with dot count, which would mean per-frame work
  has crept into `render()`.

Fill rate is the cost to reduce before any of these: thinner or fewer lines
when lines are denser than pixels (at 100+ digits the bundles render as solid
sheets), and patches earlier. On Canvas 2D the frame cost grows with digit
pairs (32 ms at 40,000); merging patches into one shape per place, or a
lower budget for the glowing dots, would be the next step there.

### Negative polynomial coefficients: design (not built)

A negative coefficient would be drawn as a bundle of dashed lines. A
crossing of a solid and a dashed line is a negative dot (hollow ring); two
dashed lines make a positive dot. A zone's count is positive dots minus
negative dots, so a positive and a negative dot in the same colour cancel in
pairs: the lesson would animate each cancelling pair fading out together,
which is the new idea the mode teaches. What it needs:

- `Problem` coefficients become signed; `parsePoly` accepts minus signs;
  `convolve` already works on signed numbers.
- A per-line `sign` attribute (dash pattern in `fs_lines`, a dash array on
  Canvas 2D), and a per-dot sign derived in `vs_dots` from the two lines'
  signs (no new buffer: the cluster knows both digits).
- A `cancel` lesson step between counting and reading, and captions for
  negative coefficients and for zones that sum to zero.
- The area model shows signed boxes; the lattice stays unavailable.

Integers with negative digits (balanced bases) would follow from the same
design. Neither is built: it changes what a dot means, so it needs this
lesson step and its own tests first.

## Future

- [ ] Browser e2e (`verify_*.py`) does not yet cover the area and lattice
  views, compare mode or the palette; these are covered by unit tests and a
  manual Playwright pass only. In the cloud container the SwiftShader WebGPU
  canvas presents blank (also on the code before the convolution work), so
  the WebGPU pixel goldens fail there while device, timestamps and Canvas 2D
  checks pass.
- [ ] Dots in the WebGPU and Canvas 2D stick views are distinguished by colour
  only (the palette helps; a shape or pattern cue would help more). The
  cluster ring is DOM, so it is not available to keyboard users in the sticks
  picture; the table chips, formula and grid cells are.

- [ ] Strokes are 1px on purpose, so 10,000 segments stay one draw call. If
  they prove too faint on high-DPI displays, revisit thicker or antialiased
  lines (for example MSAA, or quads for small point counts only).
- [ ] The Canvas 2D circle is slow and dim at very high point counts (about
  0.3 s per frame at 10,000 chords on a software canvas, and 8-bit rounding
  drops very faint lines). A deterministic random subset of chords with higher
  opacity may suit it better than a regular stride, which showed moiré.
- [ ] FFT or Karatsuba multiplication as a separate lesson (stretch goal of
  the convolution work): the crossing picture is the schoolbook O(n²)
  convolution, and a faster algorithm needs its own picture, not more dots.
