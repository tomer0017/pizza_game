import { useEffect, useState } from 'react';
import { useWords } from '../i18n/index.ts';
import { preloadGame } from '../lib/art.ts';
import { CODE_LENGTH, codeIn } from '../lib/code.ts';
import { go, useNav } from '../lib/nav.ts';
import { setPrefs, usePrefs } from '../lib/prefs.ts';
import { createRoom, joinRoom, playNow, useRooms } from '../lib/rooms.ts';
import { ensurePlayer, lastCard, useSession } from '../lib/session.ts';
import { toastError } from '../lib/toast.ts';
import { Button } from '../ui/kit.tsx';
import { Frame } from './Frame.tsx';
import { GameSettings } from './Settings.tsx';

const home = () => go('home');

export function PlayOptions() {
  const t = useWords();
  const solo = usePrefs((s) => s.solo);
  const busy = useRooms((s) => s.busy);
  useEffect(preloadGame, []);
  return (
    <Frame title={t.options.title} onBack={home} props={['flour', 'cloth']}>
      <GameSettings solo value={solo} onChange={(value) => setPrefs({ solo: value })}>
        <Button tone="green" className="big" icon="play" disabled={busy} onClick={() => void playNow(solo)}>
          {t.options.start}
        </Button>
      </GameSettings>
    </Frame>
  );
}

/** Asked only from guests who have no name yet; everybody else just goes on. */
function NameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const t = useWords();
  return (
    <label className="name-field">
      <span>{t.create.name}</span>
      <input value={value} maxLength={16} autoComplete="nickname" enterKeyHint="done" onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
  );
}

function useName() {
  const me = useSession((s) => s.me);
  const [name, setName] = useState(() => lastCard().name);
  return {
    field: me ? null : <NameField value={name} onChange={setName} />,
    /** Creates the guest if needed and then goes on. */
    then: async (next: () => Promise<void>) => {
      try {
        await ensurePlayer(me ? undefined : name);
      } catch (error) {
        return toastError(error);
      }
      await next();
    },
  };
}

export function CreateRoom() {
  const t = useWords();
  const settings = usePrefs((s) => s.room);
  const busy = useRooms((s) => s.busy);
  const { field, then } = useName();
  return (
    <Frame title={t.create.title} onBack={home}>
      <GameSettings value={settings} onChange={(room) => setPrefs({ room })}>
        {field}
        <Button tone="green" className="big" icon="person-plus" disabled={busy} onClick={() => void then(() => createRoom(settings))}>
          {t.create.create}
        </Button>
      </GameSettings>
    </Frame>
  );
}

/** The code is typed on our own keys, because the keyboard of a phone would cover the whole screen when it lies on its side. */
export function JoinRoom() {
  const t = useWords();
  const linked = useNav((s) => s.code);
  const me = useSession((s) => s.me);
  const ready = useSession((s) => s.phase === 'ready');
  const busy = useRooms((s) => s.busy);
  const [code, setCode] = useState(linked);
  const { field, then } = useName();
  const enter = (digits: string) => void then(() => joinRoom(digits));

  const type = (digits: string) => {
    const next = digits.slice(0, CODE_LENGTH);
    setCode(next);
    // Whoever has a name goes straight in with the last digit.
    if (next.length === CODE_LENGTH && me && next !== code) enter(next);
  };
  const pasted = (text: string) => {
    const found = codeIn(text);
    if (found) type(found);
  };
  // A link opens the room without another tap, unless this guest still needs a name.
  useEffect(() => {
    if (ready && me && linked.length === CODE_LENGTH) enter(linked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, linked]);
  useEffect(() => {
    // What goes into the name is no code.
    const elsewhere = (e: Event) => (e.target as HTMLElement).tagName === 'INPUT';
    const keys = (e: KeyboardEvent) => {
      if (elsewhere(e)) return;
      if (/^\d$/.test(e.key)) type(code + e.key);
      else if (e.key === 'Backspace') setCode(code.slice(0, -1));
      else if (e.key === 'Enter' && code.length === CODE_LENGTH) enter(code);
    };
    const paste = (e: ClipboardEvent) => void (elsewhere(e) || pasted(e.clipboardData?.getData('text') ?? ''));
    window.addEventListener('keydown', keys);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('paste', paste);
    };
  });
  const canPaste = typeof navigator.clipboard?.readText === 'function';
  return (
    <Frame title={t.join.title} onBack={home} className="join">
      <div className="join-side">
        <h2>{t.join.code}</h2>
        <div className="code" dir="ltr" role="img" aria-label={`${t.join.code}: ${code || t.join.placeholder}`}>
          {Array.from({ length: CODE_LENGTH }, (_, i) => (
            <span key={i} className={i === code.length ? 'next' : ''}>
              {code[i] ?? ''}
            </span>
          ))}
        </div>
        {field}
        <div className="join-actions">
          {canPaste && (
            <Button icon="paste" onClick={() => void navigator.clipboard.readText().then(pasted, () => {})}>
              {t.join.paste}
            </Button>
          )}
          <Button tone="green" className="big" icon="door" disabled={code.length < CODE_LENGTH || busy} glow={code.length === CODE_LENGTH && !busy} onClick={() => enter(code)}>
            {t.join.join}
          </Button>
        </div>
      </div>
      <div className="keypad" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0'].map((d, i) => (d ? <Button key={i} onClick={() => type(code + d)}>{d}</Button> : <span key={i} />))}
        <Button icon="erase" aria-label={t.game.undo} onClick={() => setCode(code.slice(0, -1))} disabled={!code} />
      </div>
    </Frame>
  );
}
