import { useEffect, useState, type FormEvent } from 'react';
import { AVATARS, type AvatarId, type Friend } from '@dough/shared';
import { useWords } from '../i18n/index.ts';
import { api } from '../lib/api.ts';
import { addFriend, edit, inviteFriend, loadFriends, useFriends } from '../lib/friends.ts';
import { closeSheet, openSheet } from '../lib/nav.ts';
import { setPrefs, usePrefs, useReducedMotion } from '../lib/prefs.ts';
import { lastCard, logout, updateMe, useSession } from '../lib/session.ts';
import { toast, toastError } from '../lib/toast.ts';
import { fullscreenPossible, leaveFullscreen } from '../lib/viewport.ts';
import { GoogleMark, Icon } from '../ui/Icon.tsx';
import { Button, Choice, Face, Modal, Switch } from '../ui/kit.tsx';

export function SettingsSheet() {
  const t = useWords();
  const prefs = usePrefs();
  const calm = useReducedMotion();
  return (
    <Modal title={t.settings.title} className="sheet settings" onClose={closeSheet}>
      <div className="columns">
        <div>
          <Switch icon="music" label={t.settings.music} value={prefs.music} onChange={(music) => setPrefs({ music })} />
          <Switch icon="sound" label={t.settings.sounds} value={prefs.sounds} onChange={(sounds) => setPrefs({ sounds })} />
          <Switch icon="motion" label={t.settings.motion} value={calm} onChange={(fewerAnimations) => setPrefs({ fewerAnimations })} />
        </div>
        <div>
          <Switch icon="question" label={t.settings.hints} value={prefs.hints !== 'off'} onChange={(on) => setPrefs({ hints: on ? [] : 'off' })} />
          {fullscreenPossible() && (
            <Switch
              icon="expand"
              label={t.settings.fullscreen}
              value={prefs.fullscreen}
              onChange={(fullscreen) => {
                setPrefs({ fullscreen });
                if (!fullscreen) void leaveFullscreen();
              }}
            />
          )}
          <div className="switch language">
            <Icon name="globe" />
            <span className="switch-label">{t.settings.language}</span>
            <Choice
              label={t.settings.language}
              value={prefs.locale}
              onChange={(locale) => {
                setPrefs({ locale });
                if (useSession.getState().me) void updateMe({ locale });
              }}
              options={[
                { value: 'he', label: 'עברית' },
                { value: 'en', label: 'English' },
              ]}
            />
          </div>
        </div>
      </div>
      <Button icon="question" onClick={() => openSheet('rules')}>
        {t.settings.rules}
      </Button>
    </Modal>
  );
}

export function RulesSheet() {
  const t = useWords();
  return (
    <Modal title={t.rules.title} className="sheet rules" onClose={closeSheet}>
      <ol>
        {t.rules.lines.map((line, i) => (
          <li key={i}>
            <b>{i + 1}</b>
            <span>{line}</span>
          </li>
        ))}
      </ol>
      <small className="note">{t.rules.note}</small>
    </Modal>
  );
}

export function ProfileSheet() {
  const t = useWords();
  const { me, signIn } = useSession();
  const locale = usePrefs((s) => s.locale);
  const card = me ?? lastCard();
  const [name, setName] = useState(card.name);
  /** What is typed; null shows the saved name. */
  const [username, setUsername] = useState<string | null>(null);
  const [mail, setMail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const save = async (change: Parameters<typeof updateMe>[0]) => {
    if (!(await updateMe(change))) return;
    toast(t.profile.saved, 'good', 1400);
    if (change.username) setUsername(null);
  };
  const saveName = () => name.trim() && name.trim() !== me?.name && void save({ name: name.trim(), ...(!me && { avatar: card.avatar }) });
  const saveUsername = () => {
    const next = username?.trim() ?? '';
    if (me && next.length >= 3 && next.toLowerCase() !== me.username) void save({ username: next });
    else setUsername(null);
  };
  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    try {
      await api.emailLink(mail.trim(), locale);
      setSent(true);
    } catch (error) {
      toastError(error);
    } finally {
      setSending(false);
    }
  };
  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();
  return (
    <Modal title={t.profile.title} className="sheet profile" onClose={closeSheet}>
      <div className="columns">
        <div>
          <label className="line">
            <span>{t.profile.name}</span>
            <input value={name} maxLength={16} autoComplete="nickname" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={blurOnEnter} />
          </label>
          {me && (
            <label className="line">
              <span>
                {t.profile.username} <small>{t.profile.usernameHint}</small>
              </span>
              <input value={username ?? me.username} maxLength={20} dir="auto" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" onChange={(e) => setUsername(e.target.value)} onBlur={saveUsername} onKeyDown={blurOnEnter} />
            </label>
          )}
          <div className="avatars" role="radiogroup" aria-label={t.profile.avatar}>
            {AVATARS.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={a === card.avatar} aria-label={`${t.profile.avatar} ${AVATARS.indexOf(a) + 1}`} onClick={() => void save(me ? { avatar: a } : { avatar: a as AvatarId, ...(name.trim() && { name: name.trim() }) })}>
                <Face id={a} />
              </button>
            ))}
          </div>
        </div>
        <div>
          {me && (
            <p className="numbers-line">
              <span>
                {t.profile.games}: <b>{me.games}</b>
              </span>
              <span>
                {t.profile.wins}: <b>{me.wins}</b>
              </span>
            </p>
          )}
          {me && !me.guest ? (
            <p className="signed">
              {t.profile.signedAs} <b dir="ltr">{me.email}</b>
            </p>
          ) : (
            <>
              <p>{t.profile.guestNote}</p>
              {(signIn.google || signIn.email) && (
                <div className="sign-in">
                  <h3>{t.profile.signIn}</h3>
                  <p>{t.profile.signInText}</p>
                  {signIn.google && (
                    <a className="btn btn-cream google" href="/api/auth/google">
                      <GoogleMark />
                      <span className="btn-text">{t.profile.google}</span>
                    </a>
                  )}
                  {signIn.email &&
                    (sent ? (
                      <p className="sent">
                        <Icon name="mail" /> {t.profile.linkSent}
                      </p>
                    ) : (
                      <form onSubmit={(e) => void sendLink(e)}>
                        <input type="email" required value={mail} placeholder={t.profile.emailPlaceholder} aria-label={t.profile.emailPlaceholder} autoComplete="email" dir="ltr" onChange={(e) => setMail(e.target.value)} />
                        <Button type="submit" icon="mail">
                          {t.profile.sendLink}
                        </Button>
                      </form>
                    ))}
                </div>
              )}
            </>
          )}
          {me &&
            (leaving ? (
              <div className="ask">
                {me.guest && <p>{t.profile.logoutGuest}</p>}
                <Button onClick={() => setLeaving(false)}>{t.common.cancel}</Button>
                <Button
                  tone="red"
                  icon="exit"
                  onClick={() => {
                    closeSheet();
                    void logout();
                  }}
                >
                  {t.profile.logout}
                </Button>
              </div>
            ) : (
              <Button icon="exit" onClick={() => setLeaving(true)}>
                {t.profile.logout}
              </Button>
            ))}
        </div>
      </div>
    </Modal>
  );
}

export function FriendsSheet() {
  const t = useWords();
  const me = useSession((s) => s.me);
  const { friends, incoming, outgoing, blocked, invited } = useFriends();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (me) void loadFriends();
  }, [me]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (query.trim().length >= 3 && (await addFriend(query.trim()))) setQuery('');
  };
  const rank = { online: 0, playing: 1, offline: 2 };
  const person = (f: Friend) => (
    <>
      <Face id={f.avatar} />
      <span className="friend-name">
        <b>{f.name}</b>
        <small dir="ltr">@{f.username}</small>
      </span>
    </>
  );
  return (
    <Modal title={t.friends.title} className="sheet friends" onClose={closeSheet}>
      <form className="friend-add" onSubmit={(e) => void submit(e)}>
        <input value={query} placeholder={t.friends.placeholder} aria-label={t.friends.add} autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="auto" enterKeyHint="send" onChange={(e) => setQuery(e.target.value)} />
        <Button type="submit" tone="green" icon="person-plus" disabled={query.trim().length < 3}>
          {t.friends.send}
        </Button>
      </form>
      {!friends.length && !incoming.length && (
        <div className="empty">
          <p>{t.friends.first}</p>
          {me && (
            <p>
              {t.friends.yours} <b dir="ltr">@{me.username}</b>
            </p>
          )}
        </div>
      )}
      <ul className="friend-list">
        {incoming.map((f) => (
          <li key={f.id} className="friend new">
            {person(f)}
            <span className="friend-state">{t.friends.wants}</span>
            <Button tone="green" icon="check" onClick={() => void edit(api.acceptFriend, f.id)}>
              {t.friends.accept}
            </Button>
            <Button icon="close" aria-label={t.friends.reject} onClick={() => void edit(api.removeFriend, f.id)} />
          </li>
        ))}
        {[...friends]
          .sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name))
          .map((f) => (
            <li key={f.id} className="friend">
              {person(f)}
              <span className="friend-state" data-status={f.status}>
                <i className="dot" /> {t.friends[f.status]}
              </span>
              {open === f.id ? (
                <>
                  <Button icon="minus" onClick={() => void edit(api.removeFriend, f.id)}>
                    {t.friends.remove}
                  </Button>
                  <Button tone="red" icon="block" onClick={() => void edit(api.block, f.id)}>
                    {t.friends.block}
                  </Button>
                  <Button icon="close" aria-label={t.common.cancel} onClick={() => setOpen(null)} />
                </>
              ) : (
                <>
                  {f.status === 'online' && (
                    <Button tone="green" icon="play" disabled={invited.includes(f.id)} onClick={() => void inviteFriend(f.id)}>
                      {invited.includes(f.id) ? t.friends.invited : t.friends.invite}
                    </Button>
                  )}
                  <Button icon="menu" aria-label={`${t.friends.remove} / ${t.friends.block}: ${f.name}`} onClick={() => setOpen(f.id)} />
                </>
              )}
            </li>
          ))}
        {outgoing.map((f) => (
          <li key={f.id} className="friend">
            {person(f)}
            <span className="friend-state">{t.friends.pending}</span>
            <Button icon="close" aria-label={t.common.cancel} onClick={() => void edit(api.removeFriend, f.id)} />
          </li>
        ))}
        {blocked.map((f) => (
          <li key={f.id} className="friend">
            {person(f)}
            <span className="friend-state">{t.friends.blocked}</span>
            <Button onClick={() => void edit(api.unblock, f.id)}>{t.friends.unblock}</Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
