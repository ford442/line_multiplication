// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFocusChannel } from './focus';
import { bindLinked, zoneOfId } from './linked';
import { buildGeometry } from '../geometry';
import { renderBreakdown } from '../lesson';
import { createAreaView } from '../views/area-svg';
import { createLatticeView } from '../views/lattice-svg';
import { text } from '../lessons';

describe('focus channel', () => {
  it('notifies listeners only when the linked partial product changes', () => {
    const ch = createFocusChannel();
    const seen: (string | null)[] = [];
    const off = ch.subscribe(id => seen.push(id));
    ch.focusCluster('p1x0'); ch.focusCluster('p1x0'); ch.focusCluster('p0x0'); ch.focusCluster(null); ch.focusCluster(null);
    expect(seen).toEqual(['p1x0', 'p0x0', null]);
    expect(ch.current).toBeNull();
    off();
    ch.focusCluster('p1x1');
    expect(seen).toHaveLength(3);
    expect(ch.current).toBe('p1x1');
  });

  it('reads a partial product id back to its place value', () => {
    expect(zoneOfId('p1x2')).toBe(3);
    expect(zoneOfId('nope')).toBe(-1);
  });
});

describe('linked highlighting across every view', () => {
  let ch: ReturnType<typeof createFocusChannel>;
  let area: HTMLElement, lattice: HTMLElement, table: HTMLElement, why: HTMLElement;
  const geo = buildGeometry(47, 36);

  beforeEach(() => {
    document.body.innerHTML = `<svg id="area"></svg><svg id="lattice"></svg><div id="table"></div><div id="why"></div>`;
    document.body.className = '';
    area = document.getElementById('area')!; lattice = document.getElementById('lattice')!;
    table = document.getElementById('table')!; why = document.getElementById('why')!;
    createAreaView(area as unknown as SVGSVGElement).setModel(geo);
    createLatticeView(lattice as unknown as SVGSVGElement).setModel(geo);
    table.innerHTML = renderBreakdown(geo, 3, false);
    why.innerHTML = text().why(geo).value;
    ch = createFocusChannel();
    bindLinked(document, ch);
  });

  const linkedIds = (root: Element) => Array.from(root.querySelectorAll('[data-pid].linked'), el => el.getAttribute('data-pid'));

  it('highlights the partial product in the area cell, lattice cell, table chip and formula at once', () => {
    ch.focusCluster('p1x0'); // 4 tens × 6 ones
    expect(linkedIds(area)).toEqual(['p1x0']);
    expect(linkedIds(lattice)).toEqual(['p1x0']);
    expect(linkedIds(table)).toEqual(['p1x0']);
    expect(linkedIds(why)).toEqual(['p1x0']);
    expect(document.body.classList.contains('has-link')).toBe(true);
    // ...and its breakdown column (tens)
    expect(Array.from(table.querySelectorAll('td.zone-linked'), td => td.getAttribute('data-z'))).toEqual(['1', '1', '1', '1', '1']);
    ch.focusCluster(null);
    expect(document.querySelectorAll('.linked, .zone-linked')).toHaveLength(0);
    expect(document.body.classList.contains('has-link')).toBe(false);
  });

  it('hovering or keyboard-focusing any of them drives the channel', () => {
    const cell = area.querySelector<SVGElement>('[data-pid="p0x1"]')!;
    cell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(ch.current).toBe('p0x1');
    cell.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    expect(ch.current).toBeNull();
    const chip = table.querySelector<HTMLElement>('button.pp[data-pid="p1x1"]')!;
    chip.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(ch.current).toBe('p1x1');
    expect(linkedIds(lattice)).toEqual(['p1x1']);
    chip.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(ch.current).toBeNull();
    chip.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(ch.current).toBeNull();
  });

  it('ignores hover over things that are not partial products', () => {
    const spy = vi.fn();
    ch.subscribe(spy);
    table.querySelector('th')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('makes cells focusable and labelled with the product in words', () => {
    [area, lattice].forEach(root => {
      const cells = root.querySelectorAll('[data-pid]');
      expect(cells).toHaveLength(4);
      cells.forEach(c => {
        expect(c.getAttribute('tabindex')).toBe('0');
        expect(c.getAttribute('role')).toBe('img');
        expect(c.getAttribute('aria-label')).toMatch(/^\d+ \w+ times \d+ \w+ equals \d+ \w+/);
      });
    });
    expect(area.querySelector('[data-pid="p1x1"]')!.getAttribute('aria-label')).toBe('4 tens times 3 tens equals 12 hundreds, which is 1,200');
  });

  it('refresh() re-applies the link to markup rendered later', () => {
    const links = bindLinked(document, ch);
    ch.focusCluster('p0x0');
    table.innerHTML = renderBreakdown(geo, 3, false);
    expect(linkedIds(table)).toEqual([]);
    links.refresh();
    expect(linkedIds(table)).toEqual(['p0x0']);
  });
});
