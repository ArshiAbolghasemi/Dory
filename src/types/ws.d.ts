declare module 'ws' {
  import type { Server } from 'node:http';

  export type RawData = string | Buffer | ArrayBuffer | Buffer[];

  export class WebSocket {
    static readonly OPEN: number;
    readonly readyState: number;
    constructor(address: string);
    on(event: 'message', listener: (data: RawData) => void | Promise<void>): this;
    once(event: 'open' | 'message' | 'error', listener: (...args: unknown[]) => void): this;
    send(data: string): void;
    close(): void;
  }

  export class WebSocketServer {
    constructor(options: { server: Server; path?: string });
    on(event: 'connection', listener: (socket: WebSocket) => void): this;
    close(callback?: () => void): void;
  }
}
