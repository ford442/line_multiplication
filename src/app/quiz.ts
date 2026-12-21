// Quiz mode: a random problem with the answer hidden until the learner types it in.
import type { Geometry } from '../geometry';
import { clampProblem, decimalProblem, type Mode, type Problem } from '../convolution';
import { text } from '../lessons';
import { setHtml } from '../safe-html';

export const randomProblem = (rand: () => number = Math.random): [number, number] => {
  const r = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  return rand() < 0.7 ? [r(11, 99), r(11, 99)] : [r(101, 399), r(11, 99)];
};

/** A random problem in any mode, for the 🎲 button: the decimal quiz range, or a fair-sized one of the mode. */
export const randomIn = (mode: Mode, radix: number, rand: () => number = Math.random): Problem => {
  const r = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  /** `n` digits below `max + 1`, the first non-zero. */
  const digits = (n: number, max: number) => Array.from({ length: n }, (_, i) => r(i ? 0 : 1, max));
  switch (mode) {
    case 'decimal': return decimalProblem(...randomProblem(rand));
    case 'base': return clampProblem({ mode, radix, a: digits(r(3, 6), radix - 1), b: digits(r(2, 5), radix - 1) });
    case 'poly': return clampProblem({ mode, radix: null, a: digits(r(2, 4), 6), b: digits(r(2, 3), 6) });
    case 'big': return clampProblem({ mode, radix: 10, a: digits(r(60, 140), 9), b: digits(r(60, 140), 9) });
  }
};

/** The lowest place value (zone) where `guess` differs from `answer`, clamped to the zones that exist. */
export const firstWrongZone = (answer: number | bigint, guess: number, zoneCount: number) => {
  const want = String(answer).split('').reverse();
  const got = String(Math.abs(guess)).split('').reverse();
  const bad = want.findIndex((d, k) => got[k] !== d);
  return Math.max(Math.min(bad < 0 ? 0 : bad, zoneCount - 1), 0);
};

export type QuizElements = {
  toggle: HTMLButtonElement;
  card: HTMLElement;
  form: HTMLFormElement;
  input: HTMLInputElement;
  feedback: HTMLElement;
  streak: HTMLElement;
};

export type QuizHost = {
  geo: () => Geometry;
  /** Load a new problem without autoplay. */
  newProblem: (a: number, b: number) => void;
  /** Index of the last lesson step (the answer). */
  lastStep: () => number;
  goTo: (step: number) => void;
  pause: () => void;
  /** Quiz turned off: re-enter the current step so hidden steps and the answer come back. */
  onExit: () => void;
};

export const createQuiz = (el: QuizElements, host: QuizHost) => {
  let on = false, solved = false, streak = 0;

  const set = (next: boolean) => {
    on = next;
    el.toggle.setAttribute('aria-pressed', String(on));
    el.toggle.textContent = on ? '✕ Exit quiz' : '🧠 Quiz me';
    el.card.hidden = !on;
    document.body.classList.toggle('quiz-mode', on);
    if (on) host.newProblem(...randomProblem());
    else host.onExit();
  };

  el.toggle.addEventListener('click', () => set(!on));
  el.form.addEventListener('submit', e => {
    e.preventDefault();
    if (solved) { host.newProblem(...randomProblem()); el.input.focus(); return; }
    if (!el.input.value) return;
    const guess = Number(el.input.value);
    const geo = host.geo();
    if (Number.isSafeInteger(guess) && BigInt(guess) === geo.answer) {
      solved = true; streak++;
      el.feedback.textContent = text().quiz.correct(geo);
      el.feedback.className = 'quiz-feedback good';
      host.goTo(host.lastStep());
    } else {
      streak = 0;
      const z = firstWrongZone(geo.answer, guess, geo.zones.length);
      setHtml(el.feedback, text().quiz.wrongColumn(geo, z));
      el.feedback.className = 'quiz-feedback bad';
      el.card.classList.remove('shake'); void el.card.offsetWidth; el.card.classList.add('shake');
      host.goTo(3 + z); // show them that column (clamped to the steps the quiz allows)
      host.pause();
    }
    el.streak.textContent = String(streak);
  });

  return {
    /** While true, the lesson hides the answer step and the answer itself. */
    get hidesAnswer() { return on && !solved; },
    get active() { return on; },
    /** Leave quiz mode (the learner picked a problem themselves). */
    exit() { if (on) set(false); },
    /** A new problem was loaded. */
    reset() {
      solved = false;
      el.input.value = ''; el.feedback.textContent = ''; el.feedback.className = 'quiz-feedback';
    },
    /** A lesson step was shown; prompt for the answer once every column is counted. */
    onStep(index: number, maxStep: number) {
      if (on && !solved && index === maxStep) {
        el.feedback.textContent = text().quiz.allCounted;
        el.input.focus({ preventScroll: true });
      }
    },
  };
};
