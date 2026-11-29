import type { Tag } from '@shared/types';
import { C, fmtValue, statusColor, type AlarmFlag } from './pidUtils';

interface Props {
  tag: Tag;
  x: number;
  y: number;
  /** Process point the callout is attached to. */
  tapX: number;
  tapY: number;
  alarm?: AlarmFlag;
  w?: number;
  h?: number;
  onClick: () => void;
}

export function SensorBadge({ tag, x, y, tapX, tapY, alarm, w = 96, h = 44, onClick }: Props) {
  const border = statusColor(tag.status) ?? C.line;
  // leader line leaves from the box edge facing the tap point
  let sx: number, sy: number;
  if (tapY > y + h) { sx = Math.min(Math.max(tapX, x + 8), x + w - 8); sy = y + h; }
  else if (tapY < y) { sx = Math.min(Math.max(tapX, x + 8), x + w - 8); sy = y; }
  else { sx = tapX > x + w / 2 ? x + w : x; sy = tapY; }
  return (
    <g onClick={onClick} style={{ cursor: 'pointer' }}>
      <line x1={sx} y1={sy} x2={tapX} y2={tapY} stroke={C.dim} strokeWidth={1.5} />
      <circle cx={tapX} cy={tapY} r={3.5} fill={C.dim} />
      <rect x={x} y={y} width={w} height={h} rx={3} fill={C.panel} stroke={border} strokeWidth={border === C.line ? 1.5 : 2.5} className={alarm === 'ACTIVE_UNACK' ? 'flash' : ''} />
      <text x={x + 8} y={y + 15} fill={C.dim} fontSize={11}>{tag.id}</text>
      <text x={x + 8} y={y + 36} fill={C.text} fontSize={19} fontWeight={600} fontFamily="ui-monospace, Consolas, monospace">{fmtValue(tag.value, tag.unit)}</text>
      <text x={x + w - 8} y={y + 36} textAnchor="end" fill={C.dim} fontSize={11}>{tag.unit}</text>
    </g>
  );
}
