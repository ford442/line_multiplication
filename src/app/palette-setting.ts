// The opt-in colour-blind-safe palette: a checkbox, remembered in localStorage (which may be unavailable).
import { applyPalette, type PaletteName, setPalette } from '../palette';

const KEY = 'line-multiplication.palette';

const read = (): PaletteName => {
  try { return localStorage.getItem(KEY) === 'safe' ? 'safe' : 'default'; } catch { return 'default'; }
};
const write = (name: PaletteName) => {
  try { localStorage.setItem(KEY, name); } catch { /* private mode: the choice lasts for this visit only */ }
};

/** Applies the saved palette now and wires the checkbox. `onChange` runs after the colours changed. */
export const createPaletteSetting = (checkbox: HTMLInputElement, onChange: () => void) => {
  const apply = (name: PaletteName) => {
    setPalette(name);
    applyPalette(document.documentElement);
    checkbox.checked = name === 'safe';
  };
  apply(read());
  checkbox.addEventListener('change', () => {
    const name: PaletteName = checkbox.checked ? 'safe' : 'default';
    apply(name);
    write(name);
    onChange();
  });
};
