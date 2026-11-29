// =============================================================================
// MechControl WTP - shared data contracts (used by server AND client)
// =============================================================================

export type Mode = 'AUTO' | 'MANUAL';
export type TagStatus = 'NORMAL' | 'WARNING' | 'CRITICAL' | 'FAULT';
export type TagKind = 'SENSOR' | 'PUMP' | 'VALVE' | 'MIXER' | 'DOSING_PUMP';
export type SimSpeed = 1 | 2 | 5;
export type LimitKey = 'hh' | 'h' | 'l' | 'll';

/** One entry of the Tag Database. Sensors AND actuators are tags. */
export interface Tag {
  id: string;
  name: string;
  description: string;
  kind: TagKind;
  /** SENSOR: engineering value. PUMP/MIXER: 0|1. VALVE: position 0-100 %. DOSING_PUMP: speed 0-100 %. */
  value: number;
  unit: string;
  min: number;
  max: number;
  mode: Mode;
  status: TagStatus;
  /** Alarm setpoints (undefined = not configured). */
  hh?: number;
  h?: number;
  l?: number;
  ll?: number;
  /** Equipment only ------------------------------------------------------- */
  /** Effective PLC output after mode logic + interlocks (run / open). */
  cmd?: boolean;
  /** Operator command used while mode === 'MANUAL'. */
  manualCmd?: boolean;
  /** Simulated trip. Stays latched until RESET_FAULT. */
  fault?: boolean;
  /** Non-null while a safety interlock is forcing the device (text = reason). */
  interlock?: string | null;
  /** DOSING_PUMP only: PID target (NTU), manual speed (%), current target speed (%). */
  setpoint?: number;
  manualOutput?: number;
  output?: number;
}

export type AlarmType = 'HH' | 'H' | 'L' | 'LL' | 'FAULT';
export type AlarmState = 'ACTIVE_UNACK' | 'ACTIVE_ACK';
export type Severity = 'WARNING' | 'CRITICAL';

export interface Alarm {
  id: string; // `${tagId}:${type}`
  tagId: string;
  type: AlarmType;
  severity: Severity;
  state: AlarmState;
  message: string;
  value: number;
  limit: number | null;
  activatedAt: number;
  ackedAt: number | null;
}

export type LogCategory = 'ALARM' | 'OPERATOR' | 'SYSTEM';
export interface LogEntry {
  id: number;
  ts: number;
  category: LogCategory;
  tagId: string | null;
  /** ALARM entries only: lifecycle state at the time of logging. */
  state: AlarmState | 'CLEARED' | null;
  severity: Severity | 'INFO';
  message: string;
}

export type BackwashStep = 'IDLE' | 'CLOSING_INLET' | 'FLUSHING' | 'CLOSING_BW' | 'REOPENING';
export type ScenarioId =
  | 'TURBIDITY_SPIKE' | 'TRIP_PUMP_101' | 'FILTER_CLOG' | 'DEMAND_SURGE' | 'OVERFILL_TEST' | 'RESET';

/** Flow on every animated pipe of the P&ID (m3/h, dosing = % speed). */
export interface Flows {
  intake: number;
  filtrate: number;
  distribution: number;
  backwash: number;
  dosing: number;
}

export interface PlantSnapshot {
  ts: number; // wall-clock ms
  simTime: number; // simulated seconds since start / last reset
  simSpeed: SimSpeed;
  tags: Record<string, Tag>;
  flows: Flows;
  demand: number; // current municipal demand m3/h
  backwash: { step: BackwashStep; remaining: number };
  scenarios: ScenarioId[]; // currently active injected conditions
  alarms: Alarm[];
}

// --------------------------------------------------------------------------- commands
export type ControlCommand =
  | { type: 'SET_MODE'; tagId: string; mode: Mode }
  | { type: 'START' | 'STOP' | 'OPEN' | 'CLOSE'; tagId: string }
  | { type: 'SET_SETPOINT'; tagId: string; value: number }
  | { type: 'SET_MANUAL_OUTPUT'; tagId: string; value: number }
  | { type: 'SET_ALARM_LIMIT'; tagId: string; limit: LimitKey; value: number | null }
  | { type: 'RESET_FAULT'; tagId: string }
  | { type: 'START_BACKWASH' }
  | { type: 'REFILL_COAGULANT' };

export interface CommandResult {
  ok: boolean;
  message?: string;
}

// --------------------------------------------------------------------------- socket.io contracts
export interface ServerToClientEvents {
  snapshot: (s: PlantSnapshot) => void;
  log: (e: LogEntry) => void;
  logHistory: (e: LogEntry[]) => void;
}
export interface ClientToServerEvents {
  command: (c: ControlCommand, cb?: (r: CommandResult) => void) => void;
  ackAlarm: (alarmId: string) => void;
  ackAll: () => void;
  setSpeed: (s: SimSpeed) => void;
  inject: (s: ScenarioId, cb?: (r: CommandResult) => void) => void;
}

// --------------------------------------------------------------------------- constants
export const SIM_TICK_MS = 250; // 4 Hz broadcast + physics step
export const SIM_DT = SIM_TICK_MS / 1000; // simulated seconds per physics sub-step
export const HISTORIAN_INTERVAL_MS = 2000;
export const HISTORIAN_RETENTION_MS = 24 * 60 * 60 * 1000;

/** Display / CSV column order of every tag. */
export const TAG_ORDER = [
  'PUMP-101', 'PUMP-102', 'VALVE-101', 'LIT-101', 'FIT-101',
  'DOSING-PUMP-201', 'MIXER-201', 'AIT-201', 'AIT-203', 'AIT-202', 'LIT-201',
  'VALVE-IN-301', 'VALVE-BW-301', 'PDIT-301', 'FIT-301',
  'DIST-PUMP-401', 'LIT-401', 'PIT-401',
] as const;

export const TREND_TAGS = ['LIT-101', 'LIT-401', 'AIT-201', 'PDIT-301', 'AIT-203'] as const;

export const ALARM_TYPE_LABEL: Record<AlarmType, string> = {
  HH: 'HIGH-HIGH',
  H: 'HIGH',
  L: 'LOW',
  LL: 'LOW-LOW',
  FAULT: 'FAULT',
};
