# Contributor guidance

## Project

The app is a 3D stick-multiplication lesson: crossing digit bundles produce
intersection dots grouped by place value. WebGPU renders thick line and dot
quads; Canvas 2D is the fallback. Preserve the lesson, controls and both
rendering paths. The times-table circle is a second view, switched from the
sidebar, on the same canvas, device and resize path. It never replaces or
rebuilds the stick diagram, and switching views never recreates the device.

## Language boundary

- Use TypeScript for the page, controls, camera, geometry kernel and WebGPU
  browser API orchestration. There is no application JavaScript to migrate.
- Use WGSL for rasterization in `src/shaders.wgsl`, imported with Vite `?raw`.
  Keep the uniform layout aligned with the TypeScript buffer, including dot
  size and padding.
- The circle has no CPU geometry. `vs_circle` derives every position and colour
  from `@builtin(vertex_index)` and one 16-byte uniform (`struct C`: f32
  multiplier, u32 pointCount, f32 aspect, f32 phase), drawn as a `line-list`
  with `pointCount * 2` vertices. Keep `struct C` aligned with `circleBytes` in
  `src/gpu.ts`, and write it only when a value changed. Strokes are 1px by
  design; do not expand them into quads without profiling a real need.
- Constants marked `mirrored` in `src/shaders.wgsl` (margin, hue sweep, alpha
  law) are duplicated in `src/circle.ts` for the Canvas 2D fallback. Change
  both together.
- Do not add C++ or WASM. Four-digit inputs yield at most 36 lines per number
  and 36 × 36 intersections; this kernel is trivial in TypeScript compared
  with drawing. Reconsider only if profiling shows the CPU kernel dominates;
  prefer WGSL compute then, avoiding transfers back to JavaScript.
- Python is only for optional deployment and Playwright tooling, not the viewer.

## Layout and commands

- `src/main.ts` wires application state, the view switch (`body[data-view]`
  shows `.sticks-only` or `.circle-only` elements), lesson playback, circle
  animation and camera controls.
- `src/gpu.ts` owns WebGPU setup, pipelines, depth texture and frame scheduling;
  `src/renderer.ts` owns shared camera logic and the Canvas fallback.
- `src/geometry.ts` is DOM- and GPU-independent; `src/circle.ts` is the same
  for the times-table circle (limits, the point mapping that `vs_circle`
  mirrors, colour and slider helpers). `src/lesson.ts` builds the lesson;
  `src/labels.ts` projects overlays; `src/controls.ts` handles number inputs,
  the equation and the circle panel. `src/math.ts` supplies projection math.
- `npm run dev` starts Vite, `npm test` runs Vitest, `npm run typecheck` checks
  TypeScript, and `npm run build` typechecks and bundles (not linting).
- `vite.config.ts` sets the production base to `/line-multiplication/`.
