import type { Alarm, AlarmType, LimitKey, LogEntry, Severity, Tag } from '../../shared/types';
import { ALARM_TYPE_LABEL } from '../../shared/types';

export type LogFn = (e: Omit<LogEntry, 'id' | 'ts'>) => void;

/**
 * ISA-18.2 alarm lifecycle (simplified to the three states of the spec):
 *   condition true  -> ACTIVE_UNACK  (flashing, audible banner)
 *   operator ACK    -> ACTIVE_ACK    (steady)
 *   condition false -> CLEARED       (logged, removed from the active list)
 *
 * Rules: one alarm per direction per tag (HH supersedes H, LL supersedes L),
 * clear deadband = 1 % of the instrument span to prevent chattering.
 */
export class AlarmManager {
  private active = new Map<string, Alarm>();

  constructor(private log: LogFn) {}

  evaluate(tags: Record<string, Tag>, now = Date.now()): void {
    for (const tag of Object.values(tags)) {
      if (tag.kind === 'SENSOR') {
        this.direction(tag, ['HH', 'H'], now);
        this.direction(tag, ['LL', 'L'], now);
      } else {
        const id = `${tag.id}:FAULT`;
        if (tag.fault && !this.active.has(id)) this.raise(tag, 'FAULT', now);
        else if (!tag.fault && this.active.has(id)) this.clear(id);
      }
      tag.status = this.statusOf(tag);
    }
  }

  acknowledge(alarmId: string, now = Date.now()): boolean {
    const a = this.active.get(alarmId);
    if (!a || a.state !== 'ACTIVE_UNACK') return false;
    a.state = 'ACTIVE_ACK';
    a.ackedAt = now;
    this.log({ category: 'ALARM', tagId: a.tagId, state: 'ACTIVE_ACK', severity: a.severity, message: `ACK ${a.message}` });
    return true;
  }

  acknowledgeAll(now = Date.now()): number {
    let n = 0;
    for (const a of this.active.values()) if (this.acknowledge(a.id, now)) n++;
    return n;
  }

  /** Critical first, then unacknowledged first, then newest first. */
  getActive(): Alarm[] {
    const rank = (a: Alarm) => (a.severity === 'CRITICAL' ? 0 : 2) + (a.state === 'ACTIVE_UNACK' ? 0 : 1);
    return [...this.active.values()].sort((a, b) => rank(a) - rank(b) || b.activatedAt - a.activatedAt);
  }

  // ---------------------------------------------------------------------------

  private direction(tag: Tag, types: [AlarmType, AlarmType], now: number) {
    const [outer, inner] = types;
    const high = outer === 'HH';
    const held = this.active.has(`${tag.id}:${outer}`) ? outer : this.active.has(`${tag.id}:${inner}`) ? inner : null;
    const db = (tag.max - tag.min) * 0.01;
    const v = tag.value;
    const limit = (t: AlarmType) => tag[t.toLowerCase() as LimitKey];
    const on = (t: AlarmType, stay: boolean): boolean => {
      const lim = limit(t);
      if (lim === undefined) return false;
      return high ? v >= lim || (stay && v >= lim - db) : v <= lim || (stay && v <= lim + db);
    };

    let desired: AlarmType | null = null;
    if (on(outer, held === outer)) desired = outer;
    else if (on(inner, held !== null)) desired = inner;

    if (desired === held) return;
    if (held) this.clear(`${tag.id}:${held}`, desired ? `now ${desired}` : undefined);
    if (desired) this.raise(tag, desired, now);
  }

  private raise(tag: Tag, type: AlarmType, now: number) {
    const severity: Severity = type === 'H' || type === 'L' ? 'WARNING' : 'CRITICAL';
    const limit = type === 'FAULT' ? null : (tag[type.toLowerCase() as LimitKey] ?? null);
    const dec = Math.abs(tag.value) < 10 ? 2 : 1;
    const message =
      type === 'FAULT'
        ? `${tag.id} ${tag.description} FAULT - equipment tripped`
        : `${tag.id} ${tag.description} ${ALARM_TYPE_LABEL[type]} ${tag.value.toFixed(dec)} ${tag.unit}`.trim();
    const alarm: Alarm = {
      id: `${tag.id}:${type}`,
      tagId: tag.id,
      type,
      severity,
      state: 'ACTIVE_UNACK',
      message,
      value: tag.value,
      limit,
      activatedAt: now,
      ackedAt: null,
    };
    this.active.set(alarm.id, alarm);
    this.log({ category: 'ALARM', tagId: tag.id, state: 'ACTIVE_UNACK', severity, message });
  }

  private clear(id: string, note?: string) {
    const a = this.active.get(id);
    if (!a) return;
    this.active.delete(id);
    const tail = !note && a.state === 'ACTIVE_UNACK' ? ' (cleared before acknowledgement)' : '';
    const why = note ? ` [${note}]` : ' - returned to normal';
    this.log({ category: 'ALARM', tagId: a.tagId, state: 'CLEARED', severity: a.severity, message: `CLEARED ${a.tagId} ${a.type}${why}${tail}` });
  }

  private statusOf(tag: Tag): Tag['status'] {
    const has = (t: AlarmType) => this.active.has(`${tag.id}:${t}`);
    if (tag.fault) return 'FAULT';
    if (has('HH') || has('LL')) return 'CRITICAL';
    if (has('H') || has('L')) return 'WARNING';
    return 'NORMAL';
  }
}
