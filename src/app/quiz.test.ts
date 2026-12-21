// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { buildGeometry } from '../geometry';
import { createQuiz, firstWrongZone, randomProblem } from './quiz';

describe('quiz helpers', () => {
  it('finds the lowest wrong place value', () => {
    expect(firstWrongZone(1692, 1692, 3)).toBe(0);
    expect(firstWrongZone(1692, 1693, 3)).toBe(0);
    expect(firstWrongZone(1692, 1682, 3)).toBe(1);
    expect(firstWrongZone(1692, 1592, 3)).toBe(2);
    expect(firstWrongZone(1692, 2692, 3)).toBe(2); // clamped to the zones that exist
    expect(firstWrongZone(36, -36, 2)).toBe(0);
  });

  it('draws two-digit or three-by-two-digit problems', () => {
    expect(randomProblem(() => 0)).toEqual([11, 11]);
    expect(randomProblem(() => 0.999999)).toEqual([399, 99]);
  });
});

describe('quiz mode', () => {
  const make = () => {
    document.body.innerHTML = `<button id="t"></button><div id="card"><form id="f"><input id="i"><button type="submit"></button></form>
      <p id="fb"></p><b id="s">0</b></div>`;
    const el = {
      toggle: document.querySelector<HTMLButtonElement>('#t')!, card: document.getElementById('card')!,
      form: document.querySelector<HTMLFormElement>('#f')!, input: document.querySelector<HTMLInputElement>('#i')!,
      feedback: document.getElementById('fb')!, streak: document.getElementById('s')!,
    };
    let geo = buildGeometry(47, 36);
    const host = {
      geo: () => geo,
      newProblem: vi.fn((a: number, b: number) => { geo = buildGeometry(a, b); quiz.reset(); }),
      lastStep: () => 9, goTo: vi.fn(), pause: vi.fn(), onExit: vi.fn(),
    };
    const quiz = createQuiz(el, host);
    const answer = (v: string) => { el.input.value = v; el.form.requestSubmit(); };
    return { el, host, quiz, answer, geo: () => geo };
  };

  it('hides the answer until it is typed correctly, and tracks the streak', () => {
    const { el, host, quiz, answer, geo } = make();
    el.toggle.click();
    expect(quiz.active).toBe(true);
    expect(quiz.hidesAnswer).toBe(true);
    expect(host.newProblem).toHaveBeenCalledTimes(1);
    answer(String(geo().answer + 10n));
    expect(el.feedback.textContent).toContain('Not quite');
    expect(el.feedback.textContent).toContain('tens');
    expect(host.goTo).toHaveBeenLastCalledWith(4);
    expect(host.pause).toHaveBeenCalled();
    answer(String(geo().answer));
    expect(el.feedback.textContent).toContain('Correct!');
    expect(el.streak.textContent).toBe('1');
    expect(quiz.hidesAnswer).toBe(false);
    expect(host.goTo).toHaveBeenLastCalledWith(9);
    answer('');
    expect(host.newProblem).toHaveBeenCalledTimes(2); // Check after solving moves on
    quiz.exit();
    expect(host.onExit).toHaveBeenCalled();
    expect(el.card.hidden).toBe(true);
  });
});
