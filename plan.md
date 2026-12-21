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

## Future

- [ ] Strokes are 1px on purpose, so 10,000 segments stay one draw call. If
  they prove too faint on high-DPI displays, revisit thicker or antialiased
  lines (for example MSAA, or quads for small point counts only).
- [ ] The Canvas 2D circle is slow and dim at very high point counts (about
  0.3 s per frame at 10,000 chords on a software canvas, and 8-bit rounding
  drops very faint lines). A deterministic random subset of chords with higher
  opacity may suit it better than a regular stride, which showed moiré.
- [ ] Profile before considering a GPU compute kernel for the stick diagram;
  keep the existing TypeScript geometry unless CPU computation is actually the
  bottleneck.
