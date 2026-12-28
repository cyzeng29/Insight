import { PLACE, SHAPES, fitTitle, stampLook, stampWords, type Shape } from '../core/passport.ts';
import type { LifeItem } from '../core/life.ts';

/** A stamp, or the dashed outline that waits for it. */
export function Stamp({ item }: { item: LifeItem }) {
  const look = stampLook(item.id);
  const size = SHAPES[look.shape];
  const { above, below } = stampWords(item, look.shape);
  const small = 8.6;
  const title = fitTitle(item.title, size.line, size.text - (above && size.height < 100 ? 4 : 0));
  const step = title.size * 1.16;
  const height = title.lines.length * step;
  const gap = 5;
  // Everything together stands in the middle.
  const top = size.down + (-height + (above ? small + gap : 0) - (below ? small + gap : 0)) / 2;
  return (
    <svg viewBox={`0 0 ${PLACE.width} ${PLACE.height}`} aria-hidden="true">
      <g transform={`translate(${PLACE.width / 2 + look.x} ${PLACE.height / 2 + look.y}) rotate(${look.turn})`} textAnchor="middle">
        <Outline shape={look.shape} done={!!item.doneOn} />
        {above && (
          <text className="stamp-small" y={top - gap} fontSize={small}>
            {above.toUpperCase()}
          </text>
        )}
        {title.lines.map((line, i) => (
          <text key={i} className="stamp-title" y={top + step * (i + 0.8)} fontSize={title.size}>
            {line}
          </text>
        ))}
        {below && (
          <text className={item.doneOn ? 'stamp-small' : 'stamp-note'} y={top + height + gap + small * 0.8} fontSize={item.doneOn ? small : 10}>
            {item.doneOn ? below.toUpperCase() : below}
          </text>
        )}
      </g>
    </svg>
  );
}

/** Two lines of ink, a thick one and a thin one, or one line of dashes. */
function Outline({ shape, done }: { shape: Shape; done: boolean }) {
  if (!done) return <path className="stamp-dashes" d={outline(shape, 0)} />;
  return (
    <>
      <path className="stamp-line" d={outline(shape, 1)} />
      {shape !== 'box' && <path className="stamp-thin" d={outline(shape, 5.2)} />}
    </>
  );
}

/** The edge of a shape around 0,0, drawn a little further in. */
export function outline(shape: Shape, inside: number): string {
  const [w, h] = [SHAPES[shape].width / 2 - inside, SHAPES[shape].height / 2 - inside];
  const round = (r: number) =>
    `M${-w + r} ${-h}H${w - r}A${r} ${r} 0 0 1 ${w} ${-h + r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${-w + r}A${r} ${r} 0 0 1 ${-w} ${h - r}V${-h + r}A${r} ${r} 0 0 1 ${-w + r} ${-h}Z`;
  switch (shape) {
    case 'circle':
      return `M${-w} 0A${w} ${w} 0 1 1 ${w} 0A${w} ${w} 0 1 1 ${-w} 0Z`;
    case 'box':
      return round(6);
    case 'oval':
      return round(h - 0.01);
    case 'octagon': {
      const c = 24 - inside * 0.58;
      return `M${-w + c} ${-h}H${w - c}L${w} ${-h + c}V${h - c}L${w - c} ${h}H${-w + c}L${-w} ${h - c}V${-h + c}Z`;
    }
    case 'arch':
      return `M${-w} ${h}V${-h + w}A${w} ${w} 0 0 1 ${w} ${-h + w}V${h}Z`;
  }
}

let wear: string | undefined;
/** Worn rubber: a picture that is clear where the ink did not reach the paper. Made once. */
export function wornRubber(): string {
  if (wear) return wear;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return (wear = 'none');
  // A few holes, where the rubber is gone.
  const picture = context.createImageData(size, size);
  let seed = 5;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Soft spots, `cells` across, that meet at the edges. */
  const cloud = (cells: number) => {
    const grid = Array.from({ length: cells * cells }, chance);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]!;
    return (x: number, y: number) => {
      const [gx, gy] = [(x / size) * cells, (y / size) * cells];
      const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
      const [fx, fy] = [gx - ix, gy - iy].map((f) => f * f * (3 - 2 * f)) as [number, number];
      const row = (r: number) => at(ix, r) * (1 - fx) + at(ix + 1, r) * fx;
      return row(iy) * (1 - fy) + row(iy + 1) * fy;
    };
  };
  const [wide, middle, fine] = [cloud(5), cloud(22), cloud(110)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const patch = wide(x, y) * 0.25 + middle(x, y) * 0.25 + fine(x, y) * 0.5;
      const ink = Math.min(1, Math.max(0.55, (patch - 0.26) * 8)) * (0.88 + 0.12 * chance());
      picture.data[(y * size + x) * 4 + 3] = ink * 255;
    }
  }
  context.putImageData(picture, 0, 0);
  return (wear = `url(${canvas.toDataURL()})`);
}
