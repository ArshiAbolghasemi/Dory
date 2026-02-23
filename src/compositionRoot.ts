import * as vscode from 'vscode';
import { container, type DependencyContainer } from 'tsyringe';
import type { VectorRepo } from './application/repositories/VectorRepo';
import { TokenBudgetPromptBuilder } from './application/services/TokenBudgetPromptBuilder';
import type { EmbeddingService } from './application/services/EmbeddingService';
import { ClearChatUseCase } from './application/useCases/ClearChatUseCase';
import { HydrateSessionUseCase } from './application/useCases/HydrateSessionUseCase';
import { LoginUseCase } from './application/useCases/LoginUseCase';
import { LogoutUseCase } from './application/useCases/LogoutUseCase';
import { SendChatMessageUseCase } from './application/useCases/SendChatMessageUseCase';
import { SignupUseCase } from './application/useCases/SignupUseCase';
import { createDatabase } from './infra/db/postgres';
import { FallbackEmbeddingService } from './infra/llm/FallbackEmbeddingService';
import { FallbackResponder } from './infra/llm/FallbackResponder';
import { OpenAiService } from './infra/llm/OpenAiService';
import { ConversationRepository } from './infra/repositories/ConversationRepo';
import { MessageRepository } from './infra/repositories/MessageRepo';
import { SessionRepository } from './infra/repositories/SessionRepo';
import { UserRepository } from './infra/repositories/UserRepo';
import { BcryptPasswordHasher } from './infra/security/BcryptPasswordHasher';
import { VscodeSecretStore } from './infra/security/VscodeSecretStore';
import { QdrantVectorRepo } from './infra/vector/QdrantVectorRepo';
import { DEFAULT_ROLLING_WINDOW, TOKENS } from './shared/constants';
import { Logger } from './shared/logger';

export type AppServices = {
  container: DependencyContainer;
  logger: Logger;
  rollingWindowSize: number;
  ensureQdrantCollection: () => Promise<void>;
  loginUseCase: LoginUseCase;
  signupUseCase: SignupUseCase;
  logoutUseCase: LogoutUseCase;
  hydrateUseCase: HydrateSessionUseCase;
  sendChatMessageUseCase: SendChatMessageUseCase;
  clearChatUseCase: ClearChatUseCase;
  secretStore: VscodeSecretStore;
};

export async function createAppServices(context: vscode.ExtensionContext): Promise<AppServices> {
  const child = container.createChildContainer();
  const logger = new Logger();
  logger.info('Creating app services');
  const db = await createDatabase();
  const secretStore = new VscodeSecretStore(context);

  child.registerInstance(TOKENS.Logger, logger);
  child.registerInstance(TOKENS.SessionSecretStore, secretStore);

  child.registerInstance(TOKENS.UserRepo, new UserRepository(db));
  child.registerInstance(TOKENS.SessionRepo, new SessionRepository(db));
  child.registerInstance(TOKENS.ConversationRepo, new ConversationRepository(db));
  child.registerInstance(TOKENS.MessageRepo, new MessageRepository(db));
  const qdrantUrl = process.env.QDRANT_URL ?? 'http://localhost:6333';
  child.registerInstance(TOKENS.VectorRepo, new QdrantVectorRepo(qdrantUrl));
  child.register(TOKENS.PasswordHasher, { useClass: BcryptPasswordHasher });
  child.register(TOKENS.PromptBuilder, { useClass: TokenBudgetPromptBuilder });

  const apiKey = process.env.OPENAI_API_KEY ?? null;
  if (apiKey) {
    logger.info('OPENAI_API_KEY found, OpenAI service enabled');
    const openAi = new OpenAiService(apiKey, logger);
    child.registerInstance(TOKENS.LlmService, openAi);
    child.registerInstance(TOKENS.EmbeddingService, openAi);
  } else {
    logger.error('OPENAI_API_KEY is not set. Falling back to static responder.');
    child.register(TOKENS.LlmService, { useClass: FallbackResponder });
    child.register(TOKENS.EmbeddingService, { useClass: FallbackEmbeddingService });
  }

  const loginUseCase = child.resolve(LoginUseCase);
  const signupUseCase = child.resolve(SignupUseCase);
  const logoutUseCase = child.resolve(LogoutUseCase);
  const hydrateUseCase = child.resolve(HydrateSessionUseCase);
  const sendChatMessageUseCase = child.resolve(SendChatMessageUseCase);
  const clearChatUseCase = child.resolve(ClearChatUseCase);

  const ensureQdrantCollection = async (): Promise<void> => {
    try {
      const vectorRepo = child.resolve<VectorRepo>(TOKENS.VectorRepo);
      const embeddingService = child.resolve<EmbeddingService>(TOKENS.EmbeddingService);
      await vectorRepo.ensureCollection(embeddingService.vectorSize);
      logger.info('Qdrant collection ensured.');
    } catch (error) {
      logger.error('Qdrant initialization failed.', { error: String(error) });
    }
  };

  const configuredRollingWindow =
    vscode.workspace.getConfiguration('dory').get<number>('rollingWindowSize') ??
    DEFAULT_ROLLING_WINDOW;
  logger.info('App services created', {
    qdrantUrl,
    rollingWindowSize: configuredRollingWindow,
    llmProvider: apiKey ? 'openai' : 'fallback',
  });

  return {
    container: child,
    logger,
    rollingWindowSize: configuredRollingWindow,
    ensureQdrantCollection,
    loginUseCase,
    signupUseCase,
    logoutUseCase,
    hydrateUseCase,
    sendChatMessageUseCase,
    clearChatUseCase,
    secretStore,
  };
}
