import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { LoginUseCase } from '../../src/application/useCases/LoginUseCase';
import type { UserRepo } from '../../src/application/repositories/UserRepo';
import type { PasswordHasher } from '../../src/application/ports/PasswordHasher';
import type { SessionRepo } from '../../src/application/repositories/SessionRepo';
import type { SessionSecretStore } from '../../src/application/ports/SessionSecretStore';

function createSut() {
  const userRepo: UserRepo = {
    create: vi.fn(),
    findByEmail: vi.fn(),
    findById: vi.fn(),
  };

  const hasher: PasswordHasher = {
    hash: vi.fn(),
    compare: vi.fn(),
  };

  const sessionRepo: SessionRepo = {
    create: vi.fn(),
    findByToken: vi.fn(),
    deleteByToken: vi.fn(),
  };

  const secretStore: SessionSecretStore = {
    saveSessionToken: vi.fn(),
    getSessionToken: vi.fn(),
    clearSessionToken: vi.fn(),
  };

  const useCase = new LoginUseCase(userRepo, hasher, sessionRepo, secretStore);
  return { useCase, userRepo, hasher, sessionRepo, secretStore };
}

describe('LoginUseCase', () => {
  it('logs in with valid credentials and stores session token', async () => {
    const { useCase, userRepo, hasher, sessionRepo, secretStore } = createSut();
    vi.mocked(userRepo.findByEmail).mockResolvedValue({
      id: 'u1',
      email: 'user@example.com',
      passwordHash: 'hash',
      createdAt: new Date().toISOString(),
    });
    vi.mocked(hasher.compare).mockResolvedValue(true);
    vi.mocked(sessionRepo.create).mockResolvedValue({
      id: 's1',
      userId: 'u1',
      token: 'token-1',
      createdAt: new Date().toISOString(),
      expiresAt: new Date().toISOString(),
    });

    await useCase.execute('user@example.com', '123456');

    expect(sessionRepo.create).toHaveBeenCalledOnce();
    expect(secretStore.saveSessionToken).toHaveBeenCalledWith('token-1');
  });

  it('throws on invalid credentials', async () => {
    const { useCase, userRepo } = createSut();
    vi.mocked(userRepo.findByEmail).mockResolvedValue(null);

    await expect(useCase.execute('nope@example.com', '123456')).rejects.toThrow(
      'Invalid email or password',
    );
  });
});
