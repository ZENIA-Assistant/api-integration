import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ZeniaClient, NativeConversation } from '../lib/zenia.mjs';
import { createDemoServer } from '../examples/web/server.mjs';

const key = 'offline-test-key-not-a-real-credential';
async function listen(server) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + server.address().port;
}

test('Browser -> customer backend -> native REST API; follow-up, archive and independent participants', async t => {
  const subjects = new Map(), requests = [], pending = new Map();
  let next = 0;
  // A local simulated ZENIA contract, not the live provider.
  const upstream = createServer(async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data));
    };
    assert.equal(req.headers.authorization, 'Bearer ' + key);
    const subject = req.headers['x-zenia-anonymous-subject'];
    assert.match(subject, /^[A-Za-z0-9_-]{43}$/);
    const url = new URL(req.url, 'http://127.0.0.1');
    const sessions = subjects.get(subject) || new Map();
    subjects.set(subject, sessions);
    if (req.method === 'POST' && url.pathname === '/api/v1/chat/native/messages') {
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      requests.push({ subject, body });
      if (body.message === 'pending once' && !pending.has(body.clientMessageId)) {
        const id = body.sessionId || 'native-v1-api-fixture-' + ++next;
        sessions.set(id, sessions.get(id) || []);
        pending.set(body.clientMessageId, id);
        return reply(202, { ok: true, status: 'pending', sessionId: id, executionId: 'api:v1:' + 'a'.repeat(64) });
      }
      const id = body.sessionId || pending.get(body.clientMessageId) || 'native-v1-api-fixture-' + ++next;
      const messages = sessions.get(id) || [];
      assert.equal(body.domain, 'example.test');
      assert.match(body.clientMessageId, /^[A-Za-z0-9_-]{1,128}$/);
      const message = { role: 'assistant', author: 'ai', messageId: 'a-' + (messages.length + 2),
        webSequence: messages.length + 2, content: 'Grounded fixture answer', citations: [{ title: 'Source', url: 'https://example.test/docs' }] };
      messages.push({ role: 'user', author: 'visitor', messageId: 'u-' + (messages.length + 1), webSequence: messages.length + 1, content: body.message }, message);
      sessions.set(id, messages);
      return reply(200, { ok: true, status: 'completed', sessionId: id, message: { ...message, reply: message.content, sessionId: id } });
    }
    const match = url.pathname.match(/^\/api\/v1\/domains\/example\.test\/chat\/native\/sessions\/(.+)$/);
    if (match) {
      const sessionId = decodeURIComponent(match[1]), messages = sessions.get(sessionId);
      if (!messages) return reply(404, { ok: false, code: 'CHAT_SESSION_NOT_AVAILABLE' });
      const cursor = Number(url.searchParams.get('afterSequence'));
      const page = messages.filter(m => m.webSequence > cursor).slice(0, 2);
      const nextSequence = page.at(-1)?.webSequence || cursor;
      return reply(200, { ok: true, session: { sessionId, messages: page, nextSequence, hasMore: nextSequence < messages.length } });
    }
    return reply(404, { ok: false });
  });
  t.after(() => upstream.close());
  const baseUrl = (await listen(upstream)) + '/api/v1';
  const client = new ZeniaClient({ apiKey: key, domain: 'example.test', locale: 'en', baseUrl });
  const demo = createDemoServer(client);
  t.after(() => demo.close());
  const base = await listen(demo);
  async function visitor() {
    const response = await fetch(base + '/api/history');
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie').split(';')[0];
    assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    return async (route, body) => {
      const response = await fetch(base + '/api/' + route, {
        headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
      });
      const data = await response.json();
      assert.equal(JSON.stringify(data).includes(key), false);
      return { status: response.status, data };
    };
  }
  const a = await visitor(), b = await visitor();
  assert.equal((await a('send', { message: 'First question' })).data.answer, 'Grounded fixture answer');
  assert.equal((await a('send', { message: 'Follow-up' })).data.status, 'completed');
  assert.equal(requests[0].body.sessionId, undefined);
  assert.match(requests[1].body.sessionId, /^native-v1-api-/);
  assert.equal(requests[0].subject, requests[1].subject);
  assert.notEqual(requests[0].body.clientMessageId, requests[1].body.clientMessageId);
  assert.equal((await a('history')).data.messages.length, 4);
  assert.deepEqual((await b('history')).data.messages, []);
  await b('send', { message: 'Separate participant' });
  assert.notEqual(requests[0].subject, requests[2].subject);
  await a('new', {});
  assert.deepEqual((await a('history')).data.messages, []);
  assert.equal((await a('send', { message: 'pending once' })).data.pending, true);
  assert.equal((await a('send', { message: 'Do not duplicate' })).status, 409);
  assert.equal((await a('retry', {})).data.status, 'completed');
  assert.deepEqual(requests[3], requests[4]);
  assert.equal(requests.length, 5);
  const blocked = await fetch(base + '/api/send', { method: 'POST', headers: { Origin: 'https://foreign.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Blocked' }) });
  assert.equal(blocked.status, 403);
  const staticPage = await fetch(base);
  assert.match(await staticPage.text(), /Native AI chat/);
  assert.equal(requests.length, 5);
});

test('Lost response retains the exact initial operation for an explicit retry', async () => {
  const bodies = [];
  const config = { domain: 'example.test', locale: 'en' };
  const chat = new NativeConversation({ config, send: async body => {
    bodies.push(structuredClone(body));
    if (bodies.length === 1) throw new Error('simulated network loss');
    return { status: 'completed', sessionId: 'native-v1-api-fixture', message: { reply: 'answer' } };
  } });
  await assert.rejects(chat.send('question'), /network loss/);
  assert.ok(chat.pending);
  assert.equal((await chat.retry()).status, 'completed');
  assert.deepEqual(bodies[0], bodies[1]);
  assert.equal(chat.pending, null);
});
