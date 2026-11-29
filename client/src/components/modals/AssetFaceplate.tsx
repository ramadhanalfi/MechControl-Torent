import { useEffect, useState, type ReactNode } from 'react';
import type { ControlCommand, LimitKey, Mode, Tag } from '@shared/types';
import { ALARM_TYPE_LABEL } from '@shared/types';
import { useScadaStore } from '../../store/useScadaStore';
import { Segmented } from '../Segmented';
import { fmtValue } from '../pid/pidUtils';

const btn =
  'rounded border border-hmi-line bg-hmi-raised px-4 py-1.5 text-sm font-semibold text-white enabled:hover:border-hmi-sel disabled:cursor-not-allowed disabled:opacity-35';
const input = 'w-24 rounded border border-hmi-line bg-hmi-bg px-2 py-1 font-mono text-sm text-white disabled:opacity-40';

const BACKWASH_TAGS = ['VALVE-BW-301', 'PDIT-301'];
const STEP_TEXT: Record<string, string> = {
  IDLE: 'Idle',
  CLOSING_INLET: 'Closing filter inlet',
  FLUSHING: 'Flushing',
  CLOSING_BW: 'Closing backwash valve',
  REOPENING: 'Reopening filter inlet',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-hmi-line px-5 py-3">
      <h3 className="mb-2 text-xs font-semibold text-hmi-dim">{title}</h3>
      {children}
    </section>
  );
}

function stateOf(tag: Tag): { text: string; tone: string } {
  if (tag.kind === 'SENSOR') return { text: `${fmtValue(tag.value, tag.unit)} ${tag.unit}`, tone: 'text-white' };
  if (tag.fault) return { text: 'FAULT', tone: 'text-hmi-crit' };
  if (tag.kind === 'VALVE') {
    const open = tag.value >= 98;
    return { text: open ? 'OPEN' : tag.value <= 2 ? 'CLOSED' : `MOVING ${tag.value.toFixed(0)}%`, tone: open ? 'text-hmi-run' : 'text-hmi-dim' };
  }
  const run = tag.value > 0.5;
  const text = tag.kind === 'DOSING_PUMP' && run ? `RUNNING ${tag.value.toFixed(0)}%` : run ? 'RUNNING' : 'STOPPED';
  return { text, tone: run ? 'text-hmi-run' : 'text-hmi-dim' };
}

function Body({ tag }: { tag: Tag }) {
  const send = useScadaStore((s) => s.sendCommand);
  const ackAlarm = useScadaStore((s) => s.ackAlarm);
  const allAlarms = useScadaStore((s) => s.snapshot?.alarms);
  const alarms = (allAlarms ?? []).filter((a) => a.tagId === tag.id);
  const backwash = useScadaStore((s) => s.snapshot?.backwash);

  const equipment = tag.kind !== 'SENSOR';
  const valve = tag.kind === 'VALVE';
  const manual = tag.mode === 'MANUAL';
  const st = stateOf(tag);
  const on = valve ? tag.value >= 98 : tag.value > 0.5;

  const [limits, setLimits] = useState<Record<LimitKey, string>>({
    hh: tag.hh?.toString() ?? '', h: tag.h?.toString() ?? '', l: tag.l?.toString() ?? '', ll: tag.ll?.toString() ?? '',
  });
  const [sp, setSp] = useState(String(tag.setpoint ?? ''));
  const [speed, setSpeed] = useState(String(Math.round(tag.manualOutput ?? 0)));

  const applyLimits = async () => {
    // apply from the outside in so the LL < L < H < HH ordering holds at every step
    for (const k of ['hh', 'll', 'h', 'l'] as LimitKey[]) {
      const raw = limits[k].trim();
      const val = raw === '' ? null : Number(raw);
      if (val === (tag[k] ?? null)) continue;
      if (val !== null && Number.isNaN(val)) continue;
      const r = await send({ type: 'SET_ALARM_LIMIT', tagId: tag.id, limit: k, value: val });
      if (!r.ok) break;
    }
  };

  const cmd = (c: ControlCommand) => void send(c);

  return (
    <>
      {alarms.map((a) => (
        <div key={a.id} className={`flex items-center gap-3 border-t px-5 py-2 text-sm ${a.severity === 'CRITICAL' ? 'border-hmi-crit/50 bg-hmi-crit/10' : 'border-hmi-warn/50 bg-hmi-warn/10'}`}>
          <span className={`font-semibold ${a.severity === 'CRITICAL' ? 'text-hmi-crit' : 'text-hmi-warn'}`}>{ALARM_TYPE_LABEL[a.type]}</span>
          <span className="flex-1 text-hmi-text">{a.state === 'ACTIVE_UNACK' ? 'Not acknowledged' : 'Acknowledged'}</span>
          {a.state === 'ACTIVE_UNACK' && <button className={btn} onClick={() => ackAlarm(a.id)}>ACK</button>}
        </div>
      ))}
      {tag.interlock && (
        <div className="border-t border-hmi-warn/50 bg-hmi-warn/10 px-5 py-2 text-sm text-hmi-warn">Interlock active: {tag.interlock}</div>
      )}

      <section className="flex items-end justify-between px-5 py-4">
        <div>
          <div className="text-xs text-hmi-dim">{tag.kind === 'SENSOR' ? 'Current value' : 'Current state'}</div>
          <div className={`font-mono text-3xl font-semibold ${st.tone}`}>{st.text}</div>
        </div>
        {equipment && (
          <div className="text-right">
            <div className="mb-1 text-xs text-hmi-dim">Mode</div>
            <Segmented<Mode>
              ariaLabel="Control mode"
              value={tag.mode}
              onChange={(m) => cmd({ type: 'SET_MODE', tagId: tag.id, mode: m })}
              options={[{ value: 'AUTO', label: 'AUTO' }, { value: 'MANUAL', label: 'MANUAL' }]}
            />
          </div>
        )}
      </section>

      {equipment && (
        <Section title={manual ? 'Manual control' : 'Manual control (switch to MANUAL to enable)'}>
          <div className="flex items-center gap-2">
            <button disabled={!manual || on} className={btn} onClick={() => cmd({ type: valve ? 'OPEN' : 'START', tagId: tag.id })}>{valve ? 'OPEN' : 'START'}</button>
            <button disabled={!manual || (valve ? tag.value <= 2 : !on)} className={btn} onClick={() => cmd({ type: valve ? 'CLOSE' : 'STOP', tagId: tag.id })}>{valve ? 'CLOSE' : 'STOP'}</button>
            {tag.fault && <button className={`${btn} ml-auto border-hmi-crit/60`} onClick={() => cmd({ type: 'RESET_FAULT', tagId: tag.id })}>Reset fault</button>}
          </div>
          {tag.kind === 'DOSING_PUMP' && (
            <div className="mt-3 flex items-center gap-2 text-sm text-hmi-dim">
              Manual speed
              <input type="number" min={0} max={100} value={speed} disabled={!manual} onChange={(e) => setSpeed(e.target.value)} className={input} />
              %
              <button disabled={!manual} className={btn} onClick={() => cmd({ type: 'SET_MANUAL_OUTPUT', tagId: tag.id, value: Number(speed) })}>Apply</button>
              {!manual && <span className="ml-2 text-xs">AUTO output {(tag.output ?? 0).toFixed(0)}%</span>}
            </div>
          )}
        </Section>
      )}

      {tag.kind === 'DOSING_PUMP' && (
        <Section title="Setpoint (PID target)">
          <div className="flex items-center gap-2 text-sm text-hmi-dim">
            Post-coagulation turbidity (AIT-203)
            <input type="number" step={0.1} min={0.5} max={20} value={sp} onChange={(e) => setSp(e.target.value)} className={input} />
            NTU
            <button className={btn} onClick={() => cmd({ type: 'SET_SETPOINT', tagId: tag.id, value: Number(sp) })}>Apply</button>
          </div>
        </Section>
      )}

      {tag.kind === 'SENSOR' && (
        <Section title={`Alarm setpoints (${tag.unit || '-'}). Leave empty to disable.`}>
          <div className="grid grid-cols-4 gap-3 text-sm">
            {(['hh', 'h', 'l', 'll'] as LimitKey[]).map((k) => (
              <label key={k} className="flex flex-col gap-1 text-hmi-dim">
                {ALARM_TYPE_LABEL[k.toUpperCase() as 'HH']}
                <input type="number" step="any" value={limits[k]} onChange={(e) => setLimits({ ...limits, [k]: e.target.value })} className={`${input} w-full`} />
              </label>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-hmi-dim">
            <span>Range {tag.min} to {tag.max} {tag.unit}</span>
            <button className={btn} onClick={applyLimits}>Apply limits</button>
          </div>
        </Section>
      )}

      {BACKWASH_TAGS.includes(tag.id) && backwash && (
        <Section title="Filter backwash">
          <div className="flex items-center gap-3 text-sm">
            <button className={btn} disabled={backwash.step !== 'IDLE'} onClick={() => cmd({ type: 'START_BACKWASH' })}>Start backwash</button>
            <span className="text-hmi-dim">
              {STEP_TEXT[backwash.step]}
              {backwash.step === 'FLUSHING' && ` (${backwash.remaining.toFixed(0)} s left)`}
            </span>
          </div>
          <p className="mt-2 text-xs text-hmi-faint">Closes VALVE-IN-301, opens VALVE-BW-301 for 15 s, resets PDIT-301 to 0.15 bar, then resumes filtering. With VALVE-BW-301 in AUTO this also starts automatically at 2.2 bar.</p>
        </Section>
      )}

      {tag.id === 'LIT-201' && (
        <Section title="Coagulant tank">
          <button className={btn} onClick={() => cmd({ type: 'REFILL_COAGULANT' })}>Refill to 100%</button>
        </Section>
      )}
    </>
  );
}

export function AssetFaceplate() {
  const id = useScadaStore((s) => s.selectedTag);
  const tag = useScadaStore((s) => (s.selectedTag ? s.snapshot?.tags[s.selectedTag] : undefined));
  const select = useScadaStore((s) => s.selectTag);

  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && select(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, select]);

  if (!id || !tag) return null;
  const chip =
    tag.status === 'NORMAL' ? 'border-hmi-line text-hmi-dim' : tag.status === 'WARNING' ? 'border-hmi-warn text-hmi-warn' : 'border-hmi-crit text-hmi-crit';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55" onMouseDown={(e) => e.target === e.currentTarget && select(null)}>
      <div role="dialog" aria-modal="true" aria-label={`${tag.id} faceplate`} className="max-h-[90vh] w-[520px] overflow-y-auto rounded border border-hmi-line bg-hmi-panel shadow-2xl">
        <header className="flex items-start justify-between px-5 py-4">
          <div>
            <h2 className="font-mono text-lg font-semibold text-white">{tag.id}</h2>
            <p className="text-sm text-hmi-dim">{tag.description}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${chip}`}>{tag.status}</span>
            <button onClick={() => select(null)} aria-label="Close faceplate" className="rounded px-2 py-1 text-hmi-dim hover:bg-hmi-raised hover:text-white">✕</button>
          </div>
        </header>
        <Body key={tag.id} tag={tag} />
      </div>
    </div>
  );
}
