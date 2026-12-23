import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { describeTarget, poolConfig, scrub, splitSql } from './pg-sql.js';

const { Pool } = pg;
const MIGRATIONS = [
  { id: '20261208000000', file: '../supabase/migrations/20261208000000_init.sql' },
  { id: '20261214000000', file: '../supabase/migrations/20261214000000_manual_payments.sql' },
  { id: '20261215000000', file: '../supabase/migrations/20261215000000_payment_verification_security.sql' },
  { id: '20261215010000', file: '../supabase/migrations/20261215010000_checkout_methods.sql' },
  { id: '20261223000000', file: '../supabase/migrations/20261223000000_scalability_indexes.sql' },
];
const SMOKE_SCHEMA = /^dukaanos_smoke_[0-9a-f]+$/;

// Applies the existing Postgres migration once. A second run only checks
// schema_migrations, because CREATE POLICY in that file is not repeatable.
export async function migrate(databaseUrl, options = {}) {
  if (options.searchPath && !SMOKE_SCHEMA.test(options.searchPath)) {
    throw new Error('Refusing to migrate an unexpected PostgreSQL schema.');
  }
  const pool = new Pool(poolConfig(databaseUrl));
  pool.on('error', (error) => {
    console.error(`PostgreSQL pool error: ${scrub(error?.message || error)}`);
  });
  const client = await pool.connect();
  try {
    if (options.searchPath) {
      await client.query(`CREATE SCHEMA IF NOT EXISTS ${options.searchPath}`);
      await client.query(`SET search_path TO ${options.searchPath}`);
    }
    await client.query('BEGIN');
    try {
      await client.query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
          id TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`
      );
      let appliedId = '';
      for (const migration of MIGRATIONS) {
        const existing = await client.query('SELECT id FROM schema_migrations WHERE id = $1', [migration.id]);
        if (existing.rows[0]) continue;
        const sql = readFileSync(new URL(migration.file, import.meta.url), 'utf8');
        for (const statement of splitSql(sql)) {
          await client.query(statement);
        }
        await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [migration.id]);
        if (!appliedId) appliedId = migration.id;
      }
      await client.query('COMMIT');
      return { applied: Boolean(appliedId), id: appliedId || MIGRATIONS[0].id };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // The transaction may already be aborted.
      }
      throw error;
    }
  } finally {
    client.release();
    await pool.end();
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required. Pass it in the environment for this command. Do not commit it.');
    process.exit(1);
  }
  migrate(databaseUrl)
    .then((result) => {
      const target = describeTarget(databaseUrl);
      console.log(result.applied
        ? `Applied migration ${result.id} to ${target}.`
        : `Migrations were already applied on ${target}.`);
    })
    .catch((error) => {
      console.error(scrub(error?.message || error));
      process.exit(1);
    });
}
