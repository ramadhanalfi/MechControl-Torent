import type {
  CommandResult, ControlCommand, LimitKey, PlantSnapshot, ScenarioId, SimSpeed, Tag,
} from '../../../shared/types';
import { SIM_DT } from '../../../shared/types';
import { AlarmManager, type LogFn } from '../alarmManager';
import { runPlc, startBackwash } from './plcLogic';
import { stepPhysics } from './physics';
import { createInitialSim, createInitialTags, type SimState } from './tagStore';

const ok = (message?: string): CommandResult => ({ ok: true, message });
const fail = (message: string): CommandResult => ({ ok: false, message });

/** Owns the tag database + simulation state, advances it, and validates operator commands. */
export class PlantEngine {
  tags: Record<string, Tag>;
  sim: SimState;
  alarms: AlarmManager;
  simSpeed: SimSpeed = 1;

  constructor(private log: LogFn) {
    this.tags = createInitialTags();
    this.sim = createInitialSim(this.tags);
    this.alarms = new AlarmManager(log);
  }

  /** One 250 ms tick = `simSpeed` physics sub-steps of SIM_DT simulated seconds each. */
  tick(now = Date.now()): void {
    for (let i = 0; i < this.simSpeed; i++) {
      for (const message of runPlc(this.tags, this.sim, SIM_DT)) {
        this.log({ category: 'SYSTEM', tagId: null, state: null, severity: 'INFO', message });
      }
      stepPhysics(this.tags, this.sim, SIM_DT);
      this.sim.simTime += SIM_DT;
    }
    this.alarms.evaluate(this.tags, now);
  }

  snapshot(now = Date.now()): PlantSnapshot {
    const scenarios: ScenarioId[] = [];
    if (this.sim.rawTurbidity > 40) scenarios.push('TURBIDITY_SPIKE');
    if (this.tags['PUMP-101'].fault) scenarios.push('TRIP_PUMP_101');
    if (this.tags['PDIT-301'].value >= 1.5) scenarios.push('FILTER_CLOG');
    if (this.sim.demandMult > 1) scenarios.push('DEMAND_SURGE');
    if (this.tags['PUMP-101'].mode === 'MANUAL' && this.tags['VALVE-IN-301'].mode === 'MANUAL') scenarios.push('OVERFILL_TEST');
    return {
      ts: now,
      simTime: this.sim.simTime,
      simSpeed: this.simSpeed,
      tags: this.tags,
      flows: this.sim.flows,
      demand: this.sim.demand,
      backwash: { step: this.sim.backwash.step, remaining: this.sim.backwash.timer },
      scenarios,
      alarms: this.alarms.getActive(),
    };
  }

  setSpeed(s: SimSpeed): void {
    if (s !== 1 && s !== 2 && s !== 5) return;
    this.simSpeed = s;
    this.op(`Simulation speed set to ${s}x`);
  }

  // ---------------------------------------------------------------------------
  // Operator commands
  // ---------------------------------------------------------------------------

  handleCommand(cmd: ControlCommand): CommandResult {
    switch (cmd.type) {
      case 'START_BACKWASH': {
        if (!startBackwash(this.sim)) return fail('Backwash already in progress');
        this.op('Operator started filter backwash sequence', 'VALVE-BW-301');
        return ok();
      }
      case 'REFILL_COAGULANT': {
        this.tags['LIT-201'].value = 100;
        this.op('Coagulant tank refilled to 100%', 'LIT-201');
        return ok();
      }
    }

    const tag = this.tags[cmd.tagId];
    if (!tag) return fail(`Unknown tag ${cmd.tagId}`);
    const equipment = tag.kind !== 'SENSOR';

    switch (cmd.type) {
      case 'SET_MODE': {
        if (!equipment) return fail(`${tag.id} has no mode`);
        if (cmd.mode !== 'AUTO' && cmd.mode !== 'MANUAL') return fail('Invalid mode');
        if (tag.mode === cmd.mode) return ok();
        tag.mode = cmd.mode;
        if (cmd.mode === 'MANUAL') {
          tag.manualCmd = !!tag.cmd; // bumpless transfer: keep current state
          if (tag.kind === 'DOSING_PUMP') tag.manualOutput = Math.round(tag.output ?? 0);
        }
        this.op(`${tag.id} mode set to ${cmd.mode}`, tag.id);
        return ok();
      }

      case 'START':
      case 'STOP':
      case 'OPEN':
      case 'CLOSE': {
        const valve = tag.kind === 'VALVE';
        if (!equipment || valve !== (cmd.type === 'OPEN' || cmd.type === 'CLOSE')) {
          return fail(`${cmd.type} is not valid for ${tag.id}`);
        }
        if (tag.mode !== 'MANUAL') return fail(`${tag.id} is in AUTO mode - switch to MANUAL first`);
        if (valve && this.sim.backwash.step !== 'IDLE' && (tag.id === 'VALVE-IN-301' || tag.id === 'VALVE-BW-301')) {
          return fail('Backwash sequence in progress');
        }
        const on = cmd.type === 'START' || cmd.type === 'OPEN';
        if (on && tag.fault) return fail(`${tag.id} is faulted - reset the fault first`);
        if (on && tag.interlock) return fail(`Rejected: ${tag.interlock}`);
        tag.manualCmd = on;
        this.op(`${tag.id} ${cmd.type} commanded`, tag.id);
        return ok();
      }

      case 'SET_SETPOINT': {
        if (tag.kind !== 'DOSING_PUMP') return fail(`${tag.id} has no setpoint`);
        if (!Number.isFinite(cmd.value) || cmd.value < 0.5 || cmd.value > 20) return fail('Turbidity target must be 0.5 - 20 NTU');
        tag.setpoint = cmd.value;
        this.op(`${tag.id} turbidity target set to ${cmd.value} NTU`, tag.id);
        return ok();
      }

      case 'SET_MANUAL_OUTPUT': {
        if (tag.kind !== 'DOSING_PUMP') return fail(`${tag.id} has no manual output`);
        if (!Number.isFinite(cmd.value) || cmd.value < 0 || cmd.value > 100) return fail('Speed must be 0 - 100 %');
        tag.manualOutput = cmd.value;
        this.op(`${tag.id} manual speed set to ${cmd.value}%`, tag.id);
        return ok();
      }

      case 'SET_ALARM_LIMIT': {
        if (equipment) return fail(`${tag.id} has no analog alarm limits`);
        const key: LimitKey = cmd.limit;
        if (!['hh', 'h', 'l', 'll'].includes(key)) return fail('Invalid limit');
        if (cmd.value !== null && (!Number.isFinite(cmd.value) || cmd.value < tag.min || cmd.value > tag.max)) {
          return fail(`Limit must be within ${tag.min} - ${tag.max} ${tag.unit}`);
        }
        const c = { ...tag, [key]: cmd.value ?? undefined };
        const seq = [c.ll, c.l, c.h, c.hh].filter((v): v is number => v !== undefined);
        if (seq.some((v, i) => i > 0 && v <= seq[i - 1])) return fail('Limits must satisfy LL < L < H < HH');
        if (cmd.value === null) delete tag[key];
        else tag[key] = cmd.value;
        this.op(`${tag.id} ${key.toUpperCase()} limit ${cmd.value === null ? 'disabled' : `set to ${cmd.value} ${tag.unit}`}`, tag.id);
        return ok();
      }

      case 'RESET_FAULT': {
        if (!equipment || !tag.fault) return fail(`${tag.id} has no active fault`);
        tag.fault = false;
        this.op(`${tag.id} fault reset by operator`, tag.id);
        return ok();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Fault injection / scenarios
  // ---------------------------------------------------------------------------

  inject(s: ScenarioId): CommandResult {
    switch (s) {
      case 'TURBIDITY_SPIKE':
        this.sim.rawTurbidity = 85;
        this.tags['AIT-201'].value = 85;
        this.op('SCENARIO: turbidity spike - raw water AIT-201 forced to 85 NTU', 'AIT-201');
        return ok();
      case 'TRIP_PUMP_101':
        this.tags['PUMP-101'].fault = true;
        this.op('SCENARIO: PUMP-101 tripped (simulated motor fault)', 'PUMP-101');
        return ok();
      case 'FILTER_CLOG': {
        const dp = this.tags['PDIT-301'];
        dp.value = Math.max(dp.value, 1.8);
        this.op('SCENARIO: filter clogging - PDIT-301 driven to 1.8 bar', 'PDIT-301');
        return ok();
      }
      case 'DEMAND_SURGE':
        this.sim.demandMult = 2;
        this.op('SCENARIO: city demand surge - distribution outflow doubled');
        return ok();
      case 'OVERFILL_TEST': {
        // Defeat the normal controls on purpose so the independent High-High interlock can be demonstrated.
        for (const id of ['PUMP-101', 'VALVE-101', 'VALVE-IN-301']) {
          const t = this.tags[id];
          t.mode = 'MANUAL';
          t.manualCmd = true;
        }
        this.op('SCENARIO: overfill test - intake + filter inlet forced MANUAL/ON to exercise the LIT-401 High-High interlock');
        return ok();
      }
      case 'RESET':
        this.reset();
        this.op('SCENARIO: plant reset to healthy baseline');
        return ok();
      default:
        return fail('Unknown scenario');
    }
  }

  /** Healthy baseline: fresh tag database, initial levels, all faults / scenarios cleared. */
  reset(): void {
    this.tags = createInitialTags();
    this.sim = createInitialSim(this.tags);
  }

  private op(message: string, tagId: string | null = null) {
    this.log({ category: 'OPERATOR', tagId, state: null, severity: 'INFO', message });
  }
}
