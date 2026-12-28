/** Applied once each, in order. A migration that has been released is never edited; add a new one instead. */
export const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'accounts, friends, rooms and games',
    sql: `
      create table users (
        id uuid primary key,
        name text not null check (char_length(name) between 1 and 16),
        avatar text not null,
        username text not null,
        email text,
        locale text not null default 'he',
        guest boolean not null default true,
        games integer not null default 0,
        wins integer not null default 0,
        created_at timestamptz not null default now(),
        seen_at timestamptz not null default now()
      );
      create unique index users_username on users (username);
      create unique index users_email on users (email);
      create index users_forgotten_guests on users (seen_at) where guest;

      create table identities (
        provider text not null,
        subject text not null,
        user_id uuid not null references users on delete cascade,
        created_at timestamptz not null default now(),
        primary key (provider, subject)
      );
      create index identities_user on identities (user_id);

      -- Only hashes are stored: a copy of this table does not let anybody in.
      create table sessions (
        id uuid primary key,
        user_id uuid not null references users on delete cascade,
        token_hash bytea not null,
        previous_hash bytea,
        rotated_at timestamptz not null default now(),
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      );
      create unique index sessions_token on sessions (token_hash);
      create unique index sessions_previous on sessions (previous_hash);
      create index sessions_user on sessions (user_id);
      create index sessions_expiry on sessions (expires_at);

      create table magic_links (
        token_hash bytea primary key,
        email text not null,
        -- Who asked for the link. Only this player's guest profile may be linked to the address.
        user_id uuid references users on delete cascade,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      );
      create index magic_links_email on magic_links (email, created_at);

      -- One row for a pair, with the smaller id first.
      create table friendships (
        low uuid not null references users on delete cascade,
        high uuid not null references users on delete cascade,
        requested_by uuid not null references users on delete cascade,
        accepted boolean not null default false,
        created_at timestamptz not null default now(),
        primary key (low, high),
        check (low < high)
      );
      create index friendships_high on friendships (high);

      create table blocks (
        user_id uuid not null references users on delete cascade,
        blocked_id uuid not null references users on delete cascade,
        created_at timestamptz not null default now(),
        primary key (user_id, blocked_id)
      );
      create index blocks_blocked on blocks (blocked_id);

      create table rooms (
        id uuid primary key,
        code text not null,
        data jsonb not null,
        open boolean not null default true,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create unique index rooms_open_code on rooms (code) where open;

      create table games (
        id uuid primary key,
        room_id uuid not null,
        status text not null default 'playing' check (status in ('playing', 'finished', 'abandoned')),
        edition text not null,
        rules_version text not null,
        -- The complete rules this game is played by. Emptied together with the state when a game is old.
        rules jsonb,
        settings jsonb not null,
        state jsonb,
        runtime jsonb,
        started_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        finished_at timestamptz
      );
      create index games_playing on games (updated_at) where status = 'playing';

      create table game_players (
        game_id uuid not null references games on delete cascade,
        seat integer not null,
        user_id uuid references users on delete set null,
        name text not null,
        bot text,
        score integer not null default 0,
        won boolean not null default false,
        primary key (game_id, seat)
      );
      create index game_players_user on game_players (user_id);
    `,
  },
  {
    id: 2,
    name: 'friend requests to an address',
    sql: `
      -- Asked for by address: whoever asked does not see the request, or it would tell them that the address has an account.
      alter table friendships add column by_address boolean not null default false;
    `,
  },
];
