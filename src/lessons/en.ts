// English lesson content: every sentence the lesson, the breakdown table, the quiz and the "why" panel show.
// Markup comes only from the `html` tag (interpolations are escaped); colours are classes (`ca`, `cb`, `z0`…
// plus `tint`), never inline styles, so the palette can change under the text.
import type { Geometry } from '../geometry';
import { partialValue, type PartialProduct } from '../partials';
import { html, joinHtml, type SafeHtml } from '../safe-html';
import { digitText, digitsOf, formatDigits, formatPoly, formatTerm, LIMITS, placeValue } from '../convolution';
import { zoneIndex } from '../palette';
import type { Catalog, LessonContext, LessonView } from './schema';

const ZONE_NAMES = [
  'Ones', 'Tens', 'Hundreds', 'Thousands', 'Ten-thousands',
  'Hundred-thousands', 'Millions', 'Ten-millions',
];
const n = (x: number | bigint) => x.toLocaleString('en-US');
/** `Tens` in base 10, `8s` in base 2 (the place's value, in base ten), `x²` for polynomials. */
const zoneName = (z: number, radix: number | null = 10) =>
  radix === null ? (z === 0 ? 'Constant' : formatTerm(null, z))
    : radix === 10 ? ZONE_NAMES[z] ?? `10^${z}`
      : `${n(placeValue(radix, z))}s`;
const lowerName = (z: number, radix: number | null = 10) => (radix === null && z > 0 ? zoneName(z, radix) : zoneName(z, radix).toLowerCase());
/** Class index: places cycle through the palette's colours, as the picture does. */
const zc = zoneIndex;

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';
const sub = (r: number) => [...String(r)].map(c => SUBSCRIPT[Number(c)]).join('');
/** Numbers this long are shortened where space is tight (the equation over the stage, headings). */
const LONG = 24;
const shorten = (s: string) => (s.length > LONG ? `${s.slice(0, 10)}…${s.slice(-10)}` : s);

const isPoly = (g: Geometry) => g.radix === null;
const isLong = (g: Geometry) => Math.max(g.digitsA.length, g.digitsB.length, g.digitsWritten.length) > LONG;
/** An operand as written: `47`, `1011₂`, `(2x² + 3x + 1)`; long numbers shortened unless `full`. */
const operand = (g: Geometry, which: 'a' | 'b', full = false) => {
  const digits = which === 'a' ? g.digitsA : g.digitsB;
  if (g.radix === null) { // a sum is bracketed so that × binds as written: (2x² + 3x + 1) × (x + 4)
    const poly = formatPoly(digits);
    return digits.filter(c => c !== 0).length > 1 ? `(${poly})` : poly;
  }
  if (g.radix !== 10) return `${formatDigits(digits)}${sub(g.radix)}`;
  const text = String(which === 'a' ? g.a : g.b);
  return full ? text : shorten(text);
};
/** The answer as written: `1,692`, `1000010₂`, `2x³ + 11x² + 13x + 4`. */
const answerText = (g: Geometry, full = false) => {
  if (g.radix === null) return formatPoly(g.digitsWritten);
  if (g.radix !== 10) return `${formatDigits(g.digitsWritten)}${sub(g.radix)}`;
  return full || !isLong(g) ? n(g.answer) : shorten(String(g.answer));
};
/** A number the picture writes, in the problem's base (counts of dots stay in base ten). */
const numeral = (g: Geometry, v: number) => (g.radix === null || g.radix === 10 ? String(v) : formatDigits(digitsOf(v, g.radix)));
/** A digit or coefficient as the picture writes it (`A` for ten in base 16). */
const digit = (g: Geometry, d: number) => digitText(d, g.radix);
/** One digit with its place: `40` in base 10, `8` in base 2 (in base ten), `3x²` for polynomials. */
const term = (g: Geometry, coefficient: number, place: number) =>
  g.radix === null ? formatTerm(coefficient, place) : n(BigInt(coefficient) * placeValue(g.radix, place));
const digitWord = (g: Geometry) => (isPoly(g) ? 'coefficient' : 'digit');
/** Pictures with this many digits list a count instead of every digit. */
const CHIP_LIMIT = 12;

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
const placeValues = (g: Geometry, digits: readonly number[]) => digits.map((d, i) => term(g, d, digits.length - 1 - i));

const words = {
  /** "4 tens", "1 of the 8s", "3x²" */
  digitIn: (d: number, place: number, radix: number | null = 10) =>
    radix === null ? formatTerm(d, place) : radix === 10 ? `${d} ${lowerName(place)}` : `${digitText(d, radix)} of the ${lowerName(place, radix)}`,
};

const label = (p: PartialProduct, radix: number | null = 10) => {
  if (radix === null) return `${formatTerm(p.da, p.pa)} times ${formatTerm(p.db, p.pb)} equals ${formatTerm(p.count, p.zone)}`;
  const count = radix === 10 ? `${p.count} ${lowerName(p.zone)}` : `${p.count} of the ${lowerName(p.zone, radix)}`;
  const base = `${words.digitIn(p.da, p.pa, radix)} times ${words.digitIn(p.db, p.pb, radix)} equals ${count}`;
  return p.zone > 0 ? `${base}, which is ${n(partialValue(p, radix))}` : base;
};

const short = (p: PartialProduct, radix: number | null = 10) => `${digitText(p.da, radix)}×${digitText(p.db, radix)}`;

/** A focusable, linked partial product (hover or focus it and every view lights up its box). */
const partialButton = (g: Geometry, p: PartialProduct, text: string = short(p, g.radix)) =>
  html`<button type="button" class="pp z${zc(p.zone)}" data-pid="${p.id}" aria-label="${label(p, g.radix)}">${text}</button>`;

/** Each digit as a chip, or how many there are when there are too many to list. */
const chips = (g: Geometry, set: 'a' | 'b') => {
  const digits = set === 'a' ? g.digitsA : g.digitsB;
  return digits.length > CHIP_LIMIT
    ? html`${n(digits.length)} ${digitWord(g)}s, ${n(digits.reduce((s, d) => s + d, 0))} lines in all`
    : digits.map(d => chip(set, digit(g, d)));
};

const nonZero = (geo: Geometry, zone: number) => geo.partials.filter(p => p.zone === zone && p.count > 0);

/** The "write down / carry" sentence that ends a counting step in the stick and area views. */
const carryTail = (geo: Geometry, z: number) => {
  const c = geo.carries[z]!;
  const last = z === geo.zones.length - 1;
  if (geo.radix === null) return html` That is the ${tint(z, lowerName(z, null))} coefficient: polynomials never carry.`;
  const tooBig = geo.radix === 10 ? "That's more than 9" : `That's ${geo.radix} or more`;
  return html`${c.carryIn ? html` Plus the carried ${tint(z, c.carryIn)} = ${bold(c.total)}.` : ''}${
    c.carryOut && !last ? html` ${tooBig}, so keep ${bold(digit(geo, c.digit))} and carry ${bold(c.carryOut)} to the ${lowerName(z + 1, geo.radix)}.`
      : !last ? html` Write down ${bold(digit(geo, c.digit))}.`
        : html` This is the leftmost column — write ${bold(numeral(geo, c.total))}.`}`;
};

const countSticks = (geo: Geometry, z: number) => {
  const c = geo.carries[z]!;
  const parts = nonZero(geo, z);
  const name = lowerName(z, geo.radix);
  const body = parts.length > 1
    ? html`The ${name} dots come from ${parts.length} crossings: ${list(parts.map(k => `${short(k, geo.radix)} = ${k.count}`))} — ${tint(z, `${c.count} dots`)} in total.`
    : c.count === 0
      ? html`No lines cross in the ${name} spot (there's a 0 digit) — ${tint(z, '0 dots')}.`
      : html`Count the dots where the ${name} lines cross: ${tint(z, `${c.count} dot${c.count === 1 ? '' : 's'}`)}.`;
  return html`${body}${carryTail(geo, z)}`;
};

const countArea = (geo: Geometry, z: number) => {
  const c = geo.carries[z]!;
  const parts = nonZero(geo, z);
  const name = lowerName(z, geo.radix);
  /** "42 ones", "3 of the 8s", "6x²" */
  const amount = (k: number) => (isPoly(geo) ? formatTerm(k, z) : geo.radix === 10 ? `${k} ${name}` : `${k} of the ${name}`);
  const pair = (k: PartialProduct) => `${digit(geo, k.da)} × ${digit(geo, k.db)}`;
  const body = parts.length > 1
    ? html`The ${name} boxes hold ${list(parts.map(k => `${pair(k)} = ${k.count}`))} — ${tint(z, amount(c.count))} in all.`
    : parts.length === 1
      ? html`The ${name} box holds ${pair(parts[0]!)} = ${tint(z, amount(c.count))}.`
      : html`The ${name} boxes are empty (a 0 ${digitWord(geo)} makes 0) — ${tint(z, amount(0))}.`;
  return html`${body}${carryTail(geo, z)}`;
};

const countLattice = (geo: Geometry, z: number) => {
  const s = geo.strips[z]!;
  const last = z === geo.zones.length - 1;
  const digits = s.parts.map(q => digit(geo, q.digit));
  const sum = digits.length > 1 ? `${digits.join(' + ')} = ${s.sum}` : String(s.sum);
  const corner = geo.strips[z + 1]!;
  const d = digit(geo, s.digit);
  return html`Add the digits along the ${lowerName(z, geo.radix)} diagonal: ${tint(z, sum)}.${
    s.carryIn ? html` Plus the carried ${tint(z, s.carryIn)} = ${bold(s.total)}.` : ''}${
    s.carryOut && !last ? html` Keep ${bold(d)} and carry ${bold(s.carryOut)} to the next diagonal.`
      : !last ? html` Write down ${bold(d)}.`
        : html` Write down ${bold(d)}.${corner.total ? html` The top-left corner adds ${bold(numeral(geo, corner.total))} in front.` : ' Nothing is left in the top-left corner.'}`}`;
};

const COUNT = { sticks: countSticks, area: countArea, lattice: countLattice } as const;

const challenge = ({ geo, view }: LessonContext) => {
  const ab = html`${A(operand(geo, 'a'))} × ${B(operand(geo, 'b'))}`;
  return {
    sticks: html`Let's work out ${ab} — using nothing but lines and dots.`,
    area: html`Let's work out ${ab} by cutting a rectangle into boxes and adding up the boxes.`,
    lattice: html`Let's work out ${ab} by filling in a grid and adding along its diagonals.`,
  }[view];
};

/** The independent check of the answer read off the picture: BigInt multiplication (or x = 10 for polynomials). */
const check = (geo: Geometry) =>
  isPoly(geo) ? html`check at x = 10: ${n(geo.a)} × ${n(geo.b)} = ${n(geo.product)}`
    : geo.radix !== 10 ? html`JavaScript check in base ten: ${n(geo.a)} × ${n(geo.b)} = ${n(geo.product)}`
      : isLong(geo) ? html`JavaScript BigInt check: ${geo.product === geo.answer ? 'the same number' : html`different! ${n(geo.product)}`}`
        : html`JavaScript check: ${n(geo.product)}`;

const theAnswer = (geo: Geometry) => isLong(geo)
  ? html`<b class="answer-inline bignum">${operand(geo, 'a', true)} × ${operand(geo, 'b', true)} = ${answerText(geo, true)}</b> (${check(geo)})`
  : html`<b class="answer-inline">${operand(geo, 'a')} × ${operand(geo, 'b')} = ${answerText(geo)}</b> (${check(geo)})`;

/** Largest box first. */
const byValue = (radix: number | null) => (p: PartialProduct, q: PartialProduct) => {
  const vp = partialValue(p, radix), vq = partialValue(q, radix);
  return vq > vp ? 1 : vq < vp ? -1 : 0;
};

const answerBody = ({ geo, view }: LessonContext) => ({
  sticks: isPoly(geo) ? html`Read the coefficients, highest power first: ${theAnswer(geo)}.` : html`Read the digits left to right: ${theAnswer(geo)}.`,
  area: html`Add up all the boxes: ${joinHtml(
    geo.partials.filter(p => p.count > 0).sort(byValue(geo.radix)).map(p => tint(p.zone, term(geo, p.count, p.zone))), ' + ')} = ${theAnswer(geo)}.`,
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

const expansion = (g: Geometry, digits: readonly number[]) => {
  const terms = placeValues(g, digits).filter((_, i) => digits[i]! > 0);
  return terms.length > 1 ? `(${terms.join(' + ')})` : String(terms[0] ?? 0);
};

const th = (scope: 'row' | 'col', text: string) => html`<th scope="${scope}">${text}</th>`;

/** Past this many places the carry table drops its row of linked products and scrolls. */
const COMPACT_COLUMNS = 16;
/** Past this many partial products "why" explains instead of writing out the formula. */
const FORMULA_LIMIT = 64;
/** The screen-reader tables stand in for the grid views, which stop at 12 × 12 digits. */
const GRID_TABLE_LIMIT = 144;

const countAll = ({ geo }: LessonContext) => {
  const biggest = geo.carries.reduce((m, c) => Math.max(m, c.count), 0);
  return html`Every colour is one place, and there are ${n(geo.zones.length)} of them — too many to count one by one, so they all count at once, ones first. The fullest place has ${bold(n(biggest))} dots.${
    isPoly(geo) ? ' Each count is a coefficient: polynomials never carry.'
      : html` Carrying right to left, as in the table, writes ${bold(n(geo.digitsWritten.length))} digits.`}`;
};

export const en: Catalog = {
  locale: 'en',
  zoneName,

  step: {
    challenge: (_spec, ctx) => ({ title: 'The challenge', body: challenge(ctx) }),

    'draw-a': (_spec, { geo, view }) => ({
      title: { sticks: 'Step 1 · Draw the first number', area: 'Step 1 · Split the width', lattice: 'Step 1 · Write the first number across the top' }[view],
      body: view === 'sticks'
        ? html`Each ${digitWord(geo)} of ${A(operand(geo, 'a'))} becomes a bundle of parallel lines: ${chips(geo, 'a')}. A ${digitWord(geo)} of 3 means 3 lines.${
          geo.digitsA.includes(0) ? html` A ${bold(0)} leaves an empty gap — no lines.` : ''}`
        : view === 'area'
          ? html`Split the width into the place values of ${A(operand(geo, 'a'))}: ${joinHtml(placeValues(geo, geo.digitsA).map(v => chip('a', v)), ' + ')}. Each part gets its own column.${
            geo.digitsA.includes(0) ? html` A ${bold(0)} still gets a column, but everything in it is 0.` : ''}`
          : html`Write the digits of ${A(operand(geo, 'a'))} along the top, one per column: ${chips(geo, 'a')}.${
            geo.digitsA.includes(0) ? html` A ${bold(0)} still gets a column.` : ''}`,
    }),

    'draw-b': (_spec, { geo, view }) => ({
      title: { sticks: 'Step 2 · Cross with the second number', area: 'Step 2 · Split the height', lattice: 'Step 2 · Write the second number down the side' }[view],
      body: view === 'sticks'
        ? html`Now draw ${B(operand(geo, 'b'))} the same way, crossing the first set: ${chips(geo, 'b')}. Every crossing point is one dot.`
        : view === 'area'
          ? html`Split the height of ${B(operand(geo, 'b'))} the same way: ${joinHtml(placeValues(geo, geo.digitsB).map(v => chip('b', v)), ' + ')}. Now every column meets every row in one box.`
          : html`Write the digits of ${B(operand(geo, 'b'))} down the right-hand side, one per row: ${chips(geo, 'b')}. Each column meets each row in one box.`,
    }),

    count: (spec, { geo, view }) => ({
      title: `Step ${3 + spec.zone} · ${{ sticks: 'Count', area: 'Fill', lattice: 'Add' }[view]} the ${lowerName(spec.zone, geo.radix)}`,
      body: COUNT[view](geo, spec.zone),
    }),

    'count-all': (_spec, ctx) => ({ title: 'Step 3 · Count every place', body: countAll(ctx) }),

    answer: (_spec, ctx) => ({ title: 'The answer', body: answerBody(ctx) }),
  },

  breakdown(geo, { columns, hideAnswer, view }) {
    const Z = geo.zones.length;
    const lattice = view === 'lattice' && geo.strips.length > 0;
    const poly = isPoly(geo);
    /** Too many places for a row of linked products: the table scrolls and lists only the counts. */
    const compact = Z > COMPACT_COLUMNS;
    const cols = (lattice ? geo.strips.map(s => ({ zone: s.zone, count: s.sum, carryIn: s.carryIn, digit: s.digit, total: s.total }))
      : geo.carries.map(c => ({ zone: c.zone, count: c.count, carryIn: c.carryIn, digit: c.digit, total: c.total }))).reverse();
    const on = (z: number) => z < columns || (lattice && z === Z && columns >= Z);
    const cell = (z: number, cls: string, inner: string | SafeHtml | readonly SafeHtml[]) =>
      html`<td class="${cls} z${zc(z)}${on(z) ? ' on' : ''}" data-z="${z}">${inner}</td>`;
    const rowLabel = { sticks: 'Dots', area: 'Boxes', lattice: 'Diagonal' }[view];
    const table = html`<table class="breakdown${compact ? ' compact' : ''}">
    <tr><th></th>${cols.map(c => cell(c.zone, 'zhead', zoneName(c.zone, geo.radix).replace('Ten-', '10-').replace('Hundred-', '100-')))}</tr>
    <tr><th>${rowLabel}</th>${cols.map(c => cell(c.zone, 'zcount', String(c.count)))}</tr>
    ${poly ? '' : html`<tr><th>Carry</th>${cols.map(c => cell(c.zone, 'zcarry', c.carryIn ? `+${c.carryIn}` : ''))}</tr>`}
    <tr class="digit-row"><th>${poly ? 'Coefficient' : 'Digit'}</th>${cols.map(c => {
      const shown = !lattice && c.zone === Z - 1 ? numeral(geo, c.total) : digit(geo, c.digit);
      return cell(c.zone, 'zdigit', hideAnswer || !on(c.zone) ? '?' : shown);
    })}</tr>
    ${compact ? '' : html`<tr class="parts-row"><th>Made of</th>${cols.map(c => cell(c.zone, 'zparts', geo.partials.filter(p => p.zone === c.zone).map(p => partialButton(geo, p))))}</tr>`}
  </table>`;
    return compact ? html`<div class="breakdown-scroll" tabindex="0" role="region" aria-label="Carry table, ${n(Z)} places">${table}</div>` : table;
  },

  equation: (geo, showAnswer) => html`<span class="ca">${operand(geo, 'a')}</span><span class="op">×</span><span class="cb">${operand(geo, 'b')}</span><span class="op">=</span><span class="ans${showAnswer ? ' shown' : ''}">${showAnswer ? answerText(geo) : '?'}</span>${
    showAnswer ? html`<span class="answer-check">${
      isPoly(geo) ? `x = 10: ${n(geo.product)}`
        : geo.radix !== 10 ? `= ${n(geo.product)} in base ten`
          : isLong(geo) ? `${n(geo.digitsWritten.length)} digits · BigInt check ${geo.product === geo.answer ? '✓' : '✗'}`
            : `JS check: ${n(geo.product)}`}</span>` : ''}`,

  circleReadout: (m, points) => html`<span>i</span><span class="op">→</span><span class="ca">i × ${m}</span><span class="op">mod</span><span class="cb">${points}</span>`,

  badge(geo, z, hideAnswer) {
    const c = geo.carries[z]!;
    const last = z === geo.zones.length - 1;
    const name = zoneName(z, geo.radix);
    if (hideAnswer) return html`<b>${c.count}</b><span>${name} dots</span>`;
    if (isPoly(geo)) return html`<b>${c.count}</b><span>${name} coefficient</span>`;
    return html`<b>${last ? numeral(geo, c.total) : `${c.total} → ${digit(geo, c.digit)}`}</b><span>${name}${c.carryOut && !last ? `, carry ${c.carryOut}` : ''}${c.carryIn ? ` (${c.count} + ${c.carryIn})` : ''}</span>`;
  },

  legend: (zones, radix = 10) => html`${Array.from({ length: Math.min(zones, 6) }, (_, z) =>
    html`<span class="legend-item"><i class="z${zc(z)}"></i>${zoneName(z, radix)}</span>`)}`,

  howItWorks: view => html`<ol class="howto">${howItems[view].map(([head, text], i) =>
    html`<li><span class="n">${i + 1}</span><div><b class="${i === 0 ? 'ca' : i === 1 ? 'cb' : ''}">${head}</b> — ${text}</div></li>`)}</ol>`,

  why(geo) {
    const parts = geo.partials.filter(p => p.count > 0);
    const sample = parts.find(p => p.count > 0)!;
    const pairs = html`<p>When ${sample.da} lines cross ${sample.db} lines you get ${sample.da} × ${sample.db} = ${sample.count} crossings. Every bundle-meets-bundle region is one of those partial products, and its ${isPoly(geo) ? 'power of x' : 'place value'} is the sum of the two ${digitWord(geo)}s' ${isPoly(geo) ? 'powers' : 'places'}.</p>`;
    const mode = isPoly(geo)
      ? html`<p>Polynomials multiply the same way, with x where ten was. Nothing carries, because x is not a number: each colour's count is a coefficient of the answer. Put x = 10 and this is ${n(geo.a)} × ${n(geo.b)} = ${n(geo.product)}: carrying is what turns coefficients into digits.</p>`
      : geo.radix !== 10
        ? html`<p>In base ${geo.radix} the places are powers of ${geo.radix}, and a column carries as soon as it reaches ${geo.radix} instead of 10. The crossings are the same; only the carrying changes.</p>`
        : '';
    if (parts.length > FORMULA_LIMIT) {
      return html`<p>It's the <b>distributive property</b>, drawn. Every digit of the first number meets every digit of the second: here that is ${n(parts.length)} non-zero partial products, sorted into ${n(geo.zones.length)} places by colour.</p>
      ${pairs}${mode}
      <p>The dot counts per place are a <b>convolution</b> of the two digit sequences, and carrying turns those counts into digits. The picture is computed exactly, in closed form, and the answer is checked against JavaScript's BigInt multiplication.</p>`;
    }
    const byZone = geo.carries.map(c => c.count > 0
      ? tint(c.zone, isPoly(geo) ? formatTerm(c.count, c.zone) : geo.radix === 10 ? `${n(c.count)} ${lowerName(c.zone)}` : `${n(c.count)} of the ${lowerName(c.zone, geo.radix)}`)
      : null).filter(Boolean).reverse();
    const total = isPoly(geo) ? formatPoly(geo.digitsWritten) : geo.radix === 10 ? n(geo.product) : `${n(geo.product)} = ${answerText(geo)}`;
    return html`<p>It's the <b>distributive property</b>, drawn. For ${operand(geo, 'a')} × ${operand(geo, 'b')}:</p>
      <div class="formula">${expansion(geo, geo.digitsA)} × ${expansion(geo, geo.digitsB)}<br/>= ${joinHtml(
        parts.map(p => partialButton(geo, p, `${term(geo, p.da, p.pa)} × ${term(geo, p.db, p.pb)}`)), ' + ')}<br/>= ${joinHtml(
        parts.map(p => tint(p.zone, term(geo, p.count, p.zone))), ' + ')}<br/>= ${joinHtml(byZone as SafeHtml[], ' + ')} = ${total}</div>
      ${pairs}${mode}
      <p class="muted small">Hover or focus a coloured product above, in the table, or in a picture to see the same piece everywhere.</p>`;
  },

  gridTable(geo) {
    if (geo.partials.length > GRID_TABLE_LIMIT) return html``;
    const cell = (ia: number, ib: number) => geo.partials[ia * geo.digitsB.length + ib]!;
    const placeA = (ia: number) => words.digitIn(geo.digitsA[ia]!, geo.digitsA.length - 1 - ia, geo.radix);
    const placeB = (ib: number) => words.digitIn(geo.digitsB[ib]!, geo.digitsB.length - 1 - ib, geo.radix);
    const a = operand(geo, 'a'), b = operand(geo, 'b');
    return html`<table>
      <caption>Partial products of ${a} × ${b}. Each cell multiplies one ${digitWord(geo)} of ${a} (columns) by one ${digitWord(geo)} of ${b} (rows).</caption>
      <thead><tr><td></td>${geo.digitsA.map((_, ia) => th('col', placeA(ia)))}</tr></thead>
      <tbody>${geo.digitsB.map((_, ib) => html`<tr>${th('row', placeB(ib))}${geo.digitsA.map((__, ia) => html`<td>${label(cell(ia, ib), geo.radix)}</td>`)}</tr>`)}</tbody>
    </table>
    ${geo.strips.length ? html`<table>
      <caption>Diagonals of ${a} × ${b}, lowest place first. Each diagonal adds the digits of its boxes, plus the carry from the one before; the answer is ${answerText(geo)}.</caption>
      <thead><tr><td></td>${th('col', 'Digits added')}${th('col', 'Sum')}${th('col', 'Carry in')}${th('col', 'Digit written')}</tr></thead>
      <tbody>${geo.strips.map(s => html`<tr>${th('row', zoneName(s.zone, geo.radix))}<td>${s.parts.map(q => digit(geo, q.digit)).join(' + ') || '0'}</td><td>${s.sum}</td><td>${s.carryIn}</td><td>${digit(geo, s.digit)}</td></tr>`)}</tbody>
    </table>` : ''}`;
  },

  viewLabel: (view, geo) => ({
    sticks: `Stick diagram of ${operand(geo, 'a')} × ${operand(geo, 'b')}`,
    area: `Area model of ${operand(geo, 'a')} × ${operand(geo, 'b')}`,
    lattice: `Lattice grid of ${operand(geo, 'a')} × ${operand(geo, 'b')}`,
  })[view],

  partial: { label, short },

  viewUnavailable: (view, geo) => (view === 'lattice' && isPoly(geo)
    ? 'The lattice splits each box into digits, which polynomials do not have'
    : `Too many boxes to draw: ${n(geo.digitsA.length)} × ${n(geo.digitsB.length)} ${digitWord(geo)}s`),

  drawingNote(geo, { canvas, everyDot }) {
    if (everyDot) return null;
    return canvas
      ? `${n(geo.dotCount)} crossings: this browser has no WebGPU, so each digit pair is drawn as one shaded patch. Every dot is drawn with WebGPU.`
      : `${n(geo.dotCount)} crossings: each digit pair is drawn as one shaded patch.`;
  },

  problemHint: (mode, radix) => ({
    decimal: 'Whole numbers from 1 to 9,999.',
    base: `Up to ${LIMITS.base.maxDigits} digits in base ${radix}${radix > 10 ? ` (digits 0–9 and A–${formatDigits([radix - 1])})` : ` (digits 0–${radix - 1})`}.`,
    poly: `Like 2x^2 + 3x + 1, or coefficients 2, 3, 1. Up to degree ${LIMITS.poly.maxTerms - 1}, coefficients 0–${LIMITS.poly.maxCoefficient}; no minus signs yet.`,
    big: `Up to ${LIMITS.big.maxDigits} digits each. Every crossing is computed exactly and the answer is checked with BigInt.`,
  })[mode],

  invalidOperand: (mode, radix) => ({
    decimal: 'Type a whole number.',
    base: `Use only the digits of base ${radix}.`,
    poly: 'Type a polynomial in x with + between terms, like 2x^2 + 3x + 1.',
    big: 'Type digits only.',
  })[mode],

  quiz: {
    allCounted: 'All columns counted — what is the answer?',
    correct: geo => `✅ Correct! ${geo.a} × ${geo.b} = ${geo.answer}. Press Check for the next one.`,
    wrongColumn: (geo, z) => html`Not quite — check the ${tint(z, lowerName(z, geo.radix))} column${geo.carries[z]?.carryIn ? ' (remember the carry!)' : ''}.`,
  },
};
