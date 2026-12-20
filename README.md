# ZENIA AI Chatbot API — End-to-End Integration Examples

Integrate **ZENIA** into your website, SaaS application, CRM, customer support portal or internal business application. This repository demonstrates how a backend can connect a custom chat interface to ZENIA's REST API, ground answers in an indexed website's knowledge, continue native conversations, retrieve citations and connect visitors with human operators.

[ZENIA website](https://buildbot.ro/en) · [API documentation](https://buildbot.ro/en/docs/api-access) · [AI agents](https://buildbot.ro/en/ai-agents) · [Advanced RAG and Business Identity](https://buildbot.ro/en/docs/advanced-rag-business-identity) · [Română](README.ro.md)

## Live Integration Example

A custom AI chat interface powered by the ZENIA REST API,
using PROVEN's indexed business knowledge.
![ZENIA AI Platform](assets/git_repo_en.png)

## What is ZENIA?

ZENIA is an AI chatbot and AI agent platform for customer support, sales and business knowledge access. Its Advanced Retrieval-Augmented Generation (RAG) uses indexed website content and available knowledge sources to provide context-aware answers. ZENIA also supports human-in-the-loop workflows: an operator can take over a conversation and return control to the AI when appropriate.

This is a **client integration reference**, not the ZENIA platform source code or a standalone AI model. The samples use the documented native domain API. They do not require your own LLM API key.

## What this repository demonstrates

| Example | What it covers |
| --- | --- |
| [Read-only API check](examples/check.mjs) | Bearer authentication, scopes, indexed domain and current usage |
| [Native chat backend](lib/zenia.mjs) | Server-side REST client, private participant subject, conversation continuity, stable operation IDs and explicit recovery |
| [Browser-to-backend demo](examples/web/) | Custom web chat, AI answers, citations, history, new conversations and retrying an ambiguous operation |
| [Realtime and Human Handoff](examples/realtime/) | Server-side Socket.IO, conversation subscriptions, reconnect, human intervention request/cancel and resume AI |
| [Offline end-to-end integration test](tests/e2e.test.mjs) | Simulated upstream API, browser-facing backend, follow-up, archives, participant isolation and lost-response recovery |

## Architecture

```mermaid
flowchart LR
    A["Customer application / chat UI"] --> B["Your backend"]
    B -->|"REST API"| C["ZENIA"]
    B <-->|"Socket.IO realtime (optional)"| C
    C --> D["Indexed knowledge / Advanced RAG"]
    C <-->|"Human Handoff"| E["ZENIA operator dashboard"]
```

The API key and private anonymous participant subject stay on **your backend**, never in browser JavaScript or mobile application bundles. ZENIA resolves the indexed domain, retrieval settings and access on its side. Your backend owns the mapping between the authenticated participant, private subject and conversation identifiers.

## Quick start: run the end-to-end chat example

### 1. Prerequisites

- A [ZENIA subscription](https://buildbot.ro/en/pricing) that includes API Access.
- A domain in your workspace that has been indexed.
- An API key created in **Account → API Access**.
- Node.js 22 or newer.

Create a key with `chat:write` and `chat:read` for the native chat example. Optionally add `workspace:read`, `domains:read` and `usage:read` for the read-only integration check. Realtime and Human Handoff require the corresponding access in your plan.

### 2. Configure the integration

```bash
git clone https://github.com/ZENIA-ASSISTANT/api-integration.git
cd api-integration
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp` if preferred.

Edit your local `.env`:

```dotenv
ZENIA_API_KEY=YOUR_API_KEY
ZENIA_DOMAIN=your-indexed-domain.example
ZENIA_API_BASE_URL=https://buildbot.ro/api/v1
ZENIA_LOCALE=en
PORT=8080
```

Replace the placeholder domain with the hostname owned by your workspace. Do not commit the real key or private subjects. The repository excludes local environment files.

### 3. Check connectivity

```bash
npm run check
```

Checks use read-only endpoints and do not send AI messages. Missing optional scopes are reported as skipped.

### 4. Start the custom chat integration

```bash
npm run demo
```

Open **http://127.0.0.1:8080**.

1. Ask a question about the indexed domain.
2. Ask a follow-up that depends on the first answer.
3. Load history to read the persisted conversation.
4. Start a new conversation and confirm it begins without the older transcript.
5. If an operation is pending, use **Retry pending message** rather than submitting the same text as a new operation.

A private participant subject and native conversation ID are managed by the backend. The example runs on loopback only, stores participant state in memory, and does not expose a server credential to the browser. Actual chat messages may consume your live quota; **no AI calls are made automatically** when the application starts.

## Native REST API: first message and continuation

Base URL: `https://buildbot.ro/api/v1`

Native chat sends a question with a unique, client-generated operation ID and a private participant subject. The API returns a server-issued conversation reference.

```http
POST /api/v1/chat/native/messages
Authorization: Bearer YOUR_API_KEY
x-zenia-anonymous-subject: YOUR_PRIVATE_SUBJECT
Content-Type: application/json
```

Example request:

```json
{
  "domain": "your-indexed-domain.example",
  "message": "What services do you offer?",
  "clientMessageId": "unique-operation-id",
  "locale": "en"
}
```

Omit `sessionId` for the first message. Use the returned `sessionId` and a **new** operation ID for an intentional follow-up.

### Node.js example

The included [REST client](lib/zenia.mjs) handles these details for you:

```js
import { ZeniaClient, NativeConversation } from './lib/zenia.mjs';

const chat = new NativeConversation(new ZeniaClient());
const first = await chat.send('What services do you offer?');

if (first.status === 'completed') {
  console.log(first.message.reply);
  console.log(first.message.citations);

  const followUp = await chat.send(
    'Can you tell me more about those services?'
  );

  if (followUp.status === 'completed') {
    console.log(followUp.message.reply);
  }
}
```

Keep a `NativeConversation` instance per participant and conversation; do not share it between users. The sample uses plain Node.js, without a UI framework or external SDK.

### HTTP response handling

| Response | Integration behavior |
| --- | --- |
| 200 / `completed` | Read `message.reply`, optional citations and available answer metadata; store the session reference |
| 202 / `pending` | Execution is not confirmed terminal. Recover through an explicit retry of the same operation or a scoped archive read |
| 202 / `operator` | Visitor message belongs to an operator-led conversation; do not request an AI response for that operation |
| 429 / `PLAN_LIMIT_REACHED` | Respect current message entitlement |
| 429 / `RATE_LIMITED` | Respect rate limits and any `Retry-After` header; do not start a new operation to bypass a limit |
| 401 / 403 | Check the credential, allowed scopes and current entitlement |
| 409 | Check conflicting or still-running operations |
| 502 / `CHAT_EXECUTION_FAILED` | Confirmed terminal failure of that execution; do not redispatch it as the same operation |

A disconnected socket or an HTTP timeout does not prove that the AI failed. Preserve the subject, original request body and operation ID to recover safely. If the first response was lost before the session ID became known, retry the same initial body without a session ID.

## API endpoints

Paths are relative to the API base URL.

| Method | Path | Scope |
| --- | --- | --- |
| GET | `/` | Any valid API key |
| GET | `/workspace` | `workspace:read` |
| GET | `/domains` | `domains:read` |
| GET | `/domains/:hostname` | `domains:read` |
| GET | `/usage/current` | `usage:read` |
| GET | `/usage/history` | `analytics:read` and plan access |
| POST | `/chat/native/messages` | `chat:write` |
| GET | `/domains/:hostname/chat/native/sessions` | `chat:read` |
| GET | `/domains/:hostname/chat/native/sessions/:sessionReference` | `chat:read` |

Native chat/archive requests additionally require the private `x-zenia-anonymous-subject` credential. List sessions using the returned opaque cursor; read individual transcripts using `afterSequence` and `nextSequence` when `hasMore` is true.

The existing synchronous `POST /chat/messages` API and its historical archive are also documented in the [API Access guide](https://buildbot.ro/en/docs/api-access). Keep those session identifiers separate from the native API.

## Python, PHP, .NET and other applications

ZENIA exposes a standard HTTP API. A Python service, PHP application, .NET backend, Java application, CRM connector or automation platform can use the same request contract. No vendor-specific frontend SDK is required for server-to-server REST calls.

For example, a **PowerShell** authentication check uses only the environment variable containing your private key:

```powershell
$Headers = @{ Authorization = "Bearer $env:ZENIA_API_KEY" }
Invoke-RestMethod -Uri "https://buildbot.ro/api/v1/" -Headers $Headers
```

A **Python** read-only example:

```python
import os
import urllib.request
import json

request = urllib.request.Request(
    "https://buildbot.ro/api/v1/",
    headers={"Authorization": "Bearer " + os.environ["ZENIA_API_KEY"]}
)

with urllib.request.urlopen(request, timeout=30) as response:
    print("API authenticated:", json.load(response)["ok"])
```

## Realtime AI chat and Human Handoff

For a help desk, live chat or customer service application, keep the same native participant subject and subscribe to the conversation from your backend through Socket.IO. Messages continue to be sent over the native REST endpoint, while realtime provides transcript and control updates. After an operator accepts a request in the ZENIA dashboard, visitor messages enter the operator conversation. The visitor can resume AI using the current control revision when allowed.

Run the optional terminal example:

```bash
npm ci --prefix examples/realtime
npm run realtime
```

- Type a message to create or continue a native conversation.
- `/history` — explicitly recover the transcript.
- `/retry` — recover the same pending message.
- `/handoff` — request a human operator with visitor consent.
- `/cancel` — cancel a pending request.
- `/resume` — return control to AI where authorized.
- `/quit` — disconnect.

The realtime client connects server-side to namespace `/api-chat` with WebSocket transport and an authenticated domain/subject. It restores the transcript subscription using the last applied sequence when reconnecting. The operator responds using the authenticated ZENIA dashboard; do not implement operator actions using a visitor API key. See the [complete realtime event contract](https://buildbot.ro/en/docs/api-access).

The browser demo deliberately uses explicit REST history recovery. The realtime terminal example demonstrates live updates separately; it is not a production support portal or a full operator UI.

## Verify the example offline

```bash
npm test
```

The tests use a local simulated upstream API and the real sample backend. They check conversation continuity, paginated history, isolated participants, new conversations, stable operation IDs and cross-origin rejection. They also simulate a lost response and verify the retry reuses the initial operation. **They never contact ZENIA or send AI requests.**

Live tests require your own eligible workspace and private credentials. An offline test pass is not certification of the live API, answer quality or latency.

## Security and production integration

- Keep API keys and private participant subjects on your trusted backend, associated with authenticated users. Never accept another participant's subject or session ID from untrusted input.
- Replace this local demo's in-memory participant store with your application's authenticated, durable session storage and persist pending operation IDs across restarts.
- Apply application authentication, HTTPS, secure cookies, rate limits and access controls before exposing your backend publicly.
- Handle pending/failed operations without automatic duplicate requests.
- Use only the permissions your integration needs. Revoke exposed keys and create replacements.
- A realtime packet arriving at your backend does not prove the user has read the message; send read or delivery receipts only after the actual recipient action.
- Render answers as untrusted text and validate citation URLs. Do not expose internal provider or platform credentials.
- Consult the official documentation for plan-dependent capabilities and current API behavior.

## Learn more

- [ZENIA AI chatbot platform](https://buildbot.ro/en)
- [ZENIA AI agents](https://buildbot.ro/en/ai-agents)
- [Advanced RAG and Business Semantic Identity](https://buildbot.ro/en/docs/advanced-rag-business-identity)
- [API access and integration documentation](https://buildbot.ro/en/docs/api-access)
- [ZENIA plans and pricing](https://buildbot.ro/en/pricing)

This repository contains independently runnable client examples for integration with the hosted ZENIA platform.
