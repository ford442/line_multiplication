import { describe, expect, it } from 'vitest';
import shader from '../shaders.wgsl?raw';
import { STICK_UNIFORM } from './stick-view';
import { CIRCLE_UNIFORM } from './circle-view';

// WGSL uniform layout rules for the types these structs use (WGSL spec, "Alignment and Size").
const TYPES: Record<string, { size: number; align: number }> = {
  'f32': { size: 4, align: 4 },
  'u32': { size: 4, align: 4 },
  'i32': { size: 4, align: 4 },
  'vec2<f32>': { size: 8, align: 8 },
  'vec3<f32>': { size: 12, align: 16 },
  'vec4<f32>': { size: 16, align: 16 },
  'mat4x4<f32>': { size: 64, align: 16 },
};

/** Byte offset of every member of `struct name`, plus the struct's size, from the WGSL source. */
const structLayout = (name: string) => {
  const body = shader.match(new RegExp(`struct ${name}\\s*\\{([^}]*)\\}`))?.[1];
  if (!body) throw new Error(`struct ${name} not found in shaders.wgsl`);
  const offsets: Record<string, number> = {};
  let offset = 0, maxAlign = 1;
  for (const [, member, type] of body.replace(/\/\/.*$/gm, '').matchAll(/(\w+)\s*:\s*([\w<>]+)/g)) {
    const t = TYPES[type!];
    if (!t) throw new Error(`add ${type} to TYPES to lay out struct ${name}`);
    offset = Math.ceil(offset / t.align) * t.align;
    offsets[member!] = offset;
    offset += t.size;
    maxAlign = Math.max(maxAlign, t.align);
  }
  return { offsets, size: Math.ceil(offset / maxAlign) * maxAlign };
};

describe('uniform layouts match shaders.wgsl', () => {
  it('struct U (stick diagram) matches STICK_UNIFORM', () => {
    const { offsets, size } = structLayout('U');
    const { floats, ...fields } = STICK_UNIFORM;
    expect(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v * 4]))).toEqual(offsets);
    expect(floats * 4).toBe(size);
  });

  it('struct C (times-table circle) matches CIRCLE_UNIFORM', () => {
    const { offsets, size } = structLayout('C');
    const { bytes, ...fields } = CIRCLE_UNIFORM;
    expect(fields).toEqual(offsets);
    expect(bytes).toBe(size);
    expect(shader).toMatch(/pointCount:\s*u32/); // written through the Uint32Array view
  });
});
