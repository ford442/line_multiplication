// The lesson's DOM: caption, progress dots, play button, carry breakdown, legend, "how it works" and
// "why does it work?", and the answer celebration. All words come from the lesson catalog.
import type { Geometry } from '../geometry';
import { type LessonView, type StepText, text } from '../lessons';
import type { Step } from '../lesson';
import { cssColor, zoneColor } from '../palette';
import { setHtml } from '../safe-html';
import type { Motion } from './motion';

const $ = (id: string) => document.getElementById(id)!;
/** At most this many re-renders of the carry table while a sweep counts every place. */
const BREAKDOWN_STEPS = 24;

/** What the panel's buttons and keys drive (the playback engine). */
export type LessonActions = {
  readonly index: number;
  goTo(step: number): void;
  setPlaying(on: boolean): void;
  toggle(): void;
  restart(): void;
};

export type LessonPanelOptions = {
  /** Reduced motion skips the confetti. */
  motion?: Motion;
  /** Fresh markup was rendered that may contain linked-highlight elements. */
  onRender?: () => void;
};

/** Keys that belong to a control (tabs, selects, fields) are not lesson shortcuts. */
const ownsKeys = (el: Element | null) => !!el?.closest('input, select, textarea, [role="tablist"], [contenteditable="true"]');

/**
 * `actions` is read lazily, so the panel can be created before the playback it controls. Keyboard shortcuts
 * (arrows, space, R) apply only while `active()` is true and focus is not in a text field or the view tabs.
 */
export const createLessonPanel = (actions: () => LessonActions, active: () => boolean, options: LessonPanelOptions = {}) => {
  const title = $('lesson-title'), caption = $('lesson-text'), progress = $('lesson-progress');
  const play = $('btn-play'), breakdown = $('breakdown'), equation = $('equation'), confetti = $('celebrate');
  const how = $('how-list'), why = $('why-body');
  let shownKey = '';

  const legend = $('legend');
  setHtml(legend, text().legend(6));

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
    if (!active() || ownsKeys(e.target as Element) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === ' ' && (e.target as Element).tagName !== 'BUTTON') { e.preventDefault(); actions().toggle(); }
    else if (e.key.toLowerCase() === 'r') actions().restart();
  });

  const celebrate = () => {
    if (!options.motion?.reduced) {
      confetti.replaceChildren();
      for (let i = 0; i < 60; i++) {
        const s = document.createElement('i');
        s.style.background = cssColor(zoneColor(i % 6));
        s.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
        s.style.setProperty('--dx', `${(Math.random() - 0.5) * 900}px`);
        s.style.setProperty('--dy', `${-200 - Math.random() * 400}px`);
        s.style.setProperty('--r', `${Math.random() * 720}deg`);
        s.style.animationDelay = `${Math.random() * 0.15}s`;
        confetti.appendChild(s);
      }
    }
    equation.classList.remove('boom'); void equation.offsetWidth; equation.classList.add('boom');
  };

  return {
    setSteps(steps: readonly Step[]) {
      progress.replaceChildren(...steps.map((_, i) => {
        const b = document.createElement('button');
        b.dataset.i = String(i);
        b.setAttribute('aria-label', `Go to step ${i + 1}`);
        return b;
      }));
    },
    /** Show a step's caption; steps after `maxStep` are disabled (the quiz hides the answer). */
    showStep(content: StepText, index: number, maxStep: number) {
      title.textContent = content.title;
      setHtml(caption, content.body);
      caption.classList.remove('fade'); void caption.offsetWidth; caption.classList.add('fade');
      shownKey = '';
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
    /** The carry table, re-rendered only when the counted columns, the answer masking or the picture change. */
    showColumns(geo: Geometry, columns: number, hideAnswer: boolean, view: LessonView) {
      // A one-sweep count over hundreds of places would rebuild the table every frame: step it instead.
      const Z = geo.zones.length, every = Math.ceil(Z / BREAKDOWN_STEPS);
      if (every > 1 && columns < Z) columns -= columns % every;
      const key = `${view}|${columns}|${hideAnswer}`;
      if (key === shownKey) return;
      shownKey = key;
      setHtml(breakdown, text().breakdown(geo, { columns, hideAnswer, view }));
      options.onRender?.();
    },
    /** Words that depend on the picture shown first, and on the problem. */
    setHowItWorks(view: LessonView) { setHtml(how, text().howItWorks(view)); },
    /** Words that depend on the problem: "why does it work?" and the place names of the colour legend. */
    setWhy(geo: Geometry) { setHtml(why, text().why(geo)); setHtml(legend, text().legend(6, geo.radix)); options.onRender?.(); },
    setGridTable(geo: Geometry) { setHtml($('grid-table'), text().gridTable(geo)); },
    celebrate,
  };
};
