// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { buildGeometry } from '../geometry';
import { buildSteps, captionFor, renderBreakdown } from '../lesson';
import { html } from '../safe-html';
import { en } from './en';
import { stepText, text, useCatalog, type Catalog, type LessonView, type StepKind } from './index';

const VIEWS: LessonView[] = ['sticks', 'area', 'lattice'];
const PROBLEMS: [number, number][] = [[47, 36], [23, 12], [105, 24], [10, 10], [9, 9], [999, 999], [1234, 5678], [7, 4321]];
const KINDS: StepKind[] = ['challenge', 'draw-a', 'draw-b', 'count', 'count-all', 'answer'];
const ALLOWED_TAGS = new Set(['B', 'SPAN', 'EM', 'BR', 'BUTTON', 'TABLE', 'TR', 'TD', 'TH', 'TBODY', 'THEAD', 'CAPTION', 'DIV', 'P', 'OL', 'LI', 'I']);

afterEach(() => useCatalog(en));

const parse = (markup: string) => {
  const box = document.createElement('div');
  box.innerHTML = markup;
  return box;
};

describe('lesson schema', () => {
  it('builds steps as data: a kind with params, a target and a timing, and no text', () => {
    const steps = buildSteps(buildGeometry(47, 36));
    expect(steps.map(s => s.spec)).toEqual([
      { kind: 'challenge' }, { kind: 'draw-a' }, { kind: 'draw-b' },
      { kind: 'count', zone: 0 }, { kind: 'count', zone: 1 }, { kind: 'count', zone: 2 }, { kind: 'answer' },
    ]);
    steps.forEach(s => expect(Object.keys(s).sort()).toEqual(['columns', 'duration', 'spec', 'target']));
  });

  it('has a caption for every step kind (the catalog is typed to require one)', () => {
    expect(Object.keys(en.step).sort()).toEqual([...KINDS].sort());
  });

  it.each(VIEWS)('renders every step of every problem in the %s view', view => {
    for (const [a, b] of PROBLEMS) {
      const geo = buildGeometry(a, b);
      buildSteps(geo).forEach((step, i) => {
        const { title, body } = captionFor(step, geo, view);
        expect(title, `${a}×${b} step ${i}`).toMatch(/\S/);
        const dom = parse(body.value);
        expect(dom.textContent!.trim(), `${a}×${b} step ${i}`).not.toBe('');
        // No undefined/NaN leaked from a template, and only the allowed tags, never a style attribute.
        expect(dom.textContent).not.toMatch(/undefined|NaN|\[object/);
        dom.querySelectorAll('*').forEach(el => {
          expect(ALLOWED_TAGS.has(el.tagName), el.tagName).toBe(true);
          expect(el.hasAttribute('style')).toBe(false);
        });
      });
    }
  });

  it('words the same step differently per picture while the steps stay the same', () => {
    const geo = buildGeometry(47, 36);
    const step = buildSteps(geo)[3]!;
    const [sticks, area, lattice] = VIEWS.map(v => captionFor(step, geo, v).body.value);
    expect(new Set([sticks, area, lattice]).size).toBe(3);
    expect(captionFor(step, geo, 'sticks').body.value).toContain('42 dots');
    expect(captionFor(step, geo, 'area').body.value).toContain('7 × 6 = <b class="z0 tint">42 ones</b>');
    expect(captionFor(step, geo, 'lattice').body.value).toContain('Add the digits along the ones diagonal');
  });

  it('explains the lattice diagonals with their own carries', () => {
    const geo = buildGeometry(47, 36);
    const steps = buildSteps(geo);
    const lat = (i: number) => parse(captionFor(steps[i]!, geo, 'lattice').body.value).textContent!;
    expect(lat(3)).toContain('ones diagonal: 2.'); // just the 2 of 42
    expect(lat(4)).toContain('4 + 1 + 4 = 9');
    expect(lat(5)).toContain('2 + 2 + 2 = 6');
    expect(lat(5)).toContain('top-left corner adds 1');
    expect(parse(captionFor(steps[6]!, geo, 'lattice').body.value).textContent).toContain('47 × 36 = 1,692');
    expect(parse(captionFor(steps[6]!, geo, 'area').body.value).textContent).toContain('1,200 + 240 + 210 + 42 = 47 × 36 = 1,692');
  });

  it('a translation is another catalog: keyed strings, same schema', () => {
    const fr: Catalog = {
      ...en,
      locale: 'fr',
      step: { ...en.step, challenge: (_s, { geo }) => ({ title: 'Le défi', body: html`Calculons ${geo.a} × ${geo.b}.` }) },
      quiz: { ...en.quiz, allCounted: 'Toutes les colonnes sont comptées.' },
    };
    const geo = buildGeometry(12, 3);
    useCatalog(fr);
    expect(stepText({ kind: 'challenge' }, { geo, view: 'sticks' })).toEqual({ title: 'Le défi', body: html`Calculons 12 × 3.` });
    expect(text().quiz.allCounted).toBe('Toutes les colonnes sont comptées.');
    useCatalog(en);
    expect(stepText({ kind: 'challenge' }, { geo, view: 'sticks' }).title).toBe('The challenge');
  });

  it('describes a partial product in words, for assistive technology', () => {
    const geo = buildGeometry(47, 36);
    expect(en.partial.label(geo.partials[0]!)).toBe('4 tens times 3 tens equals 12 hundreds, which is 1,200');
    expect(en.partial.label(geo.partials[3]!)).toBe('7 ones times 6 ones equals 42 ones');
    expect(en.partial.short(geo.partials[1]!)).toBe('4×6');
  });
});

describe('breakdown, why and grid table', () => {
  it('links every column and partial product with ids and zones', () => {
    const geo = buildGeometry(47, 36);
    const dom = parse(renderBreakdown(geo, 3, false));
    expect(Array.from(dom.querySelectorAll('.zhead'), el => el.getAttribute('data-z'))).toEqual(['2', '1', '0']);
    const chips = Array.from(dom.querySelectorAll('button.pp'));
    expect(chips.map(c => c.getAttribute('data-pid')).sort()).toEqual(['p0x0', 'p0x1', 'p1x0', 'p1x1']);
    chips.forEach(c => expect(c.getAttribute('aria-label')).toMatch(/times .* equals/));
    expect(dom.querySelector('td.zparts')!.getAttribute('data-z')).toBe('2');
  });

  it('shows the lattice diagonals as columns, including the top-left corner', () => {
    const geo = buildGeometry(47, 36);
    const cells = (cls: string, cols: number) => Array.from(parse(renderBreakdown(geo, cols, false, 'lattice')).querySelectorAll(cls), el => el.textContent);
    expect(cells('.zcount', 3)).toEqual(['1', '6', '9', '2']);
    expect(cells('.zdigit', 3)).toEqual(['1', '6', '9', '2']);
    expect(cells('.zdigit', 2)).toEqual(['?', '?', '9', '2']);
    expect(cells('.zdigit', 3).length).toBe(4);
  });

  it('writes the live "why" formula from the current problem, with linkable partial products', () => {
    const geo = buildGeometry(47, 36);
    const dom = parse(en.why(geo).value);
    expect(dom.querySelector('.formula')!.textContent).toContain('(40 + 7) × (30 + 6)');
    expect(dom.querySelector('.formula')!.textContent).toContain('1,200 + 240 + 210 + 42');
    expect(dom.querySelector('.formula')!.textContent).toContain('= 12 hundreds + 45 tens + 42 ones = 1,692');
    expect(dom.querySelectorAll('button.pp[data-pid]')).toHaveLength(4);
    expect(parse(en.why(buildGeometry(105, 24)).value).querySelectorAll('button.pp')).toHaveLength(4); // zeros omitted
  });

  it('gives screen readers a real table of partial products and one of diagonals', () => {
    const geo = buildGeometry(47, 36);
    const dom = parse(en.gridTable(geo).value);
    const tables = dom.querySelectorAll('table');
    expect(tables).toHaveLength(2);
    expect(tables[0]!.querySelector('caption')!.textContent).toContain('47 × 36');
    expect(Array.from(tables[0]!.querySelectorAll('thead th'), th => th.textContent)).toEqual(['4 tens', '7 ones']);
    expect(Array.from(tables[0]!.querySelectorAll('tbody th'), th => th.getAttribute('scope'))).toEqual(['row', 'row']);
    expect(tables[0]!.querySelectorAll('tbody td')).toHaveLength(4);
    expect(tables[0]!.querySelector('tbody td')!.textContent).toBe('4 tens times 3 tens equals 12 hundreds, which is 1,200');
    expect(tables[1]!.querySelectorAll('tbody tr')).toHaveLength(4);
  });
});

describe('source hygiene', () => {
  // Every non-test source file, as text (Vite inlines them at build time).
  const sources = Object.entries(import.meta.glob<string>('../**/*.ts', { query: '?raw', import: 'default', eager: true }))
    .filter(([path]) => !path.endsWith('.test.ts'));

  it('finds the source files it is meant to check', () => {
    expect(sources.length).toBeGreaterThan(30);
    expect(sources.some(([path]) => path.endsWith('safe-html.ts'))).toBe(true);
  });

  it('assigns innerHTML only inside safe-html.ts (everything else goes through setHtml)', () => {
    const offenders = sources.filter(([path, src]) => !path.endsWith('safe-html.ts') && /\.innerHTML\s*[+]?=(?!=)/.test(src)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it('has no inline-styled HTML strings in logic files', () => {
    const offenders = sources.filter(([, src]) => /style=["'\\]/.test(src)).map(([path]) => path);
    expect(offenders).toEqual([]);
  });
});
