// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { escapeHtml, html, joinHtml, SafeHtml, setHtml } from './safe-html';

describe('safe html', () => {
  it('escapes interpolated text but keeps the template literal parts', () => {
    const evil = `<img src=x onerror="alert('1')">&`;
    expect(html`<b>${evil}</b>`.value).toBe('<b>&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;</b>');
    expect(escapeHtml('a<b')).toBe('a&lt;b');
  });

  it('keeps nested html, flattens arrays, and drops empty values', () => {
    const inner = html`<i>${'<'}</i>`;
    expect(html`${inner}|${[inner, 'x<']}|${null}|${undefined}|${false}|${0}`.value).toBe('<i>&lt;</i>|<i>&lt;</i>x&lt;||||0');
    expect(joinHtml(['<', inner], ' + ').value).toBe('&lt; + <i>&lt;</i>');
    expect(joinHtml([], ', ').value).toBe('');
  });

  it('a string that looks like html is still text; only SafeHtml is trusted', () => {
    expect(html`${'<b>x</b>'}`.value).toBe('&lt;b&gt;x&lt;/b&gt;');
    expect(html`${new SafeHtml('<b>x</b>')}`.value).toBe('<b>x</b>');
  });

  it('sets element content', () => {
    const el = document.createElement('div');
    setHtml(el, html`<b>${'<script>'}</b>`);
    expect(el.innerHTML).toBe('<b>&lt;script&gt;</b>');
    expect(el.querySelector('script')).toBeNull();
  });
});
