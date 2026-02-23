import { injectable } from 'tsyringe';
import type { EmbeddingService } from '../../application/services/EmbeddingService';

@injectable()
export class FallbackEmbeddingService implements EmbeddingService {
  readonly vectorSize = 1536;

  async embedText(_text: string): Promise<number[]> {
    throw new Error('Embeddings unavailable');
  }
}
