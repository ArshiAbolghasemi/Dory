import type { Conversation } from '../../domain/entities';

export interface ConversationRepo {
  getOrCreateByUserId(userId: string): Promise<Conversation>;
  touch(conversationId: string): Promise<void>;
  clearByUserId(userId: string): Promise<void>;
}
