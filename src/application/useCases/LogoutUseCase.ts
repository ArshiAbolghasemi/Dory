import { inject, injectable } from 'tsyringe';
import type { SessionSecretStore } from '../ports/SessionSecretStore';
import type { SessionRepo } from '../repositories/SessionRepo';
import { TOKENS } from '../../shared/constants';
import type { Logger } from '../../shared/logger';

const NOOP_LOGGER: Pick<Logger, 'info' | 'error'> = {
  info: () => undefined,
  error: () => undefined,
};

@injectable()
export class LogoutUseCase {
  constructor(
    @inject(TOKENS.SessionRepo) private readonly sessionRepo: SessionRepo,
    @inject(TOKENS.SessionSecretStore) private readonly secretStore: SessionSecretStore,
    @inject(TOKENS.Logger) private readonly logger: Pick<Logger, 'info' | 'error'> = NOOP_LOGGER,
  ) {}

  async execute(): Promise<void> {
    const startedAt = Date.now();
    this.logger.info('LogoutUseCase.execute started');
    const token = await this.secretStore.getSessionToken();
    if (token) {
      await this.sessionRepo.deleteByToken(token);
      this.logger.info('LogoutUseCase session deleted from repository');
    }
    await this.secretStore.clearSessionToken();
    this.logger.info('LogoutUseCase.execute succeeded', { durationMs: Date.now() - startedAt });
  }
}
