import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { useWords } from '../i18n/index.ts';
import { art } from '../lib/art.ts';
import { closeSheet, go, useNav, type Sheet } from '../lib/nav.ts';
import { useNet } from '../lib/net.ts';
import { usePrefs, useReducedMotion } from '../lib/prefs.ts';
import { acceptInvite, declineInvite, useRooms } from '../lib/rooms.ts';
import { identify, useSession } from '../lib/session.ts';
import { enterFullscreen, isPortrait, turnPossible, turnSideways, useViewport } from '../lib/viewport.ts';
import { Icon } from '../ui/Icon.tsx';
import { Button, Face, Modal } from '../ui/kit.tsx';
import { Toasts } from '../ui/Toasts.tsx';
import { Logo } from '../ui/Logo.tsx';
import { Table } from '../game/Table.tsx';
import { useTable } from '../game/store.ts';
import { Home } from '../screens/Home.tsx';
import { Lobby } from '../screens/Lobby.tsx';
import { FriendsSheet, ProfileSheet, RulesSheet, SettingsSheet } from '../screens/sheets.tsx';
import { CreateRoom, JoinRoom, PlayOptions } from '../screens/Start.tsx';

const SHEETS: Record<Sheet, () => React.ReactNode> = { friends: FriendsSheet, profile: ProfileSheet, settings: SettingsSheet, rules: RulesSheet };

export function App() {
  const locale = usePrefs((s) => s.locale);
  const fullscreen = usePrefs((s) => s.fullscreen);
  const calm = useReducedMotion();
  const viewport = useViewport();
  const { screen, sheet } = useNav();
  const room = useRooms((s) => s.room);
  const hasGame = useTable((s) => s.view !== null);
  const phase = useSession((s) => s.phase);
  const known = useSession((s) => s.me !== null);
  // The address of the table, opened by somebody who sits at none: nothing would ever arrive.
  const lost = screen === 'room' && phase === 'ready' && (!known || room === null);
  useEffect(() => {
    if (lost) go('home', { replace: true });
  }, [lost]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'he' ? 'rtl' : 'ltr';
  }, [locale]);
  useEffect(() => void document.documentElement.classList.toggle('calm', calm), [calm]);
  useEffect(() => {
    // The first tap on a phone opens the whole screen.
    const tap = () => void enterFullscreen(fullscreen);
    window.addEventListener('click', tap);
    return () => window.removeEventListener('click', tap);
  }, [fullscreen]);

  if (isPortrait(viewport)) return viewport.touch ? <Rotate /> : <Widen />;
  const Current = sheet && SHEETS[sheet];
  const atTable = screen === 'room' && room && room.status !== 'lobby' && hasGame;
  return (
    <MotionConfig reducedMotion={calm ? 'always' : 'never'}>
      {!atTable && (
        <picture className="street">
          <source srcSet={art.file('scenes/street.avif')} type="image/avif" />
          <img src={art.file('scenes/street.webp')} alt="" draggable={false} />
        </picture>
      )}
      {phase === 'offline' ? (
        <Offline />
      ) : screen === 'room' ? (
        atTable ? (
          <Table />
        ) : room?.status === 'lobby' ? (
          <Lobby room={room} />
        ) : (
          <Loading />
        )
      ) : screen === 'play' ? (
        <PlayOptions />
      ) : screen === 'create' ? (
        <CreateRoom />
      ) : screen === 'join' ? (
        <JoinRoom />
      ) : (
        <Home />
      )}
      {Current && <Current />}
      <Confirm />
      <Invites />
      <Connection />
      <Toasts />
    </MotionConfig>
  );
}

/** The game is played sideways. Where a page can turn itself one tap does it, elsewhere the way to do it is explained. */
function Rotate() {
  const t = useWords();
  const [refused, setRefused] = useState(false);
  const turn = async () => {
    // Some browsers say yes and stay as they are. After a turn this screen is gone.
    if (await turnSideways()) await new Promise((done) => setTimeout(done, 1500));
    setRefused(true);
  };
  return (
    <main className="rotate">
      <Logo className="rotate-logo" />
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <g className="rotate-phone">
          <rect x="38" y="14" width="44" height="84" rx="8" fill="#12361f" stroke="#fff1d6" strokeWidth="4" />
          <rect x="44" y="24" width="32" height="62" rx="2" fill="#2f7d4f" />
          <circle cx="60" cy="55" r="11" fill="#ffc531" />
        </g>
        <path d="M100 40a46 46 0 0 1-8 46M92 92l0-13M92 92l12-5" fill="none" stroke="#ffc531" strokeWidth="5" strokeLinecap="round" />
      </svg>
      <h1>{t.rotate.title}</h1>
      <p>{t.rotate.text}</p>
      {turnPossible() && !refused ? (
        <Button tone="green" icon="restart" onClick={() => void turn()}>
          {t.rotate.turn}
        </Button>
      ) : (
        <small>{t.rotate.locked}</small>
      )}
    </main>
  );
}

/** A narrow window on a computer. */
function Widen() {
  const t = useWords();
  return (
    <main className="rotate">
      <Logo className="rotate-logo" />
      <h1>{t.rotate.widen}</h1>
      <p>{t.rotate.text}</p>
    </main>
  );
}

function Offline() {
  const t = useWords();
  return (
    <main className="pause">
      <Icon name="offline" />
      <p>{t.errors.offline}</p>
      <Button tone="green" icon="restart" onClick={() => void identify()}>
        {t.common.retry}
      </Button>
    </main>
  );
}

function Loading() {
  const t = useWords();
  return (
    <main className="pause">
      <img className="spinner" src={art.prop('slice')} alt="" />
      <p>{t.common.loading}</p>
    </main>
  );
}

/** Shown when a connection that was there has gone. The game itself waits on the server. */
function Connection() {
  const t = useWords();
  const { online, known } = useNet();
  const me = useSession((s) => s.me);
  return (
    <AnimatePresence>
      {me && known && !online && (
        <motion.div className="connection" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.7 } }} exit={{ opacity: 0 }}>
          <Icon name="offline" /> {t.common.reconnecting}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Invites() {
  const t = useWords();
  const invite = useRooms((s) => s.invites.at(-1));
  return (
    <AnimatePresence>
      {invite && (
        <motion.div key={invite.id} className="invite paper" role="alertdialog" aria-label={t.friends.invites(invite.from.name)} initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }}>
          <Face id={invite.from.avatar} />
          <b>{t.friends.invites(invite.from.name)}</b>
          <Button
            tone="green"
            icon="check"
            glow
            onClick={() => {
              closeSheet();
              void acceptInvite(invite);
            }}
          >
            {t.friends.joinInvite}
          </Button>
          <Button onClick={() => declineInvite(invite)}>{t.friends.declineInvite}</Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A new game would end the one that is still going on. */
function Confirm() {
  const t = useWords();
  const confirm = useRooms((s) => s.confirm);
  if (!confirm) return null;
  const close = () => useRooms.setState({ confirm: null });
  return (
    <Modal title={t.home.newGame} className="ask" onClose={close}>
      <p>{t.home.leaveOld}</p>
      <footer>
        <Button onClick={close}>{t.common.cancel}</Button>
        <Button tone="green" icon="play" onClick={confirm.proceed}>
          {t.home.newGame}
        </Button>
      </footer>
    </Modal>
  );
}
