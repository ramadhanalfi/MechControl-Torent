import { useState } from 'react';
import type { SimSpeed } from '@shared/types';
import { useScadaStore } from '../../store/useScadaStore';
import { Segmented } from '../Segmented';
import { useAlarmSound } from './useAlarmSound';

const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB');
const hms = (s: number) => {
  const t = Math.floor(s);
  return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

export function TopAlarmBar() {
  const connected = useScadaStore((s) => s.connected);
  const snap = useScadaStore((s) => s.snapshot);
  const { ackAll, setSpeed, setDrawerOpen, setBottomTab } = useScadaStore.getState();
  const drawerOpen = useScadaStore((s) => s.drawerOpen);
  const [sound, setSound] = useState(true);

  const alarms = snap?.alarms ?? [];
  useAlarmSound(sound, alarms);
  const unack = alarms.filter((a) => a.state === 'ACTIVE_UNACK');
  const top = alarms[0];
  const tone = !top ? 'border-hmi-line' : top.severity === 'CRITICAL' ? 'border-hmi-crit' : 'border-hmi-warn';
  const dot = top?.severity === 'CRITICAL' ? 'bg-hmi-crit' : 'bg-hmi-warn';

  return (
    <header className="flex h-full items-center gap-4 border-b border-hmi-line bg-hmi-panel px-4">
      {/* brand + connection */}
      <div className="flex items-center gap-3">
        <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="6" fill="#232832" />
          <path d="M16 6c4 5 7 8.500 7 12a7 7 0 0 1-14 0c0-3.500 3-7 7-12z" fill="#3bb4d6" />
        </svg>
        <h1 className="text-base font-semibold tracking-tight text-white">MechControl WTP</h1>
        <span className={`flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs ${connected ? 'border-hmi-run/40 text-hmi-run' : 'border-hmi-crit/50 text-hmi-crit'}`}>
          <span className={`h-2 w-2 rounded-full ${connected ? 'bg-hmi-run' : 'bg-hmi-crit flash'}`} />
          {connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      {/* ISA-18.2 alarm ticker */}
      <div className={`flex min-w-0 flex-1 items-center gap-3 self-stretch border-l-4 bg-hmi-bg/60 px-3 my-2 rounded-r ${tone}`} aria-live="polite">
        {top ? (
          <>
            <span className={`h-3 w-3 shrink-0 rounded-full ${dot} ${top.state === 'ACTIVE_UNACK' ? 'flash' : ''}`} />
            <button className="min-w-0 flex-1 truncate text-left text-sm text-hmi-text hover:underline" onClick={() => setBottomTab('events')} title="Open alarm list">
              <span className="mr-2 font-mono text-xs text-hmi-dim">{time(top.activatedAt)}</span>
              {top.message}
              {top.state === 'ACTIVE_ACK' && <span className="ml-2 text-xs text-hmi-dim">(acknowledged)</span>}
            </button>
            <span className="shrink-0 text-xs text-hmi-dim">
              {alarms.length} active · <span className={unack.length ? 'font-semibold text-hmi-warn' : ''}>{unack.length} unack</span>
            </span>
          </>
        ) : (
          <span className="text-sm text-hmi-dim">No active alarms</span>
        )}
        <button
          onClick={ackAll}
          disabled={!unack.length}
          className="shrink-0 rounded border border-hmi-line bg-hmi-raised px-3 py-1 text-sm font-semibold text-white enabled:hover:border-hmi-sel disabled:opacity-35"
        >
          ACK
        </button>
        <button onClick={() => setSound((v) => !v)} aria-pressed={sound} className="shrink-0 text-xs text-hmi-dim hover:text-hmi-text" title="Toggle alarm sound">
          Sound {sound ? 'on' : 'off'}
        </button>
      </div>

      {/* sim speed, clock, drawer */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs text-hmi-dim">Sim speed</span>
          <Segmented<SimSpeed>
            ariaLabel="Simulation speed"
            value={snap?.simSpeed ?? 1}
            disabled={!connected}
            onChange={setSpeed}
            options={[{ value: 1, label: '1x' }, { value: 2, label: '2x' }, { value: 5, label: '5x' }]}
          />
        </div>
        <div className="text-right leading-tight">
          <div className="font-mono text-base text-white">{snap ? time(snap.ts) : '--:--:--'}</div>
          <div className="font-mono text-[11px] text-hmi-dim">Sim {snap ? hms(snap.simTime) : '--:--:--'}</div>
        </div>
        <button
          onClick={() => setDrawerOpen(!drawerOpen)}
          aria-expanded={drawerOpen}
          className={`rounded border px-3 py-1.5 text-sm font-medium ${drawerOpen ? 'border-hmi-sel bg-hmi-sel/20 text-white' : 'border-hmi-line bg-hmi-raised text-hmi-text hover:border-hmi-sel'}`}
        >
          Scenarios
        </button>
      </div>
    </header>
  );
}
