# Project plan

## Shipped: stick-multiplication lesson

- [x] Generate digit bundles, intersections, place-value counts and carries.
- [x] Render the 3D diagram with WebGPU and provide a Canvas 2D fallback.
- [x] Add lesson playback, projected labels, camera controls and quiz mode.
- [x] Separate geometry, rendering, shaders, labels and number controls.
- [x] Configure the production deployment subdirectory and TypeScript checks.

## Future

- [ ] Explore a modular-arithmetic circle as a separate view, without replacing
  the stick-multiplication lesson.
- [ ] Profile before considering a GPU compute kernel; keep the existing
  TypeScript geometry unless CPU computation is actually the bottleneck.
