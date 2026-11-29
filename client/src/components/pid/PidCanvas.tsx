import type { AlarmState } from '@shared/types';
import { useScadaStore } from '../../store/useScadaStore';
import { MixerSvg } from './MixerSvg';
import { PipeSvg } from './PipeSvg';
import { PumpSvg } from './PumpSvg';
import { SensorBadge } from './SensorBadge';
import { TankSvg } from './TankSvg';
import { ValveSvg } from './ValveSvg';
import { C, fmtValue, type AlarmFlag } from './pidUtils';

const STAGES: [number, string][] = [
  [20, 'Stage 1  Raw water intake'],
  [460, 'Stage 2  Coagulation and dosing'],
  [860, 'Stage 3  Sand filtration'],
  [1220, 'Stage 4  Clear water storage and distribution'],
];

export function PidCanvas() {
  const snap = useScadaStore((s) => s.snapshot);
  const select = useScadaStore((s) => s.selectTag);
  if (!snap) {
    return <div className="flex h-full items-center justify-center text-hmi-dim">Waiting for plant data…</div>;
  }

  const { tags, flows, simSpeed } = snap;
  const alarmOf: Record<string, AlarmFlag> = {};
  for (const a of snap.alarms) {
    const cur = alarmOf[a.tagId];
    if (cur !== 'ACTIVE_UNACK') alarmOf[a.tagId] = a.state as AlarmState;
  }
  const open = (id: string) => () => select(id);
  const p101On = tags['PUMP-101'].value > 0.5;
  const p102On = tags['PUMP-102'].value > 0.5;
  const pipe = (d: string, flow: number, extra: { color?: string; refFlow?: number } = {}) => (
    <PipeSvg d={d} flow={flow} speed={simSpeed} {...extra} />
  );
  const badge = (id: string, x: number, y: number, tapX: number, tapY: number) => (
    <SensorBadge tag={tags[id]} x={x} y={y} tapX={tapX} tapY={tapY} alarm={alarmOf[id]} onClick={open(id)} />
  );
  const sim = simSpeed;

  return (
    <svg viewBox="0 0 1600 560" preserveAspectRatio="xMidYMid meet" className="h-full w-full select-none" role="img" aria-label="Water treatment plant P&ID">
      {/* ---- stage frames --------------------------------------------------------------- */}
      {STAGES.map(([x, t]) => (
        <text key={t} x={x} y={26} fill={C.dim} fontSize={14} fontWeight={600}>{t}</text>
      ))}
      {[440, 840, 1200].map((x) => (
        <line key={x} x1={x} x2={x} y1={42} y2={548} stroke="#2a313d" strokeDasharray="4 6" />
      ))}

      {/* ================= STAGE 1: RAW WATER INTAKE ================= */}
      <text x={20} y={402} fill={C.dim} fontSize={12}>River source</text>
      {pipe('M 20 420 H 92', flows.intake)}
      {pipe('M 128 420 H 150', flows.intake)}
      {pipe('M 150 350 V 490', flows.intake)}
      {pipe('M 150 350 H 186 M 234 350 H 270', p101On ? flows.intake : 0)}
      {pipe('M 150 490 H 186 M 234 490 H 270', p102On ? flows.intake : 0)}
      {pipe('M 270 350 V 490', flows.intake)}
      {pipe('M 270 420 H 320', flows.intake)}
      <ValveSvg cx={110} cy={420} tag={tags['VALVE-101']} onClick={open('VALVE-101')} label="below" />
      <PumpSvg cx={210} cy={350} tag={tags['PUMP-101']} alarm={alarmOf['PUMP-101']} speed={sim} onClick={open('PUMP-101')} />
      <PumpSvg cx={210} cy={490} tag={tags['PUMP-102']} alarm={alarmOf['PUMP-102']} speed={sim} onClick={open('PUMP-102')} />
      <TankSvg x={320} y={190} w={100} h={280} level={tags['LIT-101'].value} fill="#6f7f57" title="Raw water tank" tag={tags['LIT-101']} alarm={alarmOf['LIT-101']} onClick={open('LIT-101')} />
      {badge('FIT-101', 222, 262, 270, 360)}
      {badge('LIT-101', 322, 128, 370, 190)}

      {/* ================= STAGE 2: COAGULATION ================= */}
      {pipe('M 420 450 H 540', flows.filtrate)}
      <TankSvg x={540} y={340} w={140} h={130} level={80} fill="#4f7f8f" title="Coagulation basin" showValue={false} />
      <MixerSvg cx={575} top={302} shaft={100} tag={tags['MIXER-201']} alarm={alarmOf['MIXER-201']} speed={sim} onClick={open('MIXER-201')} />
      <TankSvg x={730} y={120} w={70} h={140} level={tags['LIT-201'].value} fill="#a38a3a" title="Coagulant tank" titleAbove tag={tags['LIT-201']} alarm={alarmOf['LIT-201']} onClick={open('LIT-201')} />
      {pipe('M 765 260 V 300', flows.dosing, { color: C.chem, refFlow: 100 })}
      {pipe('M 745 320 H 640 V 340', flows.dosing, { color: C.chem, refFlow: 100 })}
      <PumpSvg cx={765} cy={320} r={18} tag={tags['DOSING-PUMP-201']} alarm={alarmOf['DOSING-PUMP-201']} speed={sim}
        stateText={tags['DOSING-PUMP-201'].fault ? 'FAULT' : tags['DOSING-PUMP-201'].value > 0.5 ? `RUN ${tags['DOSING-PUMP-201'].value.toFixed(0)}%` : 'STOP'}
        labelSide="below" onClick={open('DOSING-PUMP-201')} />
      {pipe('M 680 450 H 862', flows.filtrate)}
      {badge('AIT-201', 428, 372, 476, 450)}
      {badge('LIT-201', 620, 128, 730, 150)}
      {badge('AIT-203', 667, 486, 715, 450)}
      {badge('AIT-202', 722, 382, 770, 450)}

      {/* ================= STAGE 3: SAND FILTER ================= */}
      <ValveSvg cx={880} cy={450} tag={tags['VALVE-IN-301']} onClick={open('VALVE-IN-301')} label="below" />
      {pipe('M 898 450 H 920 V 262 H 940', flows.filtrate)}
      <g onClick={open('PDIT-301')} style={{ cursor: 'pointer' }}>
        <defs>
          <clipPath id="clip-filter"><rect x={940} y={230} width={120} height={250} rx={10} /></clipPath>
        </defs>
        <rect x={940} y={230} width={120} height={250} rx={10} fill="#161a20" />
        <g clipPath="url(#clip-filter)">
          <rect x={940} y={230} width={120} height={110} fill="#2d6f88" opacity={0.7} />
          <rect x={940} y={340} width={120} height={80} fill="#8a7a50" />
          <rect x={940} y={420} width={120} height={60} fill="#5f5a4d" />
          {Array.from({ length: 44 }, (_, i) => {
            const rnd = (k: number) => Math.abs((Math.sin((i + 1) * k) * 43758.5453) % 1); // deterministic scatter
            return <circle key={i} cx={946 + rnd(12.9898) * 108} cy={346 + rnd(78.233) * 66} r={1.5 + rnd(3.7)} fill="#c9b985" opacity={0.6} />;
          })}
        </g>
        <rect x={940} y={230} width={120} height={250} rx={10} fill="none" stroke={tags['PDIT-301'].status === 'NORMAL' ? '#667084' : tags['PDIT-301'].status === 'WARNING' ? C.warn : C.crit} strokeWidth={3} />
        <text x={1000} y={500} textAnchor="middle" fill={C.dim} fontSize={12}>Sand filter</text>
      </g>
      {pipe('M 1060 450 H 1250', flows.filtrate)}
      {pipe('M 1000 230 V 190 M 1000 154 V 120 H 1140', flows.backwash, { refFlow: 200 })}
      <text x={1148} y={124} fill={C.dim} fontSize={12}>Backwash waste</text>
      <ValveSvg cx={1000} cy={172} vertical tag={tags['VALVE-BW-301']} label="right" onClick={open('VALVE-BW-301')} />
      {badge('PDIT-301', 1084, 300, 1060, 322)}
      {badge('FIT-301', 1082, 486, 1130, 450)}
      {snap.backwash.step !== 'IDLE' && (
        <text x={1000} y={216} textAnchor="middle" fill={C.flow} fontSize={12} fontWeight={600}>
          Backwash {snap.backwash.step === 'FLUSHING' ? `${snap.backwash.remaining.toFixed(0)} s` : '…'}
        </text>
      )}

      {/* ================= STAGE 4: CLEAR WATER ================= */}
      <TankSvg x={1250} y={190} w={120} h={280} level={tags['LIT-401'].value} fill="#2f84a8" title="Clear water tank" tag={tags['LIT-401']} alarm={alarmOf['LIT-401']} onClick={open('LIT-401')} />
      {pipe('M 1370 440 H 1414', flows.distribution)}
      {pipe('M 1466 440 H 1560', flows.distribution)}
      <polygon points="1560,430 1580,440 1560,450" fill={flows.distribution > 0.5 ? C.flow : C.pipe} />
      <PumpSvg cx={1440} cy={440} r={26} tag={tags['DIST-PUMP-401']} alarm={alarmOf['DIST-PUMP-401']} speed={sim} onClick={open('DIST-PUMP-401')} />
      {badge('LIT-401', 1262, 124, 1310, 190)}
      {badge('PIT-401', 1478, 372, 1510, 440)}
      <text x={1580} y={522} textAnchor="end" fill={C.dim} fontSize={12}>To city network</text>
      <text x={1580} y={538} textAnchor="end" fill={C.text} fontSize={12}>Demand {fmtValue(snap.demand, 'm³/h')} m³/h</text>
    </svg>
  );
}
