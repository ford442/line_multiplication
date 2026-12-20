import './style.css';
import { buildGeometry, type Geometry, zoneColor, zoneName, cssColor, ZONE_COLORS } from './geometry';
import { buildSteps, renderBreakdown, type Step } from './lesson';
import { createCanvas2DRenderer, type Renderer, type SceneState } from './renderer';
import { createWebGPURenderer, startRenderLoop } from './gpu';
import { createLabels } from './labels';
import { createCircleControls, createNumberControls } from './controls';
import {
  type CircleState, DEFAULT_MULTIPLIER, DEFAULT_POINTS, MAX_MULTIPLIER, MIN_MULTIPLIER, clampMultiplier, clampPointCount,
} from './circle';

type View = 'sticks' | 'circle';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const main = async () => {
  let stageCanvas = $<HTMLCanvasElement>('canvas');
  const rendererTag = $('renderer-tag');
  let current: Renderer | null = null;
  let view: View = 'sticks';
  // Stable handle for the labels and frame loop; the backing renderer can be swapped underneath it.
  let currentGeo: Geometry | null = null;
  const R: Renderer = {
    get kind() { return current?.kind ?? 'canvas2d'; },
    setGeometry: g => { currentGeo = g; current?.setGeometry(g); },
    render: s => current?.render(s),
    renderCircle: c => current?.renderCircle(c),
    toScreen: (x, y) => current?.toScreen(x, y) ?? null,
    resize: () => current?.resize(),
  };
  const tagRenderer = () => {
    rendererTag.textContent = R.kind !== 'webgpu' ? '2D mode' : view === 'circle' ? 'WebGPU · circle' : 'WebGPU · 3D';
  };
  let bindCanvas: (el: HTMLCanvasElement) => void = () => {};
  const resizeObserver = new ResizeObserver(() => R.resize());

  const useCanvas2D = () => {
    // A canvas that has had getContext('webgpu') called can't switch to 2d — swap it out.
    const fresh = stageCanvas.cloneNode() as HTMLCanvasElement;
    stageCanvas.replaceWith(fresh);
    stageCanvas = fresh;
    current = createCanvas2DRenderer(fresh);
    if (currentGeo) current.setGeometry(currentGeo);
    bindCanvas(fresh);
    current.resize();
    tagRenderer();
  };

  try { current = await createWebGPURenderer(stageCanvas, useCanvas2D); } catch (e) { console.warn('WebGPU init failed', e); }
  if (!current) useCanvas2D();
  tagRenderer();

  const inputA = $<HTMLInputElement>('num-a');
  const inputB = $<HTMLInputElement>('num-b');
  const overlay = $('overlay');
  const equation = $('equation');
  const breakdown = $('breakdown');
  const lessonTitle = $('lesson-title');
  const lessonText = $('lesson-text');
  const progress = $('lesson-progress');
  const btnPlay = $<HTMLButtonElement>('btn-play');
  const quizCard = $('quiz-card');
  const quizInput = $<HTMLInputElement>('quiz-input');
  const quizFeedback = $('quiz-feedback');
  const quizStreak = $('quiz-streak');
  const btnQuiz = $<HTMLButtonElement>('btn-quiz');

  // Legend
  $('legend').innerHTML = ZONE_COLORS.slice(0, 6).map((c, z) =>
    `<span class="legend-item"><i style="background:${cssColor(c)};box-shadow:0 0 10px ${cssColor(c, .7)}"></i>${zoneName(z)}</span>`).join('');

  // ---------------------------------------------------------------- state
  let geo: Geometry;
  let steps: Step[] = [];
  let stepIdx = 0;
  let playing = false;
  let advancing = false;
  let settledFor = 0;
  let displayedColumns = -1;
  let quiz = false, solved = false, streak = 0;
  const scene: SceneState = { revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0, time: 0, yaw: 0, pitch: 1.05, zoom: 1 };
  const labels = createLabels(overlay, R);
  const controls = createNumberControls(inputA, inputB, equation, (a, b) => {
    if (quiz) setQuiz(false);
    setProblem(a, b);
  });

  // ---------------------------------------------------------------- views
  // Both views draw on the same canvas through the same renderer (and, for WebGPU, the same device).
  // Switching only changes which scene the frame loop renders; nothing is rebuilt.
  const circle: CircleState = { multiplier: DEFAULT_MULTIPLIER, pointCount: DEFAULT_POINTS, phase: 0 };
  let circleAnimating = false, circleDir = 1, circleSpeed = 0.5;

  const syncUrl = () => {
    const url = new URL(location.href);
    if (view === 'circle') {
      url.searchParams.set('view', 'circle');
      url.searchParams.set('m', String(+circle.multiplier.toFixed(2)));
      url.searchParams.set('n', String(circle.pointCount));
    } else {
      ['view', 'm', 'n'].forEach(k => url.searchParams.delete(k));
    }
    history.replaceState(null, '', url);
  };
  // Dragging a slider fires an event per frame; browsers throttle history.replaceState, so settle first.
  let urlTimer = 0;
  const syncUrlSoon = () => { clearTimeout(urlTimer); urlTimer = window.setTimeout(syncUrl, 250); };

  const circleControls = createCircleControls($('circle-controls'), $('circle-readout'), circle, {
    onMultiplier: m => { circle.multiplier = m; setCircleAnimating(false); syncUrlSoon(); },
    onPoints: n => { circle.pointCount = n; syncUrlSoon(); },
    onAnimate: on => setCircleAnimating(on),
    onSpeed: v => { circleSpeed = v; },
  });
  const setCircleAnimating = (on: boolean) => {
    const wasOn = circleAnimating;
    circleAnimating = on;
    circleControls.setAnimating(on);
    if (wasOn && !on) syncUrlSoon(); // record where the sweep stopped
  };
  const stepCircle = (dt: number) => {
    if (!circleAnimating) return;
    // Sweep up and down so the morph never jumps.
    let m = circle.multiplier + circleDir * circleSpeed * dt;
    if (m >= MAX_MULTIPLIER) { m = MAX_MULTIPLIER; circleDir = -1; }
    else if (m <= MIN_MULTIPLIER) { m = MIN_MULTIPLIER; circleDir = 1; }
    circle.multiplier = m;
    circle.phase = (circle.phase + dt * 0.02) % 1; // slow colour drift while it moves
    circleControls.setValues(circle);
  };

  const viewButtons: Record<View, HTMLElement> = { sticks: $('view-sticks'), circle: $('view-circle') };
  const setView = (v: View) => {
    if (v === view) return;
    view = v;
    document.body.dataset.view = v;
    (Object.keys(viewButtons) as View[]).forEach(k => viewButtons[k].setAttribute('aria-pressed', String(k === v)));
    tagRenderer();
    clearTimeout(urlTimer);
    syncUrl();
  };
  viewButtons.sticks.addEventListener('click', () => setView('sticks'));
  viewButtons.circle.addEventListener('click', () => setView('circle'));

  const maxStep = () => (quiz && !solved ? steps.length - 2 : steps.length - 1);

  const setProblem = (a: number, b: number, opts: { autoplay?: boolean } = {}) => {
    a = Math.min(Math.max(Math.floor(a) || 1, 1), 9999);
    b = Math.min(Math.max(Math.floor(b) || 1, 1), 9999);
    controls.setValues(a, b);
    geo = buildGeometry(a, b);
    steps = buildSteps(geo);
    R.setGeometry(geo);
    Object.assign(scene, { revealA: 0, revealB: 0, zonesShown: 0, focusZone: -1, focusAmt: 0 });
    solved = false;
    quizInput.value = ''; quizFeedback.textContent = ''; quizFeedback.className = 'quiz-feedback';
    const url = new URL(location.href);
    url.searchParams.set('a', String(a));
    url.searchParams.set('b', String(b));
    if (/^#\d+x\d+$/.test(url.hash)) url.hash = '';
    history.replaceState(null, '', url);
    document.querySelectorAll<HTMLButtonElement>('.presets button').forEach(btn =>
      btn.classList.toggle('active', btn.dataset.p === `${a}x${b}`));

    labels.setGeometry(geo);

    progress.innerHTML = steps.map((_, i) => `<button data-i="${i}" aria-label="Go to step ${i + 1}"></button>`).join('');
    goTo(0);
    setPlaying(opts.autoplay ?? true);
  };

  const goTo = (i: number) => {
    const prev = stepIdx;
    stepIdx = Math.min(Math.max(i, 0), maxStep());
    const s = steps[stepIdx]!;
    lessonTitle.textContent = s.title;
    lessonText.innerHTML = s.html;
    lessonText.classList.remove('fade'); void lessonText.offsetWidth; lessonText.classList.add('fade');
    displayedColumns = -1;
    labels.updateText(geo, quiz && !solved);
    progress.querySelectorAll('button').forEach((b, k) => {
      b.classList.toggle('done', k < stepIdx);
      b.classList.toggle('cur', k === stepIdx);
      (b as HTMLButtonElement).disabled = k > maxStep();
    });
    // stepping backwards rewinds the drawing instantly
    if (stepIdx < prev) {
      scene.revealA = Math.min(scene.revealA, s.target.revealA);
      scene.revealB = Math.min(scene.revealB, s.target.revealB);
      scene.zonesShown = Math.min(scene.zonesShown, s.target.zonesShown);
    }
    if (s.target.focusZone >= 0) scene.focusZone = s.target.focusZone;
    settledFor = 0;
    advancing = true;
    controls.renderEquation(geo, !!steps[stepIdx]?.target.showAnswer);
    if (s.target.showAnswer && stepIdx !== prev) celebrate();
    if (quiz && stepIdx === maxStep() && !solved) {
      quizFeedback.textContent = 'All columns counted — what is the answer?';
      quizInput.focus({ preventScroll: true });
    }
  };

  const setPlaying = (p: boolean) => {
    playing = p;
    if (!p) advancing = false;
    btnPlay.textContent = p ? '❚❚' : '▶';
    btnPlay.setAttribute('aria-label', p ? 'Pause' : 'Play');
    btnPlay.classList.toggle('on', p);
  };

  // ---------------------------------------------------------------- celebration
  const celebrate = () => {
    const box = $('celebrate');
    box.innerHTML = '';
    for (let i = 0; i < 60; i++) {
      const s = document.createElement('i');
      const c = ZONE_COLORS[i % 6]!;
      s.style.background = cssColor(c);
      s.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
      s.style.setProperty('--dx', `${(Math.random() - 0.5) * 900}px`);
      s.style.setProperty('--dy', `${-200 - Math.random() * 400}px`);
      s.style.setProperty('--r', `${Math.random() * 720}deg`);
      s.style.animationDelay = `${Math.random() * 0.15}s`;
      box.appendChild(s);
    }
    equation.classList.remove('boom'); void equation.offsetWidth; equation.classList.add('boom');
  };

  // ---------------------------------------------------------------- quiz
  const randomProblem = (): [number, number] => {
    const r = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
    return Math.random() < 0.7 ? [r(11, 99), r(11, 99)] : [r(101, 399), r(11, 99)];
  };
  const setQuiz = (on: boolean) => {
    quiz = on;
    btnQuiz.setAttribute('aria-pressed', String(on));
    btnQuiz.textContent = on ? '✕ Exit quiz' : '🧠 Quiz me';
    quizCard.hidden = !on;
    document.body.classList.toggle('quiz-mode', on);
    if (on) { const [a, b] = randomProblem(); setProblem(a, b, { autoplay: false }); }
    else goTo(stepIdx);
  };
  $('quiz-form').addEventListener('submit', e => {
    e.preventDefault();
    if (solved) { const [a, b] = randomProblem(); setProblem(a, b, { autoplay: false }); quizInput.focus(); return; }
    const guess = Number(quizInput.value);
    if (!quizInput.value) return;
    if (guess === geo.answer) {
      solved = true; streak++;
      quizFeedback.textContent = `✅ Correct! ${geo.a} × ${geo.b} = ${geo.answer}. Press Check for the next one.`;
      quizFeedback.className = 'quiz-feedback good';
      goTo(steps.length - 1);
    } else {
      streak = 0;
      // Find the first column the guess gets wrong (from the right) to give a useful hint.
      const want = String(geo.answer).split('').reverse();
      const got = String(Math.abs(guess)).split('').reverse();
      const bad = want.findIndex((d, k) => got[k] !== d);
      const z = Math.min(bad < 0 ? 0 : bad, geo.zones.length - 1);
      quizFeedback.innerHTML = `Not quite — check the <b style="color:${cssColor(zoneColor(z))}">${zoneName(z).toLowerCase()}</b> column` +
        (geo.carries[z]?.carryIn ? ' (remember the carry!)' : '') + '.';
      quizFeedback.className = 'quiz-feedback bad';
      quizCard.classList.remove('shake'); void quizCard.offsetWidth; quizCard.classList.add('shake');
      // show them that column
      goTo(Math.min(3 + z, maxStep()));
      setPlaying(false);
    }
    quizStreak.textContent = String(streak);
  });

  // ---------------------------------------------------------------- inputs
  document.querySelectorAll<HTMLButtonElement>('.presets button').forEach(b =>
    b.addEventListener('click', () => {
      if (quiz) setQuiz(false);
      const [a, c] = b.dataset.p?.split('x') ?? [];
      if (a === undefined || c === undefined) return;
      setProblem(Number(a), Number(c));
    }));
  $('btn-random').addEventListener('click', () => { if (quiz) setQuiz(false); const [a, b] = randomProblem(); setProblem(a, b); });
  btnQuiz.addEventListener('click', () => setQuiz(!quiz));
  $('btn-prev').addEventListener('click', () => { setPlaying(false); goTo(stepIdx - 1); });
  $('btn-next').addEventListener('click', () => { setPlaying(false); goTo(stepIdx + 1); });
  $('btn-restart').addEventListener('click', () => {
    Object.assign(scene, { revealA: 0, revealB: 0, zonesShown: 0, focusAmt: 0 });
    goTo(0); setPlaying(true);
  });
  btnPlay.addEventListener('click', () => {
    if (!playing && stepIdx >= maxStep()) { Object.assign(scene, { revealA: 0, revealB: 0, zonesShown: 0 }); goTo(0); }
    setPlaying(!playing);
  });
  progress.addEventListener('click', e => {
    const t = (e.target as HTMLElement).closest('button');
    if (t && !t.disabled) { setPlaying(false); goTo(Number(t.dataset.i)); }
  });
  window.addEventListener('keydown', e => {
    if (view !== 'sticks' || (e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 'ArrowRight') { setPlaying(false); goTo(stepIdx + 1); }
    else if (e.key === 'ArrowLeft') { setPlaying(false); goTo(stepIdx - 1); }
    else if (e.key === ' ') { e.preventDefault(); btnPlay.click(); }
    else if (e.key.toLowerCase() === 'r') $('btn-restart').click();
  });

  // camera: drag to orbit, wheel to zoom
  let drag: { x: number; y: number; yaw: number; pitch: number } | null = null;
  let cameraSnapTimeout = 0;
  const snapOverlay = () => {
    clearTimeout(cameraSnapTimeout);
    overlay.classList.add('orbiting');
    cameraSnapTimeout = window.setTimeout(() => {
      if (!drag) overlay.classList.remove('orbiting');
    }, 250);
  };
  let unbindCanvas: AbortController | null = null;
  bindCanvas = el => {
    unbindCanvas?.abort();
    unbindCanvas = new AbortController();
    const { signal } = unbindCanvas;
    drag = null;
    resizeObserver.disconnect();
    resizeObserver.observe(el);
    el.addEventListener('pointerdown', e => {
      if (view !== 'sticks' || !e.isPrimary || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, yaw: scene.yaw, pitch: scene.pitch };
      el.setPointerCapture(e.pointerId);
      document.body.classList.add('dragged');
      overlay.classList.add('orbiting');
    }, { signal });
    el.addEventListener('pointermove', e => {
      if (!drag) return;
      scene.yaw = drag.yaw - (e.clientX - drag.x) * 0.006;
      scene.pitch = Math.min(Math.max(drag.pitch + (e.clientY - drag.y) * 0.005, 0.35), 1.52);
    }, { signal });
    const endDrag = () => { drag = null; overlay.classList.remove('orbiting'); };
    el.addEventListener('pointerup', endDrag, { signal });
    el.addEventListener('pointercancel', endDrag, { signal });
    el.addEventListener('lostpointercapture', endDrag, { signal });
    el.addEventListener('wheel', e => {
      if (view !== 'sticks') return; // let the page scroll
      e.preventDefault();
      snapOverlay();
      scene.zoom = Math.min(Math.max(scene.zoom * Math.exp(-e.deltaY * 0.0012), 0.5), 4);
    }, { passive: false, signal });
    el.addEventListener('dblclick', () => { if (view === 'sticks') resetCamera(); }, { signal });
  };
  const resetCamera = () => { snapOverlay(); scene.yaw = 0; scene.pitch = 1.05; scene.zoom = 1; };
  $('btn-home').addEventListener('click', resetCamera);

  bindCanvas(stageCanvas);
  R.resize();

  // Moving the window between displays (or browser zoom) changes devicePixelRatio without resizing the box.
  const watchDevicePixelRatio = () => {
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    mq.addEventListener('change', () => { R.resize(); watchDevicePixelRatio(); }, { once: true });
  };
  watchDevicePixelRatio();

  // ---------------------------------------------------------------- loop
  const approach = (v: number, t: number, step: number) => (v < t ? Math.min(v + step, t) : Math.max(v - step, t));
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    scene.time = now;
    if (view === 'circle') { stepCircle(dt); R.renderCircle(circle); return; }
    const s = steps[stepIdx]!;
    if (s && (playing || advancing)) {
      const t = s.target;
      scene.revealA = approach(scene.revealA, t.revealA, dt / 1.6);
      scene.revealB = approach(scene.revealB, t.revealB, dt / 1.6);
      const zc = geo.zones[Math.floor(scene.zonesShown)]?.count ?? 1;
      scene.zonesShown = approach(scene.zonesShown, t.zonesShown, dt / (0.5 + Math.min(zc, 30) * 0.06));
      const fTarget = t.focusZone >= 0 ? 1 : 0;
      scene.focusAmt += (fTarget - scene.focusAmt) * Math.min(dt * 5, 1);
      if (Math.abs(scene.focusAmt - fTarget) < 0.01) scene.focusAmt = fTarget;

      const settled = scene.revealA === t.revealA && scene.revealB === t.revealB && scene.zonesShown === t.zonesShown && scene.focusAmt === fTarget;
      if (settled) advancing = false;
      if (playing && settled) settledFor += dt * 1000;
      if (playing && settled && settledFor > s.duration * 0.55) {
        if (stepIdx < maxStep()) goTo(stepIdx + 1);
        else setPlaying(false);
      }
    }

    R.render(scene);
    const columns = Math.min(s.columns, Math.floor(scene.zonesShown));
    if (columns !== displayedColumns) {
      displayedColumns = columns;
      breakdown.innerHTML = renderBreakdown(geo, columns, quiz && !solved);
    }

    labels.project(geo, scene);
  };

  const params = new URLSearchParams(location.search);
  const fromHash = location.hash.match(/^#(\d+)x(\d+)$/);
  if (params.has('a') || params.has('b')) setProblem(Number(params.get('a') ?? 23), Number(params.get('b') ?? 12));
  else if (fromHash) setProblem(Number(fromHash[1]!), Number(fromHash[2]!));
  else setProblem(23, 12);
  if (params.get('view') === 'circle') {
    circle.multiplier = clampMultiplier(params.has('m') ? Number(params.get('m')) : DEFAULT_MULTIPLIER);
    circle.pointCount = clampPointCount(params.has('n') ? Number(params.get('n')) : DEFAULT_POINTS);
    circleControls.setValues(circle);
    setView('circle');
  }
  startRenderLoop(frame);
};

main();
