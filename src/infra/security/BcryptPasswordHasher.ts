import bcrypt from 'bcryptjs';
import { injectable } from 'tsyringe';
import type { PasswordHasher } from '../../application/ports/PasswordHasher';

@injectable()
export class BcryptPasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return bcrypt.hash(password, 10);
  }

  async compare(plainText: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plainText, hash);
  }
}
