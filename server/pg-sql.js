// SQL shared by the PostgreSQL adapter and the one-time migration command.
// Placeholder conversion is only applied when the driver is Postgres.

export function scrub(message) {
  return String(message || '').replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgres://[redacted]');
}

export function assertPostgresUrl(connectionString) {
  const value = String(connectionString || '').trim();
  if (!/^postgres(?:ql)?:\/\//i.test(value)) {
    throw new Error('The database URL must start with postgres:// or postgresql://.');
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('The database URL could not be read.');
  }
  if (!parsed.hostname || !parsed.pathname || parsed.pathname === '/') {
    throw new Error('The database URL needs a host and a database name.');
  }
  return value;
}

export function describeTarget(connectionString) {
  const parsed = new URL(assertPostgresUrl(connectionString));
  return `${parsed.hostname}${parsed.pathname}`;
}

export function poolConfig(connectionString) {
  const value = assertPostgresUrl(connectionString);
  const hostname = new URL(value).hostname;
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const config = {
    connectionString: value,
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: isServerless ? 10000 : 30000,
    connectionTimeoutMillis: 15000,
  };
  if (hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname !== '::1') {
    config.ssl = { rejectUnauthorized: false };
  }
  return config;
}

export function toPostgres(sql) {
  const ignore = /^\s*insert\s+or\s+ignore\s+into\b/i.test(sql);
  const text = sql.replace(/^\s*insert\s+or\s+ignore\s+into\b/i, 'INSERT INTO');
  let out = '';
  let index = 0;
  let count = 0;
  while (index < text.length) {
    if (text[index] === '-' && text[index + 1] === '-') {
      const end = lineEnd(text, index);
      out += text.slice(index, end);
      index = end;
      continue;
    }
    if (text[index] === '\'' || text[index] === '"') {
      const end = endQuoted(text, index);
      out += text.slice(index, end);
      index = end;
      continue;
    }
    if (text[index] === '?') {
      count += 1;
      out += `$${count}`;
      index += 1;
      continue;
    }
    out += text[index];
    index += 1;
  }
  if (ignore) out += ' ON CONFLICT (id) DO NOTHING';
  return out;
}

function lineEnd(text, index) {
  const newline = text.indexOf('\n', index);
  return newline === -1 ? text.length : newline + 1;
}

function endQuoted(text, index) {
  const quote = text[index];
  let cursor = index + 1;
  while (cursor < text.length) {
    if (text[cursor] === quote && text[cursor + 1] === quote) {
      cursor += 2;
      continue;
    }
    if (text[cursor] === quote) return cursor + 1;
    cursor += 1;
  }
  return cursor;
}

// Splits a migration file on semicolons without cutting dollar-quoted function bodies.
export function splitSql(sql) {
  const statements = [];
  let current = '';
  let index = 0;
  let dollar = null;
  while (index < sql.length) {
    if (!dollar && sql[index] === '-' && sql[index + 1] === '-') {
      index = lineEnd(sql, index);
      continue;
    }
    if (!dollar && sql[index] === '/' && sql[index + 1] === '*') {
      const close = sql.indexOf('*/', index + 2);
      index = close === -1 ? sql.length : close + 2;
      continue;
    }
    if (!dollar && sql[index] === '\'') {
      const end = endQuoted(sql, index);
      current += sql.slice(index, end);
      index = end;
      continue;
    }
    if (sql[index] === '$') {
      const tag = sql.slice(index).match(/^\$[A-Za-z0-9_]*\$/);
      if (tag && (!dollar || tag[0] === dollar)) {
        current += tag[0];
        dollar = dollar ? null : tag[0];
        index += tag[0].length;
        continue;
      }
    }
    if (!dollar && sql[index] === ';') {
      const statement = current.trim();
      if (statement) statements.push(statement);
      current = '';
      index += 1;
      continue;
    }
    current += sql[index];
    index += 1;
  }
  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}
