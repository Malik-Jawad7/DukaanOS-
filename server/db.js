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
  seedPlans(db);
  return db;
}

function seedPlans(db) {
  const row = db.prepare('SELECT COUNT(*) AS n FROM subscription_plans').get();
  if (row.n > 0) return;
  const insert = db.prepare(`
    INSERT INTO subscription_plans (
      id, name, price_cents, billing_interval, trial_days, audience, description,
      popular, highlights_json, features_json, limits_json, sort_order, active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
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
