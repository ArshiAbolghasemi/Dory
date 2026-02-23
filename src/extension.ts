import 'reflect-metadata';
import * as path from 'path';
import * as vscode from 'vscode';
import dotenv from 'dotenv';
import type { AppServices } from './compositionRoot';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  console.log('[Dory] activate() called');
  dotenv.config({ path: path.join(context.extensionPath, '.env') });

  const { SidebarViewProvider } = await import('./presentation/webview/SidebarViewProvider');
  const provider = new SidebarViewProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SidebarViewProvider.viewType, provider),
    vscode.commands.registerCommand('dory.setApiKey', async () => {
      servicesRef?.logger.info('Command invoked', { command: 'dory.setApiKey' });
      vscode.window.showInformationMessage(
        'Dory now reads OPENAI_API_KEY from environment variables. Set it in your shell or launch config, then reload VS Code.',
      );
    }),
  );

  let servicesRef: AppServices | null = null;

  context.subscriptions.push(
    vscode.commands.registerCommand('dory.logout', async () => {
      servicesRef?.logger.info('Command invoked', { command: 'dory.logout' });
      if (!servicesRef) {
        vscode.window.showWarningMessage('Dory is still initializing. Please wait.');
        return;
      }
      await servicesRef.logoutUseCase.execute();
      await provider.hydrate();
      vscode.window.showInformationMessage('Logged out.');
    }),
    vscode.commands.registerCommand('dory.clearChat', async () => {
      servicesRef?.logger.info('Command invoked', { command: 'dory.clearChat' });
      if (!servicesRef) {
        vscode.window.showWarningMessage('Dory is still initializing. Please wait.');
        return;
      }
      await servicesRef.clearChatUseCase.execute();
      await provider.hydrate();
      vscode.window.showInformationMessage('Chat history cleared.');
    }),
  );

  let socketServer: {
    start: () => Promise<number>;
    stop: () => Promise<void>;
    url: string;
  } | null = null;

  context.subscriptions.push({
    dispose: () => {
      if (socketServer) {
        void socketServer.stop();
      }
      if (servicesRef) {
        servicesRef.logger.dispose();
      }
    },
  });

  try {
    console.log('[Dory] Loading runtime dependencies...');
    const [{ createAppServices }, { WebSocketServer }] = await Promise.all([
      import('./compositionRoot'),
      import('./infra/chat/WebSocketServer'),
    ]);

    console.log('[Dory] Creating services...');
    const services = await createAppServices(context);
    servicesRef = services;
    services.logger.info('Extension runtime initialization started');
    const wsServer = new WebSocketServer(services);
    socketServer = wsServer;
    await wsServer.start();
    provider.setRuntime(services, wsServer.url);

    await services.ensureQdrantCollection();
    await provider.hydrate();
    services.logger.info('Extension runtime initialization completed');
    console.log('[Dory] activate() completed successfully');
  } catch (error) {
    const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
    console.error('Dory activation failed:', message);

    provider.setError(message);

    vscode.window.showErrorMessage('Dory failed to start. Open the Dory sidebar for details.');
  }
}

export function deactivate(): void {
  // No-op.
}
