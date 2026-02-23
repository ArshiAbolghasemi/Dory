import { inject, injectable } from 'tsyringe';
import type { SessionSecretStore } from '../ports/SessionSecretStore';
import type { ConversationRepo } from '../repositories/ConversationRepo';
import type { MessageRepo } from '../repositories/MessageRepo';
import type { SessionRepo } from '../repositories/SessionRepo';
import type { UserRepo } from '../repositories/UserRepo';
import { TOKENS } from '../../shared/constants';
import type { Message } from '../../domain/entities';
import type { Logger } from '../../shared/logger';

export type HydrateResult = {
  route: 'auth' | 'chat';
  userEmail: string | null;
  messages: Message[];
};

const NOOP_LOGGER: Pick<Logger, 'info' | 'error'> = {
  info: () => undefined,
  error: () => undefined,
};

@injectable()
export class HydrateSessionUseCase {
  constructor(
    @inject(TOKENS.SessionSecretStore) private readonly secretStore: SessionSecretStore,
    @inject(TOKENS.SessionRepo) private readonly sessionRepo: SessionRepo,
    @inject(TOKENS.UserRepo) private readonly userRepo: UserRepo,
    @inject(TOKENS.ConversationRepo) private readonly conversationRepo: ConversationRepo,
    @inject(TOKENS.MessageRepo) private readonly messageRepo: MessageRepo,
    @inject(TOKENS.Logger) private readonly logger: Pick<Logger, 'info' | 'error'> = NOOP_LOGGER,
  ) {}

  async execute(): Promise<HydrateResult> {
    const startedAt = Date.now();
    this.logger.info('HydrateSessionUseCase.execute started');
    const token = await this.secretStore.getSessionToken();
    if (!token) {
      this.logger.info('HydrateSessionUseCase.execute resolved auth route', {
        reason: 'missing_session_token',
        durationMs: Date.now() - startedAt,
      });
      return { route: 'auth', userEmail: null, messages: [] };
    }

    const session = await this.sessionRepo.findByToken(token);
    if (!session) {
      await this.secretStore.clearSessionToken();
      this.logger.info('HydrateSessionUseCase.execute resolved auth route', {
        reason: 'invalid_session',
        durationMs: Date.now() - startedAt,
      });
      return { route: 'auth', userEmail: null, messages: [] };
    }

    const user = await this.userRepo.findById(session.userId);
    if (!user) {
      await this.secretStore.clearSessionToken();
      this.logger.info('HydrateSessionUseCase.execute resolved auth route', {
        reason: 'missing_user',
        userId: session.userId,
        durationMs: Date.now() - startedAt,
      });
      return { route: 'auth', userEmail: null, messages: [] };
    }

    const conversation = await this.conversationRepo.getOrCreateByUserId(user.id);
    const messages = await this.messageRepo.listByConversation(conversation.id, 200);
    this.logger.info('HydrateSessionUseCase.execute resolved chat route', {
      userId: user.id,
      conversationId: conversation.id,
      messageCount: messages.length,
      durationMs: Date.now() - startedAt,
    });

    return {
      route: 'chat',
      userEmail: user.email,
      messages,
    };
  }
}
