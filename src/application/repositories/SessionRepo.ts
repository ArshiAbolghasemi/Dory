import type { Session } from '../../domain/entities';

export interface SessionRepo {
  create(userId: string, ttlMs: number): Promise<Session>;
  findByToken(token: string): Promise<Session | null>;
  deleteByToken(token: string): Promise<void>;
}
