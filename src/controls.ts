import type { Geometry } from './geometry';
import { text } from './lessons';
import { setHtml } from './safe-html';
import { type CircleState, clampMultiplier, clampPointCount, pointsToSlider, sliderToPoints } from './circle';
import {
  clampProblem, clampRadix, decimalProblem, digitsOf, EXAMPLES, isMode, type Mode, operandText, parseOperand,
  type Problem, sameProblem, valueOf,
} from './convolution';

/** Characters (operands and answer) past which the equation uses its smaller type: 9999 × 9999 = 99,980,001 is 18. */
const LONG_EQUATION = 24;

export type NumberControlElements = {
  inputA: HTMLInputElement;
  inputB: HTMLInputElement;
  equation: HTMLElement;
  /** Number mode and base pickers; without them the controls stay in decimal mode. */
  mode?: HTMLSelectElement | null;
  radix?: HTMLSelectElement | null;
  /** What the boxes accept, and why an entry could not be read. */
  hint?: HTMLElement | null;
  error?: HTMLElement | null;
  /**
   * Problem presets. `data-p="AxB"` is a decimal problem; other modes use `data-mode`, `data-a`, `data-b` (and
   * `data-radix`), written as the problem box takes them. Clicking one reports it; the matching one is highlighted.
   */
  presets?: readonly HTMLButtonElement[];
};

const presetProblem = (btn: HTMLButtonElement): Problem | null => {
  const d = btn.dataset;
  if (d.p) {
    const [a, b] = d.p.split('x').map(Number);
    return a && b ? decimalProblem(a, b) : null;
  }
  if (!isMode(d.mode)) return null;
  const radix = Number(d.radix ?? 10);
  const a = parseOperand(d.a ?? '', d.mode, radix), b = parseOperand(d.b ?? '', d.mode, radix);
  return a && b ? clampProblem({ mode: d.mode, radix, a, b }) : null;
};

/**
 * The same numbers in another mode, where they fit (23 × 12 becomes 10111 × 1100 in base 2); otherwise the
 * mode's example. Polynomials have no value to carry over, so switching to or from them opens the example.
 */
export const convertProblem = (p: Problem, mode: Mode, radix: number): Problem => {
  if (mode === 'poly' || p.radix === null) return mode === p.mode ? p : EXAMPLES[mode];
  const target = mode === 'base' ? clampRadix(radix) : 10;
  const a = digitsOf(valueOf(p.a, p.radix), target), b = digitsOf(valueOf(p.b, p.radix), target);
  const next = clampProblem({ mode, radix: target, a, b });
  return next.a.join() === a.join() && next.b.join() === b.join() ? next : clampProblem({ ...EXAMPLES[mode], radix: target });
};

/**
 * The problem box: two operands, the number mode and base, presets, and the equation over the stage. It only
 * reflects the problem it is given (`setValues`) and reports edits (`onChange`); the caller owns the problem.
 */
export const createNumberControls = (el: NumberControlElements, onChange: (p: Problem) => void) => {
  const { inputA, inputB, equation, presets = [] } = el;
  let current: Problem = EXAMPLES.decimal;
  let debounce = 0;
  const showError = (message: string) => {
    if (el.error) { el.error.textContent = message; el.error.hidden = !message; }
    inputA.toggleAttribute('aria-invalid', !!message && !parseOperand(inputA.value, current.mode, current.radix ?? 10));
    inputB.toggleAttribute('aria-invalid', !!message && !parseOperand(inputB.value, current.mode, current.radix ?? 10));
  };
  const fromInputs = () => {
    clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      if (!inputA.value.trim() || !inputB.value.trim()) return; // still typing
      const { mode } = current, radix = current.radix ?? 10;
      const a = parseOperand(inputA.value, mode, radix), b = parseOperand(inputB.value, mode, radix);
      if (!a || !b) { showError(text().invalidOperand(mode, radix)); return; }
      showError('');
      onChange(clampProblem({ mode, radix: current.radix, a, b }));
    }, 350);
  };
  inputA.addEventListener('input', fromInputs);
  inputB.addEventListener('input', fromInputs);
  presets.forEach(btn => btn.addEventListener('click', () => {
    const p = presetProblem(btn);
    if (p) onChange(p);
  }));
  el.mode?.addEventListener('change', () => {
    const mode = el.mode!.value;
    if (isMode(mode)) onChange(convertProblem(current, mode, Number(el.radix?.value ?? 2)));
  });
  el.radix?.addEventListener('change', () => onChange(convertProblem(current, 'base', Number(el.radix!.value))));

  return {
    setValues(p: Problem) {
      clearTimeout(debounce);
      current = p;
      showError('');
      inputA.value = operandText(p.a, p); inputB.value = operandText(p.b, p);
      const numeric = p.mode === 'decimal' || p.mode === 'big';
      [inputA, inputB].forEach(input => { input.inputMode = numeric ? 'numeric' : 'text'; });
      if (el.mode) el.mode.value = p.mode;
      if (el.radix && p.mode === 'base') el.radix.value = String(p.radix);
      if (el.hint) el.hint.textContent = text().problemHint(p.mode, p.radix ?? 10);
      document.body.dataset.mode = p.mode;
      presets.forEach(btn => {
        const q = presetProblem(btn);
        btn.classList.toggle('active', !!q && sameProblem(p, q));
      });
    },
    renderEquation(geo: Geometry, showAnswer: boolean) {
      setHtml(equation, text().equation(geo, showAnswer));
      const chars = Array.from(equation.querySelectorAll('.ca, .cb, .ans'), e => e.textContent?.length ?? 0).reduce((n, c) => n + c, 0);
      equation.classList.toggle('long', geo.radix === null || chars > LONG_EQUATION);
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
    const markup = text().circleReadout(fmtMultiplier(m), n.toLocaleString());
    if (markup.value !== shownHtml) { shownHtml = markup.value; setHtml(readout, markup); } // animation calls show() every frame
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
