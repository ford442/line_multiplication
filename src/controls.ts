import { COLOR_A, COLOR_B, cssColor, type Geometry } from './geometry';
import { type CircleState, clampMultiplier, clampPointCount, pointsToSlider, sliderToPoints } from './circle';

export const createNumberControls = (
  inputA: HTMLInputElement,
  inputB: HTMLInputElement,
  equation: HTMLElement,
  onChange: (a: number, b: number) => void,
  /** Problem presets: buttons with `data-p="AxB"`. Clicking one reports it; the matching one is highlighted. */
  presets: readonly HTMLButtonElement[] = [],
) => {
  let debounce = 0;
  const fromInputs = () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      if (!inputA.value || !inputB.value || !Number.isFinite(inputA.valueAsNumber) || !Number.isFinite(inputB.valueAsNumber)) return;
      onChange(inputA.valueAsNumber, inputB.valueAsNumber);
    }, 350);
  };
  inputA.addEventListener('input', fromInputs);
  inputB.addEventListener('input', fromInputs);
  presets.forEach(btn => btn.addEventListener('click', () => {
    const [a, b] = (btn.dataset.p ?? '').split('x').map(Number);
    if (a && b) onChange(a, b);
  }));

  return {
    setValues(a: number, b: number) {
      clearTimeout(debounce);
      inputA.value = String(a); inputB.value = String(b);
      presets.forEach(btn => btn.classList.toggle('active', btn.dataset.p === `${a}x${b}`));
    },
    renderEquation(geo: Geometry, showAnswer: boolean) {
      equation.innerHTML =
        `<span style="color:${cssColor(COLOR_A)}">${geo.a}</span><span class="op">×</span>` +
        `<span style="color:${cssColor(COLOR_B)}">${geo.b}</span><span class="op">=</span>` +
        `<span class="ans ${showAnswer ? 'shown' : ''}">${showAnswer ? geo.answer.toLocaleString() : '?'}</span>` +
        (showAnswer ? `<span class="answer-check">JS check: ${geo.product.toLocaleString()}</span>` : '');
    },
  };
};

export type CircleHandlers = {
  /** The user moved the multiplier (slider, number box or preset). */
  onMultiplier: (multiplier: number) => void;
  /** The user changed the point count. */
  onPoints: (pointCount: number) => void;
  /** The Animate button was pressed; `on` is the requested state. The caller confirms it with `setAnimating`. */
  onAnimate: (on: boolean) => void;
  /** Animation speed, in multiplier units per second. */
  onSpeed: (unitsPerSecond: number) => void;
};

/** `51`, `51.37`: at most two decimals, no trailing zeros. */
const fmtMultiplier = (m: number) => String(+m.toFixed(2));

/**
 * The times-table panel: multiplier and point count (each a slider plus an exact number box), presets, and
 * the Animate toggle. The panel only reflects state and reports user edits; the caller owns the values.
 */
export const createCircleControls = (
  panel: HTMLElement,
  readout: HTMLElement,
  initial: CircleState,
  handlers: CircleHandlers,
) => {
  const q = <T extends HTMLElement>(sel: string) => panel.querySelector<T>(sel)!;
  const mRange = q<HTMLInputElement>('#circle-m'), mNum = q<HTMLInputElement>('#circle-m-num');
  const nRange = q<HTMLInputElement>('#circle-n'), nNum = q<HTMLInputElement>('#circle-n-num');
  const speed = q<HTMLInputElement>('#circle-speed');
  const animate = q<HTMLButtonElement>('#circle-animate');
  const presets = Array.from(panel.querySelectorAll<HTMLButtonElement>('.presets button'));
  let m = initial.multiplier, n = initial.pointCount;
  let shownHtml = '';

  const show = () => {
    mRange.value = String(m);
    nRange.value = String(pointsToSlider(n));
    // Never rewrite a number box the user is typing in; it is normalised on blur (`change`) instead.
    if (document.activeElement !== mNum) mNum.value = fmtMultiplier(m);
    if (document.activeElement !== nNum) nNum.value = String(n);
    presets.forEach(b => b.classList.toggle('active', Math.abs(Number(b.dataset.m) - m) < 0.005));
    const html =
      `<span>i</span><span class="op">→</span>` +
      `<span style="color:${cssColor(COLOR_A)}">i × ${fmtMultiplier(m)}</span>` +
      `<span class="op">mod</span><span style="color:${cssColor(COLOR_B)}">${n.toLocaleString()}</span>`;
    if (html !== shownHtml) readout.innerHTML = shownHtml = html; // animation calls show() every frame
  };

  const setMultiplier = (v: number) => { m = clampMultiplier(v); handlers.onMultiplier(m); show(); };
  const setPoints = (v: number) => { n = clampPointCount(v); handlers.onPoints(n); show(); };

  mRange.addEventListener('input', () => setMultiplier(mRange.valueAsNumber));
  mNum.addEventListener('input', () => { if (Number.isFinite(mNum.valueAsNumber)) setMultiplier(mNum.valueAsNumber); });
  nRange.addEventListener('input', () => setPoints(sliderToPoints(nRange.valueAsNumber)));
  nNum.addEventListener('input', () => { if (Number.isFinite(nNum.valueAsNumber)) setPoints(nNum.valueAsNumber); });
  mNum.addEventListener('change', show);
  nNum.addEventListener('change', show);
  presets.forEach(b => b.addEventListener('click', () => setMultiplier(Number(b.dataset.m))));
  animate.addEventListener('click', () => handlers.onAnimate(animate.getAttribute('aria-pressed') !== 'true'));
  speed.addEventListener('input', () => handlers.onSpeed(speed.valueAsNumber));
  handlers.onSpeed(speed.valueAsNumber);
  show();

  return {
    /** Reflect values that changed without the user touching the panel (animation, URL, restore). */
    setValues(c: CircleState) { m = c.multiplier; n = c.pointCount; show(); },
    setAnimating(on: boolean) {
      animate.setAttribute('aria-pressed', String(on));
      animate.textContent = on ? '❚❚ Pause' : '▶ Animate';
    },
  };
};
