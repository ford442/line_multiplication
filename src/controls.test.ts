// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_MULTIPLIER, MAX_POINTS, pointsToSlider, sliderToPoints } from './circle';
import { convertProblem, createCircleControls, createNumberControls } from './controls';
import { buildGeometry } from './geometry';
import { decimalProblem, E_100, EXAMPLES, PI_100, type Problem } from './convolution';

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('number controls', () => {
  const make = (presets: HTMLButtonElement[] = []) => {
    document.body.innerHTML = `<input id="a"><input id="b"><div id="eq"></div>
      <select id="mode"><option value="decimal"></option><option value="base"></option><option value="poly"></option><option value="big"></option></select>
      <select id="radix">${Array.from({ length: 15 }, (_, i) => `<option value="${i + 2}"></option>`).join('')}</select>
      <p id="hint"></p><p id="error" hidden></p>`;
    const q = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
    const change = vi.fn();
    const els = {
      inputA: q<HTMLInputElement>('a'), inputB: q<HTMLInputElement>('b'), equation: q('eq'),
      mode: q<HTMLSelectElement>('mode'), radix: q<HTMLSelectElement>('radix'), hint: q('hint'), error: q('error'), presets,
    };
    return { els, change, controls: createNumberControls(els, change) };
  };
  const type = (input: HTMLInputElement, value: string) => { input.value = value; input.dispatchEvent(new Event('input')); };

  it('reports preset clicks and highlights the preset matching the current problem', () => {
    const presets = ['12x3', '47x36'].map(p => { const b = document.createElement('button'); b.dataset.p = p; return b; });
    const poly = document.createElement('button');
    Object.assign(poly.dataset, { mode: 'poly', a: '2x^2+3x+1', b: 'x+4' });
    const { change, controls } = make([...presets, poly]);
    presets[1]!.click();
    expect(change).toHaveBeenCalledExactlyOnceWith(decimalProblem(47, 36));
    controls.setValues(decimalProblem(47, 36));
    expect(presets.map(b => b.classList.contains('active'))).toEqual([false, true]);
    controls.setValues(decimalProblem(5, 5));
    expect(presets.map(b => b.classList.contains('active'))).toEqual([false, false]);
    poly.click();
    expect(change).toHaveBeenLastCalledWith(EXAMPLES.poly);
    controls.setValues(EXAMPLES.poly);
    expect(poly.classList.contains('active')).toBe(true);
    expect(document.body.dataset.mode).toBe('poly');
  });

  it('debounces edits, rejects incomplete input and cancels pending edits on setValues', () => {
    vi.useFakeTimers();
    const { els: { inputA: a, inputB: b }, change, controls } = make();
    controls.setValues(decimalProblem(12, 3));
    type(a, '25');
    vi.advanceTimersByTime(200);
    type(b, '5');
    vi.advanceTimersByTime(349);
    expect(change).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(change).toHaveBeenCalledExactlyOnceWith(decimalProblem(25, 5));
    type(a, '');
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenCalledTimes(1);
    type(a, '4');
    controls.setValues(decimalProblem(9, 9));
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenCalledTimes(1);
    expect([a.value, b.value]).toEqual(['9', '9']);
    type(a, '12345');
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenLastCalledWith(decimalProblem(9999, 9)); // the decimal limit
  });

  it('reads each mode, explains what it accepts and says when an entry cannot be read', () => {
    vi.useFakeTimers();
    const { els, change, controls } = make();
    controls.setValues(EXAMPLES.base);
    expect([els.inputA.value, els.inputB.value, els.mode.value, els.radix.value]).toEqual(['1011', '110', 'base', '2']);
    expect(els.hint.textContent).toContain('base 2');
    type(els.inputA, '1021');
    vi.advanceTimersByTime(350);
    expect(change).not.toHaveBeenCalled();
    expect(els.error.hidden).toBe(false);
    expect(els.error.textContent).toContain('base 2');
    expect(els.inputA.hasAttribute('aria-invalid')).toBe(true);
    type(els.inputA, '1 0 0 1');
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenLastCalledWith({ mode: 'base', radix: 2, a: [1, 0, 0, 1], b: [1, 1, 0] });
    expect(els.error.hidden).toBe(true);

    controls.setValues(EXAMPLES.poly);
    expect(els.inputA.value).toBe('2x^2 + 3x + 1');
    type(els.inputB, 'x^2 + 2');
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenLastCalledWith({ mode: 'poly', radix: null, a: [2, 3, 1], b: [1, 0, 2] });
  });

  it('converts the numbers when the mode or base changes, where they fit', () => {
    const { els, change, controls } = make();
    controls.setValues(decimalProblem(23, 12));
    els.mode.value = 'base'; els.radix.value = '2';
    els.mode.dispatchEvent(new Event('change'));
    expect(change).toHaveBeenLastCalledWith({ mode: 'base', radix: 2, a: [1, 0, 1, 1, 1], b: [1, 1, 0, 0] });
    controls.setValues(change.mock.lastCall![0] as Problem);
    els.radix.value = '16';
    els.radix.dispatchEvent(new Event('change'));
    expect(change).toHaveBeenLastCalledWith({ mode: 'base', radix: 16, a: [1, 7], b: [12] });
    expect(convertProblem(decimalProblem(9999, 9999), 'base', 2)).toEqual({ ...EXAMPLES.base, radix: 2 }); // 14 bits: too long
    expect(convertProblem(EXAMPLES.big, 'decimal', 10)).toEqual(EXAMPLES.decimal);
    expect(convertProblem(decimalProblem(47, 36), 'big', 10)).toEqual({ mode: 'big', radix: 10, a: [4, 7], b: [3, 6] });
    expect(convertProblem(decimalProblem(47, 36), 'poly', 10)).toEqual(EXAMPLES.poly);
    expect(convertProblem(EXAMPLES.poly, 'base', 2)).toEqual(EXAMPLES.base);
  });

  it('masks and reveals the formatted product and check', () => {
    const { controls, els: { equation } } = make();
    const geo = buildGeometry(99, 99);
    controls.renderEquation(geo, false);
    expect(equation.querySelector('.ans')!.textContent).toBe('?');
    expect(equation.querySelector('.answer-check')).toBeNull();
    controls.renderEquation(geo, true);
    expect(equation.querySelector('.ans.shown')!.textContent).toBe('9,801');
    expect(equation.querySelector('.answer-check')!.textContent).toBe('JS check: 9,801');
    controls.renderEquation(buildGeometry(9999, 9999), true);
    expect(equation.classList.contains('long')).toBe(false); // whole numbers keep the large type
  });

  it('writes other bases, polynomials and big numbers in the equation, with their own check', () => {
    const { controls, els: { equation } } = make();
    controls.renderEquation(buildGeometry([1, 0, 1, 1], [1, 1, 0], 2), true);
    expect(equation.textContent).toBe('1011₂×110₂=1000010₂= 66 in base ten');
    expect(equation.classList.contains('long')).toBe(false);
    controls.renderEquation(buildGeometry([2, 3, 1], [1, 4], null), true);
    expect(equation.textContent).toBe('(2x² + 3x + 1)×(x + 4)=2x³ + 11x² + 13x + 4x = 10: 3,234');
    expect(equation.classList.contains('long')).toBe(true);
    controls.renderEquation(buildGeometry(PI_100, E_100), true);
    expect(equation.querySelector('.ca')!.textContent).toBe('3141592653…5342117067');
    expect(equation.querySelector('.answer-check')!.textContent).toBe('199 digits · BigInt check ✓');
    expect(equation.classList.contains('long')).toBe(true);
  });
});

describe('circle controls', () => {
  it('synchronizes sliders, exact inputs, presets and animation controls', () => {
    document.body.innerHTML = `<div id="panel">
      <input id="circle-m" type="range" min="2" max="100" step="0.01">
      <input id="circle-m-num" type="number">
      <input id="circle-n" type="range" min="0" max="1000">
      <input id="circle-n-num" type="number">
      <input id="circle-speed" type="range" min="0.05" max="4" step="0.05" value="0.5">
      <button id="circle-animate" aria-pressed="false"></button>
      <div class="presets"><button data-m="2">2</button><button data-m="51">51</button></div>
    </div><div id="readout"></div>`;
    const panel = document.querySelector<HTMLElement>('#panel')!;
    const readout = document.querySelector<HTMLElement>('#readout')!;
    const input = (id: string) => panel.querySelector<HTMLInputElement>(id)!;
    const emit = (el: HTMLElement, type = 'input') => el.dispatchEvent(new Event(type));
    const handlers = { onMultiplier: vi.fn(), onPoints: vi.fn(), onAnimate: vi.fn(), onSpeed: vi.fn() };
    const controls = createCircleControls(panel, readout, { multiplier: 2, pointCount: 200, phase: 0 }, handlers);
    expect(handlers.onSpeed).toHaveBeenCalledWith(0.5);
    expect(input('#circle-n').valueAsNumber).toBe(pointsToSlider(200));
    expect(readout.textContent).toContain('i × 2');
    expect(panel.querySelector('[data-m="2"]')!.classList.contains('active')).toBe(true);

    input('#circle-m').value = '3.5';
    emit(input('#circle-m'));
    expect(handlers.onMultiplier).toHaveBeenLastCalledWith(3.5);
    expect(input('#circle-m-num').value).toBe('3.5');
    input('#circle-n').value = '500';
    emit(input('#circle-n'));
    expect(handlers.onPoints).toHaveBeenLastCalledWith(sliderToPoints(500));

    const mNum = input('#circle-m-num');
    mNum.focus();
    mNum.value = '999';
    emit(mNum);
    expect(handlers.onMultiplier).toHaveBeenLastCalledWith(MAX_MULTIPLIER);
    expect(mNum.value).toBe('999');
    mNum.blur();
    emit(mNum, 'change');
    expect(mNum.value).toBe('100');
    const nNum = input('#circle-n-num');
    nNum.value = '20000';
    emit(nNum);
    expect(handlers.onPoints).toHaveBeenLastCalledWith(MAX_POINTS);
    expect(nNum.value).toBe('10000');

    panel.querySelector<HTMLButtonElement>('[data-m="51"]')!.click();
    expect(handlers.onMultiplier).toHaveBeenLastCalledWith(51);
    expect(panel.querySelector('[data-m="51"]')!.classList.contains('active')).toBe(true);
    const animate = panel.querySelector<HTMLButtonElement>('#circle-animate')!;
    animate.click();
    expect(handlers.onAnimate).toHaveBeenLastCalledWith(true);
    controls.setAnimating(true);
    expect(animate.getAttribute('aria-pressed')).toBe('true');
    expect(animate.textContent).toContain('Pause');
    animate.click();
    expect(handlers.onAnimate).toHaveBeenLastCalledWith(false);
    input('#circle-speed').value = '1.5';
    emit(input('#circle-speed'));
    expect(handlers.onSpeed).toHaveBeenLastCalledWith(1.5);
    controls.setValues({ multiplier: 7.25, pointCount: 1234, phase: 0 });
    expect(readout.textContent).toContain('i × 7.25');
    expect(readout.textContent).toContain('1,234');
  });
});
