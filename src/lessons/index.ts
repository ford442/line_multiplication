// The lesson content module: the active catalog plus helpers that dispatch on a step spec.
import { en } from './en';
import type { Catalog, LessonContext, StepSpec, StepText } from './schema';

export type { Catalog, LessonContext, LessonView, StepKind, StepSpec, StepText } from './schema';

let active: Catalog = en;
/** The catalog in use. Read it at call time (`text().step…`) so a language switch takes effect. */
export const text = (): Catalog => active;
export const useCatalog = (catalog: Catalog) => { active = catalog; };

export const zoneName = (z: number, radix: number | null = 10) => active.zoneName(z, radix);

/** Caption for one step in one view. */
export const stepText = (spec: StepSpec, ctx: LessonContext): StepText =>
  (active.step[spec.kind] as (s: StepSpec, c: LessonContext) => StepText)(spec, ctx);
