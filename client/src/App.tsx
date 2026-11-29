import { useEffect } from 'react';
import { AssetFaceplate } from './components/modals/AssetFaceplate';
import { BottomPanel } from './components/layout/BottomPanel';
import { FaultDrawer } from './components/layout/FaultDrawer';
import { TopAlarmBar } from './components/layout/TopAlarmBar';
import { PidCanvas } from './components/pid/PidCanvas';
import { useScadaStore } from './store/useScadaStore';

export default function App() {
  const toast = useScadaStore((s) => s.toast);

  useEffect(() => {
    useScadaStore.getState().connect();
  }, []);

  // Fixed single-screen viewport: 8% top bar / 62% P&ID / 30% bottom panel (ISA-101: no page scrolling).
  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-hmi-bg">
      <div className="h-[8%] shrink-0"><TopAlarmBar /></div>
      <main className="h-[62%] shrink-0 bg-hmi-bg px-2 py-1"><PidCanvas /></main>
      <div className="h-[30%] shrink-0"><BottomPanel /></div>

      <FaultDrawer />
      <AssetFaceplate />

      {toast && (
        <div role="status" className={`absolute bottom-[32%] left-1/2 z-40 -translate-x-1/2 rounded border px-4 py-2 text-sm shadow-lg ${toast.ok ? 'border-hmi-line bg-hmi-raised text-hmi-text' : 'border-hmi-crit/60 bg-hmi-raised text-hmi-crit'}`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
