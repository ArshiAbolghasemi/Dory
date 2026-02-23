import { inject, injectable } from 'tsyringe';
import type { EmbeddingService } from '../services/EmbeddingService';
import type { LlmService } from '../services/LlmService';
import type { PromptBuilder } from '../services/PromptBuilder';
import type { ConversationRepo } from '../repositories/ConversationRepo';
import type { MessageRepo } from '../repositories/MessageRepo';
import type { SessionRepo } from '../repositories/SessionRepo';
import type { UserRepo } from '../repositories/UserRepo';
import type { VectorRepo } from '../repositories/VectorRepo';
import type { SessionSecretStore } from '../ports/SessionSecretStore';
import { DEFAULT_ROLLING_WINDOW, DEFAULT_TOP_K, TOKENS } from '../../shared/constants';
import { AuthError } from '../../shared/errors';
import type { Message, RetrievedContext } from '../../domain/entities';
import type { Logger } from '../../shared/logger';

export type SendChatMessageInput = {
  content: string;
  rollingWindow?: number;
};
type StreamTokenHandler = (chunk: string) => void | Promise<void>;

export type SendChatMessageResult = {
  userMessage: Message;
  assistantMessage: Message;
  warning?: string;
};

const QDRANT_FALLBACK_RESPONSE =
  'Context retrieval is temporarily unavailable, so I am returning a basic fallback response. Please ensure Qdrant is running at http://localhost:6333.';

const NOOP_LOGGER: Pick<Logger, 'info' | 'error'> = {
  info: () => undefined,
  error: () => undefined,
};

@injectable()
export class SendChatMessageUseCase {
  constructor(
    @inject(TOKENS.SessionSecretStore) private readonly secretStore: SessionSecretStore,
    @inject(TOKENS.SessionRepo) private readonly sessionRepo: SessionRepo,
    @inject(TOKENS.UserRepo) private readonly userRepo: UserRepo,
    @inject(TOKENS.ConversationRepo) private readonly conversationRepo: ConversationRepo,
    @inject(TOKENS.MessageRepo) private readonly messageRepo: MessageRepo,
    @inject(TOKENS.VectorRepo) private readonly vectorRepo: VectorRepo,
    @inject(TOKENS.EmbeddingService) private readonly embeddingService: EmbeddingService,
    @inject(TOKENS.PromptBuilder) private readonly promptBuilder: PromptBuilder,
    @inject(TOKENS.LlmService) private readonly llmService: LlmService,
    @inject(TOKENS.Logger) private readonly logger: Pick<Logger, 'info' | 'error'> = NOOP_LOGGER,
  ) {}

  async execute(input: SendChatMessageInput): Promise<SendChatMessageResult> {
    const startedAt = Date.now();
    this.logger.info('SendChatMessageUseCase.execute started', {
      contentLength: input.content.length,
      rollingWindow: input.rollingWindow ?? DEFAULT_ROLLING_WINDOW,
      topK: DEFAULT_TOP_K,
    });

    const token = await this.secretStore.getSessionToken();
    if (!token) {
      this.logger.error('SendChatMessageUseCase.execute failed', {
        reason: 'missing_session_token',
      });
      throw new AuthError('Please login first.');
    }

    const session = await this.sessionRepo.findByToken(token);
    if (!session) {
      this.logger.error('SendChatMessageUseCase.execute failed', { reason: 'session_not_found' });
      throw new AuthError('Session expired. Please login again.');
    }

    const user = await this.userRepo.findById(session.userId);
    if (!user) {
      this.logger.error('SendChatMessageUseCase.execute failed', {
        reason: 'user_not_found',
        userId: session.userId,
      });
      throw new AuthError('User not found. Please login again.');
    }

    const conversation = await this.conversationRepo.getOrCreateByUserId(user.id);
    const userMessage = await this.messageRepo.create({
      conversationId: conversation.id,
      userId: user.id,
      role: 'user',
      content: input.content,
    });

    const recentConversation = await this.messageRepo.listRecentUserWithAssistantPairs(
      user.id,
      input.rollingWindow ?? DEFAULT_ROLLING_WINDOW,
    );
    this.logger.info('SendChatMessageUseCase rolling window loaded', {
      userId: user.id,
      windowSize: input.rollingWindow ?? DEFAULT_ROLLING_WINDOW,
      messageCount: recentConversation.length,
      messageIds: recentConversation.map((message) => message.id),
    });

    let retrievedContext: RetrievedContext[] = [];
    let warning: string | undefined;
    let shouldFallbackToStatic = false;
    let questionEmbedding: number[] | null = null;

    try {
      questionEmbedding = await this.embeddingService.embedText(input.content);
      retrievedContext = await this.vectorRepo.searchByUser(
        user.id,
        questionEmbedding,
        DEFAULT_TOP_K,
      );
      this.logger.info('SendChatMessageUseCase retrieval completed', {
        userId: user.id,
        retrievedCount: retrievedContext.length,
        retrievedMessageIds: retrievedContext.map((item) => item.messageId),
        retrievedScores: retrievedContext.map((item) => Number(item.score.toFixed(4))),
      });
    } catch {
      warning =
        'Vector retrieval is unavailable (Qdrant or embeddings issue). Continuing with recent conversation only.';
      shouldFallbackToStatic = true;
      this.logger.error('SendChatMessageUseCase retrieval failed, using fallback response', {
        userId: user.id,
      });
    }

    const prompt = this.promptBuilder.build({
      question: input.content,
      recentConversation,
      retrievedContext,
    });

    let answer: string;
    if (shouldFallbackToStatic) {
      answer = QDRANT_FALLBACK_RESPONSE;
    } else {
      answer = await this.llmService.generate(prompt);
    }
    const assistantMessage = await this.messageRepo.create({
      conversationId: conversation.id,
      userId: user.id,
      role: 'assistant',
      content: answer,
    });

    await this.conversationRepo.touch(conversation.id);

    if (questionEmbedding) {
      await this.vectorRepo.upsert(userMessage.id, questionEmbedding, {
        userId: user.id,
        conversationId: conversation.id,
        messageId: userMessage.id,
        role: userMessage.role,
        content: userMessage.content,
        createdAt: userMessage.createdAt,
      });
      this.logger.info('SendChatMessageUseCase indexed user message', {
        userId: user.id,
        messageId: userMessage.id,
      });
    }

    this.logger.info('SendChatMessageUseCase.execute succeeded', {
      userId: user.id,
      conversationId: conversation.id,
      warning: warning ?? null,
      durationMs: Date.now() - startedAt,
    });
    return { userMessage, assistantMessage, warning };
  }

  async executeStream(
    input: SendChatMessageInput,
    onToken: StreamTokenHandler,
  ): Promise<SendChatMessageResult> {
    const startedAt = Date.now();
    this.logger.info('SendChatMessageUseCase.executeStream started', {
      contentLength: input.content.length,
      rollingWindow: input.rollingWindow ?? DEFAULT_ROLLING_WINDOW,
      topK: DEFAULT_TOP_K,
    });

    const token = await this.secretStore.getSessionToken();
    if (!token) {
      this.logger.error('SendChatMessageUseCase.executeStream failed', {
        reason: 'missing_session_token',
      });
      throw new AuthError('Please login first.');
    }

    const session = await this.sessionRepo.findByToken(token);
    if (!session) {
      this.logger.error('SendChatMessageUseCase.executeStream failed', {
        reason: 'session_not_found',
      });
      throw new AuthError('Session expired. Please login again.');
    }

    const user = await this.userRepo.findById(session.userId);
    if (!user) {
      this.logger.error('SendChatMessageUseCase.executeStream failed', {
        reason: 'user_not_found',
        userId: session.userId,
      });
      throw new AuthError('User not found. Please login again.');
    }

    const conversation = await this.conversationRepo.getOrCreateByUserId(user.id);
    const userMessage = await this.messageRepo.create({
      conversationId: conversation.id,
      userId: user.id,
      role: 'user',
      content: input.content,
    });

    const recentConversation = await this.messageRepo.listRecentUserWithAssistantPairs(
      user.id,
      input.rollingWindow ?? DEFAULT_ROLLING_WINDOW,
    );
    this.logger.info('SendChatMessageUseCase stream rolling window loaded', {
      userId: user.id,
      windowSize: input.rollingWindow ?? DEFAULT_ROLLING_WINDOW,
      messageCount: recentConversation.length,
      messageIds: recentConversation.map((message) => message.id),
    });

    let retrievedContext: RetrievedContext[] = [];
    let warning: string | undefined;
    let shouldFallbackToStatic = false;
    let questionEmbedding: number[] | null = null;

    try {
      questionEmbedding = await this.embeddingService.embedText(input.content);
      retrievedContext = await this.vectorRepo.searchByUser(
        user.id,
        questionEmbedding,
        DEFAULT_TOP_K,
      );
      this.logger.info('SendChatMessageUseCase stream retrieval completed', {
        userId: user.id,
        retrievedCount: retrievedContext.length,
        retrievedMessageIds: retrievedContext.map((item) => item.messageId),
        retrievedScores: retrievedContext.map((item) => Number(item.score.toFixed(4))),
      });
    } catch {
      warning =
        'Vector retrieval is unavailable (Qdrant or embeddings issue). Continuing with recent conversation only.';
      shouldFallbackToStatic = true;
      this.logger.error('SendChatMessageUseCase stream retrieval failed, using fallback response', {
        userId: user.id,
      });
    }

    const prompt = this.promptBuilder.build({
      question: input.content,
      recentConversation,
      retrievedContext,
    });

    let answer: string;
    if (shouldFallbackToStatic) {
      answer = QDRANT_FALLBACK_RESPONSE;
      await onToken(answer);
    } else if (typeof this.llmService.streamGenerate === 'function') {
      answer = await this.llmService.streamGenerate(prompt, onToken);
    } else {
      answer = await this.llmService.generate(prompt);
      await onToken(answer);
    }

    const assistantMessage = await this.messageRepo.create({
      conversationId: conversation.id,
      userId: user.id,
      role: 'assistant',
      content: answer,
    });

    await this.conversationRepo.touch(conversation.id);

    if (questionEmbedding) {
      await this.vectorRepo.upsert(userMessage.id, questionEmbedding, {
        userId: user.id,
        conversationId: conversation.id,
        messageId: userMessage.id,
        role: userMessage.role,
        content: userMessage.content,
        createdAt: userMessage.createdAt,
      });
      this.logger.info('SendChatMessageUseCase stream indexed user message', {
        userId: user.id,
        messageId: userMessage.id,
      });
    }

    this.logger.info('SendChatMessageUseCase.executeStream succeeded', {
      userId: user.id,
      conversationId: conversation.id,
      warning: warning ?? null,
      durationMs: Date.now() - startedAt,
    });
    return { userMessage, assistantMessage, warning };
  }
}
