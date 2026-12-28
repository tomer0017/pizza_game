# Dough District

A real-time strategy game for 2–5 pizzeria owners around one table. Roll the dice, collect ingredients, build the
pizza a customer asked for, and be the first to make ten customers happy. Play with friends in a browser or against
computer players. Hebrew and English, made for phones held sideways, tablets and desktops.

Dough District is a working title.

![The table with five players](docs/images/table.jpg)

## Run it

Node 24 is required (`nvm use`). No database has to be installed: development and tests bring their own PostgreSQL 16.

```bash
npm install
npm run dev        # client on http://localhost:5173, server on :3300, a throw-away database in .pgdata
npm test           # rules, server and multiplayer tests
npm run test:e2e   # complete games in real browsers
npm run simulate   # thousands of games between computer players, checked after every action
```

## Where things are

| Folder                 | What it holds                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `packages/game-config` | Decks, prices and turn rules. Every balance decision lives here                                  |
| `packages/game-engine` | The rules as pure functions, plus the computer players. No network, no clock, no UI              |
| `packages/shared`      | The messages between client and server, with their validation                                    |
| `apps/server`          | Rooms, live games, accounts and friends: Express, Socket.IO and PostgreSQL                       |
| `apps/client`          | The game itself: React and Vite                                                                  |
| `assets`               | Scripts that make all the artwork (Blender) and all the sound. Nothing is taken from anyone else |
| `tests`                | Server integration tests, browser tests and the simulator                                        |
| `infrastructure`       | Provisioning, deployment, rollback and backups                                                   |
| `docs`                 | Architecture, open questions about the rules, operations and the final report                    |

## More to read

- [Architecture](docs/ARCHITECTURE.md): how a move travels, what is stored, security, tests
- [Running the live server](docs/OPERATIONS.md): set-up, deployment, going back, backups
- [Artwork, sound and rights](docs/ASSETS.md)
- [Rules waiting for a decision](docs/RULES_PENDING.md) (Hebrew): which values are temporary
- [Final report](docs/FINAL_REPORT.md) (Hebrew): what is finished, how it was tested, what is still open

## How it stays honest

The server owns the game. A client sends a request such as "roll" or "add mushrooms"; the server checks it against
the engine and sends every player a separate view that contains only what that player may know. Hidden cards, the
order of the decks and the state of the dice never leave the server.
