import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { SendChatMessageUseCase } from '../../src/application/useCases/SendChatMessageUseCase';
import type { SessionSecretStore } from '../../src/application/ports/SessionSecretStore';
import type { SessionRepo } from '../../src/application/repositories/SessionRepo';
import type { UserRepo } from '../../src/application/repositories/UserRepo';
import type { ConversationRepo } from '../../src/application/repositories/ConversationRepo';
import type { MessageRepo } from '../../src/application/repositories/MessageRepo';
import type { VectorRepo } from '../../src/application/repositories/VectorRepo';
import type { EmbeddingService } from '../../src/application/services/EmbeddingService';
import type { PromptBuilder } from '../../src/application/services/PromptBuilder';
import type { LlmService } from '../../src/application/services/LlmService';

function createSut() {
  const secretStore: SessionSecretStore = {
    saveSessionToken: vi.fn(),
    getSessionToken: vi.fn(),
    clearSessionToken: vi.fn(),
  };

  const sessionRepo: SessionRepo = {
    create: vi.fn(),
    findByToken: vi.fn(),
    deleteByToken: vi.fn(),
  };

  const userRepo: UserRepo = {
    create: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
  };

  const conversationRepo: ConversationRepo = {
    getOrCreateByUserId: vi.fn(),
    touch: vi.fn(),
    clearByUserId: vi.fn(),
  };

  const messageRepo: MessageRepo = {
    create: vi.fn(),
    listByConversation: vi.fn(),
    listRecentUserWithAssistantPairs: vi.fn(),
    clearByUserId: vi.fn(),
  };

  const vectorRepo: VectorRepo = {
    ensureCollection: vi.fn(),
    upsert: vi.fn(),
    searchByUser: vi.fn(),
    clearByUserId: vi.fn(),
  };

  const embeddingService: EmbeddingService = {
    vectorSize: 1536,
    embedText: vi.fn(),
  };

  const promptBuilder: PromptBuilder = {
    build: vi.fn(),
  };

  const llmService: LlmService = {
    generate: vi.fn(),
  };

  const useCase = new SendChatMessageUseCase(
    secretStore,
    sessionRepo,
    userRepo,
    conversationRepo,
    messageRepo,
    vectorRepo,
    embeddingService,
    promptBuilder,
    llmService,
  );

  return {
    useCase,
    secretStore,
    sessionRepo,
    userRepo,
    conversationRepo,
    messageRepo,
    vectorRepo,
    embeddingService,
    promptBuilder,
    llmService,
  };
}

describe('SendChatMessageUseCase', () => {
  it('uses rolling window and retrieval in prompt generation', async () => {
    const {
      useCase,
      secretStore,
      sessionRepo,
      userRepo,
      conversationRepo,
      messageRepo,
      vectorRepo,
      embeddingService,
      promptBuilder,
      llmService,
    } = createSut();

    vi.mocked(secretStore.getSessionToken).mockResolvedValue('token-1');
    vi.mocked(sessionRepo.findByToken).mockResolvedValue({
      id: 's1',
      userId: 'u1',
      token: 'token-1',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1000).toISOString(),
    });
    vi.mocked(userRepo.findById).mockResolvedValue({
      id: 'u1',
      email: 'user@example.com',
      passwordHash: 'hash',
      createdAt: new Date().toISOString(),
    });
    vi.mocked(conversationRepo.getOrCreateByUserId).mockResolvedValue({
      id: 'c1',
      userId: 'u1',
      title: 'Main Chat',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    vi.mocked(messageRepo.create)
      .mockResolvedValueOnce({
        id: 'm-user',
        conversationId: 'c1',
        userId: 'u1',
        role: 'user',
        content: 'question',
        createdAt: new Date().toISOString(),
      })
      .mockResolvedValueOnce({
        id: 'm-assistant',
        conversationId: 'c1',
        userId: 'u1',
        role: 'assistant',
        content: 'answer',
        createdAt: new Date().toISOString(),
      });

    vi.mocked(messageRepo.listRecentUserWithAssistantPairs).mockResolvedValue([
      {
        id: 'm-1',
        conversationId: 'c1',
        userId: 'u1',
        role: 'user',
        content: 'prev q',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'm-2',
        conversationId: 'c1',
        userId: 'u1',
        role: 'assistant',
        content: 'prev a',
        createdAt: new Date().toISOString(),
      },
    ]);

    vi.mocked(embeddingService.embedText).mockResolvedValueOnce([0.1, 0.2]);

    vi.mocked(vectorRepo.searchByUser).mockResolvedValue([
      {
        messageId: 'm-old',
        score: 0.8,
        role: 'assistant',
        content: 'related old answer',
        createdAt: new Date().toISOString(),
      },
    ]);

    vi.mocked(promptBuilder.build).mockReturnValue('prompt');
    vi.mocked(llmService.generate).mockResolvedValue('answer');

    const result = await useCase.execute({ content: 'question', rollingWindow: 5 });

    expect(messageRepo.listRecentUserWithAssistantPairs).toHaveBeenCalledWith('u1', 5);
    expect(vectorRepo.searchByUser).toHaveBeenCalledWith('u1', [0.1, 0.2], 5);
    expect(promptBuilder.build).toHaveBeenCalledWith(
      expect.objectContaining({
        question: 'question',
      }),
    );
    expect(result.assistantMessage.content).toBe('answer');
    expect(vectorRepo.upsert).toHaveBeenCalledTimes(1);
  });
});
