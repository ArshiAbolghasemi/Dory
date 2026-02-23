import type * as vscode from 'vscode';

export class ErrorSidebarViewProvider implements vscode.WebviewViewProvider {
  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly errorMessage: string,
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    webviewView.webview.options = {
      enableScripts: false,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = this.renderHtml(webviewView.webview);
  }

  private renderHtml(webview: vscode.Webview): string {
    const escaped = this.escapeHtml(this.errorMessage);

    return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src ${webview.cspSource};"
    />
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
      h2 {
        margin-top: 0;
        font-size: 14px;
      }
      pre {
        white-space: pre-wrap;
        word-break: break-word;
        color: var(--vscode-errorForeground);
        margin: 0;
      }
      p {
        color: var(--vscode-descriptionForeground);
      }
    </style>
    <title>Dory Startup Error</title>
  </head>
  <body>
    <div class="card">
      <h2>Dory failed to start</h2>
      <p>Check your environment and extension host logs.</p>
      <pre>${escaped}</pre>
    </div>
  </body>
</html>`;
  }

  private escapeHtml(input: string): string {
    return input
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }
}
