# MechControl WTP

Browser-based **SCADA simulation of a Water Treatment Plant**: a Node.js server acts as the **Virtual PLC, physics engine and data historian**; a React **ISA-101 HMI** talks to it over WebSockets at 4 Hz.

```
Source -> [Stage 1 Intake] -> [Stage 2 Coagulation] -> [Stage 3 Sand filter] -> [Stage 4 Clear tank] -> City
           PUMP-101/102        MIXER-201 + dosing       backwash sequence       dry-run + HH interlocks
```

## Quick start

Requirements: **Node.js 18.18+** (20 or 22 recommended) and npm 9+.

```bash
npm install          # installs server + client workspaces
npm run dev          # server :4000 + client :5173 (open http://localhost:5173)
```

Production-style run (server also serves the built HMI):

```bash
npm run build
npm start            # http://localhost:4000
```

Other scripts: `npm run typecheck` (both workspaces). Environment variables: `PORT` (default 4000), `DB_PATH` (default `server/data/historian.db`), `VITE_BACKEND` (dev proxy target).

> `better-sqlite3` ships prebuilt binaries for current Node LTS versions. If `npm install` tries to compile it and fails, install your platform's C++ build tools (Windows: "Desktop development with C++", macOS: `xcode-select --install`, Linux: `build-essential python3`) or switch to an LTS Node version.

## Repository layout

```
shared/types.ts                 Tag, Alarm, ControlCommand, PlantSnapshot, Socket.io event contracts (used by both sides)
server/src/index.ts             Express + Socket.io, REST API, 250 ms main loop
server/src/database.ts          SQLite historian (tag history, event log, CSV export, pruning)
server/src/alarmManager.ts      ISA-18.2 alarm state machine
server/src/simulation/
    tagStore.ts                 Tag database + alarm setpoints + internal sim state
    physics.ts                  Deterministic hydraulics, chemistry, filter fouling
    plcLogic.ts                 AUTO/MANUAL logic, PID dosing, interlocks, backwash sequencer
    engine.ts                   Tick loop, command validation, fault injection scenarios
client/src/store/useScadaStore.ts   Zustand store synced with Socket.io
client/src/components/              layout/ (top bar, bottom panel, drawer, event table), pid/ (SVG), modals/, charts/
```

## What is simulated

| Stage | Tags | Behaviour |
|---|---|---|
| 1 Intake | PUMP-101/102, VALVE-101, LIT-101, FIT-101 | Call for water when LIT-401 < 75 % (or raw tank < 20 %), release at LIT-401 >= 85 % and raw tank >= 45 %. PUMP-101 fault triggers automatic changeover to PUMP-102. |
| 2 Coagulation | DOSING-PUMP-201, MIXER-201, AIT-201, AIT-203, AIT-202, LIT-201 | Mixer runs while water flows (FIT-101 or FIT-301 > 5 m3/h). Dosing = feed-forward on raw turbidity (AIT-201) + PI trim on post-coagulation turbidity (AIT-203) toward the setpoint (4.5 NTU). Overdosing lowers pH. |
| 3 Filtration | VALVE-IN-301, VALVE-BW-301, PDIT-301, FIT-301 | PDIT-301 rises with throughput x turbidity. > 1.5 bar = HIGH alarm and reduced flow. Backwash: close inlet, open BW valve for 15 sim-seconds, reset to 0.15 bar, resume. Manual (faceplate) or automatic at 2.2 bar when VALVE-BW-301 is AUTO. |
| 4 Distribution | DIST-PUMP-401, LIT-401, PIT-401 | Variable municipal demand drains the tank. **HH interlock**: LIT-401 >= 92 % forces PUMP-101/102 and VALVE-101 closed in any mode (released at 88 %). **Dry-run interlock**: LIT-401 <= 15 % forces DIST-PUMP-401 off (released at 20 %). |

Mass balance: source -> raw tank -> filter -> clear tank -> network, minus backwash waste (drawn from the clear tank). Tank volumes are deliberately small (60 m3 / 40 m3) so cycles are visible within minutes. The simulation is deterministic: "noise" is a function of simulated time, so the same inputs always give the same plant.

**Simulation speed**: every 250 ms tick runs 1, 2 or 5 physics sub-steps of 0.25 s, so faster speeds stay numerically stable.

### ISA-18.2 alarms
`ACTIVE_UNACK` (flashing + beep) -> `ACTIVE_ACK` (steady) -> `CLEARED` (logged, removed). One alarm per direction per tag (HH supersedes H, LL supersedes L), 1 % deadband on clearing, equipment faults are digital alarms. Alarm limits can be edited from each sensor faceplate.

### ISA-101 HMI
Neutral dark grays for everything normal; colour only for running equipment (green), flow (cyan), and abnormal states (amber = warning, red = critical/fault). Single fixed viewport: 8 % top bar / 62 % P&ID / 30 % bottom panel. Equipment shows `M` when in MANUAL and `I` when an interlock is forcing it.

## Fault injection (Scenarios drawer)

| Button | Effect |
|---|---|
| Trigger turbidity spike | Raw AIT-201 -> 85 NTU, decays back with a 5 min time constant |
| Trip primary intake pump | PUMP-101 FAULT, PLC changes over to PUMP-102 |
| Simulate filter clogging | PDIT-301 -> 1.8 bar (needs a backwash) |
| Surge city demand | Outflow x2 until reset (LIT-401 falls until dry-run protection trips: roughly 45 min at 1x, about 9 min at 5x) |
| Test high-high interlock *(extra)* | Puts PUMP-101, VALVE-101 and VALVE-IN-301 in MANUAL/ON so LIT-401 can reach 92 % |
| Reset plant to normal | Fresh tag database: faults cleared, AUTO modes, initial levels |

## API

* `GET /api/export/csv?hours=8` - shift report (sensor readings every 2 s + alarm/event log), `hours` 0.1 to 24
* `GET /api/history?tags=LIT-401,PDIT-301&minutes=15`, `GET /api/events?limit=300&category=ALARM`, `GET /api/health`
* Socket.io (typed in `shared/types.ts`): server emits `snapshot` (4 Hz, full state), `log`, `logHistory`; client emits `command`, `ackAlarm`, `ackAll`, `setSpeed`, `inject`.

## Notes on retention
Tag history is sampled every 2 s and pruned after 24 h. The event log (alarms, operator actions, PLC messages) is kept for 7 days.
