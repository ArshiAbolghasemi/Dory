import * as vscode from 'vscode';
import { injectable } from 'tsyringe';
import type { SessionSecretStore } from '../../application/ports/SessionSecretStore';

const SESSION_TOKEN_KEY = 'dory.sessionToken';

@injectable()
export class VscodeSecretStore implements SessionSecretStore {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async saveSessionToken(token: string): Promise<void> {
    await this.context.secrets.store(SESSION_TOKEN_KEY, token);
  }

  async getSessionToken(): Promise<string | null> {
    const token = await this.context.secrets.get(SESSION_TOKEN_KEY);
    return token ?? null;
  }

  async clearSessionToken(): Promise<void> {
    await this.context.secrets.delete(SESSION_TOKEN_KEY);
  }
}
