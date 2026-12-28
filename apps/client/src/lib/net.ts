import type { ClientEvents, ErrorCode, ReplyData, RequestBody, RequestName, ServerEvents } from '@dough/shared';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { ApiError } from './api.ts';
import { ensurePlayer, identify, onIdentity, useSession } from './session.ts';

/** The live connection. Everything about rooms, games and invitations comes through here. */
export const socket: Socket<ServerEvents, ClientEvents> = io({ path: '/socket', transports: ['websocket'], autoConnect: false, reconnectionDelay: 400, reconnectionDelayMax: 4000 });

export const useNet = create<{ online: boolean; /** Was connected before, so a gap is worth mentioning. */ known: boolean }>(() => ({ online: false, known: false }));

socket.on('connect', () => useNet.setState({ online: true, known: true }));
socket.on('disconnect', (reason) => {
  useNet.setState({ online: false });
  // The server ended this session, or closed the connection; find out who we are before trying again.
  if (reason === 'io server disconnect') setTimeout(() => void identify().then(() => useSession.getState().me && socket.connect()), 800);
});
socket.on('connect_error', (error) => {
  useNet.setState({ online: false });
  if (error.message === 'not-signed-in') void identify().then(() => useSession.getState().me && setTimeout(() => socket.connect(), 1500));
  else if (!socket.active) setTimeout(() => socket.connect(), 5000);
});

onIdentity((me) => {
  socket.disconnect();
  useNet.setState({ online: false, known: false });
  if (me) socket.connect();
});
// Phones freeze pages in the background; the first thing on coming back is a working connection.
const wake = () => {
  if (document.visibilityState === 'visible' && useSession.getState().me && !socket.connected) socket.connect();
};
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);

const connected = () =>
  new Promise<void>((resolve, reject) => {
    if (socket.connected) return resolve();
    const timer = setTimeout(() => {
      socket.off('connect', done);
      reject(new ApiError('offline'));
    }, 8000);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    socket.once('connect', done);
    socket.connect();
  });

/** Sends a request and waits for the answer. A refusal arrives as an ApiError with its code. */
export async function ask<N extends RequestName>(name: N, body: RequestBody<N>): Promise<ReplyData[N]> {
  await ensurePlayer();
  await connected();
  const emit = socket.timeout(8000).emitWithAck as unknown as (name: N, body: RequestBody<N>) => Promise<{ ok: true; data: ReplyData[N] } | { ok: false; error: ErrorCode }>;
  let reply;
  try {
    reply = await emit.call(socket.timeout(8000), name, body);
  } catch {
    throw new ApiError('offline');
  }
  if (!reply.ok) throw new ApiError(reply.error);
  return reply.data;
}
