import type { Ring } from '../core/wheel.ts';

/**
 * Draws the ring of the day as a solid thing: a body with two raised lips and a sunken track between them, and pieces
 * that lie in the track. Everything has a real slope, and one light from the top left falls on all of it.
 * Lengths are in the units of the dial. Angles go clockwise from the top.
 */

export type Rgb = [number, number, number];
export interface Solid {
  /** `night` is only a tint of the floor, `pocket` is a hollow where something fits, `ribbed` a piece with grooves. */
  form: 'night' | 'pocket' | 'piece' | 'ribbed';
  from: number;
  to: number;
  inner: number;
  outer: number;
  color: Rgb;
  /** From 0 to 1. */
  alpha: number;
  /** How high it is held above its place, from 0 to 1. */
  lift?: number;
}
export interface Body {
  ring: Ring;
  solids: Solid[];
  bead?: { x: number; y: number; size: number; color: Rgb };
  floor: Rgb;
  lip: Rgb;
  bright: Rgb;
  shadow: Rgb;
  /** How dark shadows are, and how much the edges shine. */
  shade: number;
  shine: number;
  /** Where the light has moved to, from -1 to 1. */
  tilt: { x: number; y: number };
  /** From 0, the whole day, to 1, close up. */
  close: number;
  /** From 0 to 1, how much the lower end fades away. */
  fade: number;
  alpha: number;
}
export interface RingPainter {
  /** There is no graphics chip: the processor does all of this, and a sharp ring would hold up everything else. */
  byHand: boolean;
  /** `width` and `height` are of the canvas, in units, and `sharp` is how many pixels one unit has. */
  draw(body: Body, width: number, height: number, sharp: number): void;
}

const STEPS = 64;
const FORMS = { night: 2, pocket: 3, piece: 4, ribbed: 5 };

const VERTEX = `
precision highp float;
attribute vec2 at;
uniform vec4 box;
uniform vec2 half_size;
uniform vec2 middle_at;
uniform bool around;
varying vec2 p;
void main() {
  // A strip along the ring, or a plain box.
  float turn = mix(box.x, box.y, at.x);
  float far = mix(box.z, box.w, at.y);
  p = around ? vec2(far * sin(turn), -far * cos(turn)) : vec2(mix(box.x, box.y, at.x), mix(box.z, box.w, at.y));
  gl_Position = vec4((p + middle_at) * vec2(1.0, -1.0) / half_size, 0.0, 1.0);
}`;

const FRAGMENT = `
precision highp float;
varying vec2 p;
uniform int form;
uniform vec2 middle_at;
/* The middle and half the width of a piece, as an angle and as a distance. */
uniform vec4 piece;
uniform vec2 track;
uniform vec3 color, lip, floor_color, shadow;
uniform vec3 bright;
uniform float shade, shine, close, fade, alpha, pixel, lift;
uniform vec2 tilt;

const vec3 LIGHT = vec3(-0.5, -0.62, 0.86);

vec3 lamp() { return normalize(LIGHT + vec3(tilt * 0.34, 0.0)); }

/* A face that looks up keeps its own color. One that looks to the light gets lighter, one that looks away darker. */
vec3 lit(vec3 base, vec3 normal, float gloss) {
  vec3 light = lamp();
  float straight = dot(normal, light) / light.z;
  float soft = max(0.0, 1.0 + (straight - 1.0) * (straight > 1.0 ? 0.62 : 0.25 + 0.7 * shade));
  vec3 middle = normalize(light + vec3(0.0, 0.0, 1.0));
  float spark = pow(max(0.0, dot(normal, middle)), 40.0) - pow(middle.z, 40.0);
  return base * soft + bright * max(0.0, spark) * gloss * shine;
}
/* A rounded edge: the slope at a distance inside of it. */
vec3 rounded(vec2 way, float inside, float width) {
  float rest = 1.0 - clamp(inside / width, 0.0, 1.0);
  float lean = rest * rest * 0.92;
  return vec3(way * lean, sqrt(1.0 - lean * lean));
}
/* How far a place is outside of the piece, and which way is out. */
float edge(vec2 at, float round, out vec2 way) {
  float far = length(at);
  vec2 out_way = at / far;
  float turn = atan(at.x, -at.y) - piece.x;
  turn = mod(turn + 3.14159265, 6.2831853) - 3.14159265;
  vec2 q = vec2((abs(turn) - piece.y) * far, abs(far - piece.z) - piece.w) + round;
  vec2 corner = max(q, 0.0);
  float reach = length(corner);
  vec2 local = reach > 0.0001 ? corner / reach : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  way = out_way * local.y * sign(far - piece.z) + vec2(-out_way.y, out_way.x) * local.x * sign(turn);
  return reach + min(max(q.x, q.y), 0.0) - round;
}
float cover(float outside) { return clamp(0.5 - outside / pixel, 0.0, 1.0); }

void main() {
  float far = length(p);
  vec2 away = p / max(far, 0.001);
  vec3 light = lamp();
  vec2 from = normalize(light.xy);
  /* From -1, away from the light, to 1. */
  float facing = dot(away, from);
  float rim = mix(3.6, 5.0, close);
  vec4 paint = vec4(0.0);

  if (form == 0) {
    float outer = track.y + rim;
    float inner = track.x - rim;
    /* What the whole ring throws onto the page: a tight dark line where it stands, and a wide soft one. */
    float down = length(p + from * mix(7.0, 9.0, close)) - outer + 6.0;
    float near = length(p + from * 1.6) - outer;
    float dark = far > inner ? max(0.62 * exp(-max(down, 0.0) * max(down, 0.0) / 190.0), 0.5 * exp(-max(near, 0.0) / 1.6)) * shade : 0.0;
    dark *= smoothstep(outer - 1.5, outer - 0.5, far);
    if (far < inner + 1.0) {
      /* The face inside lies lower, so the ring shades it at the side of the light. */
      float deep = inner - far;
      float under = max(0.0, facing);
      float lies = 0.30 + 0.70 * smoothstep(0.0, 1.0, 1.0 - deep / inner) ;
      dark = shade * (0.24 * lies + 0.85 * (0.25 + 0.75 * under) * exp(-deep / mix(2.2, 3.0, close)) + 0.42 * under * exp(-deep / 13.0)) * mix(1.0, 0.6, close);
      dark *= mix(1.0, smoothstep(150.0, 20.0, deep), close);
      float glow = 0.07 * shine * max(0.0, -facing) * exp(-deep / 16.0) * (1.0 - close);
      paint = vec4(shadow * dark + bright * glow, dark + glow);
    } else {
      paint = vec4(shadow * dark, dark);
    }
    float body = cover(far - outer) * cover(inner - far);
    if (body > 0.0) {
      float middle = far > (track.x + track.y) * 0.5 ? track.y + rim * 0.5 : track.x - rim * 0.5;
      float bend = clamp((far - middle) / (rim * 0.5), -1.0, 1.0);
      float lean = bend * bend * bend * 0.8;
      vec3 edge_face = lit(lip, vec3(away * lean, sqrt(1.0 - lean * lean)), 0.3);
      /* The walls of the track: the one at the side of the light shades the floor, the other one catches it. */
      float out_wall = max(0.0, track.y - far);
      float in_wall = max(0.0, far - track.x);
      float depth = mix(5.0, 8.0, close);
      float dim = 0.45 + 0.7 * shade;
      float hidden = 0.62 * max(0.0, facing) * exp(-out_wall / depth) + 0.62 * max(0.0, -facing) * exp(-in_wall / depth);
      float seam = (0.2 + 0.45 * shade) * (exp(-out_wall / 0.9) + exp(-in_wall / 0.9));
      float caught = 0.10 * (max(0.0, -facing) * exp(-out_wall / 2.5) + max(0.0, facing) * exp(-in_wall / 2.5));
      vec3 ground = mix(floor_color, shadow * 0.7, min(1.0, hidden * dim)) * (1.0 - seam) + bright * caught * shine;
      vec3 face = mix(edge_face, ground, cover(far - track.y) * cover(track.x - far));
      paint = mix(paint, vec4(face, 1.0), body);
    }
  } else if (form == 1) {
    /* What a piece throws onto the floor. The higher it is held, the farther and the softer. */
    vec2 way;
    float far_off = mix(1.5, 7.0, lift);
    float outside = edge(p + from * far_off, 3.0, way);
    float soft = mix(2.4, 8.0, lift);
    paint = vec4(shadow, 1.0) * (1.0 - smoothstep(-soft, soft, outside)) * mix(0.75, 0.5, lift) * min(1.0, shade * 1.25);
  } else if (form == 2) {
    vec2 way;
    float outside = edge(p, 0.5, way);
    float wall = min(track.y - far, far - track.x);
    paint = vec4(color, 1.0) * cover(outside) * smoothstep(0.0, 5.0, wall);
  } else if (form == 3) {
    /* A hollow: its edges lean the other way, and its floor lies in the shade of its own wall. */
    vec2 way;
    float outside = edge(p, 3.5, way);
    float inside = -outside;
    float width = mix(1.8, 2.4, close);
    vec3 normal = rounded(-way, inside, width);
    float depth = mix(4.5, 7.0, close);
    float turn = atan(p.x, -p.y) - piece.x;
    turn = mod(turn + 3.14159265, 6.2831853) - 3.14159265;
    vec2 along = vec2(-away.y, away.x);
    float hidden = max(0.0, facing) * exp(-(piece.z + piece.w - far) / depth) + max(0.0, -facing) * exp(-(far - piece.z + piece.w) / depth)
      + max(0.0, dot(along, from)) * exp(-(piece.y - turn) * far / depth) + max(0.0, -dot(along, from)) * exp(-(piece.y + turn) * far / depth);
    vec3 face = mix(lit(color, normal, 0.2), shadow * 0.7, (0.25 + 0.42 * shade) * min(1.0, hidden));
    paint = vec4(face, 1.0) * cover(outside);
  } else if (form == 6) {
    /* The bead of the present. */
    float size = piece.x;
    float drop = length(p + from * size * 0.34) - size;
    paint = vec4(shadow, 1.0) * 0.8 * min(1.0, shade * 1.4) * (1.0 - smoothstep(-size * 0.3, size * 0.62, drop));
    float part = min(far / size, 1.0);
    float lean = part * part * 0.9;
    vec3 face = lit(color, vec3(away * lean, sqrt(1.0 - lean * lean)), 0.6);
    vec2 spot = p - from * size * 0.36;
    face += bright * 0.42 * exp(-dot(spot, spot) / (size * size * 0.10));
    paint = mix(paint, vec4(min(face, 1.0), 1.0), cover(far - size));
  } else {
    vec2 way;
    float outside = edge(p, mix(2.6, 4.0, close), way);
    vec3 normal = rounded(way, -outside, mix(2.1, 3.0, close));
    if (form == 5) {
      /* Grooves across it. */
      float turn = atan(p.x, -p.y) - piece.x;
      float wave = sin(turn * piece.z * 6.2831853 / mix(5.0, 9.0, close));
      float room = smoothstep(2.0, 4.0, -outside);
      normal = normalize(normal + vec3(vec2(-away.y, away.x) * wave * 0.34 * room, 0.0));
    }
    /* The top is not a mirror: the light only gets a little weaker along it. */
    float along = 1.0 + 0.045 * dot(p / (track.y), from) * (1.0 - close) - 0.05 * (far - piece.z) / piece.w * -facing;
    vec3 face = lit(color * along, normal, 0.5) * (1.0 + 0.06 * lift);
    paint = vec4(min(face, 1.0), 1.0) * cover(outside);
  }
  paint *= alpha * (1.0 - fade * smoothstep(92.0, 150.0, p.y + middle_at.y));
  gl_FragColor = paint;
}`;

/** A phone can take the graphics away for a while. The page may ask for them again. */
const waitForIt = (event: Event) => event.preventDefault();

/** Null where the browser has no WebGL. Then wheelPaint.ts draws a flat ring. */
export function ringPainter(canvas: HTMLCanvasElement): RingPainter | null {
  canvas.addEventListener('webglcontextlost', waitForIt);
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error('The ring could not be made', gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const places = new Map<string, WebGLUniformLocation | null>();
  const place = (name: string) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
    return places.get(name)!;
  };
  const one = (name: string, value: number) => gl.uniform1f(place(name), value);
  const strip = new Float32Array(Array.from({ length: STEPS + 1 }, (_, i) => [i / STEPS, 0, i / STEPS, 1]).flat());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'at');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const chip = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    byHand: !!chip && /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(chip.UNMASKED_RENDERER_WEBGL))),
    draw({ ring, solids, bead, tilt, floor, lip, bright, shadow, shade, shine, close, fade, alpha }, width, height, sharp) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (alpha <= 0) return;
      gl.uniform2f(place('half_size'), width / 2, height / 2);
      gl.uniform2f(place('middle_at'), 0, ring.y);
      gl.uniform2f(place('track'), ring.inner, ring.outer);
      gl.uniform2f(place('tilt'), tilt.x, tilt.y);
      gl.uniform3f(place('floor_color'), ...floor);
      gl.uniform3f(place('lip'), ...lip);
      gl.uniform3f(place('bright'), ...bright);
      gl.uniform3f(place('shadow'), ...shadow);
      for (const [name, value] of Object.entries({ shade, shine, close, fade, alpha, pixel: 1 / sharp, lift: 0 })) one(name, value);
      const show = (form: number, around: boolean, box: [number, number, number, number]) => {
        gl.uniform1i(place('form'), form);
        gl.uniform1i(place('around'), Number(around));
        gl.uniform4f(place('box'), ...box);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 2 * (STEPS + 1));
      };
      show(0, false, [-width / 2, width / 2, -height / 2 - ring.y, height / 2 - ring.y]);
      const put = (solid: Solid, thrown: boolean) => {
        const lift = solid.lift ?? 0;
        const middle = (solid.inner + solid.outer) / 2;
        const thick = ((solid.outer - solid.inner) / 2) * (1 + 0.1 * lift);
        const [turn, half] = [(solid.from + solid.to) / 2, (solid.to - solid.from) / 2 + (0.1 * lift * thick) / middle];
        gl.uniform4f(place('piece'), turn, half, middle, thick);
        gl.uniform3f(place('color'), ...solid.color);
        one('lift', lift);
        one('alpha', alpha * solid.alpha);
        // Its shadow reaches farther than the piece. The strip has corners, so it is a little wider than the arc.
        const spare = thrown ? 16 * lift + 5 : 1.5;
        const out = (middle + thick + spare) / Math.cos(Math.min(1, (half + spare / solid.inner) / STEPS));
        const wide = Math.min(Math.PI, half + spare / Math.max(solid.inner, 20));
        show(thrown ? 1 : FORMS[solid.form], true, [turn - wide, turn + wide, Math.max(0, middle - thick - spare), out]);
      };
      const raised = (solid: Solid) => solid.form === 'piece' || solid.form === 'ribbed';
      for (const solid of solids) if (!raised(solid)) put(solid, false);
      for (const solid of solids) if (raised(solid)) put(solid, true);
      for (const solid of solids) if (raised(solid)) put(solid, false);
      one('lift', 0);
      if (!bead) return;
      one('alpha', alpha);
      gl.uniform3f(place('color'), ...bead.color);
      // The bead has a middle of its own.
      gl.uniform2f(place('middle_at'), bead.x, bead.y);
      gl.uniform4f(place('piece'), bead.size, 0, 0, 0);
      const reach = bead.size * 2.4;
      show(6, false, [-reach, reach, -reach, reach]);
    },
  };
}
