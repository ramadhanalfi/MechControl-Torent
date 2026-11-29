import type { Tag } from '@shared/types';
import { C, type AlarmFlag } from './pidUtils';

interface Props {
  cx: number;
  cy: number;
  r?: number;
  tag: Tag;
  alarm?: AlarmFlag;
  /** Extra state text (e.g. dosing speed). Defaults to RUN / STOP / FAULT. */
  stateText?: string;
  labelSide?: 'below' | 'right';
  speed?: number;
  onClick: () => void;
}

export function PumpSvg({ cx, cy, r = 24, tag, alarm, stateText, labelSide = 'below', speed = 1, onClick }: Props) {
  const running = tag.value > 0.5 && !tag.fault;
  const faulted = !!tag.fault;
  const color = faulted ? C.crit : running ? C.run : C.stopped;
  const state = stateText ?? (faulted ? 'FAULT' : running ? 'RUN' : 'STOP');
  const spokes = [0, 120, 240].map((a) => {
    const rad = (a * Math.PI) / 180;
    return <line key={a} x1={cx} y1={cy} x2={cx + Math.cos(rad) * r * 0.62} y2={cy + Math.sin(rad) * r * 0.62} stroke={color} strokeWidth={3} strokeLinecap="round" />;
  });
  const lx = labelSide === 'below' ? cx : cx + r + 8;
  const ly = labelSide === 'below' ? cy + r + 16 : cy - 2;
  const anchor = labelSide === 'below' ? 'middle' : 'start';
  return (
    <g onClick={onClick} style={{ cursor: 'pointer' }}>
      <circle cx={cx} cy={cy} r={r} fill={running ? '#12291f' : '#222831'} stroke={color} strokeWidth={3} className={faulted && alarm !== 'ACTIVE_ACK' ? 'flash' : ''} />
      <g className={running ? 'spin' : ''} style={running ? { animationDuration: `${0.9 / speed}s` } : undefined}>
        {spokes}
        <circle cx={cx} cy={cy} r={r * 0.2} fill={color} />
      </g>
      <rect x={cx - 5} y={cy - r - 9} width={10} height={9} fill={C.pipe} />
      {tag.mode === 'MANUAL' && <text x={cx - r} y={cy - r + 2} fill={C.warn} fontSize={11} fontWeight={700}>M</text>}
      {tag.interlock && <text x={cx + r - 6} y={cy - r + 2} fill={C.warn} fontSize={11} fontWeight={700}>I</text>}
      <text x={lx} y={ly} textAnchor={anchor} fill={C.text} fontSize={11}>{tag.id}</text>
      <text x={lx} y={ly + 14} textAnchor={anchor} fill={color} fontSize={11} fontWeight={600}>{state}</text>
    </g>
  );
}
