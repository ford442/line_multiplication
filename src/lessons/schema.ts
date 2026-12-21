// The shape of a lesson: what a step *is* (data) apart from what it *says* (a catalog of template functions
// per language). Logic builds `StepSpec`s; a `Catalog` turns them into escaped HTML. To translate, provide
// another `Catalog`: the compiler lists every string that is missing.
import type { Geometry } from '../geometry';
import type { PartialProduct } from '../partials';
import type { SafeHtml } from '../safe-html';
import type { Mode } from '../convolution';

/** The pictures that carry the lesson (the circle has no lesson). */
export type LessonView = 'sticks' | 'area' | 'lattice';

export type StepSpec =
  | { kind: 'challenge' }
  | { kind: 'draw-a' }
  | { kind: 'draw-b' }
  /** Count one place value: the dots, boxes or diagonal of `zone`. */
  | { kind: 'count'; zone: number }
  /** Count every place in one sweep: pictures with too many places for a step each (big numbers). */
  | { kind: 'count-all' }
  | { kind: 'answer' };

export type StepKind = StepSpec['kind'];
export type SpecOf<K extends StepKind> = Extract<StepSpec, { kind: K }>;

/** What a caption function may use. The same step index shows in every view; only the words differ. */
export type LessonContext = { geo: Geometry; view: LessonView };

export type StepText = { title: string; body: SafeHtml };

export type BreakdownOptions = { columns: number; hideAnswer: boolean; view: LessonView };

export interface Catalog {
  locale: string;
  /** A place's name: `Tens` in base 10, `8s` in base 2, `x²` for polynomials (`radix` null). */
  zoneName(zone: number, radix?: number | null): string;
  step: { [K in StepKind]: (spec: SpecOf<K>, ctx: LessonContext) => StepText };
  /** The carry table under "Add up the columns". */
  breakdown(geo: Geometry, opts: BreakdownOptions): SafeHtml;
  /** The big equation over the stage. */
  equation(geo: Geometry, showAnswer: boolean): SafeHtml;
  /** The circle's `i → i × m mod n` readout. */
  circleReadout(multiplier: string, points: string): SafeHtml;
  /** A zone's badge over the stick diagram. */
  badge(geo: Geometry, zone: number, hideAnswer: boolean): SafeHtml;
  legend(zones: number, radix?: number | null): SafeHtml;
  howItWorks(view: LessonView): SafeHtml;
  /** "Why does it work?", live for the current problem. */
  why(geo: Geometry): SafeHtml;
  /** Text alternative to the grid views: a real table of the partial products and diagonals. */
  gridTable(geo: Geometry): SafeHtml;
  /** Name of the view for labels (`Area model of 47 × 36`). */
  viewLabel(view: LessonView, geo: Geometry): string;
  partial: {
    /** Spoken form: "4 tens times 3 tens equals 12 hundreds, which is 1,200". */
    label(p: PartialProduct, radix?: number | null): string;
    /** Compact form: `4×3`. */
    short(p: PartialProduct, radix?: number | null): string;
  };
  /** Why a picture's tab is disabled for this problem. */
  viewUnavailable(view: LessonView, geo: Geometry): string;
  /** A note over the stage about how the picture is drawn, or null for none. */
  drawingNote(geo: Geometry, opts: { canvas: boolean; everyDot: boolean }): string | null;
  /** What the problem box accepts in a mode, and the message when it cannot read an entry. */
  problemHint(mode: Mode, radix: number): string;
  invalidOperand(mode: Mode, radix: number): string;
  quiz: {
    allCounted: string;
    correct(geo: Geometry): string;
    wrongColumn(geo: Geometry, zone: number): SafeHtml;
  };
}
