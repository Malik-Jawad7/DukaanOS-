import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PLANS } from '../shared/plans.js';

const schemaSql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function defaultDbPath() {
  if (process.env.DUKAANOS_DB_PATH) return process.env.DUKAANOS_DB_PATH;
  return path.resolve(process.cwd(), 'server', 'data', 'dukaanos.sqlite');
}

export function openDatabase(dbPath = defaultDbPath()) {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(schemaSql);
  ensureColumn(db, 'purchases', 'stock_received', 'INTEGER NOT NULL DEFAULT 1');
  seedPlans(db);
  return db;
}

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (columns.some((item) => item.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

function seedPlans(db) {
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
  PLANS.forEach((plan, index) => {
    insert.run(
      plan.id,
      plan.name,
      Math.round(plan.priceUsd * 100),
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
    update.run(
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
  });
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // The transaction may already be closed.
    }
    throw error;
  }
}
