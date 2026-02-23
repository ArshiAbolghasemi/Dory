import { createServer, type Server } from 'node:http';
import { WebSocket, WebSocketServer as WsServer, type RawData } from 'ws';
import type { AppServices } from '../../compositionRoot';
import {
  SocketClientMessageSchema,
  type ChatViewMessage,
  type SocketServerMessage,
} from '../../shared/protocol';

export class WebSocketServer {
  private httpServer: Server;
  private wss: WsServer;
  private port: number | null = null;

  constructor(private readonly services: AppServices) {
    this.httpServer = createServer();
    this.wss = new WsServer({ server: this.httpServer, path: '/chat' });

    this.wss.on('connection', (socket: WebSocket) => {
      this.services.logger.info('WebSocket client connected.');
      socket.on('message', async (data: RawData) => {
        await this.handleMessage(socket, data.toString());
      });
    });
  }

  async start(): Promise<number> {
    if (this.port) {
      return this.port;
    }

    await new Promise<void>((resolve, reject) => {
      this.httpServer.once('error', reject);
      this.httpServer.listen(0, '127.0.0.1', () => {
        this.httpServer.off('error', reject);
        resolve();
      });
    });

    const address = this.httpServer.address();
    if (!address || typeof address === 'string') {
      throw new Error('Failed to determine WebSocket server address.');
    }

    this.port = address.port;
    this.services.logger.info('WebSocket chat server started.', { port: this.port });
    return this.port;
  }

  get url(): string {
    if (!this.port) {
      throw new Error('WebSocket server has not started yet.');
    }
    return `ws://127.0.0.1:${this.port}/chat`;
  }

  async stop(): Promise<void> {
    this.services.logger.info('WebSocket server stopping.');
    await new Promise<void>((resolve) => {
      this.wss.close(() => {
        this.httpServer.close(() => resolve());
      });
    });
    this.port = null;
    this.services.logger.info('WebSocket server stopped.');
  }

  private async handleMessage(socket: WebSocket, raw: string): Promise<void> {
    this.services.logger.info('WebSocket message received', { bytes: raw.length });
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      this.services.logger.error('WebSocket payload parse failed');
      this.send(socket, {
        type: 'CHAT_RESULT',
        payload: {
          route: 'auth',
          userEmail: null,
          messages: [],
          warning: null,
          error: 'Invalid websocket payload.',
        },
      });
      return;
    }

    const parsed = SocketClientMessageSchema.safeParse(decoded);
    if (!parsed.success) {
      this.services.logger.error('WebSocket payload validation failed');
      this.send(socket, {
        type: 'CHAT_RESULT',
        payload: {
          route: 'auth',
          userEmail: null,
          messages: [],
          warning: null,
          error: 'Invalid websocket payload.',
        },
      });
      return;
    }

    try {
      const message = parsed.data;
      if (message.type === 'CHAT_SEND') {
        this.services.logger.info('WebSocket CHAT_SEND started', {
          contentLength: message.payload.content.length,
        });
        this.send(socket, {
          type: 'CHAT_STREAM_START',
          payload: {},
        });

        const result = await this.services.sendChatMessageUseCase.executeStream(
          {
            content: message.payload.content,
            rollingWindow: this.services.rollingWindowSize,
          },
          (chunk) => {
            this.send(socket, {
              type: 'CHAT_STREAM_DELTA',
              payload: {
                content: chunk,
              },
            });
          },
        );

        this.send(socket, {
          type: 'CHAT_STREAM_END',
          payload: {},
        });

        const state = await this.services.hydrateUseCase.execute();
        const messages: ChatViewMessage[] = state.messages.map((msg) => ({
          id: msg.id,
          role: msg.role,
          content: msg.content,
          createdAt: msg.createdAt,
        }));

        this.send(socket, {
          type: 'CHAT_RESULT',
          payload: {
            route: state.route,
            userEmail: state.userEmail,
            messages,
            warning: result.warning ?? null,
            error: null,
          },
        });
        this.services.logger.info('WebSocket CHAT_SEND completed', {
          route: state.route,
          messageCount: messages.length,
          warning: result.warning ?? null,
        });
      }
    } catch (error) {
      this.services.logger.error('WebSocket chat failed.', { error: String(error) });
      const state = await this.services.hydrateUseCase.execute();
      const messages: ChatViewMessage[] = state.messages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        createdAt: msg.createdAt,
      }));

      this.send(socket, {
        type: 'CHAT_RESULT',
        payload: {
          route: state.route,
          userEmail: state.userEmail,
          messages,
          warning: null,
          error: error instanceof Error ? error.message : 'Unexpected websocket error.',
        },
      });
    }
  }

  private send(socket: WebSocket, payload: SocketServerMessage): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  }
}
