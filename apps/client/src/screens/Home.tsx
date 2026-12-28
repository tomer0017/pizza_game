import { useEffect } from 'react';
import { useWords } from '../i18n/index.ts';
import { art, preloadGame } from '../lib/art.ts';
import { useFriends } from '../lib/friends.ts';
import { go, openSheet } from '../lib/nav.ts';
import { usePrefs } from '../lib/prefs.ts';
import { playNow, useRooms } from '../lib/rooms.ts';
import { lastCard, useSession } from '../lib/session.ts';
import { Icon } from '../ui/Icon.tsx';
import { Button, Face } from '../ui/kit.tsx';

const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !(navigator as { standalone?: boolean }).standalone;

export function Home() {
  const t = useWords();
  const solo = usePrefs((s) => s.solo);
  const me = useSession((s) => s.me);
  const room = useRooms((s) => s.room);
  const busy = useRooms((s) => s.busy);
  const requests = useFriends((s) => s.incoming.length);
  const card = me ?? lastCard();
  useEffect(() => {
    const id = setTimeout(preloadGame, 900);
    return () => clearTimeout(id);
  }, []);
  const active = room && room.status !== 'finished' ? room : null;
  return (
    <main className="home">
      <button type="button" className="me-chip" onClick={() => openSheet('profile')} aria-label={t.home.profile}>
        <Face id={card.avatar} />
        <span>{card.name || t.home.profile}</span>
      </button>
      <nav className="home-nav">
        <Button tone="green" icon="people" aria-label={requests ? `${t.home.friends} (${requests})` : t.home.friends} onClick={() => openSheet('friends')}>
          {requests ? <b className="badge">{requests}</b> : null}
        </Button>
        <Button tone="green" icon="gear" aria-label={t.home.settings} onClick={() => openSheet('settings')} />
      </nav>
      <div className="home-main">
        <h1>
          <img src={art.logo} alt="Dough District" draggable={false} />
        </h1>
        {active ? (
          <Button tone="green" className="big" icon="play" glow onClick={() => go('room')}>
            {active.status === 'playing' ? t.home.resume : t.home.resumeRoom}
          </Button>
        ) : (
          <Button tone="green" className="big" icon="play" disabled={busy} onClick={() => void playNow(solo)}>
            {t.home.play}
          </Button>
        )}
        <button type="button" className="home-options" onClick={() => go('play')}>
          {active ? t.home.newGame : t.home.summary(solo.seats - 1, t.levels[solo.botLevel], solo.edition === 'classic' ? t.options.classic : t.options.expanded)}
          <Icon name="edit" />
          <span className="sr-only">{t.home.options}</span>
        </button>
        <div className="home-pair">
          <Button icon="person-plus" onClick={() => go('create')}>
            {t.home.create}
          </Button>
          <Button icon="link" onClick={() => go('join')}>
            {t.home.join}
          </Button>
        </div>
      </div>
      {ios && <p className="home-tip">{t.home.install}</p>}
    </main>
  );
}
