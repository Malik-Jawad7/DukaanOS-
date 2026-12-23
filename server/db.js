import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { PLANS } from '../shared/plans.js';
import { poolConfig, scrub, toPostgres } from './pg-sql.js';

const { Pool } = pg;

// COUNT(*) and SUM() come back as strings unless these parsers are installed.
// Identifiers in this schema are text, so narrowing int8 and numeric is safe.
pg.types.setTypeParser(20, (value) => (value == null ? null : Number(value)));
pg.types.setTypeParser(1700, (value) => (value == null ? null : Number(value)));

const schemaSql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function defaultDbPath() {
  if (process.env.DUKAANOS_DB_PATH) return process.env.DUKAANOS_DB_PATH;
  return path.resolve(process.cwd(), 'server', 'data', 'dukaanos.sqlite');
}

// SQLite stays the default. Pass databaseUrl, or driver: 'postgres' with DATABASE_URL,
// to open PostgreSQL. A caller that passes driver: 'sqlite' never follows DATABASE_URL.
export async function openDatabase(dbPath = defaultDbPath(), options = {}) {
  const wantsPostgres = options.driver !== 'sqlite' && (options.databaseUrl || options.driver === 'postgres');
  if (!wantsPostgres) return openSqlite(dbPath);
  const databaseUrl = options.databaseUrl || process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set.');
  return openPostgres(databaseUrl, options);
}

async function openSqlite(dbPath) {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const raw = new DatabaseSync(dbPath);
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec('PRAGMA journal_mode = WAL');
  raw.exec('PRAGMA synchronous = NORMAL');
  raw.exec('PRAGMA busy_timeout = 5000');
  raw.exec(schemaSql);
  ensureColumn(raw, 'purchases', 'stock_received', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(raw, 'manual_payment_requests', 'expected_amount', 'REAL');
  ensureColumn(raw, 'manual_payment_requests', 'expected_currency', "TEXT NOT NULL DEFAULT 'USD'");
  ensureColumn(raw, 'manual_payment_requests', 'reported_amount', 'REAL');
  ensureColumn(raw, 'manual_payment_requests', 'reported_currency', "TEXT NOT NULL DEFAULT 'USD'");
  ensureColumn(raw, 'manual_payment_requests', 'exchange_rate_used', 'REAL');
  ensureColumn(raw, 'manual_payment_requests', 'amount_status', "TEXT NOT NULL DEFAULT 'exact'");
  ensureColumn(raw, 'manual_payment_requests', 'sender_name', 'TEXT');
  ensureColumn(raw, 'manual_payment_requests', 'sender_account', 'TEXT');
  ensureColumn(raw, 'manual_payment_requests', 'recipient_entered', 'TEXT');
  ensureColumn(raw, 'manual_payment_requests', 'payment_date', 'TEXT');
  ensureColumn(raw, 'manual_payment_requests', 'receipt_status_claimed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(raw, 'manual_payment_requests', 'system_flags_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(raw, 'manual_payment_requests', 'admin_flags_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(raw, 'manual_payment_requests', 'admin_notes', 'TEXT');
  ensureColumn(raw, 'manual_payment_requests', 'verification_checks_json', 'TEXT');
  ensureColumn(raw, 'manual_payment_requests', 'payment_method', "TEXT NOT NULL DEFAULT 'bank_transfer'");
  ensureColumn(raw, 'platform_payment_config', 'wallet_provider', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(raw, 'platform_payment_config', 'wallet_account_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(raw, 'platform_payment_config', 'wallet_number', "TEXT NOT NULL DEFAULT ''");
  const db = new SqliteDatabase(raw);
  await seedPlans(db);
  return db;
}

function ensureColumn(raw, table, column, definition) {
  const allowed = /^[A-Za-z_][A-Za-z0-9_]*$/;
  if (!allowed.test(table) || !allowed.test(column)) throw new Error('Refusing to alter an unexpected column.');
  const columns = raw.prepare(`PRAGMA table_info(${table})`).all();
  if (columns.some((item) => item.name === column)) return;
  raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

async function seedPlans(db) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO subscription_plans (
      id, name, price_cents, billing_interval, trial_days, audience, description,
      popular, highlights_json, features_json, limits_json, sort_order, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  // Prices already stored are left alone. Feature flags are the code catalogue.
  const update = db.prepare(`
    UPDATE subscription_plans SET
      name = ?, billing_interval = ?, trial_days = ?, audience = ?, description = ?,
      popular = ?, highlights_json = ?, features_json = ?, limits_json = ?, sort_order = ?
    WHERE id = ?
  `);
  // Legacy USD catalogue values are safely migrated once to canonical PKR pricing
  // without overwriting custom administrator prices or payment history.
  const LEGACY_USD_CENTS = {
    starter: 3000,
    growth: 6000,
    business: 10000,
  };
  const migrateLegacyPrice = db.prepare(`
    UPDATE subscription_plans SET price_cents = ? WHERE id = ? AND price_cents = ?
  `);
  for (const [index, plan] of PLANS.entries()) {
    const priceCents = Math.round(plan.pricePkr * 100);
    await insert.run(
      plan.id,
      plan.name,
      priceCents,
      plan.interval,
      plan.trialDays,
      plan.audience,
      plan.description,
      plan.popular ? 1 : 0,
      JSON.stringify(plan.highlights),
      JSON.stringify(plan.features),
      JSON.stringify(plan.limits),
      index
    );
    await update.run(
      plan.name,
      plan.interval,
      plan.trialDays,
      plan.audience,
      plan.description,
      plan.popular ? 1 : 0,
      JSON.stringify(plan.highlights),
      JSON.stringify(plan.features),
      JSON.stringify(plan.limits),
      index,
      plan.id
    );
    if (LEGACY_USD_CENTS[plan.id] != null) {
      await migrateLegacyPrice.run(priceCents, plan.id, LEGACY_USD_CENTS[plan.id]);
    }
  }
}

class SqliteDatabase {
  constructor(raw) {
    this.raw = raw;
    this.driver = 'sqlite';
    this.inTransaction = false;
  }

  prepare(sql) {
    const statement = this.raw.prepare(sql);
    return {
      get: async (...params) => statement.get(...params),
      all: async (...params) => statement.all(...params),
      run: async (...params) => statement.run(...params),
    };
  }

  async exec(sql) {
    this.raw.exec(sql);
  }

  close() {
    this.raw.close();
  }
}

class PgDatabase {
  constructor(pool, client, options = {}) {
    this.pool = pool;
    this.client = client;
    this.options = options;
    this.driver = 'postgres';
    this.inTransaction = false;
  }

  prepare(sql) {
    const text = toPostgres(sql);
    return {
      get: async (...params) => (await this.query(text, params)).rows[0],
      all: async (...params) => (await this.query(text, params)).rows,
      run: async (...params) => {
        const result = await this.query(text, params);
        return { changes: result.rowCount ?? 0 };
      },
    };
  }

  async exec(sql) {
    await this.query(sql);
  }

  async query(text, params = []) {
    if (this.client) {
      await prepareClient(this.client, this.options);
      return this.client.query(text, params);
    }
    const client = await this.pool.connect();
    try {
      await prepareClient(client, this.options);
      return await client.query(text, params);
    } finally {
      client.release();
    }
  }

  // One checked-out client owns the whole transaction. Pool.query would
  // put BEGIN and the following statements on different connections.
  async transaction(fn) {
    const client = await this.pool.connect();
    const tx = new PgDatabase(this.pool, client, this.options);
    tx.inTransaction = true;
    try {
      await prepareClient(client, this.options);
      await client.query('BEGIN');
      try {
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // The server may already have aborted the transaction.
        }
        throw error;
      }
    } finally {
      client.release();
    }
  }

  close() {
    return this.pool.end();
  }
}

const SMOKE_SCHEMA = /^dukaanos_smoke_[0-9a-f]+$/;

async function prepareClient(client, options) {
  if (!client.__dukaanosReady) {
    client.__dukaanosReady = (async () => {
      if (options.searchPath) {
        if (!SMOKE_SCHEMA.test(options.searchPath)) {
          throw new Error('Refusing to set an unexpected PostgreSQL search_path.');
        }
        await client.query(`SET search_path TO ${options.searchPath}`);
      }
      const current = await client.query(
        'SELECT rolsuper OR rolbypassrls AS bypass FROM pg_roles WHERE rolname = current_user'
      );
      if (current.rows[0]?.bypass) return;
      // Neon owners do not bypass forced row level security. Membership in
      // neon_superuser is the supported way for this API to keep enforcing
      // tenant rules in application code. BYPASSRLS is not inherited.
      const member = await client.query(
        `SELECT pg_has_role(current_user, 'neon_superuser', 'MEMBER') AS ok`
      );
      if (member.rows[0]?.ok) await client.query('SET ROLE neon_superuser');
    })().catch((error) => {
      client.__dukaanosReady = null;
      throw error;
    });
  }
  await client.__dukaanosReady;
}

async function openPostgres(databaseUrl, options) {
  let pool;
  try {
    pool = new Pool(poolConfig(databaseUrl));
  } catch (error) {
    throw new Error(scrub(error.message));
  }
  pool.on('error', (error) => {
    console.error(`PostgreSQL pool error: ${scrub(error?.message || error)}`);
  });
  const db = new PgDatabase(pool, null, options);
  try {
    if (!options.skipRlsCheck) await assertApiCanBypassRls(db);
    if (!options.skipPlanSeed) await seedPlans(db);
  } catch (error) {
    await pool.end();
    if (error?.code === '42P01') {
      throw new Error('PostgreSQL schema is missing. Run npm run db:migrate before starting the API with DATABASE_URL.');
    }
    throw error;
  }
  return db;
}

async function assertApiCanBypassRls(db) {
  const found = await db.query(`SELECT to_regclass('public.users') AS users`);
  if (!found.rows[0]?.users) return;
  const flags = await db.query(
    `SELECT c.relforcerowsecurity AS forced,
            r.rolsuper OR r.rolbypassrls AS bypass
     FROM pg_class c
     JOIN pg_roles r ON r.rolname = current_user
     WHERE c.oid = 'public.users'::regclass`
  );
  const row = flags.rows[0];
  if (row?.forced && !row?.bypass) {
    throw new Error(
      'This PostgreSQL role is subject to forced row level security, so the API cannot read users or sessions. On Neon the role must be a member of neon_superuser. On Supabase use the postgres connection string. Business queries still filter by the session organization.'
    );
  }
}

export async function withTransaction(db, fn) {
  if (db?.inTransaction) return fn(db);
  if (db?.driver === 'postgres') return db.transaction(fn);
  await db.exec('BEGIN IMMEDIATE');
  db.inTransaction = true;
  try {
    const result = await fn(db);
    await db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      await db.exec('ROLLBACK');
    } catch {
      // The transaction may already be closed.
    }
    throw error;
  } finally {
    db.inTransaction = false;
  }
}
