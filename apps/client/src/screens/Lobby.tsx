import { useEffect, useState } from 'react';
import { BOT_NAMES, type AvatarId, type RoomSettings, type RoomView } from '@dough/shared';
import { useWords } from '../i18n/index.ts';
import { preloadGame } from '../lib/art.ts';
import { openSheet } from '../lib/nav.ts';
import { ask } from '../lib/net.ts';
import { usePrefs } from '../lib/prefs.ts';
import { change, leaveRoom, roomLink } from '../lib/rooms.ts';
import { useSession } from '../lib/session.ts';
import { toast } from '../lib/toast.ts';
import { Icon } from '../ui/Icon.tsx';
import { Button, Face, Modal } from '../ui/kit.tsx';
import { Frame } from './Frame.tsx';
import { GameSettings } from './Settings.tsx';

async function copy(text: string, said: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(said, 'good');
  } catch {
    // Without permission for the clipboard the code can still be read out.
    toast(text);
  }
}

/** Where a room gathers before the game: the code, the ways to share it and everybody who has come. */
export function Lobby({ room }: { room: RoomView }) {
  const t = useWords();
  const me = useSession((s) => s.me);
  const locale = usePrefs((s) => s.locale);
  const [editing, setEditing] = useState(false);
  const host = me?.id === room.hostId;
  const { settings, seats } = room;
  const empty = Math.max(0, settings.seats - seats.length);
  const link = roomLink(room.code);
  const enough = seats.length >= 2 || settings.fillWithBots;
  useEffect(preloadGame, []);
  const name = (s: RoomView['seats'][number]) => {
    const known = BOT_NAMES[s.avatar as AvatarId];
    return s.bot && known && Object.values(known).includes(s.name) ? known[locale] : s.name;
  };
  const facts = [
    settings.edition === 'classic' ? t.options.classic : t.options.expanded,
    settings.turnSeconds ? `${t.options.quick} · ${t.options.seconds(settings.turnSeconds)}` : null,
    `${t.options.trading}: ${settings.trading ? t.common.on : t.common.off}`,
    settings.showScores ? t.options.scores : null,
  ].filter((x) => x !== null);
  return (
    <Frame title={t.lobby.title} onBack={() => void leaveRoom()} className="lobby">
      <div className="lobby-top">
        <button type="button" className="lobby-code" aria-label={`${t.lobby.code}: ${room.code.split('').join(' ')}`} onClick={() => void copy(room.code, t.common.copied)}>
          <small>{t.lobby.code}</small>
          <b dir="ltr">{room.code}</b>
        </button>
        <Button icon="copy" onClick={() => void copy(link, t.common.copied)}>
          {t.lobby.copy}
        </Button>
        <a className="btn btn-cream" href={`https://wa.me/?text=${encodeURIComponent(t.lobby.message(link))}`} target="_blank" rel="noreferrer">
          <Icon name="chat" />
          <span className="btn-text">{t.lobby.whatsapp}</span>
        </a>
        <Button icon="person-plus" onClick={() => openSheet('friends')}>
          {t.lobby.invite}
        </Button>
      </div>
      <ul className="lobby-seats">
        {seats.map((s) => (
          <li key={s.id} className={`lobby-seat ${s.connected || s.bot ? '' : 'gone'}`}>
            <Face id={s.avatar} />
            <span className="lobby-name">
              {s.id === room.hostId && <Icon name="crown" />}
              {name(s)}
            </span>
            <small>
              {s.bot ? (
                <>
                  <Icon name="bot" /> {t.levels[s.bot]}
                </>
              ) : (
                <>
                  <i className="dot" /> {s.connected ? t.lobby.online : t.lobby.offline}
                </>
              )}
            </small>
            {host && s.id !== me?.id && <Button tone="red" icon="close" className="lobby-remove" aria-label={`${t.lobby.remove}: ${name(s)}`} onClick={() => void change(ask('room:remove', { id: s.id }))} />}
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <li key={i} className="lobby-seat vacant">
            <Icon name="person" />
            <span>{t.lobby.vacant}</span>
            {host && (
              <Button icon="bot" onClick={() => void change(ask('room:add-bot', {}))}>
                {t.lobby.addBot}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="lobby-foot">
        <button type="button" className="lobby-facts" onClick={() => setEditing(true)}>
          <Icon name="gear" />
          <span>{facts.join(' · ')}</span>
        </button>
        {host ? (
          <Button tone="green" className="big" icon="play" disabled={!enough} glow={enough && !empty} onClick={() => void change(ask('room:start', {}))}>
            {t.lobby.start}
          </Button>
        ) : (
          <p className="lobby-wait">{t.lobby.waiting}</p>
        )}
        <small className="lobby-note">{!enough ? t.lobby.alone : empty && settings.fillWithBots ? t.lobby.fills : ''}</small>
      </div>
      {editing && (
        <Modal title={t.lobby.settings} onClose={() => setEditing(false)}>
          <GameSettings value={settings} disabled={!host} onChange={(next: RoomSettings) => void change(ask('room:update', { settings: next }))} />
        </Modal>
      )}
    </Frame>
  );
}
