import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { openDatabase, withTransaction } from './db.js';
import { migrate } from './migrate-pg.js';
import { poolConfig, scrub, splitSql, toPostgres } from './pg-sql.js';

const { Pool } = pg;
const migrationSql = readFileSync(new URL('../supabase/migrations/20261208000000_init.sql', import.meta.url), 'utf8');
const pgUrl = process.env.DUKAANOS_PG_TEST_URL || '';
const skipPg = pgUrl ? false : 'Set DUKAANOS_PG_TEST_URL to a disposable PostgreSQL database';

function smokeSchema() {
  return `dukaanos_smoke_${randomBytes(8).toString('hex')}`;
}

function assertSmokeSchema(schema) {
  if (!/^dukaanos_smoke_[0-9a-f]+$/.test(schema)) {
    throw new Error('Refusing to use an unexpected PostgreSQL schema.');
  }
}

async function dropSchema(databaseUrl, schema) {
  assertSmokeSchema(schema);
  const pool = new Pool(poolConfig(databaseUrl));
  try {
    await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await pool.end();
  }
}

test('postgres placeholders leave quoted question marks alone', () => {
  assert.equal(
    toPostgres("SELECT '?' AS q FROM items WHERE id = ? AND name = ?"),
    "SELECT '?' AS q FROM items WHERE id = $1 AND name = $2"
  );
  const insert = toPostgres('\n    INSERT OR IGNORE INTO subscription_plans (id, name) VALUES (?, ?)\n');
  assert.match(insert, /^INSERT INTO subscription_plans \(id, name\) VALUES \(\$1, \$2\)/);
  assert.match(insert, /ON CONFLICT \(id\) DO NOTHING$/);
  assert.equal(insert.includes('?'), false);
});

test('the existing migration file splits around dollar-quoted functions', () => {
  const statements = splitSql(migrationSql);
  assert.ok(statements.length > 40);
  const functions = statements.filter((statement) => statement.includes('LANGUAGE sql'));
  assert.ok(functions.length >= 3);
  for (const statement of functions) {
    assert.equal((statement.match(/\$\$/g) || []).length, 2);
  }
  assert.ok(statements.some((statement) => statement.includes('CREATE TABLE IF NOT EXISTS users')));
  assert.ok(statements.some((statement) => statement.includes('CREATE POLICY users_self')));
  assert.ok(statements.some((statement) => statement.includes('FORCE ROW LEVEL SECURITY')));
});

test('postgres adapter commits and rolls back on its own connection', { skip: skipPg }, async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing the PostgreSQL smoke test when NODE_ENV=production.');
  }
  const schema = smokeSchema();
  const db = await openDatabase(undefined, {
    databaseUrl: pgUrl,
    skipPlanSeed: true,
    skipRlsCheck: true,
  });
  try {
    await db.exec(`CREATE SCHEMA ${schema}`);
    await db.exec(`CREATE TABLE ${schema}.smoke (id text PRIMARY KEY, qty integer)`);
    await assert.rejects(
      () => withTransaction(db, async (tx) => {
        await tx.prepare(`INSERT INTO ${schema}.smoke (id, qty) VALUES (?, ?)`).run('a', 1);
        throw new Error('rollback-marker');
      }),
      /rollback-marker/
    );
    const rolledBack = await db.prepare(`SELECT COUNT(*) AS n FROM ${schema}.smoke`).get();
    assert.equal(rolledBack.n, 0);
    assert.equal(typeof rolledBack.n, 'number');
    await withTransaction(db, async (tx) => {
      const inserted = await tx.prepare(`INSERT INTO ${schema}.smoke (id, qty) VALUES (?, ?)`).run('b', 4);
      assert.equal(inserted.changes, 1);
      const missing = await tx.prepare(`UPDATE ${schema}.smoke SET qty = ? WHERE id = ?`).run(9, 'missing');
      assert.equal(missing.changes, 0);
      const row = await tx.prepare(`SELECT qty FROM ${schema}.smoke WHERE id = ?`).get('b');
      assert.equal(row.qty, 4);
    });
    const saved = await db.prepare(`SELECT COUNT(*) AS n FROM ${schema}.smoke`).get();
    assert.equal(saved.n, 1);
  } catch (error) {
    error.message = scrub(error.message);
    throw error;
  } finally {
    try {
      await db.exec(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await db.close();
    }
  }
});

test('migration applies once inside a disposable schema', { skip: skipPg }, async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing the PostgreSQL migration test when NODE_ENV=production.');
  }
  const schema = smokeSchema();
  try {
    const first = await migrate(pgUrl, { searchPath: schema });
    assert.equal(first.applied, true);
    assert.equal(first.id, '20261208000000');
    const second = await migrate(pgUrl, { searchPath: schema });
    assert.equal(second.applied, false);
    const pool = new Pool(poolConfig(pgUrl));
    try {
      const tables = await pool.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = $1 AND table_name = ANY($2::text[])`,
        [schema, ['users', 'organizations', 'subscriptions', 'schema_migrations']]
      );
      assert.equal(tables.rows.length, 4);
    } finally {
      await pool.end();
    }
  } catch (error) {
    error.message = scrub(error.message);
    throw error;
  } finally {
    await dropSchema(pgUrl, schema);
  }
});
