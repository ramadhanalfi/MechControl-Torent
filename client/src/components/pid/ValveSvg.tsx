import type { Tag } from '@shared/types';
import { C } from './pidUtils';

interface Props {
  cx: number;
  cy: number;
  size?: number;
  vertical?: boolean;
  tag: Tag;
  label?: 'below' | 'right';
  onClick: () => void;
}

export function ValveSvg({ cx, cy, size = 18, vertical = false, tag, label = 'below', onClick }: Props) {
  const pos = tag.value;
  const s = size;
  const pts = `${cx - s},${cy - s * 0.7} ${cx + s},${cy + s * 0.7} ${cx + s},${cy - s * 0.7} ${cx - s},${cy + s * 0.7}`;
  const moving = pos > 2 && pos < 98;
  const stroke = pos >= 98 ? C.run : moving ? C.flow : C.stopped;
  const state = pos >= 98 ? 'OPEN' : pos <= 2 ? 'CLOSED' : `${pos.toFixed(0)}%`;
  const lx = label === 'below' ? cx : cx + s + 8;
  const ly = label === 'below' ? cy + s + 18 : cy - 2;
  const anchor = label === 'below' ? 'middle' : 'start';
  const rot = vertical ? `rotate(90 ${cx} ${cy})` : undefined;
  return (
    <g onClick={onClick} style={{ cursor: 'pointer' }}>
      <g transform={rot}>
        <polygon points={pts} fill="#222831" stroke={stroke} strokeWidth={2.5} strokeLinejoin="round" />
        <polygon points={pts} fill={C.run} opacity={(pos / 100) * 0.75} />
        <line x1={cx} y1={cy} x2={cx} y2={cy - s - 4} stroke={C.pipe} strokeWidth={3} />
        <rect x={cx - 8} y={cy - s - 14} width={16} height={11} rx={2} fill="#2c3340" stroke={stroke} strokeWidth={1.5} />
      </g>
      {tag.mode === 'MANUAL' && <text x={cx + s - 2} y={cy - s - 8} fill={C.warn} fontSize={11} fontWeight={700}>M</text>}
      {tag.interlock && <text x={cx - s - 6} y={cy - s - 8} fill={C.warn} fontSize={11} fontWeight={700}>I</text>}
      <text x={lx} y={ly} textAnchor={anchor} fill={C.text} fontSize={11}>{tag.id}</text>
      <text x={lx} y={ly + 14} textAnchor={anchor} fill={pos >= 98 ? C.run : C.dim} fontSize={11} fontWeight={600}>{state}</text>
    </g>
  );
}
