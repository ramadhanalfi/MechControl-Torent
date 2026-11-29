import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import type {
  ClientToServerEvents, CommandResult, ControlCommand, LogEntry, PlantSnapshot, ScenarioId,
  ServerToClientEvents, SimSpeed,
} from '@shared/types';
import { TREND_TAGS } from '@shared/types';

export type BottomTab = 'trend' | 'events';
export type TrendBuffer = Record<string, [number, number][]>;

const TREND_MAX_POINTS = 900; // 15 min at 1 Hz
const LOG_MAX = 1000;

let socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
let lastTrendTs = 0;

interface ScadaState {
  connected: boolean;
  snapshot: PlantSnapshot | null;
  /** Mutated in place at 1 Hz (read by the chart); `trendVersion` changes when it does. */
  trend: TrendBuffer;
  trendVersion: number;
  logs: LogEntry[];
  selectedTag: string | null;
  drawerOpen: boolean;
  bottomTab: BottomTab;
  toast: { id: number; text: string; ok: boolean } | null;

  connect: () => void;
  sendCommand: (cmd: ControlCommand) => Promise<CommandResult>;
  ackAlarm: (id: string) => void;
  ackAll: () => void;
  setSpeed: (s: SimSpeed) => void;
  inject: (s: ScenarioId) => void;
  selectTag: (id: string | null) => void;
  setDrawerOpen: (open: boolean) => void;
  setBottomTab: (t: BottomTab) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useScadaStore = create<ScadaState>((set, get) => {
  const notify = (text: string, ok: boolean) => {
    clearTimeout(toastTimer);
    set({ toast: { id: Date.now(), text, ok } });
    toastTimer = setTimeout(() => set({ toast: null }), 4000);
  };

  const loadHistory = async () => {
    try {
      const res = await fetch(`/api/history?minutes=15&tags=${TREND_TAGS.join(',')}`);
      const hist = (await res.json()) as TrendBuffer;
      const trend = get().trend;
      for (const tag of TREND_TAGS) {
        const past = hist[tag] ?? [];
        const firstLive = trend[tag]?.[0]?.[0] ?? Infinity;
        trend[tag] = [...past.filter(([ts]) => ts < firstLive), ...(trend[tag] ?? [])].slice(-TREND_MAX_POINTS);
      }
      set((s) => ({ trendVersion: s.trendVersion + 1 }));
    } catch {
      /* historian unavailable: the chart simply starts empty */
    }
  };

  return {
    connected: false,
    snapshot: null,
    trend: Object.fromEntries(TREND_TAGS.map((t) => [t, []])) as TrendBuffer,
    trendVersion: 0,
    logs: [],
    selectedTag: null,
    drawerOpen: false,
    bottomTab: 'trend',
    toast: null,

    connect: () => {
      if (socket) return;
      socket = io();
      socket.on('connect', () => {
        set({ connected: true });
        void loadHistory();
      });
      socket.on('disconnect', () => set({ connected: false }));
      socket.on('snapshot', (snap) => {
        if (snap.ts - lastTrendTs >= 1000) {
          lastTrendTs = snap.ts;
          const trend = get().trend;
          for (const tag of TREND_TAGS) {
            const arr = (trend[tag] ??= []);
            arr.push([snap.ts, snap.tags[tag]?.value ?? 0]);
            if (arr.length > TREND_MAX_POINTS) arr.shift();
          }
          set((s) => ({ snapshot: snap, trendVersion: s.trendVersion + 1 }));
        } else {
          set({ snapshot: snap });
        }
      });
      socket.on('logHistory', (rows) => set({ logs: rows.slice(-LOG_MAX) }));
      socket.on('log', (row) => set((s) => ({ logs: [...s.logs, row].slice(-LOG_MAX) })));
    },

    sendCommand: (cmd) =>
      new Promise<CommandResult>((resolve) => {
        if (!socket?.connected) {
          const r = { ok: false, message: 'Not connected to the plant server' };
          notify(r.message, false);
          return resolve(r);
        }
        socket.emit('command', cmd, (r) => {
          if (!r.ok) notify(r.message ?? 'Command rejected', false);
          resolve(r);
        });
      }),

    ackAlarm: (id) => socket?.emit('ackAlarm', id),
    ackAll: () => socket?.emit('ackAll'),
    setSpeed: (s) => socket?.emit('setSpeed', s),
    inject: (s) => socket?.emit('inject', s, (r) => notify(r.message ?? 'Scenario applied', r.ok)),
    selectTag: (id) => set({ selectedTag: id }),
    setDrawerOpen: (open) => set({ drawerOpen: open }),
    setBottomTab: (t) => set({ bottomTab: t }),
  };
});

// ------------------------------------------------------------------ selector helpers
/** Highest-priority alarm state of one tag (primitive string => cheap re-render check). */
export const selectTagAlarmState = (tagId: string) => (s: ScadaState) =>
  s.snapshot?.alarms.find((a) => a.tagId === tagId)?.state ?? null;
