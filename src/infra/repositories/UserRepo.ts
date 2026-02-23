import { injectable } from 'tsyringe';
import { v4 as uuidv4 } from 'uuid';
import type { UserRepo } from '../../application/repositories/UserRepo';
import type { User } from '../../domain/entities';
import type { AppDatabase } from '../db/postgres';

@injectable()
export class UserRepository implements UserRepo {
  constructor(private readonly db: AppDatabase) {}

  async create(email: string, passwordHash: string): Promise<User> {
    const user: User = {
      id: uuidv4(),
      email,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    await this.db.query(
      'INSERT INTO users (id, email, password_hash, created_at) VALUES ($1, $2, $3, $4)',
      [user.id, user.email, user.passwordHash, user.createdAt],
    );

    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    const result = await this.db.query<{
      id: string;
      email: string;
      password_hash: string;
      created_at: Date;
    }>('SELECT id, email, password_hash, created_at FROM users WHERE email = $1', [email]);

    const row = result.rows[0];
    if (!row) return null;

    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      createdAt: row.created_at.toISOString(),
    };
  }

  async findById(userId: string): Promise<User | null> {
    const result = await this.db.query<{
      id: string;
      email: string;
      password_hash: string;
      created_at: Date;
    }>('SELECT id, email, password_hash, created_at FROM users WHERE id = $1', [userId]);

    const row = result.rows[0];
    if (!row) return null;

    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      createdAt: row.created_at.toISOString(),
    };
  }
}
