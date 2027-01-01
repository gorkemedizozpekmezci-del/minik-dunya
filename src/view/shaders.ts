import { CELL } from './camera.ts';
import { FOAM, INKS, TIP, WATER } from './ground.ts';
import { RIPPLE_STEPS } from './painter.ts';

/**
 * The programs for the graphics card. Nothing is blurred by the card itself: a pixel of the screen
 * that shows several pixels of the art takes the mean of `taps` × `taps` of them.
 */
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
`;

/** One triangle that covers the whole screen. */
export const GROUND_VERTEX = `${HEAD}
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1, 0, 1);
}`;

export const GROUND_FRAGMENT = `${HEAD}
uniform usampler2D ground;
uniform vec3 inks[${INKS.length}];
uniform vec3 ripple;
uniform vec2 corner;
uniform float zoom;
uniform float height;
uniform int step23;
uniform int taps;
/** Seconds, or less than 0 if nothing should move. */
uniform float beat;
uniform float force;
out vec4 color;

uint inkAt(ivec2 at) {
  return texelFetch(ground, clamp(at, ivec2(0), textureSize(ground, 0) - 1), 0).r;
}

/** Whether a gust bends the grass here. Gusts go across the meadows. */
bool bends(ivec2 at) {
  float gust = sin(beat * 2.2 - float(at.x) * 0.05 + sin(float(at.y) * 0.045) * 2.0);
  return gust > 0.95 - force * 0.4;
}

vec3 look(ivec2 at) {
  at = clamp(at, ivec2(0), textureSize(ground, 0) - 1);
  uint ink = inkAt(at);
  if (beat >= 0.0) {
    if (ink >= ${FOAM}u && ink < ${FOAM + 3}u) {
      // The foam comes and goes along the shore.
      float wave = sin(beat * 1.1 + float(at.x) * 0.11 + sin(float(at.y) * 0.13) * 1.5);
      return inks[max(${FOAM}, int(ink) - int(1.0 + wave * 0.99))];
    }
    if (taps == 1 && force > 0.0) {
      if (ink >= ${TIP}u && ink < ${TIP + 5}u) {
        if (bends(at)) return inks[ink - ${TIP}u];
      } else if (ink < 5u) {
        ivec2 left = at - ivec2(1, 0);
        uint beside = inkAt(left);
        if (beside >= ${TIP}u && beside < ${TIP + 5}u && bends(left)) return inks[beside];
      }
    }
  }
  if (ink >= ${WATER}u && ink < ${FOAM}u) {
    ivec2 cell = at / ${CELL};
    ivec2 inside = at % ${CELL};
    bool wave = (cell.x * 7 + cell.y * 13 + step23) % ${RIPPLE_STEPS} < 2;
    if (wave && inside.y == 7 && inside.x >= 4 && inside.x < 11) return ripple;
    if (beat >= 0.0 && taps == 1) {
      // The sun on the water: short lines that come and go slowly.
      int lot = (cell.x * 5471 + cell.y * 8837) & 1023;
      ivec2 spot = inside - ivec2(2 + lot % 9, 2 + lot / 9 % 12);
      if (spot.y == 0 && spot.x >= 0 && spot.x < 3) {
        float shine = sin(beat * 0.7 + float(lot) * 0.37);
        return mix(inks[ink], ripple, clamp(shine - 0.4, 0.0, 0.5));
      }
    }
  }
  return inks[ink];
}

void main() {
  vec2 pixel = vec2(gl_FragCoord.x, height - gl_FragCoord.y) - 0.5 - corner;
  vec3 sum = vec3(0);
  for (int y = 0; y < taps; y++) {
    for (int x = 0; x < taps; x++) {
      sum += look(ivec2(floor((pixel + (vec2(x, y) + 0.5) / float(taps)) / zoom)));
    }
  }
  color = vec4(sum / float(taps * taps), 1);
}`;

/** Parts of the atlas. \`place\` is on the map, and what comes out is on whole pixels of the screen. */
export const SPRITE_VERTEX = `${HEAD}
layout(location = 0) in vec2 place;
layout(location = 1) in uvec4 area;
layout(location = 2) in vec4 ink;
uniform vec2 corner;
uniform float zoom;
uniform vec2 screen;
/** The wind to the right and in any direction, and the seconds. */
uniform vec3 wind;
out vec2 inside;
flat out ivec4 part;
flat out int mirrored;
flat out vec4 tint;
flat out float lean;

void main() {
  vec2 unit = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // The height also says how far the wind moves it, and the width whether it is mirrored.
  vec2 whole = vec2(area.zw & 255u);
  float sway = float(area.w >> 8) * 0.34;
  lean = 0.0;
  if (sway > 0.0 && wind.y > 0.0) {
    float swing = sin(wind.z * 2.2 - place.x * 0.05 + sin(place.y * 0.045) * 2.0);
    lean = sway * (wind.x * 0.45 + wind.y * 0.55 * swing);
  }
  // What is moved needs some room at its sides.
  float room = abs(lean) >= 0.5 ? 3.0 : 0.0;
  vec2 size = max(floor((whole + vec2(room * 2.0, 0)) * zoom + 0.5), 1.0);
  vec2 point = floor(corner + (place - vec2(room, 0)) * zoom + 0.5) + unit * size;
  gl_Position = vec4((point / screen * 2.0 - 1.0) * vec2(1, -1), 0, 1);
  inside = unit * (whole + vec2(room * 2.0, 0)) - vec2(room, 0);
  part = ivec4(area.xy, whole);
  mirrored = int(area.z >> 8);
  tint = ink;
}`;

export const SPRITE_FRAGMENT = `${HEAD}
uniform sampler2D atlas;
uniform float zoom;
uniform int taps;
in vec2 inside;
flat in ivec4 part;
flat in int mirrored;
flat in vec4 tint;
flat in float lean;
out vec4 color;

vec4 texel(ivec2 at) {
  if (lean == 0.0) at = clamp(at, ivec2(0), part.zw - 1);
  else {
    at.y = clamp(at.y, 0, part.w - 1);
    // Row by row, the top the most, and the foot not at all.
    float high = 1.0 - float(at.y) / float(part.w);
    at.x -= int(floor(lean * high * high * 1.4 + 0.5));
    if (at.x < 0 || at.x >= part.z) return vec4(0);
  }
  if (mirrored == 1) at.x = part.z - 1 - at.x;
  return texelFetch(atlas, part.xy + at, 0);
}

void main() {
  vec4 sum = vec4(0);
  for (int y = 0; y < taps; y++) {
    for (int x = 0; x < taps; x++) {
      vec2 at = inside + ((vec2(x, y) + 0.5) / float(taps) - 0.5) / zoom;
      sum += texel(ivec2(floor(at)));
    }
  }
  color = sum / float(taps * taps) * tint;
}`;

/** Boxes in one color, or with a \`thickness\` the ellipse that fits into the box. */
export const SHAPE_VERTEX = `${HEAD}
layout(location = 0) in vec4 box;
layout(location = 1) in vec4 ink;
layout(location = 2) in float thickness;
uniform vec2 screen;
out vec2 away;
flat out vec2 radius;
flat out vec4 tint;
flat out float stroke;

void main() {
  vec2 unit = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 more = vec2(thickness > 0.0 ? thickness + 1.0 : 0.0);
  vec2 point = box.xy - more + unit * (box.zw + 2.0 * more);
  gl_Position = vec4((point / screen * 2.0 - 1.0) * vec2(1, -1), 0, 1);
  radius = box.zw / 2.0;
  away = point - box.xy - radius;
  tint = ink;
  stroke = thickness;
}`;

export const SHAPE_FRAGMENT = `${HEAD}
in vec2 away;
flat in vec2 radius;
flat in vec4 tint;
flat in float stroke;
out vec4 color;

void main() {
  color = tint;
  if (stroke > 0.0) {
    float reach = length(away / radius);
    float distance = (reach - 1.0) * reach / max(length(away / (radius * radius)), 0.0001);
    color *= clamp(stroke / 2.0 - abs(distance) + 0.5, 0.0, 1.0);
  }
}`;

/** Shadows are as long as this part of the height of what casts them. */
const FLAT = 0.42;

/** Where it begins, above the lowest row. */
const FOOT = 2;

/** The same list as for sprites, but each one lies on the ground, away from the sun and towards us. */
export const SHADOW_VERTEX = `${HEAD}
layout(location = 0) in vec2 place;
layout(location = 1) in uvec4 area;
uniform vec2 corner;
uniform float zoom;
uniform vec2 screen;
uniform float lean;
out vec2 inside;
flat out ivec4 part;
flat out int mirrored;

void main() {
  vec2 unit = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 whole = vec2(area.zw & 255u);
  float reach = lean * whole.y;
  vec2 from = vec2(min(0.0, reach) - 1.0, whole.y - ${FOOT}.0);
  vec2 to = vec2(whole.x + max(0.0, reach) + 1.0, whole.y * ${1 + FLAT});
  inside = mix(from, to, unit);
  vec2 point = corner + (place + inside) * zoom;
  gl_Position = vec4((point / screen * 2.0 - 1.0) * vec2(1, -1), 0, 1);
  part = ivec4(area.xy, whole);
  mirrored = int(area.z >> 8);
}`;

export const SHADOW_FRAGMENT = `${HEAD}
uniform sampler2D atlas;
uniform float lean;
uniform float strength;
in vec2 inside;
flat in ivec4 part;
flat in int mirrored;
out vec4 color;

void main() {
  // Whole pixels of the art, as everywhere.
  vec2 at = floor(inside) + 0.5;
  float high = (at.y - float(part.w) + ${FOOT}.0) / ${FLAT};
  ivec2 from = ivec2(floor(vec2(at.x - lean * high, float(part.w) - high)));
  if (any(lessThan(from, ivec2(0))) || any(greaterThanEqual(from, part.zw))) discard;
  if (mirrored == 1) from.x = part.z - 1 - from.x;
  if (texelFetch(atlas, part.xy + from, 0).a < 0.5) discard;
  color = vec4(vec3(0.05, 0.1, 0.13) * strength, strength);
}`;

/** Lights on the small picture of all lights. \`lamp\` is where one is, and how far it reaches. */
export const LAMP_VERTEX = `${HEAD}
layout(location = 0) in vec3 lamp;
layout(location = 1) in vec4 ink;
uniform vec2 screen;
out vec2 away;
flat out vec3 tint;

void main() {
  away = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  gl_Position = vec4(((lamp.xy + away * lamp.z) / screen * 2.0 - 1.0) * vec2(1, -1), 0, 1);
  tint = ink.rgb;
}`;

export const LAMP_FRAGMENT = `${HEAD}
in vec2 away;
flat in vec3 tint;
out vec4 color;

void main() {
  float near = max(0.0, 1.0 - dot(away, away));
  color = vec4(tint * near * near, 1);
}`;

/** In full light, everything is a bit brighter and warmer than by day. */
const FULL = 'vec3(1.3, 1.13, 0.92)';
const STEPS = 14;

/** What the picture is multiplied with, divided by 2, so that it can also get brighter. */
export const LIGHT_FRAGMENT = `${HEAD}
uniform sampler2D lamps;
uniform vec3 ambient;
/** Whether there are any lights at all. */
uniform bool lit;
uniform vec2 corner;
uniform float zoom;
uniform vec2 screen;
out vec4 color;

void main() {
  vec3 light = ambient;
  if (lit) {
    vec2 at = vec2(gl_FragCoord.x, screen.y - gl_FragCoord.y);
    // The same for a whole pixel of the art, and in steps, like everything else.
    if (zoom >= 1.0) at = (floor((at - corner) / zoom) + 0.5) * zoom + corner;
    vec3 shine = texture(lamps, vec2(at.x, screen.y - at.y) / screen).rgb;
    shine = floor(shine * ${STEPS}.0 + 0.5) / ${STEPS}.0;
    light += shine * max(${FULL} - ambient, 0.0);
  }
  color = vec4(light / 2.0, 1);
}`;
