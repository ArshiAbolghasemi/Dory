import type { Message } from '../../domain/entities';

export interface MessageRepo {
  create(input: Omit<Message, 'id' | 'createdAt'>): Promise<Message>;
  listByConversation(conversationId: string, limit?: number): Promise<Message[]>;
  listRecentUserWithAssistantPairs(userId: string, windowSize: number): Promise<Message[]>;
  clearByUserId(userId: string): Promise<void>;
}
