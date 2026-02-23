import { inject, injectable } from 'tsyringe';
import type { PasswordHasher } from '../ports/PasswordHasher';
import type { SessionSecretStore } from '../ports/SessionSecretStore';
import type { SessionRepo } from '../repositories/SessionRepo';
import type { UserRepo } from '../repositories/UserRepo';
import { TOKENS, SESSION_TTL_MS } from '../../shared/constants';
import { ValidationError } from '../../shared/errors';
import type { Logger } from '../../shared/logger';

const NOOP_LOGGER: Pick<Logger, 'info' | 'error'> = {
  info: () => undefined,
  error: () => undefined,
};

@injectable()
export class SignupUseCase {
  constructor(
    @inject(TOKENS.UserRepo) private readonly userRepo: UserRepo,
    @inject(TOKENS.PasswordHasher) private readonly hasher: PasswordHasher,
    @inject(TOKENS.SessionRepo) private readonly sessionRepo: SessionRepo,
    @inject(TOKENS.SessionSecretStore) private readonly secretStore: SessionSecretStore,
    @inject(TOKENS.Logger) private readonly logger: Pick<Logger, 'info' | 'error'> = NOOP_LOGGER,
  ) {}

  async execute(email: string, password: string): Promise<void> {
    const startedAt = Date.now();
    this.logger.info('SignupUseCase.execute started', { email });
    if (!email || !password || password.length < 6) {
      this.logger.error('SignupUseCase.execute validation failed', {
        email,
        reason: 'invalid_payload',
        passwordLength: password?.length ?? 0,
      });
      throw new ValidationError(
        'Please provide a valid email and a password with at least 6 characters.',
      );
    }

    const existing = await this.userRepo.findByEmail(email);
    if (existing) {
      this.logger.error('SignupUseCase.execute failed', {
        email,
        existingUserId: existing.id,
        reason: 'duplicate_email',
      });
      throw new ValidationError('An account with this email already exists.');
    }

    const hash = await this.hasher.hash(password);
    const user = await this.userRepo.create(email, hash);
    const session = await this.sessionRepo.create(user.id, SESSION_TTL_MS);
    await this.secretStore.saveSessionToken(session.token);
    this.logger.info('SignupUseCase.execute succeeded', {
      email,
      userId: user.id,
      sessionId: session.id,
      durationMs: Date.now() - startedAt,
    });
  }
}
