import { z } from 'zod';

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('INIT') }),
  z.object({
    type: z.literal('SIGNUP'),
    payload: z.object({ email: z.string().email(), password: z.string().min(6) }),
  }),
  z.object({
    type: z.literal('LOGIN'),
    payload: z.object({ email: z.string().email(), password: z.string().min(6) }),
  }),
  z.object({
    type: z.literal('SEND_MESSAGE'),
    payload: z.object({ content: z.string().min(1).max(10000) }),
  }),
  z.object({ type: z.literal('LOGOUT') }),
  z.object({ type: z.literal('CLEAR_CHAT') }),
  z.object({ type: z.literal('HYDRATE') }),
]);

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: z.union([z.literal('user'), z.literal('assistant'), z.literal('system')]),
  content: z.string(),
  createdAt: z.string(),
});

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('STATE'),
    payload: z.object({
      route: z.union([z.literal('auth'), z.literal('chat')]),
      userEmail: z.string().nullable(),
      messages: z.array(ChatMessageSchema),
      error: z.string().nullable(),
    }),
  }),
  z.object({ type: z.literal('ACK'), payload: z.object({ message: z.string() }) }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type ChatViewMessage = z.infer<typeof ChatMessageSchema>;

export const SocketClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CHAT_SEND'),
    payload: z.object({ content: z.string().min(1).max(10000) }),
  }),
]);

export const SocketServerMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('CHAT_STREAM_START'),
    payload: z.object({}),
  }),
  z.object({
    type: z.literal('CHAT_STREAM_DELTA'),
    payload: z.object({
      content: z.string(),
    }),
  }),
  z.object({
    type: z.literal('CHAT_STREAM_END'),
    payload: z.object({}),
  }),
  z.object({
    type: z.literal('CHAT_RESULT'),
    payload: z.object({
      route: z.union([z.literal('auth'), z.literal('chat')]),
      userEmail: z.string().nullable(),
      messages: z.array(ChatMessageSchema),
      warning: z.string().nullable(),
      error: z.string().nullable(),
    }),
  }),
]);

export type SocketClientMessage = z.infer<typeof SocketClientMessageSchema>;
export type SocketServerMessage = z.infer<typeof SocketServerMessageSchema>;
