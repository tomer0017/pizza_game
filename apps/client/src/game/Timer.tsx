import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useWords } from '../i18n/index.ts';
import { play } from '../lib/audio.ts';
import { useRooms } from '../lib/rooms.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTable } from './store.ts';

/** Whole seconds left on the server's clock. Drawn again only when the number changes. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const skew = useTable((s) => s.skew);
  const running = endsAt !== null;
  const watch = useCallback(
    (look: () => void) => {
      if (!running) return () => {};
      const id = setInterval(look, 200);
      return () => clearInterval(id);
    },
    [running],
  );
  return useSyncExternalStore(watch, () => (endsAt === null ? null : Math.max(0, Math.ceil((endsAt - Date.now() - skew) / 1000))));
}

/** The time of the turn, next to whoever has it. The last ten seconds stand out by colour, size and sound. */
export function Timer({ ring = false }: { ring?: boolean }) {
  const t = useWords();
  const ends = useTable((s) => s.turnEndsAt);
  const mine = useTable((s) => s.view?.turn.player === s.view?.you);
  const total = useRooms((s) => s.room?.settings.turnSeconds ?? 60) || 60;
  const seconds = useSecondsLeft(ends);
  const late = seconds !== null && seconds <= 10;
  useEffect(() => {
    if (!ring && late && mine && seconds! > 0) play('tick');
  }, [seconds, late, mine, ring]);
  if (seconds === null) return null;
  if (ring) {
    const part = Math.min(1, seconds / total);
    return (
      <svg className={`ring ${late ? 'late' : ''}`} viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="46" pathLength="100" strokeDasharray={`${part * 100} 100`} />
      </svg>
    );
  }
  return (
    <span className={`clock ${late ? 'late' : ''}`} role="timer" aria-label={t.game.timeLeft}>
      <Icon name="timer" />
      <b>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </b>
    </span>
  );
}
