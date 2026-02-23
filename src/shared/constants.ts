export const TOKENS = {
  UserRepo: 'UserRepo',
  SessionRepo: 'SessionRepo',
  ConversationRepo: 'ConversationRepo',
  MessageRepo: 'MessageRepo',
  VectorRepo: 'VectorRepo',
  PasswordHasher: 'PasswordHasher',
  SessionSecretStore: 'SessionSecretStore',
  LlmService: 'LlmService',
  EmbeddingService: 'EmbeddingService',
  PromptBuilder: 'PromptBuilder',
  Logger: 'Logger',
} as const;

export const CHAT_COLLECTION = 'chat_chunks';
export const DEFAULT_ROLLING_WINDOW = 5;
export const DEFAULT_TOP_K = 5;
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;
