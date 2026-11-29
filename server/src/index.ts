import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';
import type { ClientToServerEvents, LogCategory, LogEntry, ServerToClientEvents } from '../../shared/types';
import { HISTORIAN_INTERVAL_MS, SIM_TICK_MS, TAG_ORDER, TREND_TAGS } from '../../shared/types';
import { Historian } from './database';
import { PlantEngine } from './simulation/engine';

const PORT = Number(process.env.PORT ?? 4000);
const DB_PATH = process.env.DB_PATH ?? path.resolve(process.cwd(), 'data/historian.db');

const app = express();
const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, { cors: { origin: true } });

const historian = new Historian(DB_PATH);

// Every alarm transition, operator action and PLC message goes to SQLite and out to all HMIs.
const logEvent = (e: Omit<LogEntry, 'id' | 'ts'>) => {
  io.emit('log', historian.insertEvent({ ts: Date.now(), ...e }));
};
const engine = new PlantEngine(logEvent);
logEvent({ category: 'SYSTEM', tagId: null, state: null, severity: 'INFO', message: 'MechControl WTP simulation started' });

// ----------------------------------------------------------------------------- REST
const units = Object.fromEntries(TAG_ORDER.map((id) => [id, engine.tags[id]?.unit ?? '']));

app.get('/api/health', (_req, res) => res.json({ ok: true, simTime: engine.sim.simTime }));

app.get('/api/history', (req, res) => {
  const tags = String(req.query.tags ?? TREND_TAGS.join(','))
    .split(',')
    .filter((t) => (TAG_ORDER as readonly string[]).includes(t));
  const minutes = Math.min(Math.max(Number(req.query.minutes ?? 15) || 15, 1), 24 * 60);
  res.json(historian.getHistory(tags, Date.now() - minutes * 60_000));
});

app.get('/api/events', (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit ?? 300) || 300, 1), 5000);
  const cat = String(req.query.category ?? '').toUpperCase();
  const category = ['ALARM', 'OPERATOR', 'SYSTEM'].includes(cat) ? (cat as LogCategory) : undefined;
  res.json(historian.getEvents(limit, category));
});

app.get('/api/export/csv', (req, res) => {
  const hours = Math.min(Math.max(Number(req.query.hours ?? 8) || 8, 0.1), 24);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="mechcontrol-wtp-shift-report-${stamp}.csv"`);
  res.write('\uFEFF'); // BOM so Excel reads UTF-8 (m³/h)
  historian.streamCsv(res, Date.now() - hours * 3_600_000, units);
  res.end();
});

// Production: serve the built HMI from the same port (npm run build && npm start).
const clientDist = path.resolve(process.cwd(), '../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// ----------------------------------------------------------------------------- Socket.io
io.on('connection', (socket) => {
  socket.emit('logHistory', historian.getEvents(300));
  socket.emit('snapshot', engine.snapshot());

  socket.on('command', (cmd, cb) => {
    try {
      cb?.(engine.handleCommand(cmd));
    } catch (err) {
      cb?.({ ok: false, message: err instanceof Error ? err.message : 'Command failed' });
    }
  });
  socket.on('ackAlarm', (id) => {
    engine.alarms.acknowledge(String(id));
  });
  socket.on('ackAll', () => {
    engine.alarms.acknowledgeAll();
  });
  socket.on('setSpeed', (s) => engine.setSpeed(s));
  socket.on('inject', (s, cb) => cb?.(engine.inject(s)));
});

// ----------------------------------------------------------------------------- main loop
let lastSample = 0;
setInterval(() => {
  const now = Date.now();
  engine.tick(now);
  io.emit('snapshot', engine.snapshot(now));
  if (now - lastSample >= HISTORIAN_INTERVAL_MS) {
    lastSample = now;
    historian.insertSnapshot(now, engine.tags);
  }
}, SIM_TICK_MS);

setInterval(() => historian.prune(), 10 * 60_000);
historian.prune();

server.listen(PORT, () => console.log(`MechControl WTP server listening on http://localhost:${PORT}  (historian: ${DB_PATH})`));

const shutdown = () => {
  server.close();
  historian.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
