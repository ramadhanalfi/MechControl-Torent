import { useEffect, useRef } from 'react';
import type { Alarm } from '@shared/types';

/** Short audible cue for every NEW unacknowledged alarm (browsers need one click before audio can start). */
export function useAlarmSound(enabled: boolean, alarms: Alarm[]) {
  const ctx = useRef<AudioContext | null>(null);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    const unlock = () => {
      ctx.current ??= new AudioContext();
      void ctx.current.resume();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    const unack = alarms.filter((a) => a.state === 'ACTIVE_UNACK');
    const fresh = unack.filter((a) => !seen.current.has(`${a.id}@${a.activatedAt}`));
    unack.forEach((a) => seen.current.add(`${a.id}@${a.activatedAt}`));
    const ac = ctx.current;
    if (!enabled || !fresh.length || !ac || ac.state !== 'running') return;
    const critical = fresh.some((a) => a.severity === 'CRITICAL');
    const beeps = critical ? 2 : 1;
    for (let i = 0; i < beeps; i++) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'square';
      osc.frequency.value = critical ? 880 : 660;
      gain.gain.value = 0.04;
      osc.connect(gain).connect(ac.destination);
      const t0 = ac.currentTime + i * 0.22;
      osc.start(t0);
      osc.stop(t0 + 0.14);
    }
  }, [alarms, enabled]);
}
