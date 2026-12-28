import type { ErrorCode, FriendsResponse, MeResponse, ProfileUpdate } from '@dough/shared';

export class ApiError extends Error {
  readonly code: ErrorCode | 'offline';
  constructor(code: ErrorCode | 'offline') {
    super(code);
    this.code = code;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  let data: T & { error?: ErrorCode };
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), 12_000);
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      signal: late.signal,
    });
    data = (await response.json().catch(() => ({}))) as typeof data;
  } catch {
    throw new ApiError('offline');
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new ApiError(data.error ?? 'server-error');
  return data;
}

export const api = {
  me: () => call<MeResponse>('GET', '/me'),
  guest: (body: { name: string; avatar: string; locale: string }) => call<MeResponse>('POST', '/guest', body),
  update: (change: ProfileUpdate) => call<MeResponse>('PATCH', '/me', change),
  logout: () => call<MeResponse>('POST', '/logout'),
  emailLink: (email: string, locale: string) => call('POST', '/auth/email', { email, locale }),
  verifyLink: (token: string) => call<MeResponse>('POST', '/auth/email/verify', { token }),
  friends: () => call<FriendsResponse>('GET', '/friends'),
  addFriend: (query: string) => call<{ result: 'requested' | 'accepted' | 'maybe' }>('POST', '/friends', { query }),
  acceptFriend: (id: string) => call<FriendsResponse>('POST', `/friends/${id}/accept`),
  removeFriend: (id: string) => call<FriendsResponse>('DELETE', `/friends/${id}`),
  block: (id: string) => call<FriendsResponse>('PUT', `/blocks/${id}`),
  unblock: (id: string) => call<FriendsResponse>('DELETE', `/blocks/${id}`),
};
