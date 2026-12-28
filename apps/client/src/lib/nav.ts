import { create } from 'zustand';

/** The few places of the app. `room` shows the waiting room, the table or the result, whatever the room is up to. */
export type Screen = 'home' | 'play' | 'create' | 'join' | 'room';
export type Sheet = 'friends' | 'profile' | 'settings' | 'rules';

interface Nav {
  screen: Screen;
  sheet: Sheet | null;
  /** A room code from a link. */
  code: string;
}

const PATHS: Record<Screen, string> = { home: '/', play: '/play', create: '/create', join: '/join', room: '/table' };

function read(): Nav {
  const [, first = '', second = ''] = location.pathname.split('/');
  const screen = (Object.keys(PATHS) as Screen[]).find((s) => PATHS[s] === `/${first}`) ?? 'home';
  const sheet = (history.state as { sheet?: Sheet } | null)?.sheet ?? null;
  return { screen, sheet, code: screen === 'join' ? second.replace(/\D/g, '').slice(0, 6) : '' };
}

export const useNav = create<Nav>(() => read());
window.addEventListener('popstate', () => useNav.setState(read()));

/** Opens a screen. The Back button of the device returns to the one before. */
export function go(screen: Screen, options: { replace?: boolean; code?: string } = {}): void {
  const { code = '', replace = false } = options;
  const path = PATHS[screen] + (code ? `/${code}` : '');
  const now = useNav.getState();
  if (now.screen === screen && now.code === code && !now.sheet) return;
  history[replace || now.sheet ? 'replaceState' : 'pushState']({}, '', path);
  useNav.setState({ screen, sheet: null, code });
}

export function openSheet(sheet: Sheet): void {
  if (useNav.getState().sheet) history.replaceState({ sheet }, '');
  else history.pushState({ sheet }, '');
  useNav.setState({ sheet });
}
export function closeSheet(): void {
  if (useNav.getState().sheet) history.back();
}
