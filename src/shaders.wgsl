struct U {
  viewProj: mat4x4<f32>,
  p0: vec4<f32>,   // revealA, revealB, zonesShown, time(s)
  p1: vec4<f32>,   // focusZone, focusAmt, focusCx, focusCy
  p2: vec4<f32>,   // focusRadius, focusColor.rgb
  viewport: vec4<f32>, // CSS width, height, dot size, padding
};
@group(0) @binding(0) var<uniform> u: U;

fn quad(i: u32) -> vec2<f32> {
  var q = array<vec2<f32>, 6>(vec2(-1.,-1.), vec2(1.,-1.), vec2(-1.,1.), vec2(-1.,1.), vec2(1.,-1.), vec2(1.,1.));
  return q[i % 6u];
}

// ---- ground: dark plane, faint grid, spotlight under the focused zone
struct GOut { @builtin(position) pos: vec4<f32>, @location(0) w: vec2<f32> };
@vertex fn vs_ground(@builtin(vertex_index) i: u32) -> GOut {
  let p = quad(i) * 200.0;
  var o: GOut;
  o.pos = u.viewProj * vec4(p.x, -0.05, p.y, 1.0);
  o.w = p;
  return o;
}
@fragment fn fs_ground(in: GOut) -> @location(0) vec4<f32> {
  let d = length(in.w);
  var col = mix(vec3(0.075, 0.08, 0.11), vec3(0.02, 0.02, 0.03), clamp(d / 30.0, 0.0, 1.0));
  let g = abs(fract(in.w / 1.0) - 0.5);
  let line = 1.0 - smoothstep(0.0, 0.03, min(g.x, g.y));
  col += vec3(0.05, 0.06, 0.09) * line * (1.0 - clamp(d / 25.0, 0.0, 1.0));
  // focus spotlight
  let fd = length(in.w - u.p1.zw);
  let spot = (1.0 - smoothstep(u.p2.x * 0.6, u.p2.x * 1.4, fd)) * u.p1.y;
  let ring = (1.0 - smoothstep(0.0, 0.06, abs(fd - u.p2.x))) * u.p1.y;
  col += u.p2.yzw * (spot * 0.22 + ring * 0.6);
  return vec4(col, 1.0);
}

// ---- lines: thick quads that grow along their length
struct LIn {
  @location(0) a: vec2<f32>, @location(1) b: vec2<f32>,
  @location(2) color: vec3<f32>, @location(3) info: vec3<f32>, // order, set, power
};
struct LOut { @builtin(position) pos: vec4<f32>, @location(0) color: vec3<f32>, @location(1) uv: vec2<f32>, @location(2) dim: f32 };
@vertex fn vs_lines(@builtin(vertex_index) i: u32, l: LIn) -> LOut {
  let reveal = select(u.p0.x, u.p0.y, l.info.y > 0.5);
  let prog = clamp((reveal * 1.35 - l.info.x) / 0.35, 0.0, 1.0);
  let q = quad(i);
  let t = (q.x * 0.5 + 0.5);
  let end = mix(l.a, l.b, prog);
  let a = u.viewProj * vec4(l.a.x, 0.02 + l.info.y * 0.01, l.a.y, 1.0);
  let b = u.viewProj * vec4(end.x, 0.02 + l.info.y * 0.01, end.y, 1.0);
  let delta = (b.xy / max(b.w, 1e-4) - a.xy / max(a.w, 1e-4)) * u.viewport.xy;
  let f = delta / max(length(delta), 1e-4);
  let n = vec2(-f.y, f.x);
  var o: LOut;
  o.pos = mix(a, b, t);
  // Convert a CSS-pixel half-width to clip space, preserving perspective depth.
  o.pos = vec4(o.pos.xy + n * q.y * 2.5 * 2.0 / u.viewport.xy * o.pos.w, o.pos.zw);
  o.color = l.color;
  o.uv = vec2(t, q.y);
  o.dim = 1.0 - 0.45 * u.p1.y;
  if (prog <= 0.0) { o.pos = vec4(0.0, 0.0, -2.0, 1.0); }
  return o;
}
@fragment fn fs_lines(in: LOut) -> @location(0) vec4<f32> {
  let e = abs(in.uv.y);
  let a = (1.0 - smoothstep(0.55, 1.0, e)) * in.dim;
  let core = 1.0 - smoothstep(0.0, 0.5, e);
  let c = in.color * (0.75 + core * 0.5);
  return vec4(c, a);   // straight alpha; the pipeline blends with src-alpha
}

// ---- dots: glowing discs that pop in, zone by zone
struct DIn { @location(0) c: vec2<f32>, @location(1) color: vec3<f32>, @location(2) info: vec2<f32> }; // zone, order
struct DOut { @builtin(position) pos: vec4<f32>, @location(0) color: vec3<f32>, @location(1) q: vec2<f32>, @location(2) k: vec2<f32> };
@vertex fn vs_dots(@builtin(vertex_index) i: u32, d: DIn) -> DOut {
  let f = u.p0.z - d.info.x;
  let s0 = d.info.y * 0.8;
  let t = clamp((f - s0) / 0.18, 0.0, 1.0);
  // overshoot pop
  let pop = t * (1.0 + 0.6 * sin(t * 3.14159));
  let focused = select(0.0, 1.0, abs(d.info.x - u.p1.x) < 0.5);
  let pulse = 1.0 + focused * u.p1.y * 0.18 * sin(u.p0.w * 5.0 - d.info.y * 6.28);
  let size = u.viewport.z * pop * pulse;
  let q = quad(i);
  var o: DOut;
  o.pos = u.viewProj * vec4(d.c.x, 0.08, d.c.y, 1.0);
  o.pos = vec4(o.pos.xy + q * size * 2.6 * 2.0 / u.viewport.xy * o.pos.w, o.pos.zw);
  o.color = d.color;
  o.q = q;
  let dim = mix(1.0, select(0.35, 1.0, focused > 0.5), u.p1.y);
  o.k = vec2(dim, t);
  if (t <= 0.0) { o.pos = vec4(0.0, 0.0, -2.0, 1.0); }
  return o;
}
@fragment fn fs_dots(in: DOut) -> @location(0) vec4<f32> {
  let r = length(in.q) * 2.6;           // 1.0 == disc edge
  let disc = 1.0 - smoothstep(0.85, 1.0, r);
  let glow = exp(-r * r * 0.9) * 0.55;
  let hi = (1.0 - smoothstep(0.0, 0.45, length(in.q * 2.6 + vec2(0.3, 0.3)))) * 0.6;
  let cover = clamp(disc + glow, 0.0, 1.0);
  // straight alpha: un-premultiply by coverage so src-alpha blending reproduces color * (disc + glow)
  let c = (in.color * (disc + glow) + vec3(hi * disc)) / max(cover, 1e-4);
  return vec4(c, cover * in.k.x);
}

// ---- patches: one per cluster when a picture has more dots than the budget (see DOT_BUDGET in sticks.ts).
// A cluster's dots fill a rectangle in (A offset, B offset) space, which is the ground rotated by 45°; the patch
// covers it and is shaded by density, revealed with its zone like the dots it stands for.
struct PIn {
  @location(0) c: vec2<f32>, @location(1) half: vec2<f32>, // centre; half extent along A's and B's offsets
  @location(2) color: vec3<f32>, @location(3) zone: f32,
};
struct POut { @builtin(position) pos: vec4<f32>, @location(0) color: vec3<f32>, @location(1) q: vec2<f32>, @location(2) a: f32 };
@vertex fn vs_patches(@builtin(vertex_index) i: u32, p: PIn) -> POut {
  let t = clamp(u.p0.z - p.zone, 0.0, 1.0);
  let q = quad(i);
  let off = q * p.half;
  let w = p.c + vec2(off.x + off.y, off.x - off.y) * 0.70710678;
  let focused = abs(p.zone - u.p1.x) < 0.5;
  var o: POut;
  o.pos = u.viewProj * vec4(w.x, 0.06, w.y, 1.0);
  o.color = p.color;
  o.q = q;
  o.a = t * mix(1.0, select(0.35, 1.0, focused), u.p1.y);
  if (t <= 0.0) { o.pos = vec4(0.0, 0.0, -2.0, 1.0); }
  return o;
}
@fragment fn fs_patches(in: POut) -> @location(0) vec4<f32> {
  let edge = max(abs(in.q.x), abs(in.q.y));
  let fill = 0.55 + 0.45 * (1.0 - smoothstep(0.75, 1.0, edge));
  return vec4(in.color * (0.8 + 0.4 * (1.0 - edge)), fill * in.a);   // straight alpha
}

// ---- times-table circle: 1px line-list, no vertex buffer, no CPU positions.
// Vertex 2i is the start of segment i (point i); vertex 2i+1 is its end, point (i * multiplier) mod pointCount.
// Constants marked "mirrored" are duplicated in src/circle.ts for the Canvas 2D fallback.
struct C {
  multiplier: f32,
  pointCount: u32,
  aspect: f32,   // canvas width / height
  phase: f32,    // colour rotation, in turns
};
// Its own binding, so the circle pipeline's auto layout holds just this one 16-byte resource.
@group(0) @binding(1) var<uniform> circle: C;

const TAU: f32 = 6.283185307179586;
const CIRCLE_MARGIN: f32 = 0.92;  // mirrored
const HUE_BASE: f32 = 0.5;        // mirrored
const HUE_SPAN: f32 = 0.58;       // mirrored
const ALPHA_REF: f32 = 200.0;     // mirrored
const ALPHA_POW: f32 = 0.85;      // mirrored
const ALPHA_MIN: f32 = 0.02;      // mirrored

fn hue(h: f32) -> vec3<f32> {
  return clamp(abs(fract(vec3(h) + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, vec3(0.0), vec3(1.0));
}

struct COut { @builtin(position) pos: vec4<f32>, @location(0) color: vec4<f32> };
@vertex fn vs_circle(@builtin(vertex_index) v: u32) -> COut {
  let n = circle.pointCount;
  let i = v / 2u;
  // (i * multiplier) mod n. The integer part of the multiplier stays in exact u32 arithmetic so integral
  // multipliers land exactly on a point; only the fractional part is floating point.
  let whole = floor(circle.multiplier);
  let exact = (i * u32(whole)) % n;
  let far = fract((f32(exact) + (circle.multiplier - whole) * f32(i)) / f32(n));
  let near = f32(i) / f32(n);
  let turns = select(near, far, (v & 1u) == 1u);

  // NDC position (cos θ, sin θ), shrunk along the longer canvas axis so the circle stays round.
  let fit = vec2(min(1.0, 1.0 / circle.aspect), min(1.0, circle.aspect));
  let a = turns * TAU;

  // Colour from segment length (chord / diameter), identical at both ends of the segment.
  let chord = sin(0.5 * TAU * abs(far - near));
  let rgb = mix(vec3(1.0), hue(HUE_BASE + HUE_SPAN * chord + circle.phase), 0.8);  // toward white by 0.2. Mirrored.
  // Thin the lines as the point count grows so total ink, and so brightness, stays roughly constant.
  let alpha = clamp(pow(f32(n) / ALPHA_REF, -ALPHA_POW), ALPHA_MIN, 1.0);

  var o: COut;
  o.pos = vec4(vec2(cos(a), sin(a)) * fit * CIRCLE_MARGIN, 0.0, 1.0);
  o.color = vec4(rgb, alpha);
  return o;
}
@fragment fn fs_circle(in: COut) -> @location(0) vec4<f32> {
  return in.color;   // straight alpha; the pipeline blends additively
}
