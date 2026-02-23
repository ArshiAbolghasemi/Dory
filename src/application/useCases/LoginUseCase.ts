import { inject, injectable } from 'tsyringe';
import type { PasswordHasher } from '../ports/PasswordHasher';
import type { SessionSecretStore } from '../ports/SessionSecretStore';
import type { SessionRepo } from '../repositories/SessionRepo';
import type { UserRepo } from '../repositories/UserRepo';
import { TOKENS, SESSION_TTL_MS } from '../../shared/constants';
import { AuthError, ValidationError } from '../../shared/errors';
import type { Logger } from '../../shared/logger';

const NOOP_LOGGER: Pick<Logger, 'info' | 'error'> = {
  info: () => undefined,
  error: () => undefined,
};

@injectable()
export class LoginUseCase {
  constructor(
    @inject(TOKENS.UserRepo) private readonly userRepo: UserRepo,
    @inject(TOKENS.PasswordHasher) private readonly hasher: PasswordHasher,
    @inject(TOKENS.SessionRepo) private readonly sessionRepo: SessionRepo,
    @inject(TOKENS.SessionSecretStore) private readonly secretStore: SessionSecretStore,
    @inject(TOKENS.Logger) private readonly logger: Pick<Logger, 'info' | 'error'> = NOOP_LOGGER,
  ) {}

  async execute(email: string, password: string): Promise<void> {
    const startedAt = Date.now();
    this.logger.info('LoginUseCase.execute started', { email });
    if (!email || !password) {
      this.logger.error('LoginUseCase.execute validation failed', {
        email,
        reason: 'missing_credentials',
      });
      throw new ValidationError('Email and password are required.');
    }

    const user = await this.userRepo.findByEmail(email);
    if (!user) {
      this.logger.error('LoginUseCase.execute failed', { email, reason: 'user_not_found' });
      throw new AuthError('Invalid email or password.');
    }

    const valid = await this.hasher.compare(password, user.passwordHash);
    if (!valid) {
      this.logger.error('LoginUseCase.execute failed', {
        email,
        userId: user.id,
        reason: 'invalid_password',
      });
      throw new AuthError('Invalid email or password.');
    }

    const session = await this.sessionRepo.create(user.id, SESSION_TTL_MS);
    await this.secretStore.saveSessionToken(session.token);
    this.logger.info('LoginUseCase.execute succeeded', {
      email,
      userId: user.id,
      sessionId: session.id,
      durationMs: Date.now() - startedAt,
    });
  }
}
