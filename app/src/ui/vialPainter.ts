import { MOST_BUBBLES, MOST_DROPS, type Ball, type Inside, type Liquid } from '../core/liquid.ts';
import type { Color } from './colors.ts';

/** Draws a glass with liquid in it. One hidden canvas draws all of them, and each picture is copied to its place. */

export interface Look {
  /** The canvas in CSS pixels. */
  width: number;
  height: number;
  ratio: number;
  color: Color;
  /** On a light page, glass is seen by its dark edges instead of its bright ones. */
  light: boolean;
  /** From 0 to 1, the light from inside once the goal is reached. */
  glow: number;
  /** Fine marks on the glass, one for each time. 0 for none. */
  marks: number;
}

/** Between two chambers, and how thick the glass is. */
const GAP = 4;
const WALL = 3.5;
/** How far the surface goes up and down, seen from a little above, as a part of the radius. */
const FLAT = 0.3;
export const MOST_CHAMBERS = 7;

const outsideOf = (height: number, parts: number) => (height - GAP * (parts - 1)) / parts;
export const insideOf = (width: number, height: number, parts: number): Inside => ({ height: outsideOf(height, parts) - 2 * WALL, radius: width / 2 - WALL });
const flatness = ({ height, radius }: Inside) => Math.min(radius * FLAT, height * 0.24);

const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `
precision highp float;
uniform vec3 view;
uniform vec3 tint;
uniform vec4 feel;   // light page, glow, marks, time
uniform vec3 parts;  // how many, how high one is outside, how flat the surface is
uniform vec4 fill[${MOST_CHAMBERS}];  // surface, lean, stir, wet or not
uniform vec4 bubble[${MOST_BUBBLES}]; // x, up, radius, how much of it is there
uniform vec4 drop[${MOST_DROPS}];

float soft(float edge, float d) { return smoothstep(edge, -edge, d); }
float blend(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
// Lays a color over what is there. Both have their alpha in them.
vec4 lay(vec4 under, vec3 color, float alpha) { return vec4(color * alpha, alpha) + under * (1.0 - alpha); }
// How far outside a glass, half as wide as r and half as high as tall. Its corners are parts of an oval, cap in size.
float glassEdge(vec2 q, float r, float tall, vec2 cap) {
  vec2 d = max(vec2(0.0), (abs(q) - (vec2(r, tall) - cap)) / cap);
  float far = length(d);
  if (far < 0.001) return max(abs(q.x) - r, abs(q.y) - tall);
  float round = (far - 1.0) * far / max(0.0001, length(d / cap));
  return max(round, max(abs(q.x) - r, abs(q.y) - tall));
}

void main() {
  float px = 1.0 / view.z;
  vec2 p = gl_FragCoord.xy * px;
  float W = ${WALL.toFixed(1)};
  float R = view.x * 0.5;
  float r = R - W;
  float one = parts.y + ${GAP.toFixed(1)};
  float at = min(floor(p.y / one), parts.x - 1.0);
  // From the middle, and from the bottom of this chamber.
  vec2 q = vec2(p.x - R, p.y - at * one);
  vec2 all = vec2(q.x, p.y);
  float tall = parts.y * 0.5;
  // Low chambers are flat pills, high ones have the round ends of a vial.
  float cap = min(R * 0.8, tall);
  float side = min(R, tall * 1.3);
  vec2 c = vec2(q.x, q.y - tall);
  float outer = glassEdge(c, R, tall, vec2(side, cap));
  if (outer > 1.0) { gl_FragColor = vec4(0.0); return; }
  float inside = glassEdge(c, r, tall - W, max(vec2(side, cap) - W, 2.0));
  float light = feel.x;
  // Which way the glass faces here.
  vec2 n = vec2(c.x / R, sign(c.y) * max(0.0, abs(c.y) - (tall - cap)) / cap);
  float up = sqrt(max(0.0, 1.0 - dot(n, n)));
  vec4 paint = vec4(0.0);

  // Behind: the far wall of the empty glass.
  float hollow = soft(px, inside);
  paint = lay(paint, mix(vec3(0.0), tint * 0.35, light), hollow * mix(0.24, 0.05, light) * (1.1 - 0.5 * smoothstep(-0.2, 0.9, n.x)));
  paint = lay(paint, mix(tint * 1.2 + 0.1, tint, light), hollow * 0.10 * smoothstep(0.1, 1.0, n.x));

  // The liquid. Its surface is a round plate, seen from a little above.
  vec4 f = fill[0];
  for (int i = 1; i < ${MOST_CHAMBERS}; i++) if (float(i) == at) f = fill[i];
  float k = clamp(q.x / r, -1.0, 1.0);
  float round = sqrt(1.0 - k * k);
  float flat_ = parts.z * round;
  float wave = f.z * parts.z * 0.16 * (sin(k * 5.0 + feel.w * 12.0) + 0.6 * sin(k * 9.0 - feel.w * 17.0)) * round;
  float level = f.x + f.y * q.x + wave;
  float body = q.y - (level + flat_);
  float ball = 0.0;
  vec2 bow = vec2(0.0);
  // Drops hang on to the liquid before they let go.
  for (int i = 0; i < ${MOST_DROPS}; i++) {
    vec4 b = drop[i];
    if (b.w <= 0.0) continue;
    vec2 to = all - b.xy;
    if (length(to) < b.z * 1.15 && body > 0.0) { ball = b.w; bow = to / b.z; }
    body = blend(body, length(to) - b.z, 6.0);
  }
  float wet = hollow * soft(px, body) * step(0.5, f.w);
  float depth = up;
  // Light comes from the left, goes through, and gathers on the right.
  vec3 deep = tint * mix(0.42, 0.66, light);
  vec3 clear = mix(tint * 1.12 + 0.05, tint * 1.02 + 0.12, light);
  float low = smoothstep(-0.95, 0.95, n.x);
  vec3 juice = mix(deep, clear, 0.2 + 0.55 * low * low + 0.18 * (1.0 - depth));
  juice += (tint * 0.7 + 0.18) * 0.42 * exp(-pow((n.x - 0.6) * 4.4, 2.0)) * depth;
  // Deeper down it is darker, and the round bottom holds a little light.
  float under = clamp((level - q.y) / max(24.0, view.y * 0.7), 0.0, 1.0);
  juice *= 1.08 - 0.3 * under;
  juice += tint * 0.4 * smoothstep(0.35, 0.95, -n.y) * smoothstep(1.0, 0.7, length(n)) * step(1.5, parts.y / cap);
  juice = mix(juice, tint * 1.1 + 0.16, feel.y * (0.1 + 0.26 * depth * (1.0 - 0.5 * under)));
  juice = mix(juice, juice * 0.78, smoothstep(-2.5, 0.0, inside));

  for (int i = 0; i < ${MOST_BUBBLES}; i++) {
    vec4 b = bubble[i];
    if (b.w <= 0.0) continue;
    vec2 to = (all - b.xy) / b.z;
    float away = length(to);
    if (away > 1.3) continue;
    float here = soft(px / b.z, away - 1.0) * b.w;
    float ring = smoothstep(0.45, 0.98, away) * here;
    float shine = smoothstep(0.42, 0.1, length(to + vec2(0.36, -0.38))) * here;
    juice = mix(juice, clear * 1.1 + 0.1, here * 0.35);
    juice += (vec3(1.0) - juice) * (ring * 0.42 * (0.55 + 0.45 * to.x) + shine * 0.9);
  }

  // The surface itself: lighter, with rings that run out over it.
  float across = (q.y - level) / max(flat_, 0.001);
  float off = abs(q.y - level) - flat_;
  float face = step(0.5, f.w) * smoothstep(px * 1.2, -px * 1.2, off) * hollow;
  float rad = length(vec2(across * round, k));
  float rings = sin(rad * 13.0 - feel.w * 16.0) * f.z;
  vec3 top = mix(tint * 1.2 + 0.16, tint * 0.95 + 0.27, light) + feel.y * (tint * 0.12 + 0.05);
  top *= 0.92 - 0.12 * across + rings * 0.16 - 0.1 * k;
  juice = mix(juice, top, face * 0.9);
  // Where it climbs the glass a little, it catches the light.
  float rim = smoothstep(px * 1.5 + 0.35, 0.0, abs(off)) * round * step(0.5, f.w);
  juice += (vec3(1.0) - juice) * rim * (across < 0.0 ? 0.42 : 0.2);
  // A drop in the air is a small ball of its own.
  vec3 round_ = mix(deep, clear, smoothstep(-0.8, 0.9, bow.x - bow.y)) + 0.7 * smoothstep(0.4, 0.05, length(bow + vec2(0.35, -0.38)));
  juice = mix(juice, round_, ball);
  paint = lay(paint, clamp(juice, 0.0, 1.0), wet * 0.95);

  // Marks on the glass, one for each time.
  if (feel.z > 1.0) {
    float every = (parts.y - 2.0 * W) / feel.z;
    float to = (q.y - W) / every;
    float nearest = floor(to + 0.5);
    float mark = soft(px * 0.7, abs(to - nearest) * every - 0.45) * step(0.5, nearest) * step(nearest, feel.z - 0.5);
    mark *= step(r * 0.6, q.x) * step(q.x, r * 0.86) * hollow;
    paint = lay(paint, mix(vec3(1.0), mix(tint * 0.4, vec3(1.0), wet), light), mark * mix(0.42, 0.55, light));
  }

  // In front: the glass. Its edges mirror the room, and a tall window shines in it on the left.
  float glass = soft(px, outer);
  paint = lay(paint, mix(vec3(1.0), tint * 0.5, light), glass * pow(1.0 - up, 2.2) * mix(0.32, 0.28, light) * (0.6 + 0.4 * smoothstep(0.4, -1.0, n.x)));
  float ends = smoothstep(0.95, 0.35, abs(n.y));
  float window = smoothstep(-0.82, -0.77, n.x) * smoothstep(-0.5, -0.58, n.x) * ends;
  paint = lay(paint, vec3(1.0), glass * window * mix(0.3, 0.6, light) * (0.55 + 0.45 * smoothstep(-0.5, -0.78, n.x)));
  float thin = smoothstep(-0.44, -0.42, n.x) * smoothstep(-0.37, -0.39, n.x) * ends;
  paint = lay(paint, vec3(1.0), glass * thin * mix(0.12, 0.3, light));
  float right = smoothstep(0.76, 0.84, n.x) * smoothstep(0.95, 0.88, n.x) * ends;
  paint = lay(paint, mix(tint * 0.5 + 0.5, vec3(1.0), light), glass * right * mix(0.16, 0.45, light));
  float line = smoothstep(px + 0.7, 0.0, abs(outer + 0.7));
  paint = lay(paint, mix(vec3(1.0), tint * 0.45, light), line * mix(0.2 + 0.35 * smoothstep(0.2, -1.0, n.x - n.y), 0.28, light));
  gl_FragColor = paint * glass;
}`;

type Paint = (liquid: Liquid, look: Look) => void;
let shared: { canvas: HTMLCanvasElement; paint: Paint } | null | undefined;

/** Draws one picture. False if there is no WebGL, and then a plain bar stays in its place. */
export function drawVial(to: CanvasRenderingContext2D, liquid: Liquid, look: Look): boolean {
  if (shared === undefined) shared = prepare();
  if (!shared) return false;
  const [width, height] = sizeOf(look);
  if (to.canvas.width !== width || to.canvas.height !== height) [to.canvas.width, to.canvas.height] = [width, height];
  shared.paint(liquid, look);
  to.globalCompositeOperation = 'copy';
  to.drawImage(shared.canvas, 0, shared.canvas.height - height, width, height, 0, 0, width, height);
  return true;
}

const sizeOf = ({ width, height, ratio }: Look) => [Math.round(width * ratio), Math.round(height * ratio)] as const;

function prepare(): typeof shared {
  const canvas = document.createElement('canvas');
  // An iPhone can take the graphics away. The next picture then starts anew.
  canvas.addEventListener('webglcontextlost', () => (shared = undefined), { once: true });
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('The glasses cannot be drawn', ...gl.getAttachedShaders(program)!.map((one) => gl.getShaderInfoLog(one)));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  // One triangle that is larger than the picture.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const place = (name: string) => gl.getUniformLocation(program, name);
  const [view, tint, feel, parts, fill, bubble, drop] = [place('view'), place('tint'), place('feel'), place('parts'), place('fill'), place('bubble'), place('drop')];
  const [levels, bubbles, drops] = [new Float32Array(MOST_CHAMBERS * 4), new Float32Array(MOST_BUBBLES * 4), new Float32Array(MOST_DROPS * 4)];

  /** Puts bubbles or drops where the picture wants them. They come and go softly. */
  function put(balls: Ball[], into: Float32Array, every: number) {
    into.fill(0);
    balls.slice(0, into.length / 4).forEach((ball, i) => {
      const here = ball.age <= 0 && ball.life > 1 ? 0 : Math.max(0, Math.min(1, ball.life / 0.14, 0.4 + ball.age / 0.1));
      into.set([ball.x, ball.chamber * every + WALL + ball.up, ball.r * (0.45 + 0.55 * here), here], i * 4);
    });
    return into;
  }

  return {
    canvas,
    paint(liquid, look) {
      const [width, height] = sizeOf(look);
      if (canvas.width < width) canvas.width = width;
      if (canvas.height < height) canvas.height = height;
      gl.viewport(0, 0, width, height);
      const { chambers } = liquid;
      const outside = outsideOf(look.height, chambers.length);
      const inside = insideOf(look.width, look.height, chambers.length);
      const flat = flatness(inside);
      gl.uniform3f(view, look.width, look.height, look.ratio);
      gl.uniform3f(tint, ...look.color);
      gl.uniform4f(feel, look.light ? 1 : 0, look.glow, look.marks, liquid.time % 1000);
      gl.uniform3f(parts, chambers.length, outside, flat);
      levels.fill(0);
      // Full is when the surface is just out of sight at the top.
      chambers.forEach((one, i) => levels.set([WALL + one.at * (inside.height + flat * 0.4), one.lean, one.stir, one.at > 0.001 ? 1 : 0], i * 4));
      gl.uniform4fv(fill, levels);
      gl.uniform4fv(bubble, put(liquid.bubbles, bubbles, outside + GAP));
      gl.uniform4fv(drop, put(liquid.drops, drops, outside + GAP));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
