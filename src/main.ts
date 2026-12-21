// Wiring only: each module below owns its state and DOM; this connects them and draws frames.
import './style.css';
import { buildGeometry } from './geometry';
import { buildSteps, captionFor } from './lesson';
import type { LessonView } from './lessons';
import { mat4 } from './math';
import { createLabels } from './labels';
import { createNumberControls } from './controls';
import { cameraFor, DEFAULT_ORBIT, screenProjector, stickModel, type Orbit, type StickModel, type StickScene } from './views/sticks';
import { createAreaView } from './views/area-svg';
import { createLatticeView } from './views/lattice-svg';
import type { GridScene } from './views/grid';
import { createStage, type StageKind } from './app/stage';
import { createLoop } from './app/loop';
import { createPlayback } from './app/playback';
import { createOrbitControls } from './app/camera';
import { createQuiz, randomIn } from './app/quiz';
import { createLessonPanel } from './app/lesson-panel';
import { createCircleMode } from './app/circle-mode';
import { createViewSwitch } from './app/view-switch';
import { createFocusChannel } from './app/focus';
import { bindLinked } from './app/linked';
import { createHover } from './app/hover';
import { createMotion } from './app/motion';
import { createPaletteSetting } from './app/palette-setting';
import { readUrl, replaceUrl, withProblem, withView } from './app/url-state';
import { createDrawingNote } from './app/drawing-note';
import { createPerf, perfRequested } from './app/perf';
import { decimalProblem, type Problem } from './convolution';
import { gridAvailable } from './views/grid';
import { text } from './lessons';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const main = async () => {
  let model: StickModel;
  let problem: Problem;
  const perf = createPerf(perfRequested(location.href));
  let kind: StageKind = 'canvas2d', ready = false; // frames are skipped until the first problem is loaded
  const orbit: Orbit = { ...DEFAULT_ORBIT };
  // One reveal state drives every picture; the grid views also need to know whether answers are masked.
  const scene: StickScene & GridScene = {
    revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0, time: 0, viewProj: mat4.create(), hideAnswer: false,
  };
  const overlay = $('overlay');
  const labels = createLabels(overlay);

  // Every state change calls redraw(); the loop keeps running only while the frame reports it is animating.
  const loop = createLoop((now, dt) => perf.time('frame', () => frame(now, dt)));
  const redraw = () => loop.request();
  const motion = createMotion(redraw);
  const focus = createFocusChannel();
  const linked = bindLinked(document, focus);
  let lastProblemView: LessonView = 'sticks';
  /** The picture whose words the lesson uses: the circle has none, so it keeps the last problem picture's. */
  const lessonView = (): LessonView => (views.current === 'circle' ? lastProblemView : views.current);
  const views = createViewSwitch(({ view }) => {
    if (view !== 'circle') lastProblemView = view;
    showTag(); syncView(); panel.setHowItWorks(lessonView()); refreshCaption(); redraw();
  });
  const camera = createOrbitControls({ orbit, overlay, active: () => views.has('sticks'), onChange: redraw });
  $('btn-home').addEventListener('click', camera.reset);
  const hover = createHover({ pick: labels.pick, active: () => views.has('sticks'), onFocus: focus.focusCluster });
  focus.subscribe(id => { labels.setLinked(id); redraw(); });
  const tag = $('renderer-tag');
  const showTag = () => {
    const v = views.current;
    tag.textContent = v === 'area' || v === 'lattice' ? 'SVG · 2D' : kind !== 'webgpu' ? '2D mode' : v === 'circle' ? 'WebGPU · circle' : 'WebGPU · 3D';
  };
  const note = createDrawingNote($('draw-note'));
  const stage = await createStage($<HTMLCanvasElement>('canvas'), {
    onChange: k => { kind = k; showTag(); if (model) note.update(model.geo, k); redraw(); },
    onCanvas: c => { camera.bind(c); hover.bind(c); },
  }, perf.enabled ? { onGpuTime: ms => perf.record('gpu-pass', ms) } : {});
  kind = stage.kind;
  camera.bind(stage.canvas);
  hover.bind(stage.canvas);
  showTag();
  const areaView = createAreaView($<HTMLElement>('area-svg') as unknown as SVGSVGElement);
  const latticeView = createLatticeView($<HTMLElement>('lattice-svg') as unknown as SVGSVGElement);
  createPaletteSetting($<HTMLInputElement>('palette-safe'), () => { if (model) stage.sticks.setModel(model); redraw(); });

  // ---------------------------------------------------------------- lesson
  const panel = createLessonPanel(() => playback, () => views.current !== 'circle', { motion, onRender: linked.refresh });
  const pickProblem = (p: Problem) => { quiz.exit(); setProblem(p); };
  const controls = createNumberControls({
    inputA: $('num-a'), inputB: $('num-b'), equation: $('equation'),
    mode: $<HTMLSelectElement>('mode-select'), radix: $<HTMLSelectElement>('radix-select'), hint: $('problem-hint'), error: $('problem-error'),
    presets: Array.from(document.querySelectorAll<HTMLButtonElement>('.problem-presets button')),
  }, pickProblem);
  $('btn-random').addEventListener('click', () => pickProblem(randomIn(problem.mode, problem.radix ?? 2)));
  const showCaption = (i: number) => panel.showStep(captionFor(playback.steps[i]!, model.geo, lessonView()), i, playback.maxStep);
  /** The same step in another picture's words (the step, and so the learner's place, is unchanged). */
  const refreshCaption = () => { if (ready) showCaption(playback.index); };
  const playback = createPlayback(scene, steps => steps.length - (quiz.hidesAnswer ? 2 : 1), {
    onStep(i, prev) {
      const step = playback.steps[i]!;
      showCaption(i);
      labels.updateText(model.geo, quiz.hidesAnswer);
      controls.renderEquation(model.geo, step.target.showAnswer);
      if (step.target.showAnswer && i !== prev) panel.celebrate();
      quiz.onStep(i, playback.maxStep);
      redraw();
    },
    onPlaying(on) { panel.setPlaying(on); redraw(); },
  }, () => motion.reduced);
  const quiz = createQuiz({
    toggle: $('btn-quiz'), card: $('quiz-card'), form: $('quiz-form'),
    input: $('quiz-input'), feedback: $('quiz-feedback'), streak: $('quiz-streak'),
  }, {
    geo: () => model.geo,
    newProblem: (a, b) => setProblem(decimalProblem(a, b), false),
    lastStep: () => playback.steps.length - 1,
    goTo: playback.goTo,
    pause: () => playback.setPlaying(false),
    onExit: () => playback.goTo(playback.index),
  });

  /** `p` must already be within its mode's limits (controls, URL state and the quiz all clamp). */
  const setProblem = (p: Problem, autoplay = !motion.reduced) => {
    problem = p;
    controls.setValues(p);
    const geo = perf.time('geometry', () => buildGeometry(p.a, p.b, p.radix));
    model = perf.time('stick-model', () => stickModel(geo));
    perf.time('upload', () => stage.sticks.setModel(model));
    areaView.setModel(geo);
    latticeView.setModel(geo);
    note.update(geo, kind);
    focus.focusCluster(null);
    quiz.reset();
    replaceUrl(withProblem(location.href, p));
    labels.setGeometry(geo);
    panel.setWhy(geo);
    panel.setGridTable(geo);
    const steps = buildSteps(geo);
    panel.setSteps(steps);
    playback.load(steps, geo.zones, autoplay);
    // Last: a picture that cannot show this problem switches to the sticks, which re-captions the new steps.
    views.setAvailability({
      ...(gridAvailable(geo, 'area') ? {} : { area: text().viewUnavailable('area', geo) }),
      ...(gridAvailable(geo, 'lattice') ? {} : { lattice: text().viewUnavailable('lattice', geo) }),
    });
  };

  // ---------------------------------------------------------------- circle and view URL
  let urlTimer = 0;
  const syncView = () => { clearTimeout(urlTimer); replaceUrl(withView(location.href, views.current, circle.state, views.compare)); };
  // Dragging a slider fires an event per frame; browsers throttle history.replaceState, so settle first.
  const syncViewSoon = () => { clearTimeout(urlTimer); urlTimer = window.setTimeout(syncView, 250); };
  const circle = createCircleMode({ onUrlChange: syncViewSoon, onChange: redraw });

  // ---------------------------------------------------------------- frame
  // The stick diagram and the circle draw on the same canvas (and, with WebGPU, the same device); the grid
  // views are SVG. All problem views read one reveal state, so they animate on one timeline.
  const frame = (now: number, dt: number): boolean => {
    if (!ready) return false;
    if (views.has('circle')) {
      const sweeping = circle.tick(dt);
      stage.circle.render(circle.state);
      return sweeping;
    }
    const moving = playback.tick(dt);
    scene.time = motion.reduced ? 0 : now;
    scene.hideAnswer = quiz.hidesAnswer;
    let pulsing = false;
    if (views.has('sticks')) {
      const { clientWidth: w, clientHeight: h } = stage.canvas;
      if (w && h) scene.viewProj = cameraFor(model.geo, orbit, w / h);
      stage.sticks.render(scene);
      labels.project(model.geo, scene, screenProjector(scene.viewProj, w, h));
      pulsing = !motion.reduced && scene.focusAmt > 0 && !!model.geo.zones[scene.focusZone]; // the focused zone's dots pulse
    }
    if (views.has('area')) areaView.render(scene);
    if (views.has('lattice')) latticeView.render(scene);
    const current = playback.steps[playback.index]!;
    panel.showColumns(model.geo, Math.min(current.columns, Math.floor(scene.zonesShown)), quiz.hidesAnswer, lessonView());
    return moving || pulsing;
  };

  const initial = readUrl(location.href);
  views.restore(initial.view, initial.compare);
  if (initial.view !== 'circle') lastProblemView = initial.view;
  if (initial.circle) circle.restore(initial.circle.multiplier, initial.circle.pointCount);
  setProblem(initial.problem);
  panel.setHowItWorks(lessonView());
  showTag();
  ready = true;
  redraw();
};

main();
