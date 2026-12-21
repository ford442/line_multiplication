import { cssColor, type Geometry, zoneColor, zoneName } from './geometry';
import type { Reveal } from './app/playback';
import type { ToScreen } from './views/sticks';

export const createLabels = (overlay: HTMLElement) => {
  let labels: { el: HTMLElement; x: number; y: number }[] = [];
  let badges: { el: HTMLElement; z: number; x: number; y: number }[] = [];

  const setGeometry = (geo: Geometry) => {
    overlay.innerHTML = '';
    labels = geo.labels.map(l => {
      const el = document.createElement('div');
      el.className = `digit-label ${l.type === 'A' ? 'la' : 'lb'}`;
      el.textContent = l.text;
      overlay.appendChild(el);
      return { el, x: l.x, y: l.y };
    });
    const all = geo.dots.length ? geo.dots : [{ x: 0, y: 0 }];
    const gx = all.reduce((s, d) => s + d.x, 0) / all.length, gy = all.reduce((s, d) => s + d.y, 0) / all.length;
    badges = geo.zones.map(k => {
      let dx = k.cx - gx, dy = k.cy - gy;
      const dl = Math.hypot(dx, dy);
      if (dl < 0.05) { dx = 0; dy = -1; } else { dx /= dl; dy /= dl; }
      const r = Math.max(...geo.dots.filter(d => d.zone === k.zone)
        .map(d => Math.abs((d.x - k.cx) * dx + (d.y - k.cy) * dy)), 0);
      const el = document.createElement('div');
      el.className = 'zone-badge';
      el.style.setProperty('--zc', cssColor(zoneColor(k.zone)));
      overlay.appendChild(el);
      return { el, z: k.zone, x: k.cx + dx * (r + 0.32), y: k.cy + dy * (r + 0.32) };
    });
  };

  const updateText = (geo: Geometry, hideAnswer: boolean) => {
    badges.forEach(b => {
      const c = geo.carries[b.z];
      if (!c) return;
      const digit = b.z === geo.zones.length - 1 ? c.total : c.digit;
      b.el.innerHTML = hideAnswer
        ? `<b>${c.count}</b><span>${zoneName(b.z)} dots</span>`
        : `<b>${b.z === geo.zones.length - 1 ? digit : `${c.total} → ${digit}`}</b><span>${zoneName(b.z)}${c.carryOut && b.z < geo.zones.length - 1 ? `, carry ${c.carryOut}` : ''}${c.carryIn ? ` (${c.count} + ${c.carryIn})` : ''}</span>`;
    });
  };

  const project = (geo: Geometry, scene: Reveal, toScreen: ToScreen) => {
    labels.forEach(l => {
      const p = toScreen(l.x, l.y);
      const lineShown = l.el.classList.contains('la') ? scene.revealA : scene.revealB;
      if (p) { l.el.style.left = `${p.x}px`; l.el.style.top = `${p.y}px`; }
      l.el.classList.toggle('show', !!p && lineShown > 0.05);
    });
    badges.forEach(b => {
      const p = toScreen(b.x, b.y);
      if (p) { b.el.style.left = `${p.x}px`; b.el.style.top = `${p.y}px`; }
      const focusing = scene.focusAmt > 0.5;
      const visible = scene.zonesShown >= b.z + 1 && b.z === (focusing ? scene.focusZone : geo.zones.length - 1);
      b.el.classList.toggle('show', !!p && visible);
      b.el.classList.toggle('focus', b.z === scene.focusZone && scene.focusAmt > 0.5);
    });
  };

  return { setGeometry, updateText, project };
};
