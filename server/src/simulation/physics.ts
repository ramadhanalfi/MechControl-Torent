import type { Tag } from '../../../shared/types';
import type { SimState } from './tagStore';

// -----------------------------------------------------------------------------
// Deterministic process model (no Math.random: "noise" is a function of sim time).
// Mass balance:  source -> RAW_TANK_01 -> filter -> CLEAR_TANK_01 -> network
//                                                  \-> backwash waste (drawn from clear tank)
// Tank volumes are intentionally scaled down so cycles are visible within minutes.
// -----------------------------------------------------------------------------

export const PHYS = {
  V_RAW: 60, // m3
  V_CLEAR: 40, // m3
  Q_PUMP: 90, // m3/h, one intake pump, valve fully open
  Q_FILTER: 130, // m3/h, clean filter, full head
  Q_BW: 200, // m3/h backwash waste at full valve opening
  Q_NATURAL: 3, // m3/h natural inflow into the raw tank
  VALVE_RATE: 25, // % per simulated second (4 s stroke)
  THROTTLE_START: 82, // clear tank level where filtrate flow starts to taper
  THROTTLE_END: 98, // ...and reaches zero (level-controlled inlet)
  CLOG_K: 1.0e-6, // bar per (m3/h * NTU * s)
  DOSE_EFF_MAX: 0.97,
  DOSE_EFF_TAU: 28, // % speed
  DOSE_ALK_DROP: 0.011, // pH units per % dose (coagulant is acidic)
  COAG_DRAIN: 0.00015, // % tank level per (% speed * s)
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wobble = (t: number, amp: number, period: number, phase = 0) =>
  amp * Math.sin((2 * Math.PI * t) / period + phase);
const lag = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/** Municipal demand (m3/h) at simulated time t, before the surge multiplier. */
export const baseDemand = (t: number) => 50 + wobble(t, 12, 900) + wobble(t, 4, 170, 1.3);

export function stepPhysics(tags: Record<string, Tag>, sim: SimState, dt: number): void {
  const t = sim.simTime;
  const hr = dt / 3600;
  const P = PHYS;
  const val = (id: string) => tags[id].value;

  // ---- 1. actuators ---------------------------------------------------------
  for (const tag of Object.values(tags)) {
    switch (tag.kind) {
      case 'PUMP':
      case 'MIXER':
        tag.value = tag.cmd && !tag.fault ? 1 : 0;
        break;
      case 'DOSING_PUMP':
        tag.value = tag.cmd && !tag.fault ? (tag.output ?? 0) : 0;
        break;
      case 'VALVE': {
        const target = tag.cmd ? 100 : 0;
        const step = P.VALVE_RATE * dt;
        tag.value = tag.value < target ? Math.min(target, tag.value + step) : Math.max(target, tag.value - step);
        break;
      }
    }
  }

  // ---- 2. demand ------------------------------------------------------------
  sim.demand = baseDemand(t) * sim.demandMult;
  const distRunning = val('DIST-PUMP-401') > 0.5;

  // ---- 3. intake (pumps -> raw tank) ----------------------------------------
  const rawFrac = sim.rawVol / P.V_RAW;
  const nPumps = val('PUMP-101') + val('PUMP-102');
  let qIn = nPumps === 0 ? 0 : P.Q_PUMP * (nPumps > 1 ? 1.6 : 1) * (1 - 0.25 * rawFrac) * (val('VALVE-101') / 100);

  // ---- 4. filtration (raw tank -> clear tank) ---------------------------------
  const dp0 = val('PDIT-301');
  const dpEff = clamp(dp0 <= 1.5 ? 1 - (0.1 * (dp0 - 0.15)) / 1.35 : 0.9 - 0.6 * (dp0 - 1.5), 0.3, 1);
  const clearPct = (sim.clearVol / P.V_CLEAR) * 100;
  // AUTO: clear-tank inlet is level-controlled (tapers 82 -> 98 %). MANUAL: regulation bypassed by the operator.
  const throttle =
    tags['VALVE-IN-301'].mode === 'AUTO'
      ? clamp((P.THROTTLE_END - clearPct) / (P.THROTTLE_END - P.THROTTLE_START), 0, 1)
      : 1;
  const inletOpen = val('VALVE-IN-301') / 100;
  let qF = P.Q_FILTER * inletOpen * (0.35 + 0.65 * rawFrac) * dpEff * throttle;
  qF = Math.min(qF, (sim.rawVol + (qIn + P.Q_NATURAL) * hr) / hr); // cannot draw more than is there

  // ---- 5. backwash waste + distribution (both drawn from the clear tank) ------------
  const bwOpen = val('VALVE-BW-301') / 100;
  let qBW = P.Q_BW * bwOpen;
  let qD = distRunning ? sim.demand : 0;
  const clearAvail = (sim.clearVol + qF * hr) / hr;
  if (qD + qBW > clearAvail) {
    const k = clearAvail / (qD + qBW);
    qD *= k;
    qBW *= k;
  }

  // ---- 6. integrate volumes -----------------------------------------------------
  sim.rawVol += (qIn + P.Q_NATURAL - qF) * hr;
  sim.clearVol += (qF - qD - qBW) * hr;
  if (sim.rawVol > P.V_RAW) {
    qIn = Math.max(0, qIn - (sim.rawVol - P.V_RAW) / hr); // spill: pump cannot push more in
    sim.rawVol = P.V_RAW;
  }
  sim.rawVol = Math.max(0, sim.rawVol);
  sim.clearVol = clamp(sim.clearVol, 0, P.V_CLEAR);

  // ---- 7. chemistry ---------------------------------------------------------------
  const dose = val('DOSING-PUMP-201');
  const mixerOn = val('MIXER-201') > 0.5;
  const flowing = qIn > 5 || qF > 5;

  // true source turbidity relaxes back to baseline (storm runoff recedes)
  sim.rawTurbidity += (18 + wobble(t, 2, 600) - sim.rawTurbidity) * lag(dt, 300);
  sim.rawPh = 7.5 + wobble(t, 0.1, 800);
  tags['AIT-201'].value = clamp(sim.rawTurbidity + wobble(t, 0.15, 7), 0, 100);

  if (flowing) {
    const eff = P.DOSE_EFF_MAX * (1 - Math.exp(-dose / P.DOSE_EFF_TAU)) * (mixerOn ? 1 : 0.4);
    const post = tags['AIT-203'];
    post.value = clamp(post.value + (sim.rawTurbidity * (1 - eff) - post.value) * lag(dt, 20), 0, 100);
    const ph = tags['AIT-202'];
    ph.value = clamp(ph.value + (sim.rawPh - P.DOSE_ALK_DROP * dose - ph.value) * lag(dt, 15), 0, 14);
  }
  const coag = tags['LIT-201'];
  coag.value = clamp(coag.value - P.COAG_DRAIN * dose * dt, 0, 100);

  // ---- 8. filter fouling / flushing ---------------------------------------------------
  let dp = dp0;
  if (qF > 0) dp += P.CLOG_K * qF * Math.max(val('AIT-203'), 0.5) * dt;
  if (bwOpen > 0.5 && inletOpen < 0.2) dp += (0.15 - dp) * lag(dt, 4);
  tags['PDIT-301'].value = clamp(dp, 0.15, 2.5);

  // ---- 9. instruments -------------------------------------------------------------------
  tags['LIT-101'].value = (sim.rawVol / P.V_RAW) * 100;
  tags['LIT-401'].value = (sim.clearVol / P.V_CLEAR) * 100;
  tags['FIT-101'].value = qIn > 0.5 ? clamp(qIn + wobble(t, 0.8, 5), 0, 150) : 0;
  tags['FIT-301'].value = qF > 0.5 ? clamp(qF + wobble(t, 0.6, 6.5, 2), 0, 150) : 0;

  const pit = tags['PIT-401'];
  const pTarget = distRunning ? 4.4 + 0.6 * (tags['LIT-401'].value / 100) - 0.012 * (sim.demand - 40) : 0.4;
  pit.value = clamp(pit.value + (pTarget - pit.value) * lag(dt, distRunning ? 3 : 12), 0, 6);

  sim.flows = { intake: qIn, filtrate: qF, distribution: qD, backwash: qBW, dosing: dose };
}
