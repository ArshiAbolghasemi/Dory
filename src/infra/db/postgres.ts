import { Pool } from 'pg';
import pRetry from 'p-retry';

export type AppDatabase = Pool;

export async function createDatabase(): Promise<AppDatabase> {
  const connectionString = normalizeConnectionString(
    process.env.DATABASE_URL ?? buildConnectionStringFromEnv(),
  );

  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 4000,
  });

  await ensureDatabaseConnection(pool, connectionString);
  await runMigrations(pool);
  return pool;
}

function buildConnectionStringFromEnv(): string {
  const user = process.env.POSTGRES_USER ?? 'dory';
  const password = process.env.POSTGRES_PASSWORD ?? 'dory';
  const db = process.env.POSTGRES_DB ?? 'dory';
  const host = process.env.POSTGRES_HOST ?? 'localhost';
  const port = process.env.POSTGRES_PORT ?? '5432';
  return `postgresql://${user}:${password}@${host}:${port}/${db}`;
}

function normalizeConnectionString(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    if (parsed.hostname === 'localhost') {
      parsed.hostname = '127.0.0.1';
    }
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

async function ensureDatabaseConnection(pool: Pool, connectionString: string): Promise<void> {
  try {
    await pRetry(
      async () => {
        await pool.query('SELECT 1');
      },
      {
        retries: 3,
        factor: 2,
        minTimeout: 300,
        maxTimeout: 1500,
        randomize: false,
      },
    );
  } catch (error) {
    await pool.end().catch(() => undefined);
    const redacted = redactConnectionString(connectionString);
    throw new Error(
      `Failed to connect to PostgreSQL after retries. Connection: ${redacted}. ` +
        `Ensure Postgres is running and .env POSTGRES_* values are correct.`,
      { cause: error as Error },
    );
  }
}

function redactConnectionString(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

async function runMigrations(db: AppDatabase): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token TEXT UNIQUE NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
      content TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
      ON messages(conversation_id, created_at);

    CREATE INDEX IF NOT EXISTS idx_messages_user_created
      ON messages(user_id, created_at);

    CREATE INDEX IF NOT EXISTS idx_sessions_token
      ON sessions(token);
  `);
}
