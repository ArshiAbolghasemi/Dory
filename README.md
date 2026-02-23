# Dory Coding Assistant (VS Code Sidebar Extension)

Dory is a VS Code sidebar chat assistant.

## What This Project Does

- Shows an auth screen in the VS Code sidebar.
- Supports user signup and login.
- Switches to chat after authentication.
- Streams assistant responses in real time over a local WebSocket channel.
- Persists users, sessions, conversations, and messages in PostgreSQL.
- Stores semantic vectors in Qdrant for memory retrieval.
- Builds prompts using:
  - rolling recent conversation window
  - semantic search over prior user messages
- Falls back gracefully if OpenAI or Qdrant is unavailable.

## System Overview

The system is split into distinct layers so behavior is testable and maintainable:

- Domain layer: core entities (users, sessions, messages, conversations, retrieved context).
- Application layer: use-cases and service interfaces that define business rules.
- Infrastructure layer: adapters for PostgreSQL, Qdrant, OpenAI, password hashing, and secrets.
- Presentation layer: VS Code webview provider and message bridge.
- UI layer: sidebar frontend running inside webview.

Dependency injection is used so use-cases depend on interfaces, not concrete adapters.

## End-to-End Workflow

### 1) Extension startup

1. Sidebar webview provider is registered immediately so the view is always available.
2. Runtime services initialize:
   - database connection and migration
   - vector store setup
   - websocket chat server
3. Sidebar displays startup state until runtime is ready.
4. After initialization, sidebar hydrates current session state and renders auth or chat.

### 2) Signup flow

1. User enters email/password and presses **Sign up**.
2. Input is validated.
3. Password is hashed using bcrypt.
4. User record is created in PostgreSQL.
5. Session record is created in PostgreSQL.
6. Session token is stored in VS Code SecretStorage.
7. UI is rehydrated and user is routed to chat.

### 3) Login flow

1. User enters email/password and presses **Login**.
2. Credentials are validated:
   - user lookup by email
   - bcrypt password comparison
3. Session record is created in PostgreSQL.
4. Session token is saved in SecretStorage.
5. UI is rehydrated and routed to chat.

### 4) Chat flow (streaming)

1. When chat screen is active, UI opens one WebSocket connection to local extension-host server.
2. User sends a question over socket (`CHAT_SEND`).
3. Server starts processing and emits:
   - `CHAT_STREAM_START`
   - repeated `CHAT_STREAM_DELTA` chunks (token/text chunks)
   - `CHAT_STREAM_END`
4. UI shows a live streaming assistant bubble while chunks arrive.
5. After generation finishes, server sends a final canonical `CHAT_RESULT` snapshot from persisted storage.

If socket is not connected, UI falls back to extension message channel and still processes the question.

## Memory Handling Strategy

Dory combines two memory mechanisms for each question.

### A) Rolling window memory

- Retrieves the latest user+assistant pairs (default window: 5 pairs).
- Keeps immediate local conversation coherence.
- Used every time a new prompt is built.

### B) Semantic memory (vector retrieval)

- Embeds the current user question.
- Searches Qdrant with topK=5 using cosine similarity.
- Applies strict user filter (`userId`) so retrieval is scoped to the same user.
- Retrieved matches are inserted into prompt as relevant prior context.

### What gets embedded and stored

- Current behavior: **only user messages are embedded and indexed** in Qdrant.
- Assistant messages are stored in PostgreSQL, but not embedded.

### Prompt assembly

Prompt includes:

- system instruction:
  - “You are a helpful coding assistant. Provide concise, correct code and explanations.”
- section: `Retrieved context`
- section: `Recent conversation`
- current user question

## Data Persistence Model

### PostgreSQL (canonical source of truth)

Stores:

- users
- sessions
- conversations
- messages

This is the authoritative history used for hydration and chat rendering.

### Qdrant (semantic index)

Collection: `chat_chunks`

Stores user-message vectors with payload metadata:

- userId
- conversationId
- messageId
- role
- content
- createdAt

### Secret storage

Stored in VS Code SecretStorage:

- active session token

This avoids exposing session token in plain project files.

### Webview state persistence

Webview also uses state persistence for UI continuity across redraw/reload.
Canonical chat history still comes from PostgreSQL on hydrate.

## Reliability and Fallback Behavior

- OpenAI calls include retry with bounded backoff (`p-retry`).
- If OpenAI is not available:
  - fallback responder returns friendly static answer
  - messages are still persisted
- If Qdrant retrieval fails:
  - chat continues using rolling window only
  - warning is returned
  - persistence still works

## Logging

Structured logs are emitted for:

- activation/startup phases
- auth actions (signup/login/logout)
- chat lifecycle
- rolling-window retrieval IDs
- semantic retrieval IDs and scores
- websocket events
- OpenAI attempts and retries

Open logs from VS Code Output panel, channel: **Dory**.

## Prerequisites

- Node.js 20+
- Docker + Docker Compose
- VS Code

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
cp .env.example .env
```

3. Set required values in `.env`:

- `OPENAI_API_KEY`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_DB`
- `POSTGRES_HOST`
- `POSTGRES_PORT`
- `QDRANT_URL`

4. Start infrastructure:

```bash
docker compose up -d
```

5. Build:

```bash
npm run build
```

6. Run extension in VS Code:

- open project in VS Code
- press `F5` (Extension Development Host)
- open Dory view from Activity Bar

## Common Commands

- build: `npm run build`
- tests: `npm test`
- lint: `npm run lint`
- full checks: `npm run check`
- format: `npm run format`

## How to Test End-to-End Quickly

1. Start Docker services.
2. Run extension host (`F5`).
3. Sign up with a test account.
4. Ask several coding questions.
5. Observe:
   - streaming response chunks
   - message persistence after reload
   - retrieval behavior improving with more history

## How to Inspect Qdrant Locally

Check collection metadata:

```bash
curl http://localhost:6333/collections/chat_chunks
```

List points with payload:

```bash
curl -X POST http://localhost:6333/collections/chat_chunks/points/scroll \
  -H "Content-Type: application/json" \
  -d '{"limit":10,"with_payload":true,"with_vector":false}'
```

## License

MIT
