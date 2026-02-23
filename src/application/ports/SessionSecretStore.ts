export interface SessionSecretStore {
  saveSessionToken(token: string): Promise<void>;
  getSessionToken(): Promise<string | null>;
  clearSessionToken(): Promise<void>;
}
