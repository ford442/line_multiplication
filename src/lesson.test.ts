// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { buildGeometry } from './geometry';
import { buildSteps, captionFor, renderBreakdown } from './lesson';

const body = (geo: ReturnType<typeof buildGeometry>, i: number, view: 'sticks' | 'area' | 'lattice' = 'sticks') =>
  captionFor(buildSteps(geo)[i]!, geo, view).body.value;

describe('lesson', () => {
  it('reveals the line sets, counts zones in order, and reveals the answer', () => {
    const geo = buildGeometry(25, 25);
    const steps = buildSteps(geo);
    expect(steps).toHaveLength(geo.zones.length + 4);
    expect(steps[0]!.target).toMatchObject({ revealA: 0, revealB: 0, showAnswer: false });
    expect(steps[1]!.target).toMatchObject({ revealA: 1, revealB: 0 });
    expect(steps[2]!.target).toMatchObject({ revealA: 1, revealB: 1 });
    geo.carries.forEach((carry, z) => {
      expect(steps[3 + z]).toMatchObject({
        columns: z + 1,
        target: { zonesShown: z + 1, focusZone: z, showAnswer: false },
      });
      expect(body(geo, 3 + z)).toContain(`${carry.count} dots`);
    });
    expect(body(geo, 3)).toContain('carry <b>2</b>');
    expect(body(geo, 4)).toContain('Plus the carried');
    expect(body(geo, 4)).toContain('2×5 = 10 and 5×2 = 10');
    expect(steps[steps.length - 1]!.target).toMatchObject({ zonesShown: 3, focusZone: -1, showAnswer: true });
    expect(body(geo, steps.length - 1)).toContain('25 × 25 = 625');
  });

  it('explains empty digits and singular dots', () => {
    const geo = buildGeometry(10, 10);
    expect(body(geo, 1)).toContain('empty gap');
    expect(body(geo, 3)).toContain("there's a 0 digit");
    expect(body(geo, 5)).toContain('1 dot');
  });

  it('renders highest place first and masks unrevealed digits', () => {
    const geo = buildGeometry(25, 25);
    const container = document.createElement('div');
    container.innerHTML = renderBreakdown(geo, 2, false);
    const text = (selector: string) =>
      Array.from(container.querySelectorAll(selector), el => el.textContent);
    expect(text('.zhead')).toEqual(['Hundreds', 'Tens', 'Ones']);
    expect(text('.zcount')).toEqual(['4', '20', '25']);
    expect(text('.zcarry')).toEqual(['+2', '+2', '']);
    expect(text('.zdigit')).toEqual(['?', '2', '5']);
    expect(container.querySelectorAll('.zdigit.on')).toHaveLength(2);
    container.innerHTML = renderBreakdown(geo, 3, true);
    expect(text('.zdigit')).toEqual(['?', '?', '?']);
    container.innerHTML = renderBreakdown(buildGeometry(99, 99), 3, false);
    expect(text('.zdigit')).toEqual(['98', '0', '1']);
  });
});
