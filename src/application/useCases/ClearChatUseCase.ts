import { inject, injectable } from 'tsyringe';
import type { ConversationRepo } from '../repositories/ConversationRepo';
import type { MessageRepo } from '../repositories/MessageRepo';
import type { SessionSecretStore } from '../ports/SessionSecretStore';
import type { SessionRepo } from '../repositories/SessionRepo';
import type { VectorRepo } from '../repositories/VectorRepo';
import { TOKENS } from '../../shared/constants';
import type { Logger } from '../../shared/logger';

const NOOP_LOGGER: Pick<Logger, 'info' | 'error'> = {
  info: () => undefined,
  error: () => undefined,
};

@injectable()
export class ClearChatUseCase {
  constructor(
    @inject(TOKENS.SessionSecretStore) private readonly secretStore: SessionSecretStore,
    @inject(TOKENS.SessionRepo) private readonly sessionRepo: SessionRepo,
    @inject(TOKENS.MessageRepo) private readonly messageRepo: MessageRepo,
    @inject(TOKENS.ConversationRepo) private readonly conversationRepo: ConversationRepo,
    @inject(TOKENS.VectorRepo) private readonly vectorRepo: VectorRepo,
    @inject(TOKENS.Logger) private readonly logger: Pick<Logger, 'info' | 'error'> = NOOP_LOGGER,
  ) {}

  async execute(): Promise<void> {
    const startedAt = Date.now();
    this.logger.info('ClearChatUseCase.execute started');
    const token = await this.secretStore.getSessionToken();
    if (!token) {
      this.logger.info('ClearChatUseCase.execute skipped', { reason: 'missing_session_token' });
      return;
    }

    const session = await this.sessionRepo.findByToken(token);
    if (!session) {
      this.logger.info('ClearChatUseCase.execute skipped', { reason: 'invalid_session' });
      return;
    }

    await this.messageRepo.clearByUserId(session.userId);
    await this.vectorRepo.clearByUserId(session.userId);
    await this.conversationRepo.clearByUserId(session.userId);
    this.logger.info('ClearChatUseCase.execute succeeded', {
      userId: session.userId,
      durationMs: Date.now() - startedAt,
    });
  }
}
