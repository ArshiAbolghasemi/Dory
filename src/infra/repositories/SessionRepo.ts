import { injectable } from 'tsyringe';
import { v4 as uuidv4 } from 'uuid';
import type { SessionRepo } from '../../application/repositories/SessionRepo';
import type { Session } from '../../domain/entities';
import type { AppDatabase } from '../db/postgres';

@injectable()
export class SessionRepository implements SessionRepo {
  constructor(private readonly db: AppDatabase) {}

  async create(userId: string, ttlMs: number): Promise<Session> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlMs);
    const session: Session = {
      id: uuidv4(),
      userId,
      token: uuidv4(),
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    await this.db.query(
      'INSERT INTO sessions (id, user_id, token, created_at, expires_at) VALUES ($1, $2, $3, $4, $5)',
      [session.id, session.userId, session.token, session.createdAt, session.expiresAt],
    );

    return session;
  }

  async findByToken(token: string): Promise<Session | null> {
    const result = await this.db.query<{
      id: string;
      user_id: string;
      token: string;
      created_at: Date;
      expires_at: Date;
    }>('SELECT id, user_id, token, created_at, expires_at FROM sessions WHERE token = $1', [token]);

    const row = result.rows[0];
    if (!row) return null;

    if (row.expires_at.getTime() <= Date.now()) {
      await this.deleteByToken(token);
      return null;
    }

    return {
      id: row.id,
      userId: row.user_id,
      token: row.token,
      createdAt: row.created_at.toISOString(),
      expiresAt: row.expires_at.toISOString(),
    };
  }

  async deleteByToken(token: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token = $1', [token]);
  }
}
