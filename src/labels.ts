import { clusterCorners, type Geometry } from './geometry';
import { zoneIndex } from './palette';
import { text } from './lessons';
import { setHtml } from './safe-html';
import type { Reveal } from './app/playback';
import type { ToScreen } from './views/sticks';

/** Padding around a cluster's projected extent, px: a lone dot still gets a ring you can hit. */
const RING_PAD = 14;
/**
 * Overlay elements are DOM nodes repositioned every frame, so big pictures get none of a kind past these
 * limits: the carry table and captions carry the counts instead. A 4 × 4-digit problem is far inside them.
 */
export const OVERLAY_LIMITS = { digitLabels: 48, badges: 40, rings: 400 } as const;

type Ring = { el: HTMLElement; id: string; zone: number; cx: number; cy: number; radius: number; x: number; y: number; r: number; live: boolean };

export const createLabels = (overlay: HTMLElement) => {
  let labels: { el: HTMLElement; x: number; y: number }[] = [];
  let badges: { el: HTMLElement; z: number; x: number; y: number }[] = [];
  let rings: Ring[] = [];
  let linked: string | null = null;

  const setGeometry = (geo: Geometry) => {
    overlay.replaceChildren();
    labels = geo.labels.length > OVERLAY_LIMITS.digitLabels ? [] : geo.labels.map(l => {
      const el = document.createElement('div');
      el.className = `digit-label ${l.type === 'A' ? 'la' : 'lb'}`;
      el.textContent = l.text;
      overlay.appendChild(el);
      return { el, x: l.x, y: l.y };
    });
    // Centroid of all dots, from the clusters (each cluster's centre is its dots' mean).
    let gx = 0, gy = 0;
    geo.clusters.forEach(c => { gx += c.cx * c.count; gy += c.cy * c.count; });
    if (geo.dotCount) { gx /= geo.dotCount; gy /= geo.dotCount; }
    badges = geo.zones.length > OVERLAY_LIMITS.badges ? [] : geo.zones.map(k => {
      let dx = k.cx - gx, dy = k.cy - gy;
      const dl = Math.hypot(dx, dy);
      if (dl < 0.05) { dx = 0; dy = -1; } else { dx /= dl; dy /= dl; }
      // How far the zone's dots reach along the badge direction: a linear extreme, so at a cluster corner.
      let r = 0;
      for (const c of geo.clusters) {
        if (c.zone !== k.zone) continue;
        for (const [x, y] of clusterCorners(c)) r = Math.max(r, Math.abs((x - k.cx) * dx + (y - k.cy) * dy));
      }
      const el = document.createElement('div');
      el.className = `zone-badge z${zoneIndex(k.zone)}`;
      overlay.appendChild(el);
      return { el, z: k.zone, x: k.cx + dx * (r + 0.32), y: k.cy + dy * (r + 0.32) };
    });
    // One ring per partial product with dots: drawn when it is linked, and what the pointer hits.
    rings = geo.clusters.length > OVERLAY_LIMITS.rings ? [] : geo.clusters.map(c => {
      const el = document.createElement('div');
      el.className = `cluster-ring z${zoneIndex(c.zone)}`;
      overlay.appendChild(el);
      return { el, id: c.id, zone: c.zone, cx: c.cx, cy: c.cy, radius: c.radius, x: 0, y: 0, r: 0, live: false };
    });
    applyLinked();
  };

  const updateText = (geo: Geometry, hideAnswer: boolean) => {
    badges.forEach(b => {
      if (geo.carries[b.z]) setHtml(b.el, text().badge(geo, b.z, hideAnswer));
    });
  };

  const applyLinked = () => rings.forEach(r => r.el.classList.toggle('linked', r.id === linked));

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
    rings.forEach(r => {
      const p = toScreen(r.cx, r.cy), px = toScreen(r.cx + r.radius, r.cy), py = toScreen(r.cx, r.cy + r.radius);
      r.live = !!p && !!px && !!py && scene.zonesShown >= r.zone + 1;
      if (!p || !px || !py) return;
      r.x = p.x; r.y = p.y;
      r.r = Math.max(Math.hypot(px.x - p.x, px.y - p.y), Math.hypot(py.x - p.x, py.y - p.y)) + RING_PAD;
      if (r.id === linked && r.live) {
        const s = r.el.style;
        s.left = `${r.x}px`; s.top = `${r.y}px`; s.width = s.height = `${r.r * 2}px`;
      }
    });
  };

  return {
    setGeometry, updateText, project,
    /** The partial product to ring (the focus channel's current value). */
    setLinked(id: string | null) { linked = id; applyLinked(); },
    /** The counted partial product under a point (canvas pixels), or null. */
    pick(x: number, y: number): string | null {
      let best: string | null = null, bestRatio = 1;
      for (const r of rings) {
        if (!r.live) continue;
        const ratio = Math.hypot(x - r.x, y - r.y) / r.r;
        if (ratio < bestRatio) { bestRatio = ratio; best = r.id; }
      }
      return best;
    },
  };
};
