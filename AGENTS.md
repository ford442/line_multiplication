# Contributor guidance

## Project

The app is a 3D stick-multiplication lesson: crossing digit bundles produce
intersection dots grouped by place value. WebGPU renders thick line and dot
quads; Canvas 2D is the fallback. Preserve the lesson, controls and both
rendering paths. A times-table circle is a planned second view, not a rewrite.

## Language boundary

- Use TypeScript for the page, controls, camera, geometry kernel and WebGPU
  browser API orchestration. There is no application JavaScript to migrate.
- Use WGSL for rasterization in `src/shaders.wgsl`, imported with Vite `?raw`.
  Keep the uniform layout aligned with the TypeScript buffer, including dot
  size and padding.
- Do not add C++ or WASM. Four-digit inputs yield at most 36 lines per number
  and 36 × 36 intersections; this kernel is trivial in TypeScript compared
  with drawing. Reconsider only if profiling shows the CPU kernel dominates;
  prefer WGSL compute then, avoiding transfers back to JavaScript.
- Python is only for optional deployment and Playwright tooling, not the viewer.

## Layout and commands

- `src/main.ts` wires application state, lesson playback and camera controls.
- `src/gpu.ts` owns WebGPU setup, pipelines, depth texture and frame scheduling;
  `src/renderer.ts` owns shared camera logic and the Canvas fallback.
- `src/geometry.ts` is DOM- and GPU-independent; `src/lesson.ts` builds the
  lesson; `src/labels.ts` projects overlays; `src/controls.ts` handles number
  inputs and the equation. `src/math.ts` supplies projection math.
- `npm run dev` starts Vite, `npm test` runs Vitest, `npm run typecheck` checks
  TypeScript, and `npm run build` typechecks and bundles (not linting).
- `vite.config.ts` sets the production base to `/line-multiplication/`.
