import type { Tag } from '../../../shared/types';
import type { SimState } from './tagStore';

// -----------------------------------------------------------------------------
// Virtual PLC. One call = one scan (SIM_DT simulated seconds).
// Reads tags (process values + operator commands) and writes `cmd`/`output`.
// Returns human-readable SYSTEM messages for every notable transition.
// -----------------------------------------------------------------------------

export const PLC = {
  // Intake control (clear-water level, hysteresis)
  INTAKE_START: 75, // LIT-401 below -> call for water
  INTAKE_STOP: 85, // LIT-401 at/above -> release call
  RAW_LOW: 20, // LIT-101 below -> also call for water (keeps the raw tank from running dry)
  RAW_REFILLED: 45, // ...and keep running until the raw tank has recovered
  RAW_FULL: 95, // LIT-101: stop intake to avoid overflow
  RAW_FULL_RESET: 85,
  // Safety interlocks
  HH_TRIP: 92, // LIT-401 >= 92 -> intake pumps + VALVE-101 forced closed
  HH_RESET: 88,
  DRY_TRIP: 15, // LIT-401 <= 15 -> DIST-PUMP-401 forced off (anti-cavitation)
  DRY_RESET: 20,
  // Mixer / dosing
  FLOW_ON: 5, // m3/h
  FLOW_OFF: 3,
  KFF: 2.0, // feed-forward: % dose per NTU of raw turbidity
  KP: 1.5, // PI trim on post-coagulation turbidity
  KI: 0.05,
  TRIM_MAX: 30,
  // Filter
  AUTO_BACKWASH_DP: 2.2, // bar
  BACKWASH_SECONDS: 15, // simulated seconds with VALVE-BW-301 commanded open
  BACKWASH_DP_RESET: 0.15,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const isAuto = (t: Tag) => t.mode === 'AUTO';

/** Resolve the effective run/open command for a device (fault -> off, AUTO -> logic, MANUAL -> operator). */
function decide(t: Tag, autoCmd: boolean): boolean {
  if (t.fault) {
    t.manualCmd = false;
    return false;
  }
  return isAuto(t) ? autoCmd : !!t.manualCmd;
}

/** Interlock override: forces the device off and drops the manual command (no auto-restart after release). */
function force(t: Tag, reason: string) {
  t.cmd = false;
  t.manualCmd = false;
  t.interlock = reason;
}

export function startBackwash(sim: SimState): boolean {
  if (sim.backwash.step !== 'IDLE') return false;
  sim.backwash.step = 'CLOSING_INLET';
  return true;
}

export function runPlc(tags: Record<string, Tag>, sim: SimState, dt: number): string[] {
  const msgs: string[] = [];
  const T = (id: string) => tags[id];
  const lc = T('LIT-401').value;
  const lr = T('LIT-101').value;

  for (const t of Object.values(tags)) if (t.kind !== 'SENSOR') t.interlock = null;

  // ===========================================================================
  // STAGE 1 + 4 : intake control and High-High interlock
  // ===========================================================================
  if (lc < PLC.INTAKE_START || lr < PLC.RAW_LOW) sim.intakeCall = true;
  else if (lc >= PLC.INTAKE_STOP && lr >= PLC.RAW_REFILLED) sim.intakeCall = false;
  if (lr >= PLC.RAW_FULL) sim.rawFull = true;
  else if (lr <= PLC.RAW_FULL_RESET) sim.rawFull = false;
  const call = sim.intakeCall && !sim.rawFull;

  const p1 = T('PUMP-101');
  const p2 = T('PUMP-102');
  const v1 = T('VALVE-101');

  const standbyDemand = call && !!p1.fault; // auto-changeover condition
  p1.cmd = decide(p1, call);
  p2.cmd = decide(p2, standbyDemand);
  v1.cmd = isAuto(v1) ? call : !!v1.manualCmd;

  if (standbyDemand && p2.cmd && !sim.changeover) {
    sim.changeover = true;
    msgs.push('AUTO CHANGEOVER: PUMP-101 tripped, PUMP-102 started');
  } else if (!p1.fault) {
    sim.changeover = false;
  }

  // High-High interlock (latched, released with hysteresis)
  if (lc >= PLC.HH_TRIP && !sim.hhLatch) {
    sim.hhLatch = true;
    msgs.push(`INTERLOCK: LIT-401 >= ${PLC.HH_TRIP}% - PUMP-101/102 and VALVE-101 forced CLOSED`);
  } else if (sim.hhLatch && lc <= PLC.HH_RESET) {
    sim.hhLatch = false;
    msgs.push('INTERLOCK RELEASED: LIT-401 back below 88% - intake may be restarted');
  }
  if (sim.hhLatch) for (const t of [p1, p2, v1]) force(t, `High-High interlock: LIT-401 >= ${PLC.HH_TRIP}%`);

  // ===========================================================================
  // STAGE 2 : mixer + coagulant dosing (feed-forward + PI trim)
  // ===========================================================================
  const mixer = T('MIXER-201');
  const flowIn = T('FIT-101').value;
  const flowOut = T('FIT-301').value;
  const thr = mixer.cmd ? PLC.FLOW_OFF : PLC.FLOW_ON;
  const flowing = flowIn > thr || flowOut > thr; // water is moving through the coagulation stage
  mixer.cmd = decide(mixer, flowing);

  const dose = T('DOSING-PUMP-201');
  const raw = T('AIT-201').value;
  const post = T('AIT-203').value;
  const err = post - (dose.setpoint ?? 5);
  const ff = clamp(PLC.KFF * raw, 0, 100);
  if (isAuto(dose)) {
    if (flowing) sim.pidI = clamp(sim.pidI + PLC.KI * err * dt, -PLC.TRIM_MAX, PLC.TRIM_MAX);
    dose.output = clamp(ff + PLC.KP * err + sim.pidI, 0, 100);
  } else {
    dose.output = dose.manualOutput ?? 0;
    sim.pidI = clamp(dose.output - ff - PLC.KP * err, -PLC.TRIM_MAX, PLC.TRIM_MAX); // bumpless transfer
  }
  dose.cmd = decide(dose, flowing);
  if (T('LIT-201').value <= 1) force(dose, 'Coagulant tank empty');

  // ===========================================================================
  // STAGE 3 : filter valves + backwash sequence
  // ===========================================================================
  const vin = T('VALVE-IN-301');
  const vbw = T('VALVE-BW-301');
  vin.cmd = isAuto(vin) ? true : !!vin.manualCmd;
  vbw.cmd = isAuto(vbw) ? false : !!vbw.manualCmd;

  const bw = sim.backwash;
  if (bw.step === 'IDLE' && isAuto(vbw) && T('PDIT-301').value >= PLC.AUTO_BACKWASH_DP && startBackwash(sim)) {
    msgs.push(`BACKWASH: automatic start, PDIT-301 >= ${PLC.AUTO_BACKWASH_DP} bar`);
  }
  switch (bw.step) {
    case 'CLOSING_INLET':
      vin.cmd = false;
      vbw.cmd = false;
      if (vin.value <= 1) {
        bw.step = 'FLUSHING';
        bw.timer = PLC.BACKWASH_SECONDS;
        msgs.push(`BACKWASH: VALVE-IN-301 closed, flushing for ${PLC.BACKWASH_SECONDS} s`);
      }
      break;
    case 'FLUSHING':
      vin.cmd = false;
      vbw.cmd = true;
      bw.timer -= dt;
      if (bw.timer <= 0) {
        bw.timer = 0;
        T('PDIT-301').value = PLC.BACKWASH_DP_RESET;
        bw.step = 'CLOSING_BW';
        msgs.push('BACKWASH: flush complete, PDIT-301 reset to 0.15 bar');
      }
      break;
    case 'CLOSING_BW':
      vin.cmd = false;
      vbw.cmd = false;
      if (vbw.value <= 1) bw.step = 'REOPENING';
      break;
    case 'REOPENING':
      vin.cmd = true;
      vbw.cmd = false;
      vin.manualCmd = true;
      vbw.manualCmd = false;
      if (vin.value >= 99) {
        bw.step = 'IDLE';
        msgs.push('BACKWASH: complete, filter back in service');
      }
      break;
  }

  // ===========================================================================
  // STAGE 4 : distribution pump + dry-run protection (latched)
  // ===========================================================================
  if (lc <= PLC.DRY_TRIP && !sim.dryLatch) {
    sim.dryLatch = true;
    msgs.push(`INTERLOCK: LIT-401 <= ${PLC.DRY_TRIP}% - DIST-PUMP-401 forced OFF (dry-run protection)`);
  } else if (sim.dryLatch && lc >= PLC.DRY_RESET) {
    sim.dryLatch = false;
    msgs.push('INTERLOCK RELEASED: LIT-401 recovered above 20% - DIST-PUMP-401 may run');
  }
  const dist = T('DIST-PUMP-401');
  dist.cmd = decide(dist, true);
  if (sim.dryLatch) force(dist, `Dry-run protection: LIT-401 <= ${PLC.DRY_TRIP}%`);

  return msgs;
}
