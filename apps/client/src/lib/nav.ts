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

/** Closes what lies over the table, and says whether there was anything. */
let uncover = (): boolean => false;
/** The Back button closes a window over the table before it leaves the table. */
export function backCloses(close: () => boolean): () => void {
  uncover = close;
  return () => void (uncover = () => false);
}

/** Going back takes the browser a moment. Steps taken in between are written into its history once it has arrived. */
let later: (() => void)[] | null = null;
window.addEventListener('popstate', () => {
  const steps = later ?? [];
  later = null;
  // The screen shows already where these steps lead.
  if (steps.length) for (const step of steps) step();
  else if (useNav.getState().screen === 'room' && read().screen !== 'room' && uncover()) history.pushState({}, '', PATHS.room);
  else useNav.setState(read());
});
function write(how: 'pushState' | 'replaceState', state: { sheet?: Sheet }, path?: string): void {
  const step = () => history[how](state, '', path);
  if (later) later.push(step);
  else step();
}

/** Opens a screen. The Back button of the device returns to the one before. */
export function go(screen: Screen, options: { replace?: boolean; code?: string } = {}): void {
  const { code = '', replace = false } = options;
  const path = PATHS[screen] + (code ? `/${code}` : '');
  const now = useNav.getState();
  if (now.screen === screen && now.code === code && !now.sheet) return;
  write(replace || now.sheet ? 'replaceState' : 'pushState', {}, path);
  useNav.setState({ screen, sheet: null, code });
}

export function openSheet(sheet: Sheet): void {
  write(useNav.getState().sheet ? 'replaceState' : 'pushState', { sheet });
  useNav.setState({ sheet });
}
export function closeSheet(): void {
  if (!useNav.getState().sheet) return;
  // Gone at once: a second tap on the same button must not go back once more.
  useNav.setState({ sheet: null });
  later ??= [];
  history.back();
}
