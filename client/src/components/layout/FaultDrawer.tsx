import type { ScenarioId } from '@shared/types';
import { useScadaStore } from '../../store/useScadaStore';

const ITEMS: { id: ScenarioId; title: string; text: string; danger?: boolean }[] = [
  { id: 'TURBIDITY_SPIKE', title: 'Trigger turbidity spike', text: 'Raw water AIT-201 jumps to 85 NTU, like heavy storm runoff. Watch the dosing pump respond.' },
  { id: 'TRIP_PUMP_101', title: 'Trip primary intake pump', text: 'PUMP-101 goes to FAULT. The PLC should change over to PUMP-102 without losing intake.' },
  { id: 'FILTER_CLOG', title: 'Simulate filter clogging', text: 'PDIT-301 is driven to 1.8 bar. Open the filter faceplate and start a backwash.' },
  { id: 'DEMAND_SURGE', title: 'Surge city demand', text: 'Outflow from the clear water tank doubles. Low levels trigger dry-run protection.' },
  { id: 'OVERFILL_TEST', title: 'Test high-high interlock', text: 'Forces intake and filter inlet to MANUAL/ON so LIT-401 can reach 92% and trip the interlock.' },
  { id: 'RESET', title: 'Reset plant to normal', text: 'Restores the healthy baseline: faults cleared, AUTO modes, initial levels.', danger: true },
];

export function FaultDrawer() {
  const open = useScadaStore((s) => s.drawerOpen);
  const setOpen = useScadaStore((s) => s.setDrawerOpen);
  const inject = useScadaStore((s) => s.inject);
  const active = useScadaStore((s) => s.snapshot?.scenarios) ?? [];

  return (
    <aside
      aria-hidden={!open}
      style={{ transform: open ? 'none' : 'translateX(100%)', visibility: open ? 'visible' : 'hidden', transition: 'transform 200ms ease, visibility 200ms' }}
      className="absolute bottom-0 right-0 top-[8%] z-20 w-80 overflow-y-auto border-l border-t border-hmi-line bg-hmi-panel shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-hmi-line px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Fault injection</h2>
          <p className="text-xs text-hmi-dim">For demos and operator training</p>
        </div>
        <button onClick={() => setOpen(false)} aria-label="Close scenarios" className="rounded px-2 py-1 text-hmi-dim hover:bg-hmi-raised hover:text-white" tabIndex={open ? 0 : -1}>✕</button>
      </div>
      <ul className="space-y-2 p-3">
        {ITEMS.map((it) => {
          const on = active.includes(it.id);
          return (
            <li key={it.id}>
              <button
                tabIndex={open ? 0 : -1}
                onClick={() => inject(it.id)}
                className={`w-full rounded border p-3 text-left transition-colors hover:border-hmi-sel ${it.danger ? 'border-hmi-line bg-hmi-bg' : 'border-hmi-line bg-hmi-raised'}`}
              >
                <span className="flex items-center justify-between text-sm font-semibold text-white">
                  {it.title}
                  {on && <span className="rounded bg-hmi-warn/20 px-1.5 text-[11px] font-medium text-hmi-warn">active</span>}
                </span>
                <span className="mt-1 block text-xs leading-snug text-hmi-dim">{it.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
