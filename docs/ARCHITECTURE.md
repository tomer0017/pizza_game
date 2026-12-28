# Architecture

One process serves everything: the page, the API and the live games. It keeps running games in memory and writes every
change to PostgreSQL. The rules live in a package of pure functions that the server, the computer players, the
simulator and the tests all share.

```mermaid
flowchart LR
  subgraph Browser
    UI[React components] --> Store[Zustand stores]
    Director --> Store
    Net[Socket.IO client] --> Director
    UI -- "requests" --> Net
  end
  subgraph Server["Node process"]
    HTTP[Express: page, accounts, friends]
    Live[Socket.IO: rooms and games]
    Rooms --> Session[GameSession]
    Session --> Engine[["game-engine (pure)"]]
    Live --> Rooms
  end
  Net <-- "WebSocket" --> Live
  UI -- "HTTPS" --> HTTP
  Rooms -- "every change" --> DB[(PostgreSQL)]
  HTTP --> DB
```

## Packages

| Package | Depends on | Holds |
| --- | --- | --- |
| `game-config` | nothing | Decks, prices, turn rules, strength of the computer players. Data only |
| `game-engine` | `game-config` | State, actions, events, views, legal moves, computer players |
| `shared` | both | Messages between client and server with their validation (Zod), and how long each event takes to show |
| `apps/server` | all | Rooms, clocks, accounts, storage |
| `apps/client` | all | What people see |

## The engine

`applyAction(rules, state, player, action)` returns a new state and the events that led there, or the reason for a
refusal. It reads no clock and no global random source: the state carries its own generator, so the same seed and the
same actions always give the same game. The state never leaves the server.

- **Views.** `viewFor(rules, state, viewer)` builds what one player may know, from an explicit list of fields. Hidden
  cards of others appear as a number, deck orders not at all. `eventFor` does the same for events.
- **Legal moves.** The view contains everything this player may do now, including the reason why something is blocked.
  The client draws its buttons from that and knows no rules of its own.
- **Invariants.** `invariants.ts` counts every card, coin and ingredient. Tests and the simulator check it after every
  single action.
- **Computer players** get the same view as a person in their chair, so they cannot cheat. They value cards,
  suppliers and customers with simple estimates; the three levels differ in how often they look for the best move.
- **Rule versions.** A game stores a full copy of the rules it started with. Changing the configuration never touches
  a running game.

## A move, from finger to every screen

1. The client sends `game:action` with the id of the game and a new id for the action.
2. The server checks the shape of the message, the session, the rate and the room, then asks the engine.
3. The answer goes back to the sender. An action id that was already answered gets the same answer again without
   running a second time, so repeating a request after a lost connection is safe.
4. Every player receives a `game:update`: the events they may see, and their view with its sequence number.
5. The director in the client plays the events one by one and takes over the new view at the right moment of each
   animation. If a screen falls behind, it hurries; if it falls far behind, or the page was in the background, it
   jumps to the current state.

The time events take to show (`shared/src/pacing.ts`) is known to the server too. It uses it to pace the computer
players and to start the clock of a turn only when the table has come to rest.

## Rooms, clocks and absence

- A room has a six-digit code, a host and settings that lock when the game starts. Nobody can sit in two rooms.
- The turn clock runs on the server only. When it ends, the engine closes open trades, returns the unfinished pizza and
  settles an open choice; an action that arrives later is refused.
- Without a turn timer, the others wait 45 seconds for somebody who lost the connection; then their turns pass by
  themselves until they return. Somebody who leaves for good hands the chair to a computer player.
- When nobody is left at the table the clock stands still. A game that nobody returns to is closed after a day, one
  against the computer after a week, and an empty waiting room after ten minutes. Should more than 5,000 of them pile
  up, the oldest go first.

## Surviving a restart

Each change is written by a queue that keeps only the newest version, so the database never holds up the table and an
older state can never overwrite a newer one. On `SIGTERM` the server freezes the clocks, writes everything and closes.
On start it restores open rooms and running games; browsers reconnect by themselves and get a full synchronisation. A
crash can lose at most the last moment before it.

## Accounts

- **Guests** exist from the first game on, without registration. Their session is a random token in a cookie that
  scripts cannot read. The database stores only its hash. It lasts 90 days from the last visit and changes weekly;
  when several windows open at that moment, only one of them gets the new token.
- **Google** uses the authorisation code flow with PKCE, state and nonce. **Email** sends a link that works once.
  Both are hidden while their settings are missing.
- Signing in turns the guest into an account and keeps name, friends and results. If the account already exists, the
  browser moves over to it. The same verified address always leads to the same account.
- **Friends** are found by exact username or exact address. The answer to an address is always the same, and the request
  does not show up in the sender's list before it is accepted, so nobody can find out who has an account.

## Security

| Threat | Protection | Checked in |
| --- | --- | --- |
| Changing stock or coins from the browser | The client only sends requests; the engine decides | `game.test.ts` |
| Reading hidden cards in the network traffic | A separate view for every player | `game.test.ts`, `multiplayer.spec.ts` |
| Acting out of turn, twice, or in somebody else's game | Engine, action ids, membership check | `game.test.ts`, `security.test.ts` |
| Requests from other sites | Exact origin for every change and every socket, `SameSite` cookies, no CORS | `security.test.ts` |
| Script injection | React escapes text; names allow letters, digits and a few signs; strict content security policy without inline scripts | `security.test.ts` |
| SQL injection | Parameters everywhere | `security.test.ts` |
| Guessing room codes, mass registration, address search | Rate limits per player and per address; with IPv6 per network | `security.test.ts` |
| Finding out who has an account | The same answer for every address, and no trace of the request | `friends.test.ts` |
| Flooding | Message size limit; a socket that floods is closed; ten windows for one player; a ceiling for abandoned rooms | `security.test.ts`, `keeping.test.ts` |
| Stolen database copy | Tokens and login links are stored as hashes; no passwords exist | `auth.test.ts` |
| Secrets in the repository or the log | Environment variables only; redaction in the logger; unsafe production settings are refused at the start | `security.test.ts` |

## The client

- `game/director.ts` turns events into animation, `game/fx.ts` moves things across the table, `game/layout.ts` works
  out the place and size of every part for two to five players on any screen. The game table is laid out in units, never
  in pixels, and does not scroll.
- `pizza/` draws a pizza from separate layers of ingredients, each in a natural-looking place that depends only on the
  customer and the step, so every screen shows the same pizza.
- The look comes from pre-rendered pictures in WebP and plain CSS. There is no WebGL, so old devices are not left out.
  Safari 15.4, Chrome 105 and Firefox 121 are the oldest supported versions; `public/old.js` explains it to others.
- A picture that does not arrive is asked for again until it is there, so a weak connection or a restart of the server
  leaves no holes on the table.
- Sound is synthesised or generated by scripts in this repository; see [ASSETS.md](ASSETS.md).
- The service worker keeps files with a hash in their name. Answers of the server are never cached.
- `localStorage` holds preferences only: language, sound, last settings and which hints were seen.

## What was left out on purpose

- **Redis and several server processes.** In a measurement on a laptop, 200 running tables took 16% of one processor
  core and 233 MB, with 99% of all answers within 5 ms. Rooms would have to be spread by code before a second process
  makes sense.
- **PixiJS or another canvas engine.** The table is a few dozen moving pictures; the browser does that well, and text
  stays readable for screen readers.
- **Docker.** The server already runs Node services under systemd; a release is one JavaScript file and a folder.

## Data

| Table | Holds | Kept |
| --- | --- | --- |
| `users`, `identities` | Profile, verified addresses | Guests: 90 days after the last visit |
| `sessions`, `magic_links` | Hashes only | Until they expire |
| `friendships`, `blocks` | Pairs of players | Until removed |
| `rooms`, `games` | Settings, full state and rules of running games | Closed rooms and the state of ended games: 14 days |
| `game_players` | Who played, score, winner | Stays, for the statistics of a player |

## Tests

| Layer | Command | What it proves |
| --- | --- | --- |
| Rules | `npm run test:unit` | Every rule and card, and the layout of the table on all sizes |
| Server | `npm run test:integration` | Real sockets, a real database: games, rooms, accounts, security, restarts |
| Browsers | `npm run test:e2e` | Whole games on screens, up to five people, every device size, accessibility |
| Simulation | `npm run simulate -- --games 1000` | Thousands of games between computer players, checked after every action |
| Live, quick | `node infrastructure/verify.mjs <address>` | A running server, from the certificate to a game between two guests |
| Live, thorough | `infrastructure/check-live.sh` | Two browsers at one table, a whole game at real speed, coming back, a restart in the middle |

The browser tests put the table into a chosen moment through a control server that exists only in `tests/e2e`; the real
server has no such door.
