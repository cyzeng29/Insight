import { DISTANCE, project, type Camera, type Grains } from '../core/grains.ts';

/** The canvas in CSS pixels, and where the middle of the picture is on it. */
export interface Frame {
  width: number;
  height: number;
  ratio: number;
  x: number;
  y: number;
}

/** Draws the grains, each as a small round dot. */
export interface GrainPainter {
  draw(grains: Grains, camera: Camera, size: Frame): void;
  end(): void;
}

const VERTEX = `
attribute vec3 at;
attribute vec4 color;
uniform vec4 turn;
uniform vec4 view;
uniform vec2 origin;
varying vec4 tint;
void main() {
  float x = at.x * turn.x + at.z * turn.y;
  float z = at.z * turn.x - at.x * turn.y;
  float y = at.y * turn.z - z * turn.w;
  z = z * turn.z + at.y * turn.w;
  float scale = ${DISTANCE}.0 / (${DISTANCE}.0 - min(z, 500.0));
  vec2 place = vec2(x, y) * scale + origin;
  gl_Position = vec4(place / view.xy * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  gl_PointSize = view.w * scale * scale * view.z;
  tint = vec4(color.rgb, color.a * clamp(0.35 + 0.65 * scale, 0.4, 1.0));
}`;

const FRAGMENT = `
precision mediump float;
varying vec4 tint;
uniform mediump float glow;
void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0;
  float cover = tint.a * (1.0 - smoothstep(0.35, 1.0, away));
  gl_FragColor = vec4(tint.rgb * cover, cover * (1.0 - glow));
}`;

/** How wide a grain is, in CSS pixels. */
export const grainSize = (count: number) => (count > 3500 ? 1.75 : 2);

/**
 * A browser only gives a lost context back to a page that says so. It stays for as long as the canvas does, because
 * graphics are also taken while the screen with the canvas is covered.
 */
const waitForIt = (event: Event) => event.preventDefault();

/** Null if this phone cannot give a WebGL context now. With `glow`, from 0 to 1, grains on top of each other add up to light. */
export function webglPainter(canvas: HTMLCanvasElement, glow = () => 0): GrainPainter | null {
  canvas.addEventListener('webglcontextlost', waitForIt);
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const place = (name: string) => gl.getUniformLocation(program, name);
  const [turn, view, origin, light] = [place('turn'), place('view'), place('origin'), place('glow')];
  const buffers = [gl.createBuffer(), gl.createBuffer()];
  ['at', 'color'].forEach((name, i) => {
    const where = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]!);
    gl.enableVertexAttribArray(where);
    gl.vertexAttribPointer(where, i === 0 ? 3 : 4, gl.FLOAT, false, 0, 0);
  });
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  return {
    draw(grains, camera, size) {
      const [width, height] = [Math.round(size.width * size.ratio), Math.round(size.height * size.ratio)];
      if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      [grains.at, grains.color].forEach((data, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i]!);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      });
      gl.uniform4f(turn, Math.cos(camera.yaw), Math.sin(camera.yaw), Math.cos(camera.pitch), Math.sin(camera.pitch));
      gl.uniform4f(view, size.width, size.height, size.ratio, grainSize(grains.count));
      gl.uniform2f(origin, size.x, size.y);
      gl.uniform1f(light, glow());
      gl.drawArrays(gl.POINTS, 0, grains.count);
    },
    end() {
      for (const buffer of buffers) gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

/** The same picture without WebGL, on a canvas that was just cleared. */
export function plainPainter(pen: CanvasRenderingContext2D): GrainPainter {
  return {
    draw({ count, at, color }, camera, size) {
      const wide = grainSize(count) * 0.85;
      let last = '';
      for (let i = 0; i < count; i++) {
        const alpha = color[i * 4 + 3]!;
        if (alpha < 0.02) continue;
        const to = project(at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!, camera);
        // Few different colors, because changing them takes the most time.
        const tint = `rgb(${Math.round(color[i * 4]! * 51) * 5} ${Math.round(color[i * 4 + 1]! * 51) * 5} ${Math.round(color[i * 4 + 2]! * 51) * 5} / ${Math.round(alpha * 8) / 8})`;
        if (tint !== last) pen.fillStyle = last = tint;
        pen.fillRect(size.x + to.x - wide / 2, size.y + to.y - wide / 2, wide * to.scale, wide * to.scale);
      }
    },
    end() {},
  };
}
