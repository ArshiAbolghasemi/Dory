import type * as vscode from 'vscode';
import type { AppServices } from '../../compositionRoot';
import {
  ClientMessageSchema,
  type ChatViewMessage,
  type ServerMessage,
} from '../../shared/protocol';
import { getNonce, getWebviewHtml } from './html';

export class SidebarViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'dory.sidebarView';
  private view?: vscode.WebviewView;
  private services?: AppServices;
  private socketUrl?: string;
  private didBindHandlers = false;

  constructor(private readonly extensionUri: vscode.Uri) {}

  setRuntime(services: AppServices, socketUrl: string): void {
    this.services = services;
    this.socketUrl = socketUrl;
    this.services.logger.info('Sidebar runtime attached', { socketUrl });
    if (this.view) {
      this.initializeInteractiveView(this.view);
      void this.hydrate();
    }
  }

  setError(message: string): void {
    if (!this.view) {
      return;
    }
    this.services?.logger.error('Sidebar setError called', { message });
    this.view.webview.html = this.renderStaticHtml('Dory failed to initialize', message);
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    this.services?.logger.info('Sidebar webview resolved');
    this.initializeInteractiveView(webviewView);
  }

  private initializeInteractiveView(webviewView: vscode.WebviewView): void {
    if (!this.services || !this.socketUrl) {
      this.services?.logger.info('Sidebar rendering startup page');
      webviewView.webview.html = this.renderStaticHtml(
        'Starting Dory...',
        'Initializing services.',
      );
      return;
    }

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = getWebviewHtml(
      webviewView.webview,
      this.extensionUri,
      getNonce(),
      this.socketUrl,
    );

    if (this.didBindHandlers) {
      return;
    }

    this.didBindHandlers = true;
    webviewView.webview.onDidReceiveMessage(async (raw: unknown) => {
      const parsed = ClientMessageSchema.safeParse(raw);
      if (!parsed.success) {
        this.services?.logger.error('Sidebar received invalid UI message payload');
        this.postState('auth', null, [], 'Invalid request payload from UI.');
        return;
      }

      const message = parsed.data;
      try {
        const services = this.services;
        if (!services) {
          this.postState('auth', null, [], 'Dory is still initializing. Please wait.');
          return;
        }
        services.logger.info('Sidebar received UI action', { action: message.type });

        switch (message.type) {
          case 'INIT':
          case 'HYDRATE': {
            await this.hydrate();
            break;
          }
          case 'SIGNUP': {
            await services.signupUseCase.execute(message.payload.email, message.payload.password);
            await this.hydrate();
            break;
          }
          case 'LOGIN': {
            await services.loginUseCase.execute(message.payload.email, message.payload.password);
            await this.hydrate();
            break;
          }
          case 'SEND_MESSAGE': {
            const result = await services.sendChatMessageUseCase.execute({
              content: message.payload.content,
              rollingWindow: services.rollingWindowSize,
            });
            await this.hydrate(result.warning);
            break;
          }
          case 'LOGOUT': {
            await services.logoutUseCase.execute();
            await this.hydrate();
            break;
          }
          case 'CLEAR_CHAT': {
            await services.clearChatUseCase.execute();
            await this.hydrate();
            break;
          }
        }
        services.logger.info('Sidebar action completed', { action: message.type });
      } catch (error) {
        this.services?.logger.error('Webview action failed', {
          error: String(error),
          action: message.type,
        });
        await this.hydrate(error instanceof Error ? error.message : 'Unexpected error.');
      }
    });
  }

  async hydrate(error?: string): Promise<void> {
    if (!this.services) {
      this.postState('auth', null, [], error ?? 'Dory is still initializing. Please wait.');
      return;
    }

    this.services.logger.info('Sidebar hydrate started', { warningOrError: error ?? null });
    const state = await this.services.hydrateUseCase.execute();
    const messages: ChatViewMessage[] = state.messages.map((msg) => ({
      id: msg.id,
      role: msg.role,
      content: msg.content,
      createdAt: msg.createdAt,
    }));

    this.services.logger.info('Sidebar hydrate completed', {
      route: state.route,
      userEmail: state.userEmail,
      messageCount: messages.length,
    });
    this.postState(state.route, state.userEmail, messages, error ?? null);
  }

  private postState(
    route: 'auth' | 'chat',
    userEmail: string | null,
    messages: ChatViewMessage[],
    error: string | null,
  ): void {
    this.postMessage({
      type: 'STATE',
      payload: { route, userEmail, messages, error },
    });
  }

  private postMessage(message: ServerMessage): void {
    this.view?.webview.postMessage(message);
  }

  private renderStaticHtml(title: string, message: string): string {
    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      body {
        font-family: var(--vscode-font-family);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        padding: 12px;
      }
      .card {
        border: 1px solid var(--vscode-panel-border);
        border-radius: 8px;
        padding: 12px;
        background: var(--vscode-editorWidget-background);
      }
      h2 { margin-top: 0; font-size: 14px; }
      p { color: var(--vscode-descriptionForeground); white-space: pre-wrap; }
    </style>
    <title>${title}</title>
  </head>
  <body>
    <div class="card">
      <h2>${title}</h2>
      <p>${message}</p>
    </div>
  </body>
</html>`;
  }
}
