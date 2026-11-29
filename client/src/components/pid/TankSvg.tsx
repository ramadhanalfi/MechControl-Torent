import type { Tag } from '@shared/types';
import { C, statusColor, type AlarmFlag } from './pidUtils';

interface Props {
  x: number;
  y: number;
  w: number;
  h: number;
  level: number; // 0-100
  fill: string;
  title: string;
  tag?: Tag;
  alarm?: AlarmFlag;
  showValue?: boolean;
  titleAbove?: boolean;
  onClick?: () => void;
}

export function TankSvg({ x, y, w, h, level, fill, title, tag, alarm, showValue = true, titleAbove = false, onClick }: Props) {
  const clipId = `clip-${title.replace(/\W/g, '')}`;
  const lvl = Math.max(0, Math.min(100, level));
  const stroke = (tag && statusColor(tag.status)) ?? '#667084';
  return (
    <g onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      <defs>
        <clipPath id={clipId}>
          <rect x={x} y={y} width={w} height={h} rx={8} />
        </clipPath>
      </defs>
      <rect x={x} y={y} width={w} height={h} rx={8} fill="#161a20" />
      <g clipPath={`url(#${clipId})`}>
        <rect className="liquid" x={x} y={y} width={w} height={h} fill={fill} opacity={0.85} style={{ transform: `scaleY(${lvl / 100})` }} />
        <rect className="surface" x={x} y={y + h - 2} width={w} height={2} fill="#c6ecf7" opacity={0.7} style={{ transform: `translateY(${-(lvl / 100) * (h - 2)}px)` }} />
      </g>
      {[25, 50, 75].map((t) => (
        <line key={t} x1={x + w - 12} x2={x + w - 2} y1={y + h - (t / 100) * h} y2={y + h - (t / 100) * h} stroke="#8792a3" strokeOpacity={0.6} />
      ))}
      <rect x={x} y={y} width={w} height={h} rx={8} fill="none" stroke={stroke} strokeWidth={3} className={alarm === 'ACTIVE_UNACK' ? 'flash' : ''} />
      {showValue && (
        <text x={x + w / 2} y={y + h / 2} textAnchor="middle" fill="#fff" fontSize={20} fontWeight={600} fontFamily="ui-monospace, Consolas, monospace" style={{ paintOrder: 'stroke' }} stroke="#0d1014" strokeWidth={3}>
          {lvl.toFixed(1)}%
        </text>
      )}
      <text x={x + w / 2} y={titleAbove ? y - 10 : y + h + 20} textAnchor="middle" fill={C.dim} fontSize={12}>
        {title}
      </text>
    </g>
  );
}
