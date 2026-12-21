// The lesson's DOM: caption, progress dots, play button, carry breakdown, legend and the answer celebration.
import { cssColor, zoneName, ZONE_COLORS, type Geometry } from '../geometry';
import { renderBreakdown, type Step } from '../lesson';

const $ = (id: string) => document.getElementById(id)!;

/** What the panel's buttons and keys drive (the playback engine). */
export type LessonActions = {
  readonly index: number;
  goTo(step: number): void;
  setPlaying(on: boolean): void;
  toggle(): void;
  restart(): void;
};

/**
 * `actions` is read lazily, so the panel can be created before the playback it controls. Keyboard shortcuts
 * (arrows, space, R) apply only while `active()` is true and focus is not in a text field.
 */
export const createLessonPanel = (actions: () => LessonActions, active: () => boolean) => {
  const title = $('lesson-title'), text = $('lesson-text'), progress = $('lesson-progress');
  const play = $('btn-play'), breakdown = $('breakdown'), equation = $('equation'), confetti = $('celebrate');
  let shownColumns = -1;

  $('legend').innerHTML = ZONE_COLORS.slice(0, 6).map((c, z) =>
    `<span class="legend-item"><i style="background:${cssColor(c)};box-shadow:0 0 10px ${cssColor(c, .7)}"></i>${zoneName(z)}</span>`).join('');

  const pick = (i: number) => { actions().setPlaying(false); actions().goTo(i); };
  const step = (d: number) => pick(actions().index + d);
  progress.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest('button');
    if (t && !t.disabled) pick(Number(t.dataset.i));
  });
  $('btn-prev').addEventListener('click', () => step(-1));
  $('btn-next').addEventListener('click', () => step(1));
  $('btn-restart').addEventListener('click', () => actions().restart());
  play.addEventListener('click', () => actions().toggle());
  window.addEventListener('keydown', e => {
    if (!active() || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === ' ') { e.preventDefault(); actions().toggle(); }
    else if (e.key.toLowerCase() === 'r') actions().restart();
  });

  const celebrate = () => {
    confetti.innerHTML = '';
    for (let i = 0; i < 60; i++) {
      const s = document.createElement('i');
      s.style.background = cssColor(ZONE_COLORS[i % 6]!);
      s.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
      s.style.setProperty('--dx', `${(Math.random() - 0.5) * 900}px`);
      s.style.setProperty('--dy', `${-200 - Math.random() * 400}px`);
      s.style.setProperty('--r', `${Math.random() * 720}deg`);
      s.style.animationDelay = `${Math.random() * 0.15}s`;
      confetti.appendChild(s);
    }
    equation.classList.remove('boom'); void equation.offsetWidth; equation.classList.add('boom');
  };

  return {
    setSteps(steps: readonly Step[]) {
      progress.innerHTML = steps.map((_, i) => `<button data-i="${i}" aria-label="Go to step ${i + 1}"></button>`).join('');
    },
    /** Show step `index`; steps after `maxStep` are disabled (the quiz hides the answer). */
    showStep(step: Step, index: number, maxStep: number) {
      title.textContent = step.title;
      text.innerHTML = step.html;
      text.classList.remove('fade'); void text.offsetWidth; text.classList.add('fade');
      shownColumns = -1;
      progress.querySelectorAll('button').forEach((b, k) => {
        b.classList.toggle('done', k < index);
        b.classList.toggle('cur', k === index);
        b.disabled = k > maxStep;
      });
    },
    setPlaying(on: boolean) {
      play.textContent = on ? '❚❚' : '▶';
      play.setAttribute('aria-label', on ? 'Pause' : 'Play');
      play.classList.toggle('on', on);
    },
    /** The carry table, re-rendered only when the number of counted columns changes. */
    showColumns(geo: Geometry, columns: number, hideAnswer: boolean) {
      if (columns === shownColumns) return;
      shownColumns = columns;
      breakdown.innerHTML = renderBreakdown(geo, columns, hideAnswer);
    },
    celebrate,
  };
};
