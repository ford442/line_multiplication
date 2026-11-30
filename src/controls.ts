import { COLOR_A, COLOR_B, cssColor, Geometry } from './geometry';

export const createNumberControls = (
  inputA: HTMLInputElement,
  inputB: HTMLInputElement,
  equation: HTMLElement,
  onChange: (a: number, b: number) => void,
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

  return {
    setValues(a: number, b: number) {
      clearTimeout(debounce);
      inputA.value = String(a); inputB.value = String(b);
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
