import { PLACE, SHAPES, fitTitle, stampDate, stampLook, type Shape } from '../core/stamps.ts';
import type { LifeItem } from '../core/life.ts';

/** The stamp of something that was done, with its title and date. */
export function Stamp({ item }: { item: LifeItem }) {
  const { shape } = stampLook(item.id);
  const size = SHAPES[shape];
  const { above, below } = stampDate(item.doneOn!, shape);
  const small = 8.6;
  const title = fitTitle(item.title, size.line, size.text - (above && size.height < 100 ? 4 : 0));
  const step = title.size * 1.16;
  const height = title.lines.length * step;
  const gap = 5;
  // Everything together stands in the middle.
  const top = size.down + (-height + (above ? small + gap : 0) - small - gap) / 2;
  return (
    <svg viewBox={`0 0 ${PLACE.width} ${PLACE.height}`} aria-hidden="true">
      <g transform={`translate(${PLACE.width / 2} ${PLACE.height / 2})`} textAnchor="middle">
        <path className="stamp-line" d={outline(shape, 1)} />
        {shape !== 'box' && <path className="stamp-thin" d={outline(shape, 5.2)} />}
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
        <text className="stamp-small" y={top + height + gap + small * 0.8} fontSize={small}>
          {below.toUpperCase()}
        </text>
      </g>
    </svg>
  );
}

/** The edge of a shape around 0,0, drawn a little further in. */
function outline(shape: Shape, inside: number): string {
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
