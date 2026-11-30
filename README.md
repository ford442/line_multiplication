# Line Multiplication

An animated, step-by-step lesson for the visual ("Japanese") line multiplication method, rendered in 3D with WebGPU (with a 2D canvas fallback for browsers without WebGPU).

## Features

- **Guided lesson**: lines grow in digit by digit, crossings light up place value by place value, and the answer is revealed at the end. Play/pause, step, or click the progress bar.
- **Projected column totals** such as `25 → 5, carry 2` appear next to the dots after each place value is counted.
- **Column breakdown table**: dots → carry → digit, filled in as the lesson counts.
- **Quiz mode**: random problems with the answer hidden. A wrong guess points you to the column that's off, and correct answers build a streak.
- **Presets, random problems, and shareable URLs** (`?a=25&b=25`, with legacy `#47x36` links still supported).
- Drag to orbit, scroll to zoom, use Reset view or double-click to return to the framing camera. Keyboard: ← → Space R.
- Works without WebGPU through a Canvas 2D fallback.

## Getting Started

### Prerequisites

- A modern browser with WebGPU support (Chrome, Edge, etc.).
- Node.js 22.12 or later (22.x or 24.x LTS)
- npm or yarn

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd <repository-directory>
```

2. Install dependencies:
```bash
npm install
```

### Development

Start the development server with hot reload:

```bash
npm run dev
```

Run the geometry and arithmetic tests without a browser:

```bash
npm test
```

## Project Structure

```
.
├── src/
│   ├── main.ts          # Main application logic and WebGPU rendering
│   └── style.css        # Application styling
├── index.html           # HTML entry point
├── package.json         # npm configuration and scripts
└── tsconfig.json        # TypeScript configuration
```

## Technologies Used

- **TypeScript**: Strongly-typed JavaScript.
- **Vite**: Frontend build tool.
- **WebGPU**: High-performance graphics API.
