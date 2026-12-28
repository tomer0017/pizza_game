import type { GameState } from '@dough/game-engine';
import type { SavedGame } from '../rooms/game.ts';
import type { RoomData } from '../rooms/rooms.ts';
import { transaction, type Db } from './pool.ts';

/** Rooms and games in the database. In memory they are always newer; this is what a restart begins with. */
export class GameStore {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  async saveRoom(room: RoomData, open: boolean): Promise<void> {
    await this.db.query(
      `insert into rooms (id, code, data, open) values ($1, $2, $3, $4)
       on conflict (id) do update set data = excluded.data, open = excluded.open, updated_at = now()`,
      [room.id, room.code, JSON.stringify(room), open],
    );
  }

  async addGame(roomId: string, game: SavedGame): Promise<void> {
    await transaction(this.db, async (tx) => {
      await tx.query('insert into games (id, room_id, edition, rules_version, rules, settings, state, runtime) values ($1, $2, $3, $4, $5, $6, $7, $8)', [
        game.id,
        roomId,
        game.rules.id,
        game.rules.version,
        JSON.stringify(game.rules),
        JSON.stringify(game.settings),
        JSON.stringify(game.state),
        JSON.stringify(game.runtime),
      ]);
      await this.writePlayers(tx, game.id, game.state);
    });
  }

  async updateGame({ id, state, runtime }: SavedGame): Promise<void> {
    await this.db.query('update games set state = $2, runtime = $3, updated_at = now() where id = $1', [id, JSON.stringify(state), JSON.stringify(runtime)]);
  }

  async finishGame({ id, state, runtime }: SavedGame): Promise<void> {
    await transaction(this.db, async (tx) => {
      const { rowCount } = await tx.query(`update games set state = $2, runtime = $3, status = 'finished', updated_at = now(), finished_at = now() where id = $1 and status = 'playing'`, [
        id,
        JSON.stringify(state),
        JSON.stringify(runtime),
      ]);
      // A game counts once, also when this runs again after an interruption.
      if (!rowCount) return;
      await this.writePlayers(tx, id, state);
      await tx.query(
        `update users u set games = u.games + 1, wins = u.wins + (case when p.won then 1 else 0 end) from game_players p where p.game_id = $1 and p.user_id = u.id`,
        [id],
      );
    });
  }

  async abandonGame(id: string): Promise<void> {
    await this.db.query(`update games set status = 'abandoned', updated_at = now(), finished_at = now() where id = $1 and status = 'playing'`, [id]);
  }

  private async writePlayers(tx: Pick<Db, 'query'>, gameId: string, state: GameState): Promise<void> {
    for (const [seat, p] of state.players.entries()) {
      await tx.query(
        `insert into game_players (game_id, seat, user_id, name, bot, score, won) values ($1, $2, (select id from users where id = $3), $4, $5, $6, $7)
         on conflict (game_id, seat) do update set user_id = excluded.user_id, bot = excluded.bot, score = excluded.score, won = excluded.won`,
        [gameId, seat, p.bot ? null : p.id, p.name, p.bot, p.served.length, state.winner === p.id],
      );
    }
  }

  async loadOpen(): Promise<{ rooms: RoomData[]; games: SavedGame[] }> {
    const rooms = await this.db.query<{ data: RoomData }>('select data from rooms where open');
    const games = await this.db.query<SavedGame>(`select id, rules, settings, state, runtime from games where status = 'playing' and state is not null`);
    return { rooms: rooms.rows.map((r) => r.data), games: games.rows };
  }

  /** Results stay; the bulky details of old games go. */
  async tidy(): Promise<void> {
    await this.db.query(`update games set state = null, runtime = null, rules = null where status <> 'playing' and state is not null and updated_at < now() - interval '14 days'`);
    await this.db.query(`delete from rooms where not open and updated_at < now() - interval '14 days'`);
  }
}
