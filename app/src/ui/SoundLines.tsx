import { useEffect, useRef } from 'react';
import { voice } from '../platform/speech.ts';
import { onLook } from './colors.ts';

const STEP = 45;

interface Props {
  /** A row, or a ring in which every sound starts at the top and sinks down both sides. */
  shape: 'row' | 'ring';
  /** Nobody can see it, so nothing is drawn. */
  unseen?: () => boolean;
}

/** The voice as thin lines. It only moves while the app is listening. */
export function SoundLines({ shape, unseen }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current!;
    const pen = element.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const count = shape === 'ring' ? 61 : 48;
    let sounds = new Array<number>(count).fill(0);
    let [frame, stepped, level] = [0, performance.now(), 0];

    function size(): void {
      const scale = Math.min(3, devicePixelRatio || 1);
      element.width = element.clientWidth * scale;
      element.height = element.clientHeight * scale;
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.lineCap = 'round';
      pen.strokeStyle = getComputedStyle(element).color;
      draw(0);
    }
    /** `part` is how far the lines are on their way to the next place. */
    function draw(part: number): void {
      const [wide, high] = [element.clientWidth, element.clientHeight];
      pen.clearRect(0, 0, wide, high);
      const at = (i: number) => (sounds[i] ?? 0) * part + (sounds[i + 1] ?? sounds[i] ?? 0) * (1 - part);
      if (shape === 'row') {
        const gap = wide / count;
        pen.lineWidth = Math.min(2.5, gap * 0.45);
        for (let i = 0; i < count; i++) {
          const half = 1 + at(i) * (high / 2 - 3);
          // New sounds come in on the right and fade out on the left.
          const x = wide - (i + 0.5) * gap;
          pen.globalAlpha = 0.95 * Math.min(1, (count - i) / 14);
          pen.beginPath();
          pen.moveTo(x, high / 2 - half);
          pen.lineTo(x, high / 2 + half);
          pen.stroke();
        }
        return;
      }
      const middle = wide / 2;
      const inner = middle * 0.62;
      pen.lineWidth = 1.75;
      for (let i = 0; i < count; i++) {
        const sound = at(i);
        const turn = (i / (count - 1)) * Math.PI;
        const [from, to] = [inner - 1 - sound * middle * 0.07, inner + 3 + sound * middle * 0.32];
        pen.globalAlpha = 0.28 + 0.62 * Math.min(1, sound * 1.3);
        for (const side of i === 0 || i === count - 1 ? [1] : [1, -1]) {
          const [x, y] = [Math.sin(turn) * side, -Math.cos(turn)];
          pen.beginPath();
          pen.moveTo(middle + x * from, middle + y * from);
          pen.lineTo(middle + x * to, middle + y * to);
          pen.stroke();
        }
      }
    }
    function move(now: number): void {
      frame = 0;
      if (document.hidden) return;
      if (!unseen?.()) {
        level += (voice.level(now) - level) * 0.35;
        while (now - stepped >= STEP) {
          stepped = Math.max(stepped + STEP, now - STEP * count);
          sounds = [level, ...sounds.slice(0, -1)];
        }
        draw((now - stepped) / STEP);
      }
      // Done once it is quiet and the last sound has left.
      if (voice.active || sounds.some((sound) => sound > 0.01)) frame = requestAnimationFrame(move);
    }
    function wake(): void {
      if (still.matches || frame || document.hidden || !voice.active) return;
      stepped = performance.now();
      frame = requestAnimationFrame(move);
    }
    if (still.matches) sounds = sounds.map((_, i) => 0.22 + 0.14 * Math.sin(i * 1.7) * Math.sin(i * 0.6));
    size();
    wake();
    const watch = new ResizeObserver(size);
    watch.observe(element);
    const off = voice.subscribe(wake);
    const offLook = onLook(size);
    document.addEventListener('visibilitychange', wake);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      off();
      offLook();
      document.removeEventListener('visibilitychange', wake);
    };
  }, [shape]);
  return <canvas ref={canvas} className={`sound-${shape}`} aria-hidden="true" />;
}
