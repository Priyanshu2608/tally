import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { STARTERS, type Account, type Bill, type Category, type Tx } from "./types";

export type Query = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
type Db = { query: Query; tx: <T>(work: (q: Query) => Promise<T>) => Promise<T> };

/** Every money table carries user_id, and the composite keys stop an entry from ever pointing at someone else's account. */
const SCHEMA = `
  create table if not exists users (
    id uuid primary key,
    name text not null,
    pass_salt text not null,
    pass_hash text not null,
    recovery_hash text not null unique,
    budget bigint check (budget > 0),
    lock_after int not null default 60,
    setup text not null default 'recovery' check (setup in ('recovery','accounts','done')),
    created_at timestamptz not null default now()
  );
  create table if not exists sessions (
    id uuid primary key,
    token_hash text not null unique,
    user_id uuid not null references users(id) on delete cascade,
    device text not null,
    unlocked boolean not null default true,
    fails int not null default 0,
    seen_at timestamptz not null default now(),
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
  );
  create index if not exists sessions_user on sessions (user_id);
  create table if not exists passkeys (
    id text primary key,
    user_id uuid not null references users(id) on delete cascade,
    public_key text not null,
    counter bigint not null,
    transports text not null default '',
    device text not null,
    created_at timestamptz not null default now()
  );
  create index if not exists passkeys_user on passkeys (user_id);
  create table if not exists challenges (
    id uuid primary key,
    challenge text not null,
    purpose text not null,
    user_id uuid references users(id) on delete cascade,
    expires_at timestamptz not null
  );
  create table if not exists rate_limits (key text primary key, hits int not null, resets_at timestamptz not null);
  create table if not exists accounts (
    id uuid primary key,
    user_id uuid not null references users(id) on delete cascade,
    name text not null,
    type text not null check (type in ('bank','card','wallet','cash')),
    last4 text,
    opening bigint not null default 0,
    created_at timestamptz not null default clock_timestamp(),
    unique (user_id, id)
  );
  create table if not exists transactions (
    id uuid primary key,
    user_id uuid not null references users(id) on delete cascade,
    kind text not null check (kind in ('spent','received','transfer')),
    amount bigint not null check (amount > 0),
    account_id uuid not null,
    to_account_id uuid,
    category text,
    note text,
    date date not null,
    created_at timestamptz not null default now(),
    foreign key (user_id, account_id) references accounts (user_id, id),
    foreign key (user_id, to_account_id) references accounts (user_id, id),
    check ((kind = 'transfer') = (to_account_id is not null)),
    check (to_account_id is null or to_account_id <> account_id)
  );
  create index if not exists transactions_user_date on transactions (user_id, date desc);
`;

const starterRows = STARTERS.map((c, i) => `('${c.kind}','${c.name}','${c.icon}',${c.fixed},${i})`).join(",");
/** Gives the starting categories to everyone who has none: new people, and anyone who joined before categories could be changed. */
export const SEED_CATEGORIES = `
  insert into categories (id, user_id, kind, name, icon, fixed, position)
  select gen_random_uuid(), u.id, c.kind, c.name, c.icon, c.fixed, c.position
  from users u cross join (values ${starterRows}) as c(kind, name, icon, fixed, position)
  where not exists (select 1 from categories x where x.user_id = u.id)`;

/** Added later. Safe to run on every start, and on databases that already hold data. */
const UPDATES = `
  alter table accounts add column if not exists min_balance bigint;
  alter table transactions add column if not exists gap boolean not null default false;
  create table if not exists statement_lines (
    user_id uuid not null,
    account_id uuid not null,
    key text not null,
    tx_id uuid not null references transactions(id) on delete cascade,
    primary key (account_id, key),
    foreign key (user_id, account_id) references accounts (user_id, id) on delete cascade
  );
  create index if not exists statement_lines_tx on statement_lines (tx_id);
  create table if not exists categories (
    id uuid primary key,
    user_id uuid not null references users(id) on delete cascade,
    kind text not null check (kind in ('spent','received')),
    name text not null,
    icon text not null,
    budget bigint check (budget > 0),
    fixed boolean not null default false,
    position int not null,
    unique (user_id, kind, name)
  );
  create unique index if not exists categories_name on categories (user_id, kind, lower(name));
  ${SEED_CATEGORIES};
  do $$ begin
    if not exists (select 1 from pg_constraint where conname = 'transactions_category') then
      alter table transactions add constraint transactions_category foreign key (user_id, kind, category) references categories (user_id, kind, name) on update cascade;
    end if;
  end $$;
  create table if not exists not_transfers (
    user_id uuid not null references users(id) on delete cascade,
    out_id uuid not null references transactions(id) on delete cascade,
    in_id uuid not null references transactions(id) on delete cascade,
    primary key (out_id, in_id)
  );
  create table if not exists bills (
    id uuid primary key,
    user_id uuid not null references users(id) on delete cascade,
    name text not null,
    amount bigint not null check (amount > 0),
    every text not null check (every in ('week','month','quarter','year')),
    due date not null,
    kind text not null default 'spent' check (kind = 'spent'),
    category text not null,
    account_id uuid,
    match text,
    settled date,
    settled_on date,
    foreign key (user_id, account_id) references accounts (user_id, id) on delete set null (account_id),
    foreign key (user_id, kind, category) references categories (user_id, kind, name) on update cascade
  );
  create index if not exists bills_user on bills (user_id);
  alter table users add column if not exists notify_amounts boolean not null default false;
  alter table users add column if not exists notify_evening boolean not null default true;
  create table if not exists notices_sent (user_id uuid not null references users(id) on delete cascade, key text not null, sent_at timestamptz not null default now(), primary key (user_id, key));
  create table if not exists not_bills (user_id uuid not null references users(id) on delete cascade, key text not null, primary key (user_id, key));
  create table if not exists push_devices (
    endpoint text primary key,
    user_id uuid not null references users(id) on delete cascade,
    session_id uuid not null unique references sessions(id) on delete cascade,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now()
  );
  create index if not exists push_devices_user on push_devices (user_id);
  create table if not exists quiet_days (user_id uuid not null references users(id) on delete cascade, date date not null, primary key (user_id, date));
  alter table users add column if not exists avatar text;
  alter table users add column if not exists role text;
  alter table users add column if not exists birthday date;
  alter table users alter column avatar set default floor(random() * 20)::int || '.' || floor(random() * 8)::int;
  update users set avatar = floor(random() * 20)::int || '.' || floor(random() * 8)::int where avatar is null;
  create table if not exists feedback (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    kind text not null,
    message text not null,
    version text not null default '',
    device text not null default '',
    created_at timestamptz not null default now()
  );
  create index if not exists feedback_created on feedback (created_at desc);
`;

const store = globalThis as unknown as { tallyDb?: Promise<Db> };

async function hosted(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
  pool.on("error", (e) => console.error("Idle database connection lost:", e.message));
  const tx: Db["tx"] = async (work) => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      const out = await work(((sql, params) => c.query(sql, params)) as Query);
      await c.query("commit");
      return out;
    } catch (e) {
      await c.query("rollback").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  };
  // The lock stops two servers starting at once from creating the tables twice.
  // Run again whenever the newest change is missing. Update this check along with UPDATES.
  if (!(await pool.query(`select exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'feedback') as t`)).rows[0].t) {
    await tx(async (q) => {
      await q(`select pg_advisory_xact_lock(7203115)`);
      await q(SCHEMA);
      await q(UPDATES);
    });
  }
  return { query: ((sql, params) => pool.query(sql, params)) as Query, tx };
}

async function local(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.cwd(), ".data", process.env.TALLY_DB ?? "main");
  mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  await lite.exec(SCHEMA);
  await lite.exec(UPDATES);
  return {
    query: ((sql, params) => lite.query(sql, params)) as Query,
    tx: (work) => lite.transaction((t) => work(((sql, params) => t.query(sql, params)) as Query)) as never,
  };
}

/** A hosted Postgres when DATABASE_URL is set, otherwise an embedded one in .data/ on this computer. */
export function db(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.VERCEL) throw new Error("DATABASE_URL is not set. Connect a Postgres database to this project.");
  store.tallyDb ??= (url ? hosted(url) : local()).catch((e) => {
    store.tallyDb = undefined;
    throw e;
  });
  return store.tallyDb;
}

export type Money = { accounts: Account[]; txs: Tx[]; budget: number | null; categories: Category[]; dismissed: string[]; bills: Bill[]; notBills: string[]; quiet: string[] };

export async function loadMoney(userId: string): Promise<Money> {
  const { query } = await db();
  const [a, t, u, c, n, b, x, q] = await Promise.all([
    query<Account>(`select id, name, type, last4, opening::float8 as opening, min_balance::float8 as min from accounts where user_id = $1 order by created_at, id`, [userId]),
    query<Tx>(
      `select id, kind, amount::float8 as amount, account_id as "accountId", to_account_id as "toAccountId", category, note,
              to_char(date, 'YYYY-MM-DD') as date, to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
       from transactions where user_id = $1 order by date desc, created_at desc`,
      [userId],
    ),
    query<{ budget: number | null }>(`select budget::float8 as budget from users where id = $1`, [userId]),
    query<Category>(`select id, kind, name, icon, budget::float8 as budget, fixed from categories where user_id = $1 order by position, name`, [userId]),
    query<{ key: string }>(`select out_id || ':' || in_id as key from not_transfers where user_id = $1`, [userId]),
    query<Bill>(`select id, name, amount::float8 as amount, every, to_char(due, 'YYYY-MM-DD') as due, category, account_id as "accountId", match, to_char(settled, 'YYYY-MM-DD') as settled, to_char(settled_on, 'YYYY-MM-DD') as "settledOn" from bills where user_id = $1 order by name`, [userId]),
    query<{ key: string }>(`select key from not_bills where user_id = $1`, [userId]),
    query<{ date: string }>(`select to_char(date, 'YYYY-MM-DD') as date from quiet_days where user_id = $1 and date > current_date - 400 order by date`, [userId]),
  ]);
  return { accounts: a.rows, txs: t.rows, budget: u.rows[0]?.budget ?? null, categories: c.rows, dismissed: n.rows.map((r) => r.key), bills: b.rows, notBills: x.rows.map((r) => r.key), quiet: q.rows.map((r) => r.date) };
}
