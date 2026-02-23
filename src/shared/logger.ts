import * as vscode from 'vscode';

export class Logger {
  private readonly channel: vscode.OutputChannel;

  constructor() {
    this.channel = vscode.window.createOutputChannel('Dory');
  }

  info(message: string, metadata?: Record<string, unknown>): void {
    this.channel.appendLine(this.formatLine('INFO', message, metadata));
  }

  error(message: string, metadata?: Record<string, unknown>): void {
    this.channel.appendLine(this.formatLine('ERROR', message, metadata));
  }

  private formatLine(
    level: 'INFO' | 'ERROR',
    message: string,
    metadata?: Record<string, unknown>,
  ): string {
    const timestamp = new Date().toISOString();
    return `[${level}] ${timestamp} ${message}${metadata ? ` ${JSON.stringify(metadata)}` : ''}`;
  }

  dispose(): void {
    this.channel.dispose();
  }
}
