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
