import { injectable } from 'tsyringe';
import { v4 as uuidv4 } from 'uuid';
import type { MessageRepo } from '../../application/repositories/MessageRepo';
import type { Message } from '../../domain/entities';
import type { AppDatabase } from '../db/postgres';

@injectable()
export class MessageRepository implements MessageRepo {
  constructor(private readonly db: AppDatabase) {}

  async create(input: Omit<Message, 'id' | 'createdAt'>): Promise<Message> {
    const message: Message = {
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      ...input,
    };

    await this.db.query(
      'INSERT INTO messages (id, conversation_id, user_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [
        message.id,
        message.conversationId,
        message.userId,
        message.role,
        message.content,
        message.createdAt,
      ],
    );

    return message;
  }

  async listByConversation(conversationId: string, limit = 200): Promise<Message[]> {
    const result = await this.db.query<{
      id: string;
      conversation_id: string;
      user_id: string;
      role: 'user' | 'assistant' | 'system';
      content: string;
      created_at: Date;
    }>(
      'SELECT id, conversation_id, user_id, role, content, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT $2',
      [conversationId, limit],
    );

    return result.rows.map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      userId: row.user_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async listRecentUserWithAssistantPairs(userId: string, windowSize: number): Promise<Message[]> {
    const result = await this.db.query<{
      id: string;
      conversation_id: string;
      user_id: string;
      role: 'user' | 'assistant' | 'system';
      content: string;
      created_at: Date;
    }>(
      `SELECT id, conversation_id, user_id, role, content, created_at
       FROM messages
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, windowSize * 2],
    );

    return [...result.rows].reverse().map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      userId: row.user_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async clearByUserId(userId: string): Promise<void> {
    await this.db.query('DELETE FROM messages WHERE user_id = $1', [userId]);
  }
}
