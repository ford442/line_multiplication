// The shape of a lesson: what a step *is* (data) apart from what it *says* (a catalog of template functions
// per language). Logic builds `StepSpec`s; a `Catalog` turns them into escaped HTML. To translate, provide
// another `Catalog`: the compiler lists every string that is missing.
import type { Geometry } from '../geometry';
import type { PartialProduct } from '../partials';
import type { SafeHtml } from '../safe-html';

/** The pictures that carry the lesson (the circle has no lesson). */
export type LessonView = 'sticks' | 'area' | 'lattice';

export type StepSpec =
  | { kind: 'challenge' }
  | { kind: 'draw-a' }
  | { kind: 'draw-b' }
  /** Count one place value: the dots, boxes or diagonal of `zone`. */
  | { kind: 'count'; zone: number }
  | { kind: 'answer' };

export type StepKind = StepSpec['kind'];
export type SpecOf<K extends StepKind> = Extract<StepSpec, { kind: K }>;

/** What a caption function may use. The same step index shows in every view; only the words differ. */
export type LessonContext = { geo: Geometry; view: LessonView };

export type StepText = { title: string; body: SafeHtml };

export type BreakdownOptions = { columns: number; hideAnswer: boolean; view: LessonView };

export interface Catalog {
  locale: string;
  zoneName(zone: number): string;
  step: { [K in StepKind]: (spec: SpecOf<K>, ctx: LessonContext) => StepText };
  /** The carry table under "Add up the columns". */
  breakdown(geo: Geometry, opts: BreakdownOptions): SafeHtml;
  /** The big equation over the stage. */
  equation(geo: Geometry, showAnswer: boolean): SafeHtml;
  /** The circle's `i → i × m mod n` readout. */
  circleReadout(multiplier: string, points: string): SafeHtml;
  /** A zone's badge over the stick diagram. */
  badge(geo: Geometry, zone: number, hideAnswer: boolean): SafeHtml;
  legend(zones: number): SafeHtml;
  howItWorks(view: LessonView): SafeHtml;
  /** "Why does it work?", live for the current problem. */
  why(geo: Geometry): SafeHtml;
  /** Text alternative to the grid views: a real table of the partial products and diagonals. */
  gridTable(geo: Geometry): SafeHtml;
  /** Name of the view for labels (`Area model of 47 × 36`). */
  viewLabel(view: LessonView, geo: Geometry): string;
  partial: {
    /** Spoken form: "4 tens times 3 tens equals 12 hundreds, which is 1,200". */
    label(p: PartialProduct): string;
    /** Compact form: `4×3`. */
    short(p: PartialProduct): string;
  };
  quiz: {
    allCounted: string;
    correct(geo: Geometry): string;
    wrongColumn(geo: Geometry, zone: number): SafeHtml;
  };
}
