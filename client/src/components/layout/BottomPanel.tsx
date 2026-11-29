import { useScadaStore, type BottomTab } from '../../store/useScadaStore';
import { TrendChart } from '../charts/TrendChart';
import { EventTable } from './EventTable';

export function BottomPanel() {
  const tab = useScadaStore((s) => s.bottomTab);
  const setTab = useScadaStore((s) => s.setBottomTab);
  const alarmCount = useScadaStore((s) => s.snapshot?.alarms.length ?? 0);

  const tabBtn = (id: BottomTab, label: string, badge?: number) => (
    <button
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`border-b-2 px-4 py-2 text-sm font-medium ${tab === id ? 'border-hmi-sel text-white' : 'border-transparent text-hmi-dim hover:text-hmi-text'}`}
    >
      {label}
      {!!badge && <span className="ml-2 rounded bg-hmi-warn/20 px-1.5 text-xs text-hmi-warn">{badge}</span>}
    </button>
  );

  return (
    <section className="flex h-full flex-col border-t border-hmi-line bg-hmi-panel">
      <div role="tablist" className="flex items-center border-b border-hmi-line">
        {tabBtn('trend', 'Live trends')}
        {tabBtn('events', 'Alarms and events', alarmCount)}
        <a href="/api/export/csv?hours=8" download className="ml-auto mr-3 rounded border border-hmi-line bg-hmi-raised px-3 py-1 text-xs font-medium text-hmi-text hover:border-hmi-sel">
          Export shift report (CSV)
        </a>
      </div>
      <div className="min-h-0 flex-1">{tab === 'trend' ? <TrendChart /> : <EventTable />}</div>
    </section>
  );
}
