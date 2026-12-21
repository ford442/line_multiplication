# Contributor guidance

## Project

The app is a 3D stick-multiplication lesson: crossing digit bundles produce
intersection dots grouped by place value. The picture is a convolution, so the
same lesson multiplies in bases 2–16, multiplies polynomials (no carrying) and
multiplies numbers of up to 200 digits (`src/convolution.ts`: modes, limits,
convolution, carrying, parsing, formatting). WebGPU renders thick line and dot
quads; Canvas 2D is the fallback. Preserve the lesson, controls and both
rendering paths. The times-table circle is a second view, switched from the
sidebar, on the same canvas, device and resize path. It never replaces or
rebuilds the stick diagram, and switching views never recreates the device.
The area model and the lattice are further pictures of the same product: SVG,
no WebGPU, on the same reveal state and lesson timeline as the sticks.

## Language boundary

- Use TypeScript for the page, controls, camera, geometry kernel and WebGPU
  browser API orchestration. There is no application JavaScript to migrate.
- Use WGSL for rasterization in `src/shaders.wgsl`, imported with Vite `?raw`.
  Keep the uniform layout aligned with the TypeScript buffer, including dot
  size and padding.
- The circle has no CPU geometry. `vs_circle` derives every position and colour
  from `@builtin(vertex_index)` and one 16-byte uniform (`struct C`: f32
  multiplier, u32 pointCount, f32 aspect, f32 phase), drawn as a `line-list`
  with `pointCount * 2` vertices. Keep `struct C` aligned with `CIRCLE_UNIFORM` in
  `src/gpu/circle-view.ts` (and `struct U` with `STICK_UNIFORM` in
  `src/gpu/stick-view.ts`; `src/gpu/layout.test.ts` checks both against the
  WGSL), and write it only when a value changed. Strokes are 1px by
  design; do not expand them into quads without profiling a real need.
- Constants marked `mirrored` in `src/shaders.wgsl` (margin, hue sweep, alpha
  law) are duplicated in `src/circle.ts` for the Canvas 2D fallback. Change
  both together.
- Do not add C++ or WASM. The geometry is closed form: lines at offsets `oa`
  and `ob` meet at `(√½(oa+ob), √½(oa−ob))`, so it stores one cluster per digit
  pair and no dots; `forEachDot`, `dotX`/`dotY` derive them and `intersect()`
  is the test oracle. `plan.md` records the measurements (`?perf`,
  `verify_perf.py`) behind keeping it on the CPU and when to revisit WGSL
  compute (no readback). Keep per-problem work O(lines + digit pairs) and
  per-frame work independent of the dot count.
- Over `DOT_BUDGET` (`src/views/sticks.ts`) the stick views draw one patch per
  digit pair instead of every dot (`vs_patches`, and quads on Canvas 2D).
  Overlays, grid views, lesson steps and tables have their own caps; keep the
  DOM small for long numbers.
- Python is only for optional deployment and Playwright tooling, not the viewer.

## Layout and commands

- `src/main.ts` is wiring only: it connects the modules below and holds the
  frame function. Keep logic out of it. `src/app/view-switch.ts` is the view
  tabs and side-by-side comparison: `body[data-shown]` lists the pictures on
  screen and shows `.sticks-only`, `.area-only`, `.lattice-only`,
  `.circle-only`, `.grid-only` (area or lattice) and `.problem-only` (anything
  but the circle) elements. The stage-wide furniture needs a `z-index` because
  flex `order` reorders painting.
- `src/app/stage.ts` owns the canvas: it tries WebGPU, falls back to Canvas 2D
  (swapping in a fresh canvas), sizes the backing store, and routes each view's
  calls to the active backend. `src/app/loop.ts` is the only
  requestAnimationFrame scheduler and renders on demand: call `redraw()` after
  any state change, and return true from the frame only while animating.
- `src/gpu/device.ts` owns the WebGPU device lifecycle (request, configure,
  shader compile, first-frame health check, loss and recovery, shared depth)
  and knows nothing about views. Views are `GpuClient`s: they create pipelines
  in `mount` on every adopted device and drop them in `unmount`. One device is
  shared by all views; never recreate it on a view switch.
- `src/views/view.ts` is the `View` interface each picture implements twice:
  `src/gpu/*-view.ts` for WebGPU and `src/views/*-canvas.ts` for Canvas 2D.
  Keep `render()` free of per-frame scans and array allocations; precompute in
  `setModel` (see `stickModel` in `src/views/sticks.ts`).
- `src/partials.ts` is the one place digit-pair products (and the lattice's
  diagonal strips) are derived (`partialValue` gives a box's BigInt value on
  demand); views, the table and the lesson read
  `geo.partials`, `geo.clusters` and `geo.strips`, and never recompute them. A
  partial product's id (`p{placeA}x{placeB}`) is what every view and the focus
  channel (`src/app/focus.ts`, applied by `src/app/linked.ts` to
  `[data-pid]` / `[data-z]` elements) share.
- `src/views/area.ts` and `lattice.ts` are pure layouts; `area-svg.ts` and
  `lattice-svg.ts` build their SVG once per problem and write only changed
  attributes per frame.
- All lesson copy lives in `src/lessons/`: `schema.ts` (the typed `Catalog`
  and `StepSpec`), `en.ts` (English), `index.ts` (active catalog). Logic files
  hold no sentences. Build markup only with the `html` tag from
  `src/safe-html.ts` (it escapes every interpolation) and assign it with
  `setHtml`; never assign `innerHTML` elsewhere and never write `style="…"`:
  colour with classes (`ca`, `cb`, `z0`–`z7`, `tint`) so the palette can change
  under the text. A test enforces both.
- Place-value colours come from `src/palette.ts` (and reach CSS as
  `--zone-N` and classes `z0`–`z15`; zones cycle every 16 via `zoneIndex`); the opt-in palette repacks the GPU dot buffer via `setModel`.
- `src/geometry.ts`, `src/views/sticks.ts`, `src/app/playback.ts` and
  `src/circle.ts` are DOM- and GPU-independent. `src/lesson.ts` builds the
  lesson timeline; `src/labels.ts` projects overlays; `src/controls.ts` handles number
  inputs, the equation and the circle panel; `src/app/` holds the quiz,
  camera input, lesson panel, circle mode, URL state, the drawing note and the
  opt-in `?perf` timings (`perf.ts`; the GPU pass timer is `src/gpu/timer.ts`). `src/math.ts`
  supplies projection math.
- `npm run dev` starts Vite, `npm test` runs Vitest, `npm run typecheck` checks
  TypeScript, and `npm run build` typechecks and bundles (not linting).
- `vite.config.ts` sets the production base to `/line-multiplication/`.
