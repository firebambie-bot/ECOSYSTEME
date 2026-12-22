import { PLANT_GRID, WORLD_SIZE } from '../engine/index.ts';

const COMMON = `#version 300 es
precision highp float;
precision highp int;
// Integer hash: the same speckles on every graphics card.
uint hash(uvec2 p) {
  uint h = p.x * 374761393u + p.y * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
float unit(uint h) { return float(h & 65535u) / 65535.0; }
`;

const VIEW = `
uniform vec2 uCenter;
uniform vec2 uScale;
vec4 project(vec2 world) { return vec4((world - uCenter) * uScale * vec2(1.0, -1.0), 0.0, 1.0); }
`;

/** The slide: bare agar, a wash of green, and one algal cell per tuft of plants. */
export const GROUND_VERTEX = `${COMMON}
uniform vec2 uCenter;
uniform vec2 uScale;
out vec2 vWorld;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vWorld = uCenter + corner * vec2(1.0, -1.0) / uScale;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

export const GROUND_FRAGMENT = `${COMMON}
in vec2 vWorld;
uniform sampler2D uPlants;
uniform float uDrought;
uniform float uTime;
out vec4 color;
const float WORLD = ${WORLD_SIZE}.0;
const float CELL = 12.0;

float cover(vec2 p) { return texture(uPlants, p / WORLD).r; }

void main() {
  vec2 p = vWorld;
  float px = fwidth(p.x);
  float outside = max(max(-p.x, p.x - WORLD), max(-p.y, p.y - WORLD));
  vec3 agar = mix(vec3(0.945, 0.925, 0.855), vec3(0.955, 0.890, 0.760), uDrought);
  float green = cover(p);
  vec3 c = mix(agar, vec3(0.735, 0.835, 0.660), smoothstep(0.0, 0.9, green) * 0.75);

  // Algae: each square of a jittered lattice holds one cell once plants are dense enough.
  // A cell never reaches further than half a square, so four squares are enough.
  vec2 base = floor(p / CELL - 0.5);
  for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) {
    vec2 q = base + vec2(i, j);
    if (q.x < 0.0 || q.y < 0.0) continue;
    uint h = hash(uvec2(q));
    vec2 jitter = vec2(unit(h), unit(h >> 8));
    vec2 at = (q + 0.15 + 0.7 * jitter) * CELL;
    if (at.x > WORLD || at.y > WORLD) continue;
    float grown = smoothstep(0.0, 0.35, cover(at) - 0.85 * unit(hash(uvec2(q) + 91u)));
    float r = (2.2 + 3.2 * unit(h >> 4)) * grown;
    float d = length(p - at + 0.4 * sin(uTime * 0.4 + 6.0 * jitter)) - r;
    float inside = smoothstep(px, -px, d) * step(0.01, grown);
    float wall = smoothstep(1.1 + px, 0.0, abs(d + 0.6));
    vec3 leaf = mix(vec3(0.520, 0.690, 0.400), vec3(0.330, 0.575, 0.420), unit(h >> 12));
    leaf = mix(leaf, vec3(0.720, 0.620, 0.320), uDrought * 0.6);
    c = mix(c, mix(leaf, leaf * 0.72, wall * 0.8), inside * 0.62);
  }

  // Beyond the edge: the thickness of the glass.
  float glass = smoothstep(-px, px, outside);
  vec3 beyond = mix(vec3(0.800, 0.810, 0.770), vec3(0.720, 0.735, 0.705), smoothstep(0.0, 500.0, outside));
  c = mix(c, beyond, glass);
  c = mix(c, vec3(0.450, 0.490, 0.450), smoothstep(3.0 + px, 1.5, abs(outside)) * 0.55);
  color = vec4(c, 1.0);
}`;

/** One instanced quad per creature; every gene is visible in the fragment shader. */
export const CREATURE_VERTEX = `${COMMON}
${VIEW}
layout(location = 0) in vec4 aPlace;    // from xy, to xy
layout(location = 1) in vec4 aHeading;  // from xy, to xy
layout(location = 2) in vec4 aBody;     // size, speed, vision, diet
layout(location = 3) in vec4 aState;    // fecundity, hue, energy, mode
layout(location = 4) in vec4 aLife;     // id, age, pace, -
uniform float uBlend;
out vec2 vLocal;
flat out vec4 vBody;
flat out vec4 vState;
flat out vec3 vLife;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vLocal = mix(vec2(-3.7, -1.9), vec2(2.4, 1.9), corner);
  vec2 heading = mix(aHeading.xy, aHeading.zw, uBlend);
  heading = dot(heading, heading) < 1e-4 ? aHeading.zw : normalize(heading);
  // The young grow for ten seconds. Only the drawing does: the engine ignores it.
  float grown = mix(0.45, 1.0, smoothstep(0.0, 10.0, aLife.y));
  float radius = (5.0 + 5.0 * aBody.x) * grown;
  vec2 world = mix(aPlace.xy, aPlace.zw, uBlend)
    + radius * (vLocal.x * heading + vLocal.y * vec2(-heading.y, heading.x));
  vBody = aBody;
  vState = aState;
  vLife = aLife.xyz;
  gl_Position = project(world);
}`;

export const CREATURE_FRAGMENT = `${COMMON}
in vec2 vLocal;
flat in vec4 vBody;
flat in vec4 vState;
flat in vec3 vLife;
uniform float uTime;
out vec4 color;

// Stains: evenly bright colours around the wheel, like dyes on a slide.
vec3 stain(float hue) {
  vec3 c = 0.5 + 0.5 * cos(6.28318 * (hue + vec3(0.0, 0.67, 0.33)));
  float grey = dot(c, vec3(0.35, 0.50, 0.15));
  return clamp(mix(vec3(grey), c, 0.85) * (0.62 / max(0.62, grey + 0.25)) + 0.06, 0.0, 1.0);
}

void over(inout vec4 under, vec3 c, float a) {
  a = clamp(a, 0.0, 1.0);
  float total = a + under.a * (1.0 - a);
  under.rgb = (c * a + under.rgb * under.a * (1.0 - a)) / max(total, 1e-4);
  under.a = total;
}

void main() {
  vec2 p = vLocal;
  float aa = max(length(vec2(dFdx(p.x), dFdy(p.x))), length(vec2(dFdx(p.y), dFdy(p.y))));
  float swift = clamp((vBody.y - 0.5) / 1.7, 0.0, 1.0);
  float sight = clamp((vBody.z - 0.4) / 1.4, 0.0, 1.0);
  float meat = smoothstep(0.25, 0.75, vBody.w);
  float energy = clamp(vState.z, 0.0, 1.0);
  float moving = clamp(vLife.z / max(vBody.y, 0.1), 0.0, 1.0);
  float phase = fract(vLife.x * 0.61803) * 6.28318;

  vec3 dye = stain(vState.y);
  vec3 ink = mix(dye * 0.38, vec3(0.13, 0.12, 0.17), 0.45);

  // Body: round when slow, a spindle when fast; hunters taper to a snout.
  float a = 1.0 + 0.55 * swift;
  float b = 0.92 - 0.42 * swift;
  float taper = 1.0 - (0.15 * swift + 0.42 * meat) * smoothstep(-0.2 * a, a, p.x);
  vec2 q = vec2(p.x, p.y / taper);
  vec2 ab = vec2(a, b);
  float k0 = length(q / ab), k1 = length(q / (ab * ab));
  float body = k0 * (k0 - 1.0) / max(k1, 1e-3) * mix(1.0, taper, 0.6);
  float angle = atan(q.y / b, q.x / a);

  // Edge: soft cilia on grazers, a crown of spines on hunters.
  float back = smoothstep(0.9, 1.7, abs(angle));
  float cilia = 0.10 * (0.5 + 0.5 * sin(angle * 26.0 + sin(uTime * 5.0 + phase + angle * 3.0))) * (1.0 - meat);
  float spikes = 1.0 - abs(fract(angle * 1.75) * 2.0 - 1.0);
  float spines = 0.42 * spikes * spikes * back * meat;

  // Tail: longer and livelier with speed.
  float reach = 0.5 + 2.0 * swift;
  float along = clamp((-a * 0.85 - p.x) / reach, 0.0, 1.0);
  float beat = sin(along * 5.5 + uTime * (4.0 + 7.0 * swift) + phase);
  float wave = beat * along * (0.12 + 0.28 * moving) * (0.6 + swift);
  float tail = max(abs(p.y - wave) - mix(0.17, 0.03, along), max(-a * 0.85 - reach - p.x, p.x + a * 0.6));

  vec4 c = vec4(ink, 0.0);
  over(c, ink, smoothstep(aa, -aa, tail) * 0.85);
  over(c, mix(ink, dye, 0.35), smoothstep(aa, -aa, body - cilia) * 0.38 * (1.0 - meat));
  over(c, ink, smoothstep(aa, -aa, body - spines) * meat);

  // Jaws: two hooks in front of a hunter.
  vec2 jawAt = vec2(p.x - a * 0.93, abs(p.y) - 0.21);
  float jaw = max(abs(length(jawAt - vec2(0.12, -0.10)) - 0.27) - 0.075, -jawAt.y - 0.05);
  over(c, ink, smoothstep(aa, -aa, jaw) * meat);

  // Membrane and cytoplasm. The hungry turn pale and thin.
  float fill = smoothstep(aa, -aa, body);
  float rim = smoothstep(0.20 + aa, 0.02, -body);
  vec3 plasma = mix(vec3(0.97, 0.95, 0.90), dye, 0.38 + 0.50 * energy);
  plasma *= 1.0 - 0.10 * smoothstep(0.0, 0.8, length(p - vec2(-0.2, 0.25)));
  over(c, plasma, fill * 0.94);
  over(c, ink, fill * rim * 0.9);

  // Nuclei: one per young in a typical litter.
  int litter = int(vState.x + 0.5);
  float nuclei = 1e3;
  for (int i = 0; i < 6; i++) {
    if (i >= litter) break;
    float turn = float(i) * 2.399 + phase;
    vec2 at = vec2(-0.28 * a, 0.0) + sqrt(float(i) + 0.3) * 0.17 * vec2(cos(turn) * a, sin(turn) * b * 1.2);
    nuclei = min(nuclei, length(p - at) - 0.105);
  }
  over(c, mix(ink, dye, 0.15), smoothstep(aa, -aa, max(nuclei, body + 0.12)) * 0.75);

  // Eyes: the size of the eye is the reach of the sight.
  float eyeR = 0.13 + 0.25 * sight;
  vec2 eye = vec2(p.x - a * 0.48, abs(p.y) - b * taper * 0.72);
  float ball = length(eye) - eyeR;
  over(c, ink, smoothstep(aa, -aa, ball - 0.055));
  over(c, vec3(0.99, 0.98, 0.94), smoothstep(aa, -aa, ball));
  over(c, vec3(0.08, 0.07, 0.10), smoothstep(aa, -aa, length(eye - vec2(eyeR * 0.3, 0.0)) - eyeR * 0.55));

  if (c.a < 0.01) discard;
  color = vec4(c.rgb * c.a, c.a);
}`;

/** A ring in world space: the selection, or the brush of a tool. */
export const RING_VERTEX = `${COMMON}
${VIEW}
uniform vec3 uRing;
uniform float uMargin;
out vec2 vOffset;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vOffset = corner * (uRing.z + uMargin);
  gl_Position = project(uRing.xy + vOffset);
}`;

export const RING_FRAGMENT = `${COMMON}
in vec2 vOffset;
uniform vec3 uRing;
uniform float uPixel;
uniform float uFill;
out vec4 color;
void main() {
  float d = length(vOffset) - uRing.z;
  float line = smoothstep(1.6 * uPixel, 0.6 * uPixel, abs(d));
  float a = max(line * 0.9, uFill * step(d, 0.0));
  color = vec4(vec3(0.12, 0.13, 0.18) * a, a);
}`;

export const PLANT_TEXTURE_SIZE = PLANT_GRID;
