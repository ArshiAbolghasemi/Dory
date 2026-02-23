import type { Role, RetrievedContext } from '../../domain/entities';

export type VectorPayload = {
  userId: string;
  conversationId: string;
  messageId: string;
  role: Role;
  content: string;
  createdAt: string;
};

export interface VectorRepo {
  ensureCollection(vectorSize: number): Promise<void>;
  upsert(id: string, embedding: number[], payload: VectorPayload): Promise<void>;
  searchByUser(userId: string, embedding: number[], topK: number): Promise<RetrievedContext[]>;
  clearByUserId(userId: string): Promise<void>;
}
