import { randomBytes, randomUUID } from 'node:crypto';

export class ZeniaApiError extends Error {
  constructor(status, body) {

    console.log(body)
    super(`ZENIA API: ${typeof body?.code === 'string' ? body.code : 'HTTP_' + status}`);
    this.name = 'ZeniaApiError';
    this.status = status;
    this.code = typeof body?.code === 'string' ? body.code : 'HTTP_' + status;
    this.body = body;
  }
}

// This private credential belongs to one participant, not to the integration.
export const newSubject = () => randomBytes(32).toString('base64url');

export function apiConfig(env = process.env) {
  const apiKey = env.ZENIA_API_KEY?.trim();
  const domain = env.ZENIA_DOMAIN?.trim().toLowerCase();
  if (!apiKey || !domain) throw new Error('Set ZENIA_API_KEY and ZENIA_DOMAIN in .env.');
  if (!/^[a-z0-9.-]+$/.test(domain) || !domain.includes('.')) {
    throw new Error('ZENIA_DOMAIN must be an indexed hostname, not a URL.');
  }
  const base = new URL(env.ZENIA_API_BASE_URL || 'https://buildbot.ro/api/v1');
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
  if ((base.protocol !== 'https:' && !(local && base.protocol === 'http:')) ||
      base.username || base.password || base.search || base.hash ||
      base.pathname.replace(/\/$/, '') !== '/api/v1') {
    throw new Error('Use an HTTPS API base URL ending in /api/v1 (HTTP only on loopback).');
  }
  const locale = env.ZENIA_LOCALE || 'en';
  return { apiKey, domain, baseUrl: base.href.replace(/\/$/, ''), locale };
}

export class ZeniaClient {
  constructor(config = apiConfig(), fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
  }
  async request(path, { body, subject } = {}) {
    const headers = { Authorization: `Bearer ${this.config.apiKey}`, Accept: 'application/json' };
    if (subject !== undefined) {
      if (!/^[A-Za-z0-9_-]{32,128}$/.test(subject)) throw new Error('Invalid private participant subject.');
      headers['x-zenia-anonymous-subject'] = subject;
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await this.fetch(this.config.baseUrl + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error', signal: AbortSignal.timeout(60_000)
    });
    let data;
    try { data = await response.json(); } catch { throw new ZeniaApiError(response.status, null); }
    if (!response.ok || data?.ok !== true) throw new ZeniaApiError(response.status, data);
    return data;
  }
  info() { return this.request('/'); }
  workspace() { return this.request('/workspace'); }
  domain() { return this.request('/domains/' + encodeURIComponent(this.config.domain)); }
  usage() { return this.request('/usage/current'); }
  send(body, subject) { return this.request('/chat/native/messages', { body, subject }); }
  sessions(subject, cursor) {
    const query = new URLSearchParams({ limit: '20' });
    if (cursor) query.set('cursor', cursor);
    return this.request('/domains/' + encodeURIComponent(this.config.domain) + '/chat/native/sessions?' + query, { subject });
  }
  archive(subject, sessionId, afterSequence = 0, executionId) {
    const query = new URLSearchParams({ afterSequence: String(afterSequence) });
    if (executionId) query.set('executionId', executionId);
    return this.request('/domains/' + encodeURIComponent(this.config.domain) + '/chat/native/sessions/' +
      encodeURIComponent(sessionId) + '?' + query, { subject });
  }
}

// One instance per authenticated participant/conversation. The demo keeps it
// in memory; a production integration must persist ownership and pending IDs.
export class NativeConversation {
  constructor(client, subject = newSubject()) {
    this.client = client;
    this.subject = subject;
    this.sessionId = undefined;
    this.pending = null;
    this.busy = false;
  }
  newConversation() {
    if (this.busy || this.pending) throw new Error('Resolve the pending operation first.');
    this.sessionId = undefined;
  }
  async send(text) {
    if (this.busy || this.pending) throw new Error('Resolve the pending operation before sending another message.');
    if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('Enter a non-empty message, up to 4000 characters.');
    const { domain, locale } = this.client.config;
    this.pending = {
      body: { domain, message: text, locale, clientMessageId: randomUUID(),
        ...(this.sessionId ? { sessionId: this.sessionId } : {}) },
      executionId: undefined
    };
    return this.retry();
  }
  async retry() {
    if (this.busy || !this.pending) throw new Error('No retryable operation.');
    this.busy = true;
    const operation = this.pending;
    try {
      // If the initial response was lost, the original body still has no
      // sessionId. This is intentional. Never generate a new operation ID.
      const result = await this.client.send(operation.body, this.subject);
      if (typeof result.sessionId !== 'string' || !['completed', 'pending', 'operator'].includes(result.status)) {
        throw new Error('Unexpected native chat response; preserve the operation for recovery.');
      }
      this.sessionId = result.sessionId;
      operation.executionId = result.executionId;
      if (result.status !== 'pending') this.pending = null;
      return result;
    } catch (error) {
      if (error instanceof ZeniaApiError && error.status === 502 && error.body?.status === 'failed') {
        // This is a confirmed terminal outcome, not a network timeout.
        if (typeof error.body.sessionId === 'string') this.sessionId = error.body.sessionId;
        this.pending = null;
      } else if (error instanceof ZeniaApiError && error.code === 'PLAN_LIMIT_REACHED') {
        // Explicit quota denial before reservation. No execution was admitted.
        this.pending = null;
      }
      throw error;
    } finally { this.busy = false; }
  }
  async history() {
    if (!this.sessionId) return [];
    let cursor = 0;
    const messages = new Map();
    for (;;) {
      const { session } = await this.client.archive(this.subject, this.sessionId, cursor, this.pending?.executionId);
      if (session?.sessionId !== this.sessionId || !Array.isArray(session.messages)) throw new Error('Unexpected archive response.');
      for (const message of session.messages) messages.set(message.messageId, message);
      if (!session.hasMore) return [...messages.values()].sort((a, b) => a.webSequence - b.webSequence);
      if (!Number.isSafeInteger(session.nextSequence) || session.nextSequence <= cursor) throw new Error('Archive cursor did not advance.');
      cursor = session.nextSequence;
    }
  }
}
