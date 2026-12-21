// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { buildGeometry } from '../geometry';
import { areaLayout } from './area';
import { createAreaView } from './area-svg';
import { CELL, latticeLayout, stripLabel } from './lattice';
import { createLatticeView } from './lattice-svg';
import type { GridScene } from './grid';

const scene = (over: Partial<GridScene> = {}): GridScene => ({ revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0, hideAnswer: false, ...over });
const FULL = { revealA: 1, revealB: 1 };

describe('area layout', () => {
  it('splits width by A and height by B into one box per partial product, filling the unit square', () => {
    const geo = buildGeometry(47, 36);
    const L = areaLayout(geo);
    expect(L.cols.map(c => c.label)).toEqual(['40', '7']);
    expect(L.rows.map(r => r.label)).toEqual(['30', '6']);
    expect(L.cols.reduce((s, c) => s + c.size, 0)).toBeCloseTo(1);
    expect(L.cells).toHaveLength(4);
    expect(L.cells.reduce((s, c) => s + c.w * c.h, 0)).toBeCloseTo(1);
    const big = L.cells.find(c => c.id === 'p1x1')!, small = L.cells.find(c => c.id === 'p0x0')!;
    expect(big.w * big.h).toBeGreaterThan(small.w * small.h); // larger places get larger boxes
    expect(small.w).toBeGreaterThan(0.1);                      // but a 7 next to a 40 stays readable
  });

  it('keeps a 0 digit as a narrow, non-zero track', () => {
    const L = areaLayout(buildGeometry(105, 24));
    const zero = L.cols.find(c => c.digit === 0)!;
    expect(zero.size).toBeGreaterThan(0);
    expect(zero.size).toBeLessThan(L.cols[0]!.size);
    expect(L.cells).toHaveLength(6);
  });
});

describe('lattice layout', () => {
  it('puts A across the top, B down the right, tens/ones per box', () => {
    const L = latticeLayout(buildGeometry(47, 36));
    expect([L.cols, L.rows]).toEqual([2, 2]);
    expect(L.top.map(t => t.digit)).toEqual([4, 7]);
    expect(L.right.map(t => t.digit)).toEqual([3, 6]);
    expect(L.boxes.find(b => b.id === 'p0x0')).toMatchObject({ tens: 4, ones: 2, x: CELL, y: CELL });
    expect(L.boxes.find(b => b.id === 'p1x0')).toMatchObject({ tens: 2, ones: 4, x: 0, y: CELL });
  });

  it('puts each diagonal sum where its strip leaves the grid', () => {
    // 2 × 3 grid: strips 0..2 along the bottom (right to left), 3 then 4 up the left side.
    const bottom = [0, 1].map(z => stripLabel(z, 2, 3));
    expect(bottom.map(s => [s.side, s.x / CELL])).toEqual([['bottom', 1.5], ['bottom', 0.5]]);
    expect(bottom[0]!.y).toBeGreaterThan(3 * CELL);
    const left = [2, 3, 4].map(z => stripLabel(z, 2, 3));
    expect(left.map(s => [s.side, s.y / CELL])).toEqual([['left', 2.5], ['left', 1.5], ['left', 0.5]]);
    left.forEach(s => expect(s.x).toBeLessThan(0));
  });
});

describe('area view', () => {
  let svg: SVGSVGElement;
  const geo = buildGeometry(47, 36);
  beforeEach(() => { document.body.innerHTML = '<svg id="a"></svg>'; svg = document.getElementById('a') as unknown as SVGSVGElement; });
  const cell = (id: string) => svg.querySelector(`[data-pid="${id}"]`)!;
  const op = (el: Element) => Number(el.getAttribute('opacity'));

  it('builds a labelled graphic with one focusable cell per partial product, and its text', () => {
    createAreaView(svg).setModel(geo);
    expect(svg.getAttribute('aria-label')).toBe('Area model of 47 × 36');
    expect(svg.querySelectorAll('g.cell')).toHaveLength(4);
    expect(Array.from(svg.querySelectorAll('.col-head text'), t => t.textContent)).toEqual(['40', '7']);
    expect(Array.from(svg.querySelectorAll('.row-head text'), t => t.textContent)).toEqual(['30', '6']);
    expect(cell('p1x1').querySelector('.eq')!.textContent).toBe('4 × 3');
    expect(cell('p1x1').querySelector('.val')!.textContent).toBe('1,200');
  });

  it('constructs on the lesson timeline: widths, heights, then boxes place by place', () => {
    const view = createAreaView(svg);
    view.setModel(geo);
    view.render(scene());
    expect(cell('p0x0').getAttribute('visibility')).toBe('hidden');
    view.render(scene({ revealA: 1 }));
    expect(cell('p0x0').getAttribute('visibility')).toBe('hidden'); // needs the rows too
    expect(op(svg.querySelector('.col-head')!.querySelector('text')!)).toBe(1);
    expect(op(svg.querySelector('.row-head')!.querySelector('text')!)).toBe(0);
    view.render(scene({ ...FULL }));
    expect(cell('p0x0').getAttribute('visibility')).toBe('visible');
    expect(op(cell('p0x0').querySelector('.fill')!)).toBe(0);
    view.render(scene({ ...FULL, zonesShown: 1.5, focusZone: 0, focusAmt: 1 }));
    expect(op(cell('p0x0').querySelector('.fill')!)).toBe(1);   // ones counted
    expect(op(cell('p1x0').querySelector('.fill')!)).toBe(0.5); // tens being counted
    expect(op(cell('p1x1').querySelector('.fill')!)).toBe(0);
    expect(cell('p0x0').getAttribute('data-spot')).toBe('spot');
    expect(op(cell('p1x1'))).toBeLessThan(1);                    // other places dim while one is spotlit
    view.render(scene({ ...FULL, zonesShown: 3 }));
    expect(['p0x0', 'p1x0', 'p0x1', 'p1x1'].map(id => op(cell(id).querySelector('.fill')!))).toEqual([1, 1, 1, 1]);
  });

  it('only touches the DOM when a value changes, and redraws after invalidate', () => {
    const view = createAreaView(svg);
    view.setModel(geo);
    const target = cell('p0x0');
    view.render(scene({ ...FULL, zonesShown: 3 }));
    let writes = 0;
    new MutationObserver(() => writes++).observe(svg, { attributes: true, subtree: true });
    const spy = (el: Element) => { const set = el.setAttribute.bind(el); el.setAttribute = (n, v) => { writes++; set(n, v); }; };
    svg.querySelectorAll('*').forEach(spy);
    view.render(scene({ ...FULL, zonesShown: 3 }));
    expect(writes).toBe(0);
    view.invalidate();
    view.render(scene({ ...FULL, zonesShown: 3 }));
    expect(writes).toBeGreaterThan(0);
    expect(target.getAttribute('visibility')).toBe('visible');
  });

  it('empties on dispose', () => {
    const view = createAreaView(svg);
    view.setModel(geo); view.dispose();
    expect(svg.children).toHaveLength(0);
  });
});

describe('lattice view', () => {
  let svg: SVGSVGElement;
  const geo = buildGeometry(47, 36);
  beforeEach(() => { document.body.innerHTML = '<svg id="l"></svg>'; svg = document.getElementById('l') as unknown as SVGSVGElement; });
  const label = (z: number) => svg.querySelectorAll('.strip')[z]!;
  const op = (el: Element) => Number(el.getAttribute('opacity'));

  it('draws a grid with digits on two sides, split boxes and a label per diagonal strip', () => {
    createLatticeView(svg).setModel(geo);
    expect(svg.getAttribute('aria-label')).toBe('Lattice grid of 47 × 36');
    expect(svg.getAttribute('viewBox')).toMatch(/^-100 -80 \d+(\.\d+)? \d+(\.\d+)?$/);
    expect(Array.from(svg.querySelectorAll('.lattice-heads text'), t => t.textContent)).toEqual(['4', '7', '3', '6']);
    expect(svg.querySelectorAll('g.lcell')).toHaveLength(4);
    expect(Array.from(svg.querySelector('[data-pid="p0x0"]')!.querySelectorAll('.tens, .ones'), t => t.textContent)).toEqual(['4', '2']);
    expect(svg.querySelectorAll('.strip')).toHaveLength(4);
    expect(svg.getAttribute('aria-hidden')).toBeNull();
  });

  it('fills diagonals with their sums and carries as places are counted, and hides digits in a quiz', () => {
    const view = createLatticeView(svg);
    view.setModel(geo);
    view.render(scene({ ...FULL, zonesShown: 0 }));
    expect(op(label(0))).toBe(0);
    view.render(scene({ ...FULL, zonesShown: 3 }));
    [0, 1, 2, 3].forEach(z => expect(op(label(z))).toBe(1));
    expect(label(1).querySelector('.sum')!.textContent).toBe('9');
    expect(label(1).querySelector('.res')!.textContent).toBe('= 9');
    expect(label(3).querySelector('.res')!.textContent).toBe('= 1');
    view.render(scene({ ...FULL, zonesShown: 3, hideAnswer: true }));
    expect(label(1).querySelector('.res')!.textContent).toBe('');
    // 99 × 99 has a carry into each strip
    view.setModel(buildGeometry(99, 99));
    view.render(scene({ ...FULL, zonesShown: 3 }));
    expect(label(2).querySelector('.sum')!.textContent).toBe('17 +1');
    view.render(scene({ ...FULL, zonesShown: 3, hideAnswer: true }));
    expect(label(2).querySelector('.sum')!.textContent).toBe('17');
  });

  it('spotlights the strip being counted: ones triangles of its zone, tens triangles of the zone below', () => {
    const view = createLatticeView(svg);
    view.setModel(geo);
    view.render(scene({ ...FULL, zonesShown: 2, focusZone: 1, focusAmt: 1 }));
    const fill = (id: string, which: 'lo' | 'up') => Number(svg.querySelector(`[data-pid="${id}"] .tri.${which}`)!.getAttribute('fill-opacity'));
    expect(fill('p1x0', 'lo')).toBeGreaterThan(0);  // zone 1
    expect(fill('p0x1', 'lo')).toBeGreaterThan(0);
    expect(fill('p0x0', 'up')).toBeGreaterThan(0);  // zone 0's tens digit belongs to strip 1
    expect(fill('p0x0', 'lo')).toBe(0);
    expect(fill('p1x1', 'lo')).toBe(0);
  });
});
