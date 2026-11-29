import type { AlarmState, Tag } from '@shared/types';

/** ISA-101 palette: gray = idle, green = running, cyan = flow, amber/red = abnormal only. */
export const C = {
  pipe: '#4a5361',
  pipeBore: '#181c22',
  stopped: '#566072',
  run: '#33c27c',
  flow: '#3bb4d6',
  chem: '#c9a227',
  warn: '#e3a62a',
  crit: '#e5484d',
  panel: '#1a1e25',
  raised: '#232832',
  line: '#3d4757',
  text: '#cfd5df',
  dim: '#8792a3',
};

export type AlarmFlag = AlarmState | null;

export const statusColor = (st: Tag['status']): string | null =>
  st === 'CRITICAL' || st === 'FAULT' ? C.crit : st === 'WARNING' ? C.warn : null;

const DECIMALS: Record<string, number> = { '%': 1, 'm³/h': 0, NTU: 1, pH: 2, bar: 2 };
export const fmtValue = (v: number, unit: string) => v.toFixed(DECIMALS[unit] ?? 1);
