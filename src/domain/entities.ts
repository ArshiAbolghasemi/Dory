export type User = {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

export type Session = {
  id: string;
  userId: string;
  token: string;
  createdAt: string;
  expiresAt: string;
};

export type Conversation = {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type Role = 'user' | 'assistant' | 'system';

export type Message = {
  id: string;
  conversationId: string;
  userId: string;
  role: Role;
  content: string;
  createdAt: string;
};

export type RetrievedContext = {
  messageId: string;
  score: number;
  role: Role;
  content: string;
  createdAt: string;
};
