import { injectable } from 'tsyringe';
import { v4 as uuidv4 } from 'uuid';
import type { ConversationRepo } from '../../application/repositories/ConversationRepo';
import type { Conversation } from '../../domain/entities';
import type { AppDatabase } from '../db/postgres';

@injectable()
export class ConversationRepository implements ConversationRepo {
  constructor(private readonly db: AppDatabase) {}

  async getOrCreateByUserId(userId: string): Promise<Conversation> {
    const existingResult = await this.db.query<{
      id: string;
      user_id: string;
      title: string;
      created_at: Date;
      updated_at: Date;
    }>('SELECT id, user_id, title, created_at, updated_at FROM conversations WHERE user_id = $1', [
      userId,
    ]);

    const existing = existingResult.rows[0];
    if (existing) {
      return {
        id: existing.id,
        userId: existing.user_id,
        title: existing.title,
        createdAt: existing.created_at.toISOString(),
        updatedAt: existing.updated_at.toISOString(),
      };
    }

    const now = new Date().toISOString();
    const conversation: Conversation = {
      id: uuidv4(),
      userId,
      title: 'Main Chat',
      createdAt: now,
      updatedAt: now,
    };

    await this.db.query(
      'INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)',
      [
        conversation.id,
        conversation.userId,
        conversation.title,
        conversation.createdAt,
        conversation.updatedAt,
      ],
    );

    return conversation;
  }

  async touch(conversationId: string): Promise<void> {
    await this.db.query('UPDATE conversations SET updated_at = $1 WHERE id = $2', [
      new Date().toISOString(),
      conversationId,
    ]);
  }

  async clearByUserId(userId: string): Promise<void> {
    await this.db.query('DELETE FROM conversations WHERE user_id = $1', [userId]);
  }
}
