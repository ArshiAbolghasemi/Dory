import './main.css';
import {
  SocketServerMessageSchema,
  ServerMessageSchema,
  type ClientMessage,
  type SocketClientMessage,
  type ServerMessage,
} from '../shared/protocol';

declare function acquireVsCodeApi(): {
  postMessage: (message: ClientMessage) => void;
  getState: () => UiState | undefined;
  setState: (state: UiState) => void;
};

type UiState = {
  route: 'auth' | 'chat';
  userEmail: string | null;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    createdAt: string;
  }>;
  error: string | null;
  streamingAssistantText: string | null;
};

const vscode = acquireVsCodeApi();
const appElement = document.getElementById('app');
const socketUrl = document.body.dataset.socketUrl;
let chatSocket: WebSocket | null = null;

if (!appElement) {
  throw new Error('App root not found.');
}
const app: HTMLElement = appElement;

const state: UiState =
  vscode.getState() ??
  ({
    route: 'auth',
    userEmail: null,
    messages: [],
    error: null,
    streamingAssistantText: null,
  } satisfies UiState);

function post(message: ClientMessage): void {
  vscode.postMessage(message);
}

function postSocket(message: SocketClientMessage): void {
  if (chatSocket && chatSocket.readyState === WebSocket.OPEN) {
    chatSocket.send(JSON.stringify(message));
    return;
  }

  state.error = 'Realtime socket is not connected. Retrying over extension channel.';
  post({ type: 'SEND_MESSAGE', payload: { content: message.payload.content } });
}

function persist(): void {
  vscode.setState(state);
}

function render(): void {
  app.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'layout';

  if (state.route === 'auth') {
    root.appendChild(renderAuth());
  } else {
    root.appendChild(renderChat());
  }

  app.appendChild(root);
  persist();

  if (state.route === 'chat') {
    ensureSocketConnected();
  } else {
    closeSocket();
  }
}

function renderAuth(): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.className = 'panel auth';

  const title = document.createElement('h1');
  title.textContent = 'Dory Assistant';

  const subtitle = document.createElement('p');
  subtitle.className = 'muted';
  subtitle.textContent = 'Enter your credentials, then choose Sign up or Login.';

  const form = document.createElement('form');
  form.className = 'form';

  const email = document.createElement('input');
  email.type = 'email';
  email.required = true;
  email.placeholder = 'Email';

  const password = document.createElement('input');
  password.type = 'password';
  password.required = true;
  password.minLength = 6;
  password.placeholder = 'Password';

  const actions = document.createElement('div');
  actions.className = 'auth-actions';

  const signup = document.createElement('button');
  signup.type = 'button';
  signup.textContent = 'Sign up';
  signup.onclick = () => {
    post({
      type: 'SIGNUP',
      payload: { email: email.value.trim(), password: password.value },
    });
  };

  const login = document.createElement('button');
  login.type = 'button';
  login.textContent = 'Login';
  login.onclick = () => {
    post({
      type: 'LOGIN',
      payload: { email: email.value.trim(), password: password.value },
    });
  };

  actions.append(signup, login);
  form.append(email, password, actions);
  wrapper.append(title, subtitle, form);

  if (state.error) {
    wrapper.appendChild(renderError(state.error));
  }

  return wrapper;
}

function renderChat(): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.className = 'panel chat';

  const header = document.createElement('div');
  header.className = 'chat-header';

  const title = document.createElement('h1');
  title.textContent = 'Dory Chat';

  const email = document.createElement('span');
  email.className = 'muted';
  email.textContent = state.userEmail ?? '';

  const actions = document.createElement('div');
  actions.className = 'actions';

  const clear = document.createElement('button');
  clear.textContent = 'Clear';
  clear.onclick = () => post({ type: 'CLEAR_CHAT' });

  const logout = document.createElement('button');
  logout.textContent = 'Logout';
  logout.onclick = () => post({ type: 'LOGOUT' });

  actions.append(clear, logout);
  header.append(title, email, actions);

  const messages = document.createElement('div');
  messages.className = 'messages';

  for (const message of state.messages) {
    const bubble = document.createElement('article');
    bubble.className = `bubble ${message.role}`;

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${message.role} • ${new Date(message.createdAt).toLocaleTimeString()}`;

    const content = document.createElement('pre');
    content.className = 'content';
    content.textContent = message.content;

    bubble.append(meta, content);
    messages.appendChild(bubble);
  }

  if (state.streamingAssistantText !== null) {
    const bubble = document.createElement('article');
    bubble.className = 'bubble assistant';

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `assistant • ${new Date().toLocaleTimeString()} • streaming`;

    const content = document.createElement('pre');
    content.className = 'content';
    content.textContent = state.streamingAssistantText || '...';

    bubble.append(meta, content);
    messages.appendChild(bubble);
  }

  const composer = document.createElement('form');
  composer.className = 'composer';

  const input = document.createElement('textarea');
  input.required = true;
  input.placeholder = 'Ask a coding question...';
  input.rows = 3;

  const send = document.createElement('button');
  send.type = 'submit';
  send.textContent = 'Send';

  composer.append(input, send);
  composer.onsubmit = (event) => {
    event.preventDefault();
    const content = input.value.trim();
    if (!content) return;
    postSocket({ type: 'CHAT_SEND', payload: { content } });
    input.value = '';
  };

  wrapper.append(header, messages);
  if (state.error) {
    wrapper.appendChild(renderError(state.error));
  }
  wrapper.appendChild(composer);

  return wrapper;
}

function renderError(message: string): HTMLElement {
  const error = document.createElement('p');
  error.className = 'error';
  error.textContent = message;
  return error;
}

window.addEventListener('message', (event: MessageEvent<ServerMessage>) => {
  const parsed = ServerMessageSchema.safeParse(event.data);
  if (!parsed.success) {
    return;
  }
  const message = parsed.data;
  if (message.type === 'STATE') {
    state.route = message.payload.route;
    state.userEmail = message.payload.userEmail;
    state.messages = message.payload.messages;
    state.streamingAssistantText = null;
    state.error = message.payload.error;
    render();
  }
});

function ensureSocketConnected(): void {
  if (!socketUrl || chatSocket) {
    return;
  }

  chatSocket = new WebSocket(socketUrl);
  chatSocket.onmessage = (event: MessageEvent<string>) => {
    let decoded: unknown;
    try {
      decoded = JSON.parse(event.data);
    } catch {
      return;
    }
    const parsed = SocketServerMessageSchema.safeParse(decoded);
    if (!parsed.success) {
      return;
    }

    const message = parsed.data;
    if (message.type === 'CHAT_RESULT') {
      state.route = message.payload.route;
      state.userEmail = message.payload.userEmail;
      state.messages = message.payload.messages;
      state.streamingAssistantText = null;
      state.error = message.payload.error ?? message.payload.warning;
      render();
      return;
    }

    if (message.type === 'CHAT_STREAM_START') {
      state.streamingAssistantText = '';
      state.error = null;
      render();
      return;
    }

    if (message.type === 'CHAT_STREAM_DELTA') {
      state.streamingAssistantText = (state.streamingAssistantText ?? '') + message.payload.content;
      render();
      return;
    }

    if (message.type === 'CHAT_STREAM_END') {
      render();
    }
  };

  chatSocket.onclose = () => {
    chatSocket = null;
  };
}

function closeSocket(): void {
  if (chatSocket) {
    chatSocket.close();
    chatSocket = null;
  }
}

window.addEventListener('beforeunload', () => {
  closeSocket();
});

post({ type: 'INIT' });
render();
