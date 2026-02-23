import { injectable } from 'tsyringe';
import type { VectorPayload, VectorRepo } from '../../application/repositories/VectorRepo';
import type { RetrievedContext } from '../../domain/entities';
import { CHAT_COLLECTION } from '../../shared/constants';

type QdrantPoint = {
  id: string;
  vector: number[];
  payload: VectorPayload;
};

@injectable()
export class QdrantVectorRepo implements VectorRepo {
  constructor(private readonly baseUrl: string) {}

  async ensureCollection(vectorSize: number): Promise<void> {
    const response = await fetch(`${this.baseUrl}/collections/${CHAT_COLLECTION}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vectors: {
          size: vectorSize,
          distance: 'Cosine',
        },
      }),
    });

    if (response.ok) {
      return;
    }

    if (response.status === 409) {
      // Collection already exists. Validate dimensions to avoid runtime mismatches.
      const details = await this.fetchCollectionVectorSize();
      if (details === null) {
        return;
      }
      if (details !== vectorSize) {
        throw new Error(
          `Qdrant collection '${CHAT_COLLECTION}' already exists with vector size ${details}, ` +
            `but app expects ${vectorSize}. Delete and recreate the collection.`,
        );
      }
      return;
    }

    throw new Error(`Failed to ensure Qdrant collection: ${response.status}`);
  }

  async upsert(id: string, embedding: number[], payload: VectorPayload): Promise<void> {
    const point: QdrantPoint = { id, vector: embedding, payload };
    const response = await fetch(`${this.baseUrl}/collections/${CHAT_COLLECTION}/points`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ points: [point] }),
    });

    if (!response.ok) {
      throw new Error(`Failed to upsert point in Qdrant: ${response.status}`);
    }
  }

  async searchByUser(
    userId: string,
    embedding: number[],
    topK: number,
  ): Promise<RetrievedContext[]> {
    const response = await fetch(`${this.baseUrl}/collections/${CHAT_COLLECTION}/points/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vector: embedding,
        limit: topK,
        with_payload: true,
        filter: {
          must: [
            {
              key: 'userId',
              match: {
                value: userId,
              },
            },
          ],
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to search Qdrant: ${response.status}`);
    }

    const data = (await response.json()) as {
      result: Array<{
        id: string;
        score: number;
        payload: VectorPayload;
      }>;
    };

    return data.result.map((item) => ({
      messageId: item.payload.messageId,
      score: item.score,
      role: item.payload.role,
      content: item.payload.content,
      createdAt: item.payload.createdAt,
    }));
  }

  async clearByUserId(userId: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/collections/${CHAT_COLLECTION}/points/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filter: {
          must: [
            {
              key: 'userId',
              match: {
                value: userId,
              },
            },
          ],
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Failed to clear Qdrant points: ${response.status}`);
    }
  }

  private async fetchCollectionVectorSize(): Promise<number | null> {
    const response = await fetch(`${this.baseUrl}/collections/${CHAT_COLLECTION}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as {
      result?: {
        config?: {
          params?: {
            vectors?: { size?: number } | Record<string, { size?: number }>;
          };
        };
      };
    };

    const vectors = data.result?.config?.params?.vectors;
    if (!vectors) {
      return null;
    }

    if (typeof vectors === 'object' && 'size' in vectors) {
      const size = (vectors as { size?: number }).size;
      return typeof size === 'number' ? size : null;
    }

    const firstNamed = Object.values(vectors as Record<string, { size?: number }>)[0];
    if (!firstNamed) {
      return null;
    }
    return typeof firstNamed.size === 'number' ? firstNamed.size : null;
  }
}
