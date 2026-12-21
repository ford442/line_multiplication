// The only way markup is built from data: interpolations into `html` are escaped unless they are already
// `SafeHtml` (produced by `html` itself). Anything assigned to `innerHTML` must come through here.

export class SafeHtml {
  constructor(readonly value: string) {}
  toString() { return this.value; }
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ENTITIES[c]!);

const part = (v: unknown): string => {
  if (v instanceof SafeHtml) return v.value;
  if (Array.isArray(v)) return v.map(part).join('');
  if (v === null || v === undefined || v === false) return '';
  return escapeHtml(String(v));
};

/** Tagged template: literal parts are trusted markup, every `${value}` is escaped (nested `html` is kept). */
export const html = (strings: TemplateStringsArray, ...values: unknown[]): SafeHtml =>
  new SafeHtml(strings.reduce((out, s, i) => out + s + (i < values.length ? part(values[i]) : ''), ''));

/** Items separated by `sep` (text is escaped, `html` is kept). */
export const joinHtml = (items: readonly (SafeHtml | string)[], sep: SafeHtml | string = ''): SafeHtml => {
  const s = part(sep);
  return new SafeHtml(items.map(part).join(s));
};

/** Replace an element's content with escaped/`html` markup. */
export const setHtml = (el: Element, content: SafeHtml) => { el.innerHTML = content.value; };
