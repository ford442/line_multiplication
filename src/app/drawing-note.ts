// A one-line note over the stage when the stick picture is not drawn dot by dot: past a backend's dot budget
// every digit pair becomes one shaded patch (and Canvas 2D says that WebGPU would draw every dot).
import type { Geometry } from '../geometry';
import { text } from '../lessons';
import { DOT_BUDGET, drawsEveryDot } from '../views/sticks';
import type { StageKind } from './stage';

export const createDrawingNote = (el: HTMLElement) => {
  let shown: string | null = null;
  return {
    update(geo: Geometry, kind: StageKind) {
      const canvas = kind !== 'webgpu';
      const note = text().drawingNote(geo, { canvas, everyDot: drawsEveryDot(geo, canvas ? DOT_BUDGET.canvas : DOT_BUDGET.webgpu) });
      if (note === shown) return;
      shown = note;
      el.textContent = note ?? '';
      el.hidden = !note;
    },
  };
};
