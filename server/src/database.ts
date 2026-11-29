import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { LogCategory, LogEntry, Tag } from '../../shared/types';
import { HISTORIAN_RETENTION_MS, TAG_ORDER } from '../../shared/types';

const EVENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** Data historian: sampled tag snapshots (24 h rolling) + alarm / operator event log (7 days). */
export class Historian {
  private db: Database.Database;
  private insertSample: Database.Statement;
  private insertEventStmt: Database.Statement;
  private writeSnapshot: (ts: number, tags: Record<string, Tag>) => void;

  constructor(file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS tag_history (
        ts      INTEGER NOT NULL,
        tag_id  TEXT    NOT NULL,
        value   REAL    NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_hist_ts  ON tag_history (ts);
      CREATE INDEX IF NOT EXISTS idx_hist_tag ON tag_history (tag_id, ts);

      CREATE TABLE IF NOT EXISTS events (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        ts        INTEGER NOT NULL,
        category  TEXT    NOT NULL,
        tag_id    TEXT,
        state     TEXT,
        severity  TEXT    NOT NULL,
        message   TEXT    NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts);
    `);
    this.insertSample = this.db.prepare('INSERT INTO tag_history (ts, tag_id, value) VALUES (?, ?, ?)');
    this.insertEventStmt = this.db.prepare(
      'INSERT INTO events (ts, category, tag_id, state, severity, message) VALUES (@ts, @category, @tagId, @state, @severity, @message)',
    );
    this.writeSnapshot = this.db.transaction((ts: number, tags: Record<string, Tag>) => {
      for (const id of TAG_ORDER) {
        const t = tags[id];
        if (t) this.insertSample.run(ts, id, Math.round(t.value * 1000) / 1000);
      }
    });
  }

  insertSnapshot(ts: number, tags: Record<string, Tag>): void {
    this.writeSnapshot(ts, tags);
  }

  insertEvent(e: Omit<LogEntry, 'id'>): LogEntry {
    const r = this.insertEventStmt.run(e);
    return { ...e, id: Number(r.lastInsertRowid) };
  }

  getEvents(limit = 300, category?: LogCategory): LogEntry[] {
    const rows = category
      ? this.db.prepare('SELECT * FROM events WHERE category = ? ORDER BY id DESC LIMIT ?').all(category, limit)
      : this.db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(limit);
    return (rows as any[]).reverse().map(rowToEvent);
  }

  /** Time series per tag as [ts, value][] (oldest first). */
  getHistory(tagIds: string[], sinceMs: number): Record<string, [number, number][]> {
    const stmt = this.db.prepare('SELECT ts, value FROM tag_history WHERE tag_id = ? AND ts >= ? ORDER BY ts');
    const out: Record<string, [number, number][]> = {};
    for (const id of tagIds) out[id] = (stmt.all(id, sinceMs) as { ts: number; value: number }[]).map((r) => [r.ts, r.value]);
    return out;
  }

  prune(now = Date.now()): void {
    this.db.prepare('DELETE FROM tag_history WHERE ts < ?').run(now - HISTORIAN_RETENTION_MS);
    this.db.prepare('DELETE FROM events WHERE ts < ?').run(now - EVENT_RETENTION_MS);
  }

  /**
   * Shift report as a single CSV with two sections:
   *   1) SENSOR READINGS: one row per 2 s snapshot, one column per tag
   *   2) ALARM AND EVENT LOG
   */
  streamCsv(out: { write(chunk: string): unknown }, sinceMs: number, units: Record<string, string>): void {
    const esc = (s: string | number | null) => {
      const v = s === null ? '' : String(s);
      return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    };
    const line = (cells: (string | number | null)[]) => cells.map(esc).join(',') + '\r\n';

    out.write('# MechControl WTP - shift report\r\n');
    out.write(line(['# Generated', new Date().toISOString()]));
    out.write(line(['# Period start', new Date(sinceMs).toISOString()]));
    out.write('\r\n# SENSOR READINGS\r\n');
    out.write(line(['timestamp', ...TAG_ORDER.map((id) => (units[id] ? `${id} [${units[id]}]` : id))]));

    let curTs = -1;
    let row: Record<string, number> = {};
    const flush = () => {
      if (curTs < 0) return;
      out.write(line([new Date(curTs).toISOString(), ...TAG_ORDER.map((id) => (id in row ? row[id] : null))]));
    };
    const samples = this.db.prepare('SELECT ts, tag_id, value FROM tag_history WHERE ts >= ? ORDER BY ts');
    for (const r of samples.iterate(sinceMs) as IterableIterator<{ ts: number; tag_id: string; value: number }>) {
      if (r.ts !== curTs) {
        flush();
        curTs = r.ts;
        row = {};
      }
      row[r.tag_id] = r.value;
    }
    flush();

    out.write('\r\n# ALARM AND EVENT LOG\r\n');
    out.write(line(['timestamp', 'category', 'tag', 'alarm_state', 'severity', 'message']));
    const events = this.db.prepare('SELECT * FROM events WHERE ts >= ? ORDER BY ts, id');
    for (const r of events.iterate(sinceMs) as IterableIterator<any>) {
      out.write(line([new Date(r.ts).toISOString(), r.category, r.tag_id, r.state, r.severity, r.message]));
    }
  }

  close(): void {
    this.db.close();
  }
}

function rowToEvent(r: any): LogEntry {
  return { id: r.id, ts: r.ts, category: r.category, tagId: r.tag_id, state: r.state, severity: r.severity, message: r.message };
}
