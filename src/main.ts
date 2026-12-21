// Wiring only: each module below owns its state and DOM; this connects them and draws frames.
import './style.css';
import { buildGeometry } from './geometry';
import { buildSteps } from './lesson';
import { mat4 } from './math';
import { createLabels } from './labels';
import { createNumberControls } from './controls';
import { cameraFor, DEFAULT_ORBIT, screenProjector, stickModel, type Orbit, type StickModel, type StickScene } from './views/sticks';
import { createStage, type StageKind } from './app/stage';
import { createLoop } from './app/loop';
import { createPlayback } from './app/playback';
import { createOrbitControls } from './app/camera';
import { createQuiz, randomProblem } from './app/quiz';
import { createLessonPanel } from './app/lesson-panel';
import { createCircleMode } from './app/circle-mode';
import { createViewSwitch } from './app/view-switch';
import { readUrl, replaceUrl, withProblem, withView } from './app/url-state';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const operand = (n: number) => Math.min(Math.max(Math.floor(n) || 1, 1), 9999);

const main = async () => {
  let model: StickModel;
  let kind: StageKind = 'canvas2d', ready = false; // frames are skipped until the first problem is loaded
  const orbit: Orbit = { ...DEFAULT_ORBIT };
  const scene: StickScene = { revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0, time: 0, viewProj: mat4.create() };
  const overlay = $('overlay');
  const labels = createLabels(overlay);

  // Every state change calls redraw(); the loop keeps running only while the frame reports it is animating.
  const loop = createLoop((now, dt) => frame(now, dt));
  const redraw = () => loop.request();
  const views = createViewSwitch(() => { showTag(); syncView(); redraw(); });
  const sticksShown = () => views.current === 'sticks';
  const camera = createOrbitControls({ orbit, overlay, active: sticksShown, onChange: redraw });
  $('btn-home').addEventListener('click', camera.reset);
  const tag = $('renderer-tag');
  const showTag = () => {
    tag.textContent = kind !== 'webgpu' ? '2D mode' : views.current === 'circle' ? 'WebGPU · circle' : 'WebGPU · 3D';
  };
  const stage = await createStage($<HTMLCanvasElement>('canvas'), {
    onChange: k => { kind = k; showTag(); redraw(); },
    onCanvas: camera.bind,
  });
  kind = stage.kind;
  camera.bind(stage.canvas);
  showTag();

  // ---------------------------------------------------------------- lesson
  const panel = createLessonPanel(() => playback, sticksShown);
  const pickProblem = (a: number, b: number) => { quiz.exit(); setProblem(a, b); };
  const controls = createNumberControls($('num-a'), $('num-b'), $('equation'), pickProblem,
    Array.from(document.querySelectorAll<HTMLButtonElement>('.presets button[data-p]')));
  $('btn-random').addEventListener('click', () => pickProblem(...randomProblem()));
  const playback = createPlayback(scene, steps => steps.length - (quiz.hidesAnswer ? 2 : 1), {
    onStep(i, prev) {
      const step = playback.steps[i]!;
      panel.showStep(step, i, playback.maxStep);
      labels.updateText(model.geo, quiz.hidesAnswer);
      controls.renderEquation(model.geo, step.target.showAnswer);
      if (step.target.showAnswer && i !== prev) panel.celebrate();
      quiz.onStep(i, playback.maxStep);
      redraw();
    },
    onPlaying(on) { panel.setPlaying(on); redraw(); },
  });
  const quiz = createQuiz({
    toggle: $('btn-quiz'), card: $('quiz-card'), form: $('quiz-form'),
    input: $('quiz-input'), feedback: $('quiz-feedback'), streak: $('quiz-streak'),
  }, {
    geo: () => model.geo,
    newProblem: (a, b) => setProblem(a, b, false),
    lastStep: () => playback.steps.length - 1,
    goTo: playback.goTo,
    pause: () => playback.setPlaying(false),
    onExit: () => playback.goTo(playback.index),
  });

  const setProblem = (a: number, b: number, autoplay = true) => {
    a = operand(a); b = operand(b);
    controls.setValues(a, b);
    const geo = buildGeometry(a, b);
    model = stickModel(geo);
    stage.sticks.setModel(model);
    quiz.reset();
    replaceUrl(withProblem(location.href, a, b));
    labels.setGeometry(geo);
    const steps = buildSteps(geo);
    panel.setSteps(steps);
    playback.load(steps, geo.zones, autoplay);
  };

  // ---------------------------------------------------------------- circle
  let urlTimer = 0;
  const syncView = () => { clearTimeout(urlTimer); replaceUrl(withView(location.href, views.current, circle.state)); };
  // Dragging a slider fires an event per frame; browsers throttle history.replaceState, so settle first.
  const syncViewSoon = () => { clearTimeout(urlTimer); urlTimer = window.setTimeout(syncView, 250); };
  const circle = createCircleMode({ onUrlChange: syncViewSoon, onChange: redraw });

  // ---------------------------------------------------------------- frame
  // Both views draw on the same canvas (and, with WebGPU, the same device); the switch only picks which one.
  const frame = (now: number, dt: number): boolean => {
    if (!ready) return false;
    if (views.current === 'circle') {
      const sweeping = circle.tick(dt);
      stage.circle.render(circle.state);
      return sweeping;
    }
    const moving = playback.tick(dt);
    scene.time = now;
    const { clientWidth: w, clientHeight: h } = stage.canvas;
    if (w && h) scene.viewProj = cameraFor(model.geo, orbit, w / h);
    stage.sticks.render(scene);
    const current = playback.steps[playback.index]!;
    panel.showColumns(model.geo, Math.min(current.columns, Math.floor(scene.zonesShown)), quiz.hidesAnswer);
    labels.project(model.geo, scene, screenProjector(scene.viewProj, w, h));
    const pulsing = scene.focusAmt > 0 && !!model.geo.zones[scene.focusZone]; // the focused zone's dots pulse
    return moving || pulsing;
  };

  const initial = readUrl(location.href);
  setProblem(...initial.problem);
  if (initial.circle) {
    circle.restore(initial.circle.multiplier, initial.circle.pointCount);
    views.set('circle');
  }
  ready = true;
  redraw();
};

main();
