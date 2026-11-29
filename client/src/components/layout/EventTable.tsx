import { useMemo, useState } from 'react';
import type { LogCategory } from '@shared/types';
import { useScadaStore } from '../../store/useScadaStore';

const time = (ms: number) => new Date(ms).toLocaleTimeString('en-GB');
const stateLabel = (s: string | null) => (s === 'ACTIVE_UNACK' ? 'ACTIVE' : s === 'ACTIVE_ACK' ? 'ACK' : (s ?? ''));

export function EventTable() {
  const logs = useScadaStore((s) => s.logs);
  const alarms = useScadaStore((s) => s.snapshot?.alarms);
  const ackAlarm = useScadaStore((s) => s.ackAlarm);
  const [cat, setCat] = useState<'ALL' | LogCategory>('ALL');
  const [q, setQ] = useState('');

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return logs
      .filter((l) => (cat === 'ALL' || l.category === cat) && (!needle || `${l.tagId ?? ''} ${l.message}`.toLowerCase().includes(needle)))
      .slice(-400)
      .reverse();
  }, [logs, cat, q]);

  const sev = (s: string) => (s === 'CRITICAL' ? 'text-hmi-crit' : s === 'WARNING' ? 'text-hmi-warn' : 'text-hmi-dim');

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-hmi-line px-3 py-1.5 text-sm">
        <label className="flex items-center gap-2 text-hmi-dim">
          Type
          <select value={cat} onChange={(e) => setCat(e.target.value as 'ALL' | LogCategory)} className="rounded border border-hmi-line bg-hmi-raised px-2 py-0.5 text-hmi-text">
            <option value="ALL">All</option>
            <option value="ALARM">Alarms</option>
            <option value="OPERATOR">Operator actions</option>
            <option value="SYSTEM">System / PLC</option>
          </select>
        </label>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by tag or text"
          aria-label="Filter events"
          className="w-56 rounded border border-hmi-line bg-hmi-raised px-2 py-0.5 text-hmi-text placeholder:text-hmi-faint"
        />
        <span className="ml-auto text-xs text-hmi-faint">{rows.length} shown</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!!alarms?.length && (
          <table className="w-full border-b border-hmi-line text-left text-sm">
            <caption className="bg-hmi-raised/60 px-3 py-1 text-left text-xs font-semibold text-hmi-dim">Active alarms</caption>
            <tbody>
              {alarms.map((a) => (
                <tr key={a.id} className="border-t border-hmi-line/60">
                  <td className="w-24 px-3 py-1 font-mono text-xs text-hmi-dim">{time(a.activatedAt)}</td>
                  <td className={`w-20 px-2 py-1 font-semibold ${sev(a.severity)}`}>{a.severity}</td>
                  <td className="px-2 py-1">
                    <span className={a.state === 'ACTIVE_UNACK' ? 'flash' : ''}>{a.message}</span>
                  </td>
                  <td className="w-24 px-3 py-1 text-right">
                    {a.state === 'ACTIVE_UNACK' ? (
                      <button onClick={() => ackAlarm(a.id)} className="rounded border border-hmi-line bg-hmi-raised px-2 py-0.5 text-xs font-semibold hover:border-hmi-sel">ACK</button>
                    ) : (
                      <span className="text-xs text-hmi-dim">acknowledged</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-hmi-panel text-xs text-hmi-dim">
            <tr><th className="px-3 py-1 font-medium">Time</th><th className="px-2 py-1 font-medium">Type</th><th className="px-2 py-1 font-medium">Tag</th><th className="px-2 py-1 font-medium">State</th><th className="px-2 py-1 font-medium">Message</th></tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} className="border-t border-hmi-line/50 hover:bg-hmi-raised/40">
                <td className="whitespace-nowrap px-3 py-0.5 font-mono text-xs text-hmi-dim">{time(l.ts)}</td>
                <td className="px-2 py-0.5 text-xs text-hmi-dim">{l.category === 'OPERATOR' ? 'Operator' : l.category === 'ALARM' ? 'Alarm' : 'System'}</td>
                <td className="px-2 py-0.5 font-mono text-xs">{l.tagId ?? ''}</td>
                <td className={`px-2 py-0.5 text-xs font-semibold ${l.state === 'CLEARED' ? 'text-hmi-run' : sev(l.severity)}`}>{stateLabel(l.state)}</td>
                <td className="px-2 py-0.5">{l.message}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-hmi-faint">No events match this filter.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
