import type { BackwashStep, Flows, Mode, Tag, TagKind } from '../../../shared/types';

// -----------------------------------------------------------------------------
// Tag database: every sensor and actuator of the plant with alarm setpoints.
// -----------------------------------------------------------------------------

interface Def {
  id: string;
  description: string;
  kind: TagKind;
  unit: string;
  min: number;
  max: number;
  value: number;
  limits?: { hh?: number; h?: number; l?: number; ll?: number };
  mode?: Mode;
  cmd?: boolean;
  extra?: Partial<Tag>;
}

const DEFS: Def[] = [
  // ---- Stage 1: Raw water intake -------------------------------------------
  { id: 'PUMP-101', description: 'Primary Intake Pump', kind: 'PUMP', unit: '', min: 0, max: 1, value: 0 },
  { id: 'PUMP-102', description: 'Standby Intake Pump', kind: 'PUMP', unit: '', min: 0, max: 1, value: 0 },
  { id: 'VALVE-101', description: 'Intake Motorized Valve', kind: 'VALVE', unit: '%', min: 0, max: 100, value: 0 },
  { id: 'LIT-101', description: 'Raw Water Tank Level', kind: 'SENSOR', unit: '%', min: 0, max: 100, value: 40,
    limits: { ll: 5, l: 12, h: 88, hh: 95 } },
  { id: 'FIT-101', description: 'Intake Flow Rate', kind: 'SENSOR', unit: 'm³/h', min: 0, max: 150, value: 0,
    limits: { h: 120, hh: 140 } },

  // ---- Stage 2: Coagulation & chemical dosing --------------------------------
  { id: 'DOSING-PUMP-201', description: 'Coagulant Dosing Pump', kind: 'DOSING_PUMP', unit: '%', min: 0, max: 100, value: 0,
    extra: { setpoint: 4.5, manualOutput: 40, output: 0 } },
  { id: 'MIXER-201', description: 'Coagulation Agitator', kind: 'MIXER', unit: '', min: 0, max: 1, value: 0 },
  { id: 'AIT-201', description: 'Raw Water Turbidity', kind: 'SENSOR', unit: 'NTU', min: 0, max: 100, value: 18,
    limits: { h: 40, hh: 70 } },
  { id: 'AIT-203', description: 'Post-Coagulation Turbidity', kind: 'SENSOR', unit: 'NTU', min: 0, max: 100, value: 4.6,
    limits: { h: 7, hh: 12 } },
  { id: 'AIT-202', description: 'Process Water pH', kind: 'SENSOR', unit: 'pH', min: 0, max: 14, value: 7.1,
    limits: { ll: 6.0, l: 6.5, h: 8.5, hh: 9.0 } },
  { id: 'LIT-201', description: 'Coagulant Tank Level', kind: 'SENSOR', unit: '%', min: 0, max: 100, value: 85,
    limits: { ll: 5, l: 20 } },

  // ---- Stage 3: Sand filtration -----------------------------------------------
  { id: 'VALVE-IN-301', description: 'Filter Inlet Valve', kind: 'VALVE', unit: '%', min: 0, max: 100, value: 100, cmd: true },
  { id: 'VALVE-BW-301', description: 'Filter Backwash Valve', kind: 'VALVE', unit: '%', min: 0, max: 100, value: 0 },
  { id: 'PDIT-301', description: 'Filter Differential Pressure', kind: 'SENSOR', unit: 'bar', min: 0, max: 2.5, value: 0.25,
    limits: { h: 1.5, hh: 2.0 } },
  { id: 'FIT-301', description: 'Filtered Water Flow', kind: 'SENSOR', unit: 'm³/h', min: 0, max: 150, value: 0,
    limits: { h: 125 } },

  // ---- Stage 4: Clear water storage & distribution -----------------------------
  { id: 'DIST-PUMP-401', description: 'Distribution Booster Pump', kind: 'PUMP', unit: '', min: 0, max: 1, value: 1, cmd: true },
  { id: 'LIT-401', description: 'Clear Water Tank Level', kind: 'SENSOR', unit: '%', min: 0, max: 100, value: 72,
    limits: { ll: 15, l: 25, h: 89, hh: 92 } },
  { id: 'PIT-401', description: 'Distribution Header Pressure', kind: 'SENSOR', unit: 'bar', min: 0, max: 6, value: 4.6,
    limits: { ll: 2.0, l: 3.0, h: 5.4, hh: 5.8 } },
];

export function createInitialTags(): Record<string, Tag> {
  const tags: Record<string, Tag> = {};
  for (const d of DEFS) {
    const isEquip = d.kind !== 'SENSOR';
    tags[d.id] = {
      id: d.id,
      name: d.id,
      description: d.description,
      kind: d.kind,
      value: d.value,
      unit: d.unit,
      min: d.min,
      max: d.max,
      mode: d.mode ?? 'AUTO',
      status: 'NORMAL',
      ...d.limits,
      ...(isEquip ? { cmd: d.cmd ?? false, manualCmd: d.cmd ?? false, fault: false, interlock: null } : {}),
      ...d.extra,
    };
  }
  return tags;
}

// -----------------------------------------------------------------------------
// Internal (non-tag) simulation state. Lives on the server only.
// -----------------------------------------------------------------------------

export interface SimState {
  simTime: number;
  rawVol: number; // m³ in RAW_TANK_01
  clearVol: number; // m³ in CLEAR_TANK_01
  rawTurbidity: number; // true source-water turbidity (NTU)
  rawPh: number;
  demand: number; // municipal demand m³/h (already multiplied by surge factor)
  demandMult: number;
  flows: Flows;
  // PLC memory
  intakeCall: boolean;
  rawFull: boolean;
  hhLatch: boolean;
  dryLatch: boolean;
  changeover: boolean;
  pidI: number;
  backwash: { step: BackwashStep; timer: number };
}

export function createInitialSim(tags: Record<string, Tag>): SimState {
  return {
    simTime: 0,
    rawVol: (tags['LIT-101'].value / 100) * 60,
    clearVol: (tags['LIT-401'].value / 100) * 40,
    rawTurbidity: 18,
    rawPh: 7.5,
    demand: 50,
    demandMult: 1,
    flows: { intake: 0, filtrate: 0, distribution: 0, backwash: 0, dosing: 0 },
    intakeCall: false,
    rawFull: false,
    hhLatch: false,
    dryLatch: false,
    changeover: false,
    pidI: 0,
    backwash: { step: 'IDLE', timer: 0 },
  };
}
