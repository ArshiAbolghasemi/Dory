import pRetry from 'p-retry';
import { injectable } from 'tsyringe';
import type { EmbeddingService } from '../../application/services/EmbeddingService';
import type { LlmService } from '../../application/services/LlmService';
import type { Logger } from '../../shared/logger';

const DEFAULT_RETRY_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 250;

@injectable()
export class OpenAiService implements LlmService, EmbeddingService {
  readonly vectorSize = 1536;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly embeddingModel: string;
  private readonly temperature: number;
  private readonly baseURL: string;
  private readonly logger: Pick<Logger, 'info' | 'error'>;

  constructor(apiKey: string, logger?: Pick<Logger, 'info' | 'error'>) {
    this.apiKey = apiKey;
    this.model = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';
    this.embeddingModel = process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small';
    this.temperature = Number(process.env.OPENAI_TEMPERATURE ?? '0.2');
    const configuredBaseUrl = process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1';
    this.baseURL = configuredBaseUrl.endsWith('/')
      ? configuredBaseUrl.slice(0, -1)
      : configuredBaseUrl;
    this.logger = logger ?? {
      info: () => undefined,
      error: () => undefined,
    };
  }

  async generate(prompt: string): Promise<string> {
    const startedAt = Date.now();
    this.logger.info('OpenAI chat completion started', {
      model: this.model,
      temperature: this.temperature,
      promptLength: prompt.length,
    });
    const response = await this.withRetry(async () => {
      const result = await fetch(`${this.baseURL}/chat/completions`, {
        method: 'POST',
        headers: this.jsonHeaders(),
        body: JSON.stringify({
          model: this.model,
          temperature: this.temperature,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!result.ok) {
        throw new Error(`OpenAI chat completion failed with status ${result.status}`);
      }
      return result.json() as Promise<{
        choices: Array<{ message?: { content?: string } }>;
      }>;
    });

    const content = response.choices?.[0]?.message?.content?.trim();
    if (!content) {
      this.logger.error('OpenAI chat completion returned empty content', { model: this.model });
      throw new Error('OpenAI chat completion returned empty content.');
    }
    this.logger.info('OpenAI chat completion succeeded', {
      model: this.model,
      contentLength: content.length,
      durationMs: Date.now() - startedAt,
    });
    return content;
  }

  async streamGenerate(
    prompt: string,
    onToken: (chunk: string) => void | Promise<void>,
  ): Promise<string> {
    const startedAt = Date.now();
    this.logger.info('OpenAI streaming chat completion started', {
      model: this.model,
      temperature: this.temperature,
      promptLength: prompt.length,
    });

    const result = await fetch(`${this.baseURL}/chat/completions`, {
      method: 'POST',
      headers: this.jsonHeaders(),
      body: JSON.stringify({
        model: this.model,
        temperature: this.temperature,
        stream: true,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!result.ok) {
      throw new Error(`OpenAI streaming chat completion failed with status ${result.status}`);
    }

    if (!result.body) {
      throw new Error('OpenAI streaming chat completion returned empty body.');
    }

    const decoder = new TextDecoder();
    const reader = result.body.getReader();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const lines = chunk.split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) {
            continue;
          }
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') {
            continue;
          }
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const token = parsed.choices?.[0]?.delta?.content ?? '';
          if (!token) {
            continue;
          }
          fullText += token;
          await onToken(token);
        }
      }
    }

    if (!fullText.trim()) {
      throw new Error('OpenAI streaming chat completion returned empty content.');
    }

    this.logger.info('OpenAI streaming chat completion succeeded', {
      model: this.model,
      contentLength: fullText.length,
      durationMs: Date.now() - startedAt,
    });
    return fullText.trim();
  }

  async embedText(text: string): Promise<number[]> {
    const startedAt = Date.now();
    this.logger.info('OpenAI embedding started', {
      model: this.embeddingModel,
      inputLength: text.length,
    });
    const response = await this.withRetry(async () => {
      const result = await fetch(`${this.baseURL}/embeddings`, {
        method: 'POST',
        headers: this.jsonHeaders(),
        body: JSON.stringify({
          model: this.embeddingModel,
          input: text,
        }),
      });
      if (!result.ok) {
        throw new Error(`OpenAI embedding failed with status ${result.status}`);
      }
      return result.json() as Promise<{
        data: Array<{ embedding?: number[] }>;
      }>;
    });

    const embedding = response.data?.[0]?.embedding;
    if (!embedding || embedding.length === 0) {
      this.logger.error('OpenAI embedding returned empty vector', { model: this.embeddingModel });
      throw new Error('OpenAI embedding returned empty vector.');
    }
    this.logger.info('OpenAI embedding succeeded', {
      model: this.embeddingModel,
      vectorSize: embedding.length,
      durationMs: Date.now() - startedAt,
    });
    return embedding;
  }

  private async withRetry<T>(operation: () => Promise<T>): Promise<T> {
    return pRetry(operation, {
      retries: DEFAULT_RETRY_RETRIES,
      factor: 2,
      minTimeout: BASE_RETRY_DELAY_MS,
      maxTimeout: 1000,
      randomize: false,
      onFailedAttempt: (error) => {
        this.logger.error('OpenAI request attempt failed', {
          attemptNumber: error.attemptNumber,
          retriesLeft: error.retriesLeft,
          message: error.message,
        });
      },
    });
  }

  private jsonHeaders(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
  }
}
