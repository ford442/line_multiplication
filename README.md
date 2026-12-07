# Japanese Multiplication Visualizer

An interactive lesson in stick multiplication: digit bundles cross to form dots,
which are grouped by place value and counted with carries. The 3D view uses
WebGPU when available and falls back to Canvas 2D.

Enter numbers from 1 to 9999, choose a preset (try 12 × 3), or generate a
problem. Play or step through the drawing and column breakdown, or try quiz
mode. Drag to orbit, scroll to zoom, and use Reset view or double-click to
reframe. The arrow keys, Space, and R control the lesson. Problems can be
shared using `?a=25&b=25`; older `#47x36` links also work.

## Getting started

Use Node.js `^20.19.0 || >=22.12.0` and npm, plus a modern browser. WebGPU
support is optional.

```sh
npm ci
npm run dev
```

Other commands:

- `npm test` runs the geometry and arithmetic tests.
- `npm run typecheck` checks TypeScript without emitting files.
- `npm run build` typechecks and bundles into `dist/`; it is not a linter.
- `npm run preview` serves the production build locally.

The production build uses `/line-multiplication/` as its base path, matching the
static host's deployment subdirectory. `deploy.py` is an optional SFTP upload
helper for `dist/` and requires Python and Paramiko. Review its configuration
and set `DEPLOY_SSH_PASSWORD` in the environment before running it; never
commit the password. The previously exposed server password must be rotated
on the server and the old password revoked.
The optional `verify_setup.py` and `verify_visualization.py`
scripts use Python Playwright and a running Vite development server.
Install Playwright and its Chromium browser separately (`pip install playwright`
and `playwright install chromium`), start `npm run dev`, then run
`python verify_setup.py` for an asserting Canvas fallback smoke test. The
visualization script writes screenshots to the system temporary directory;
screenshots alone do not verify rendering correctness.

## Project structure

```text
.
├── .gitignore
├── AGENTS.md              # Contributor guidance and architecture
├── README.md
├── deploy.py              # Optional SFTP deployment helper
├── index.html             # Page and module entry point
├── package-lock.json
├── package.json           # npm scripts and dependencies
├── plan.md                # Current status and future work
├── src/
│   ├── controls.ts        # Number inputs and equation readout
│   ├── geometry.test.ts   # Geometry, arithmetic and lesson tests
│   ├── geometry.ts        # Pure digit bundles, intersections and carries
│   ├── gpu.ts             # WebGPU setup, pipelines and animation scheduling
│   ├── labels.ts          # Digit and place-value overlay projection
│   ├── lesson.ts          # Lesson steps and column breakdown
│   ├── main.ts            # Application, lesson and camera wiring
│   ├── math.ts            # Camera matrix and projection math
│   ├── renderer.ts        # Shared renderer interface, camera and Canvas fallback
│   ├── shaders.wgsl       # WebGPU rasterization shaders
│   └── style.css
├── tsconfig.json
├── verify_setup.py        # Optional browser smoke test
├── verify_visualization.py # Optional visualization checks
└── vite.config.ts         # Production base path
```

A modular-arithmetic circle visualization is planned as a separate future view,
not a replacement for the stick diagram.
