// English lesson content: every sentence the lesson, the breakdown table, the quiz and the "why" panel show.
// Markup comes only from the `html` tag (interpolations are escaped); colours are classes (`ca`, `cb`, `z0`…
// plus `tint`), never inline styles, so the palette can change under the text.
import type { Geometry } from '../geometry';
import type { PartialProduct } from '../partials';
import { html, joinHtml, type SafeHtml } from '../safe-html';
import type { Catalog, LessonContext, LessonView } from './schema';

const ZONE_NAMES = [
  'Ones', 'Tens', 'Hundreds', 'Thousands', 'Ten-thousands',
  'Hundred-thousands', 'Millions', 'Ten-millions',
];
const zoneName = (z: number) => ZONE_NAMES[z] ?? `10^${z}`;
const lower = (z: number) => zoneName(z).toLowerCase();
/** Class index: the palette has 8 colours; larger places share the last. */
const zc = (z: number) => Math.min(Math.max(z, 0), ZONE_NAMES.length - 1);
const n = (x: number) => x.toLocaleString('en-US');

const A = (v: string | number) => html`<b class="ca">${v}</b>`;
const B = (v: string | number) => html`<b class="cb">${v}</b>`;
const tint = (z: number, content: string | number | SafeHtml) => html`<b class="z${zc(z)} tint">${content}</b>`;
const chip = (set: 'a' | 'b', v: string | number) => html`<span class="chip chip-${set}">${v}</span>`;
const bold = (v: string | number) => html`<b>${v}</b>`;

/** "a", "a and b", "a, b and c". */
const list = (items: readonly (SafeHtml | string)[]) =>
  items.length < 2 ? joinHtml(items)
    : html`${joinHtml(items.slice(0, -1), ', ')} and ${items[items.length - 1]}`;

/** Each digit with its place value: 47 → 40, 7. A zero stays, as 0. */
const placeValues = (digits: readonly number[]) => digits.map((d, i) => d * 10 ** (digits.length - 1 - i));

const words = {
  /** "4 tens" */
  digitIn: (d: number, place: number) => `${d} ${lower(place)}`,
};

const label = (p: PartialProduct) => {
  const base = `${words.digitIn(p.da, p.pa)} times ${words.digitIn(p.db, p.pb)} equals ${p.count} ${lower(p.zone)}`;
  return p.zone > 0 ? `${base}, which is ${n(p.value)}` : base;
};

const short = (p: PartialProduct) => `${p.da}×${p.db}`;

/** A focusable, linked partial product (hover or focus it and every view lights up its box). */
const partialButton = (p: PartialProduct, text: string = short(p)) =>
  html`<button type="button" class="pp z${zc(p.zone)}" data-pid="${p.id}" aria-label="${label(p)}">${text}</button>`;

const nonZero = (geo: Geometry, zone: number) => geo.partials.filter(p => p.zone === zone && p.count > 0);

/** The "write down / carry" sentence that ends a counting step in the stick and area views. */
const carryTail = (geo: Geometry, z: number) => {
  const c = geo.carries[z]!;
  const last = z === geo.zones.length - 1;
  return html`${c.carryIn ? html` Plus the carried ${tint(z, c.carryIn)} = ${bold(c.total)}.` : ''}${
    c.carryOut && !last ? html` That's more than 9, so keep ${bold(c.digit)} and carry ${bold(c.carryOut)} to the ${lower(z + 1)}.`
      : !last ? html` Write down ${bold(c.digit)}.`
        : html` This is the leftmost column — write ${bold(c.total)}.`}`;
};

const countSticks = (geo: Geometry, z: number) => {
  const c = geo.carries[z]!;
  const parts = nonZero(geo, z);
  const name = lower(z);
  const body = parts.length > 1
    ? html`The ${name} dots come from ${parts.length} crossings: ${list(parts.map(k => `${k.da}×${k.db} = ${k.count}`))} — ${tint(z, `${c.count} dots`)} in total.`
    : c.count === 0
      ? html`No lines cross in the ${name} spot (there's a 0 digit) — ${tint(z, '0 dots')}.`
      : html`Count the dots where the ${name} lines cross: ${tint(z, `${c.count} dot${c.count === 1 ? '' : 's'}`)}.`;
  return html`${body}${carryTail(geo, z)}`;
};

const countArea = (geo: Geometry, z: number) => {
  const c = geo.carries[z]!;
  const parts = nonZero(geo, z);
  const name = lower(z);
  const body = parts.length > 1
    ? html`The ${name} boxes hold ${list(parts.map(k => `${k.da} × ${k.db} = ${k.count}`))} — ${tint(z, `${c.count} ${name}`)} in all.`
    : parts.length === 1
      ? html`The ${name} box holds ${parts[0]!.da} × ${parts[0]!.db} = ${tint(z, `${c.count} ${name}`)}.`
      : html`The ${name} boxes are empty (a 0 digit makes 0) — ${tint(z, `0 ${name}`)}.`;
  return html`${body}${carryTail(geo, z)}`;
};

const countLattice = (geo: Geometry, z: number) => {
  const s = geo.strips[z]!;
  const last = z === geo.zones.length - 1;
  const digits = s.parts.map(q => q.digit);
  const sum = digits.length > 1 ? `${digits.join(' + ')} = ${s.sum}` : String(s.sum);
  const corner = geo.strips[z + 1]!;
  return html`Add the digits along the ${lower(z)} diagonal: ${tint(z, sum)}.${
    s.carryIn ? html` Plus the carried ${tint(z, s.carryIn)} = ${bold(s.total)}.` : ''}${
    s.carryOut && !last ? html` Keep ${bold(s.digit)} and carry ${bold(s.carryOut)} to the next diagonal.`
      : !last ? html` Write down ${bold(s.digit)}.`
        : html` Write down ${bold(s.digit)}.${corner.total ? html` The top-left corner adds ${bold(corner.total)} in front.` : ' Nothing is left in the top-left corner.'}`}`;
};

const COUNT = { sticks: countSticks, area: countArea, lattice: countLattice } as const;

const challenge = ({ geo, view }: LessonContext) => {
  const ab = html`${A(geo.a)} × ${B(geo.b)}`;
  return {
    sticks: html`Let's work out ${ab} — using nothing but lines and dots.`,
    area: html`Let's work out ${ab} by cutting a rectangle into boxes and adding up the boxes.`,
    lattice: html`Let's work out ${ab} by filling in a grid and adding along its diagonals.`,
  }[view];
};

const theAnswer = (geo: Geometry) => html`<b class="answer-inline">${geo.a} × ${geo.b} = ${n(geo.answer)}</b> (JavaScript check: ${n(geo.product)})`;

const answerBody = ({ geo, view }: LessonContext) => ({
  sticks: html`Read the digits left to right: ${theAnswer(geo)}.`,
  area: html`Add up all the boxes: ${joinHtml(
    geo.partials.filter(p => p.value > 0).sort((p, q) => q.value - p.value).map(p => tint(p.zone, n(p.value))), ' + ')} = ${theAnswer(geo)}.`,
  lattice: html`Read the digits around the edge, starting at the top-left: ${theAnswer(geo)}.`,
}[view]);

const howItems: Record<LessonView, [string, SafeHtml][]> = {
  sticks: [
    ['First number', html`each digit becomes a bundle of parallel lines. <em>23 → 2 lines, gap, 3 lines.</em>`],
    ['Second number', html`draw it the same way, crossing the first.`],
    ['Count crossings', html`dots of the same colour sit in the same place value.`],
    ['Carry & read', html`add columns right to left, carrying tens, then read the answer.`],
  ],
  area: [
    ['First number', html`split the width into its place values. <em>47 → 40 + 7</em>`],
    ['Second number', html`split the height the same way.`],
    ['Fill the boxes', html`each box is one partial product, coloured by its place value.`],
    ['Add & carry', html`boxes of one colour add together; carry tens, then read the answer.`],
  ],
  lattice: [
    ['First number', html`write one digit per column along the top.`],
    ['Second number', html`write one digit per row down the right-hand side.`],
    ['Fill the boxes', html`multiply the two digits: tens above the diagonal, ones below. <em>7 × 6 → 4 | 2</em>`],
    ['Add the diagonals', html`add along each diagonal, carrying to the next, then read round the edge.`],
  ],
};

const expansion = (digits: readonly number[]) => {
  const terms = placeValues(digits).filter(v => v > 0);
  return terms.length > 1 ? `(${terms.map(n).join(' + ')})` : String(terms[0] ?? 0);
};

const th = (scope: 'row' | 'col', text: string) => html`<th scope="${scope}">${text}</th>`;

export const en: Catalog = {
  locale: 'en',
  zoneName,

  step: {
    challenge: (_spec, ctx) => ({ title: 'The challenge', body: challenge(ctx) }),

    'draw-a': (_spec, { geo, view }) => ({
      title: { sticks: 'Step 1 · Draw the first number', area: 'Step 1 · Split the width', lattice: 'Step 1 · Write the first number across the top' }[view],
      body: view === 'sticks'
        ? html`Each digit of ${A(geo.a)} becomes a bundle of parallel lines: ${geo.digitsA.map(d => chip('a', d))}. A digit of 3 means 3 lines.${
          geo.digitsA.includes(0) ? html` A ${bold(0)} leaves an empty gap — no lines.` : ''}`
        : view === 'area'
          ? html`Split the width into the place values of ${A(geo.a)}: ${joinHtml(placeValues(geo.digitsA).map(v => chip('a', n(v))), ' + ')}. Each part gets its own column.${
            geo.digitsA.includes(0) ? html` A ${bold(0)} still gets a column, but everything in it is 0.` : ''}`
          : html`Write the digits of ${A(geo.a)} along the top, one per column: ${geo.digitsA.map(d => chip('a', d))}.${
            geo.digitsA.includes(0) ? html` A ${bold(0)} still gets a column.` : ''}`,
    }),

    'draw-b': (_spec, { geo, view }) => ({
      title: { sticks: 'Step 2 · Cross with the second number', area: 'Step 2 · Split the height', lattice: 'Step 2 · Write the second number down the side' }[view],
      body: view === 'sticks'
        ? html`Now draw ${B(geo.b)} the same way, crossing the first set: ${geo.digitsB.map(d => chip('b', d))}. Every crossing point is one dot.`
        : view === 'area'
          ? html`Split the height of ${B(geo.b)} the same way: ${joinHtml(placeValues(geo.digitsB).map(v => chip('b', n(v))), ' + ')}. Now every column meets every row in one box.`
          : html`Write the digits of ${B(geo.b)} down the right-hand side, one per row: ${geo.digitsB.map(d => chip('b', d))}. Each column meets each row in one box.`,
    }),

    count: (spec, { geo, view }) => ({
      title: `Step ${3 + spec.zone} · ${{ sticks: 'Count', area: 'Fill', lattice: 'Add' }[view]} the ${lower(spec.zone)}`,
      body: COUNT[view](geo, spec.zone),
    }),

    answer: (_spec, ctx) => ({ title: 'The answer', body: answerBody(ctx) }),
  },

  breakdown(geo, { columns, hideAnswer, view }) {
    const Z = geo.zones.length;
    const lattice = view === 'lattice';
    const cols = (lattice ? geo.strips.map(s => ({ zone: s.zone, count: s.sum, carryIn: s.carryIn, digit: s.digit, total: s.total }))
      : geo.carries.map(c => ({ zone: c.zone, count: c.count, carryIn: c.carryIn, digit: c.digit, total: c.total }))).reverse();
    const on = (z: number) => z < columns || (lattice && z === Z && columns >= Z);
    const cell = (z: number, cls: string, inner: string | SafeHtml | readonly SafeHtml[]) =>
      html`<td class="${cls} z${zc(z)}${on(z) ? ' on' : ''}" data-z="${z}">${inner}</td>`;
    const rowLabel = { sticks: 'Dots', area: 'Boxes', lattice: 'Diagonal' }[view];
    return html`<table class="breakdown">
    <tr><th></th>${cols.map(c => cell(c.zone, 'zhead', zoneName(c.zone).replace('Ten-', '10-').replace('Hundred-', '100-')))}</tr>
    <tr><th>${rowLabel}</th>${cols.map(c => cell(c.zone, 'zcount', String(c.count)))}</tr>
    <tr><th>Carry</th>${cols.map(c => cell(c.zone, 'zcarry', c.carryIn ? `+${c.carryIn}` : ''))}</tr>
    <tr class="digit-row"><th>Digit</th>${cols.map(c => {
      const shown = !lattice && c.zone === Z - 1 ? c.total : c.digit;
      return cell(c.zone, 'zdigit', hideAnswer || !on(c.zone) ? '?' : String(shown));
    })}</tr>
    <tr class="parts-row"><th>Made of</th>${cols.map(c => cell(c.zone, 'zparts', geo.partials.filter(p => p.zone === c.zone).map(p => partialButton(p))))}</tr>
  </table>`;
  },

  equation: (geo, showAnswer) => html`<span class="ca">${geo.a}</span><span class="op">×</span><span class="cb">${geo.b}</span><span class="op">=</span><span class="ans${showAnswer ? ' shown' : ''}">${showAnswer ? n(geo.answer) : '?'}</span>${
    showAnswer ? html`<span class="answer-check">JS check: ${n(geo.product)}</span>` : ''}`,

  circleReadout: (m, points) => html`<span>i</span><span class="op">→</span><span class="ca">i × ${m}</span><span class="op">mod</span><span class="cb">${points}</span>`,

  badge(geo, z, hideAnswer) {
    const c = geo.carries[z]!;
    const last = z === geo.zones.length - 1;
    if (hideAnswer) return html`<b>${c.count}</b><span>${zoneName(z)} dots</span>`;
    return html`<b>${last ? c.total : `${c.total} → ${c.digit}`}</b><span>${zoneName(z)}${c.carryOut && !last ? `, carry ${c.carryOut}` : ''}${c.carryIn ? ` (${c.count} + ${c.carryIn})` : ''}</span>`;
  },

  legend: zones => html`${Array.from({ length: Math.min(zones, 6) }, (_, z) =>
    html`<span class="legend-item"><i class="z${zc(z)}"></i>${zoneName(z)}</span>`)}`,

  howItWorks: view => html`<ol class="howto">${howItems[view].map(([head, text], i) =>
    html`<li><span class="n">${i + 1}</span><div><b class="${i === 0 ? 'ca' : i === 1 ? 'cb' : ''}">${head}</b> — ${text}</div></li>`)}</ol>`,

  why(geo) {
    const parts = geo.partials.filter(p => p.value > 0);
    const sample = parts.find(p => p.count > 0)!;
    const byZone = geo.carries.map(c => c.count > 0 ? tint(c.zone, `${n(c.count)} ${lower(c.zone)}`) : null).filter(Boolean).reverse();
    return html`<p>It's the <b>distributive property</b>, drawn. For ${geo.a} × ${geo.b}:</p>
      <div class="formula">${expansion(geo.digitsA)} × ${expansion(geo.digitsB)}<br/>= ${joinHtml(
        parts.map(p => partialButton(p, `${n(p.da * 10 ** p.pa)} × ${n(p.db * 10 ** p.pb)}`)), ' + ')}<br/>= ${joinHtml(
        parts.map(p => tint(p.zone, n(p.value))), ' + ')}<br/>= ${joinHtml(byZone as SafeHtml[], ' + ')} = ${n(geo.product)}</div>
      <p>When ${sample.da} lines cross ${sample.db} lines you get ${sample.da} × ${sample.db} = ${sample.count} crossings. Every bundle-meets-bundle region is one of those partial products, and its place value is the sum of the two digits' places.</p>
      <p class="muted small">Hover or focus a coloured product above, in the table, or in a picture to see the same piece everywhere.</p>`;
  },

  gridTable(geo) {
    const cell = (ia: number, ib: number) => geo.partials.find(p => p.ia === ia && p.ib === ib)!;
    const placeA = (ia: number) => words.digitIn(geo.digitsA[ia]!, geo.digitsA.length - 1 - ia);
    const placeB = (ib: number) => words.digitIn(geo.digitsB[ib]!, geo.digitsB.length - 1 - ib);
    return html`<table>
      <caption>Partial products of ${geo.a} × ${geo.b}. Each cell multiplies one digit of ${geo.a} (columns) by one digit of ${geo.b} (rows).</caption>
      <thead><tr><td></td>${geo.digitsA.map((_, ia) => th('col', placeA(ia)))}</tr></thead>
      <tbody>${geo.digitsB.map((_, ib) => html`<tr>${th('row', placeB(ib))}${geo.digitsA.map((__, ia) => html`<td>${label(cell(ia, ib))}</td>`)}</tr>`)}</tbody>
    </table>
    <table>
      <caption>Diagonals of ${geo.a} × ${geo.b}, lowest place first. Each diagonal adds the digits of its boxes, plus the carry from the one before; the answer is ${n(geo.answer)}.</caption>
      <thead><tr><td></td>${th('col', 'Digits added')}${th('col', 'Sum')}${th('col', 'Carry in')}${th('col', 'Digit written')}</tr></thead>
      <tbody>${geo.strips.map(s => html`<tr>${th('row', zoneName(s.zone))}<td>${s.parts.map(q => q.digit).join(' + ') || '0'}</td><td>${s.sum}</td><td>${s.carryIn}</td><td>${s.digit}</td></tr>`)}</tbody>
    </table>`;
  },

  viewLabel: (view, geo) => ({
    sticks: `Stick diagram of ${geo.a} × ${geo.b}`,
    area: `Area model of ${geo.a} × ${geo.b}`,
    lattice: `Lattice grid of ${geo.a} × ${geo.b}`,
  })[view],

  partial: { label, short },

  quiz: {
    allCounted: 'All columns counted — what is the answer?',
    correct: geo => `✅ Correct! ${geo.a} × ${geo.b} = ${geo.answer}. Press Check for the next one.`,
    wrongColumn: (geo, z) => html`Not quite — check the ${tint(z, lower(z))} column${geo.carries[z]?.carryIn ? ' (remember the carry!)' : ''}.`,
  },
};
