import type { Tag } from '@shared/types';
import { C, type AlarmFlag } from './pidUtils';

interface Props {
  cx: number; // shaft x
  top: number; // motor top y
  shaft: number; // shaft length
  tag: Tag;
  alarm?: AlarmFlag;
  speed?: number;
  onClick: () => void;
}

export function MixerSvg({ cx, top, shaft, tag, alarm, speed = 1, onClick }: Props) {
  const running = tag.value > 0.5 && !tag.fault;
  const color = tag.fault ? C.crit : running ? C.run : C.stopped;
  const by = top + 16 + shaft; // impeller y
  return (
    <g onClick={onClick} style={{ cursor: 'pointer' }}>
      <rect x={cx - 12} y={top} width={24} height={16} rx={3} fill="#222831" stroke={color} strokeWidth={2.5} className={tag.fault && alarm !== 'ACTIVE_ACK' ? 'flash' : ''} />
      <line x1={cx} y1={top + 16} x2={cx} y2={by} stroke={C.pipe} strokeWidth={3} />
      <g className={running ? 'spin' : ''} style={running ? { animationDuration: `${0.7 / speed}s` } : undefined}>
        <line x1={cx - 20} y1={by} x2={cx + 20} y2={by} stroke={color} strokeWidth={4} strokeLinecap="round" />
        <line x1={cx} y1={by - 20} x2={cx} y2={by + 20} stroke={color} strokeWidth={4} strokeLinecap="round" />
      </g>
      {tag.mode === 'MANUAL' && <text x={cx + 16} y={top + 12} fill={C.warn} fontSize={11} fontWeight={700}>M</text>}
      <text x={cx} y={top - 20} textAnchor="middle" fill={C.text} fontSize={11}>{tag.id}</text>
      <text x={cx} y={top - 6} textAnchor="middle" fill={color} fontSize={11} fontWeight={600}>{tag.fault ? 'FAULT' : running ? 'RUN' : 'STOP'}</text>
    </g>
  );
}
