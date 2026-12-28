import type { GameAction } from '@dough/game-engine';
import { ApiError } from '../lib/api.ts';
import { play } from '../lib/audio.ts';
import { ask, socket } from '../lib/net.ts';
import { toastError } from '../lib/toast.ts';
import { expect, receive, reset, startRolling, stopRolling } from './director.ts';
import { useTable } from './store.ts';

socket.on('game:update', receive);
socket.on('room:state', (room) => {
  // The table is cleared when the room moves on to something else than this game.
  if (!room || room.status === 'lobby') reset();
});

const newId = (): string => {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Asks the server to do something in the game. Every request has its own id, so sending it again after a lost
 * connection cannot do it twice. Until the table shows the result, no other request is sent.
 */
export async function act(action: GameAction): Promise<boolean> {
  const { gameId, waiting } = useTable.getState();
  if (!gameId || waiting) return false;
  useTable.setState({ waiting: true });
  if (action.type === 'roll') startRolling();
  else play('tap');
  const actionId = newId();
  for (let attempt = 0; ; attempt++) {
    try {
      const { seq } = await ask('game:action', { gameId, actionId, action });
      expect(seq);
      return true;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'server-error';
      if (code === 'offline' && attempt < 2) continue;
      if (action.type === 'roll') stopRolling();
      useTable.setState({ waiting: false });
      toastError(error);
      // Whatever went wrong, the server knows how things really are.
      if (socket.connected) void ask('game:sync', {}).catch(() => {});
      return false;
    }
  }
}
