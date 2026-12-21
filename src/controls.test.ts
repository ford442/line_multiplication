// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_MULTIPLIER, MAX_POINTS, pointsToSlider, sliderToPoints } from './circle';
import { createCircleControls, createNumberControls } from './controls';
import { buildGeometry } from './geometry';

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('number controls', () => {
  it('reports preset clicks and highlights the preset matching the current problem', () => {
    const presets = ['12x3', '47x36'].map(p => { const b = document.createElement('button'); b.dataset.p = p; return b; });
    const change = vi.fn();
    const controls = createNumberControls(document.createElement('input'), document.createElement('input'),
      document.createElement('div'), change, presets);
    presets[1]!.click();
    expect(change).toHaveBeenCalledExactlyOnceWith(47, 36);
    controls.setValues(47, 36);
    expect(presets.map(b => b.classList.contains('active'))).toEqual([false, true]);
    controls.setValues(5, 5);
    expect(presets.map(b => b.classList.contains('active'))).toEqual([false, false]);
  });

  it('debounces edits, rejects incomplete input and cancels pending edits on setValues', () => {
    vi.useFakeTimers();
    const a = document.createElement('input');
    const b = document.createElement('input');
    a.type = b.type = 'number';
    const change = vi.fn();
    const controls = createNumberControls(a, b, document.createElement('div'), change);
    controls.setValues(12, 3);
    a.value = '25';
    a.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(200);
    b.value = '5';
    b.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(349);
    expect(change).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(change).toHaveBeenCalledExactlyOnceWith(25, 5);
    a.value = '';
    a.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenCalledTimes(1);
    a.value = '4';
    a.dispatchEvent(new Event('input'));
    controls.setValues(9, 9);
    vi.advanceTimersByTime(350);
    expect(change).toHaveBeenCalledTimes(1);
    expect([a.value, b.value]).toEqual(['9', '9']);
  });

  it('masks and reveals the formatted product and check', () => {
    const equation = document.createElement('div');
    const controls = createNumberControls(document.createElement('input'), document.createElement('input'), equation, vi.fn());
    const geo = buildGeometry(99, 99);
    controls.renderEquation(geo, false);
    expect(equation.querySelector('.ans')!.textContent).toBe('?');
    expect(equation.querySelector('.answer-check')).toBeNull();
    controls.renderEquation(geo, true);
    expect(equation.querySelector('.ans.shown')!.textContent).toBe('9,801');
    expect(equation.querySelector('.answer-check')!.textContent).toBe('JS check: 9,801');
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
