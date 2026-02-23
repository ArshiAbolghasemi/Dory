import { describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { AppServices } from '../../src/compositionRoot';
import { WebSocketServer } from '../../src/infra/chat/WebSocketServer';

type FakeSocket = {
  readyState: number;
  send: ReturnType<typeof vi.fn>;
};

type WebSocketServerPrivate = {
  handleMessage: (socket: FakeSocket, raw: string) => Promise<void>;
};

function createServicesMock(): AppServices {
  return {
    container: {} as never,
    logger: {
      info: vi.fn(),
      error: vi.fn(),
      dispose: vi.fn(),
    },
    rollingWindowSize: 5,
    ensureQdrantCollection: vi.fn(async () => undefined),
    loginUseCase: {} as never,
    signupUseCase: {} as never,
    logoutUseCase: {} as never,
    hydrateUseCase: {
      execute: vi.fn(async () => ({
        route: 'chat' as const,
        userEmail: 'user@example.com',
        messages: [
          {
            id: 'm-1',
            conversationId: 'c-1',
            userId: 'u-1',
            role: 'assistant' as const,
            content: 'hello',
            createdAt: new Date().toISOString(),
          },
        ],
      })),
    } as never,
    sendChatMessageUseCase: {
      execute: vi.fn(async () => ({
        userMessage: {
          id: 'u-msg',
          conversationId: 'c-1',
          userId: 'u-1',
          role: 'user' as const,
          content: 'hi',
          createdAt: new Date().toISOString(),
        },
        assistantMessage: {
          id: 'a-msg',
          conversationId: 'c-1',
          userId: 'u-1',
          role: 'assistant' as const,
          content: 'hello',
          createdAt: new Date().toISOString(),
        },
        warning: undefined,
      })),
      executeStream: vi.fn(async (_input, onToken: (chunk: string) => void | Promise<void>) => {
        await onToken('hel');
        await onToken('lo');
        return {
          userMessage: {
            id: 'u-msg',
            conversationId: 'c-1',
            userId: 'u-1',
            role: 'user' as const,
            content: 'hi',
            createdAt: new Date().toISOString(),
          },
          assistantMessage: {
            id: 'a-msg',
            conversationId: 'c-1',
            userId: 'u-1',
            role: 'assistant' as const,
            content: 'hello',
            createdAt: new Date().toISOString(),
          },
          warning: undefined,
        };
      }),
    } as never,
    clearChatUseCase: {} as never,
    secretStore: {} as never,
  };
}

function createFakeSocket(): FakeSocket {
  return {
    readyState: WebSocket.OPEN,
    send: vi.fn(),
  };
}

function getHandler(server: WebSocketServer): WebSocketServerPrivate['handleMessage'] {
  const instance = server as unknown as WebSocketServerPrivate;
  return instance.handleMessage.bind(instance);
}

describe('WebSocketServer', () => {
  it('returns chat result for CHAT_SEND', async () => {
    const services = createServicesMock();
    const server = new WebSocketServer(services);
    const socket = createFakeSocket();
    const handleMessage = getHandler(server);

    await handleMessage(
      socket,
      JSON.stringify({ type: 'CHAT_SEND', payload: { content: 'hello' } }),
    );

    expect(socket.send).toHaveBeenCalledTimes(5);
    const [startRaw] = socket.send.mock.calls[0] as [string];
    const [delta1Raw] = socket.send.mock.calls[1] as [string];
    const [delta2Raw] = socket.send.mock.calls[2] as [string];
    const [endRaw] = socket.send.mock.calls[3] as [string];
    const [resultRaw] = socket.send.mock.calls[4] as [string];

    const start = JSON.parse(startRaw) as { type: string };
    const delta1 = JSON.parse(delta1Raw) as { type: string; payload: { content: string } };
    const delta2 = JSON.parse(delta2Raw) as { type: string; payload: { content: string } };
    const end = JSON.parse(endRaw) as { type: string };
    const parsed = JSON.parse(resultRaw) as {
      type: string;
      payload: {
        route: string;
        userEmail: string | null;
        messages: unknown[];
        error: string | null;
      };
    };

    expect(start.type).toBe('CHAT_STREAM_START');
    expect(delta1.type).toBe('CHAT_STREAM_DELTA');
    expect(delta1.payload.content).toBe('hel');
    expect(delta2.type).toBe('CHAT_STREAM_DELTA');
    expect(delta2.payload.content).toBe('lo');
    expect(end.type).toBe('CHAT_STREAM_END');
    expect(parsed.type).toBe('CHAT_RESULT');
    expect(parsed.payload.route).toBe('chat');
    expect(parsed.payload.userEmail).toBe('user@example.com');
    expect(parsed.payload.messages.length).toBe(1);
    expect(parsed.payload.error).toBeNull();
  });

  it('returns validation error for invalid payload', async () => {
    const services = createServicesMock();
    const server = new WebSocketServer(services);
    const socket = createFakeSocket();
    const handleMessage = getHandler(server);

    await handleMessage(socket, JSON.stringify({ type: 'UNKNOWN_EVENT' }));

    expect(socket.send).toHaveBeenCalledOnce();
    const [raw] = socket.send.mock.calls[0] as [string];
    const parsed = JSON.parse(raw) as { payload: { error: string | null } };
    expect(parsed.payload.error).toBe('Invalid websocket payload.');
  });
});
