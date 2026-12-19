import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { NativeConversation, ZeniaClient } from '../../lib/zenia.mjs';

const cookieName = 'zenia_demo';
// Loopback reference app only. Connect each real authenticated participant to
// a durable private subject in your own backend before deploying publicly.
export function createDemoServer(client) {
  const visitors = new Map();
  const assets = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
    ['/style.css', ['style.css', 'text/css; charset=utf-8']]
  ]);
  const json = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  function visitor(req, res) {
    const id = (req.headers.cookie || '').split(';').map(x => x.trim())
      .find(x => x.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    if (id && visitors.has(id)) return visitors.get(id);
    const token = randomBytes(32).toString('base64url');
    const conversation = new NativeConversation(client);
    visitors.set(token, conversation);
    res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/`);
    return conversation;
  }
  async function body(req) {
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (Buffer.byteLength(text) > 16_384) throw new Error('Request too large.');
    }
    return JSON.parse(text);
  }
  return createServer(async (req, res) => {
    // Refuse cross-site and DNS-rebinding requests to this loopback demo.
    const host = req.headers.host;
    if (!host || !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host.toLowerCase())) return json(res, 403, { error: 'Local demo only.' });
    if (req.headers.origin && req.headers.origin !== 'http://' + host) return json(res, 403, { error: 'Origin not allowed.' });
    if (req.headers['sec-fetch-site'] === 'cross-site') return json(res, 403, { error: 'Origin not allowed.' });
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const url = new URL(req.url, 'http://' + host);
    let chat;
    try {
      const asset = assets.get(url.pathname);
      if (req.method === 'GET' && asset) {
        res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-store' });
        return res.end(await readFile(new URL(asset[0], import.meta.url)));
      }
      if (!['/api/history', '/api/send', '/api/retry', '/api/new'].includes(url.pathname)) {
        return json(res, 404, { error: 'Not found.' });
      }
      chat = visitor(req, res);
      if (req.method === 'GET' && url.pathname === '/api/history') {
        const messages = await chat.history();
        return json(res, 200, { messages: messages.map(m => ({ role: m.role, author: m.author,
          content: m.content, citations: m.citations || [] })), pending: !!chat.pending });
      }
      if (req.method !== 'POST' || !(req.headers['content-type'] || '').startsWith('application/json')) {
        return json(res, 405, { error: 'Use JSON POST.' });
      }
      if (url.pathname === '/api/new') {
        chat.newConversation();
        return json(res, 200, { status: 'new', pending: false });
      }
      let result;
      if (url.pathname === '/api/send') {
        const input = await body(req);
        if (!input || typeof input.message !== 'string') return json(res, 400, { error: 'Enter a message.' });
        result = await chat.send(input.message);
      } else if (url.pathname === '/api/retry') {
        result = await chat.retry();
      } else return json(res, 405, { error: 'Not allowed.' });
      return json(res, 200, { status: result.status, answer: result.message?.reply,
        citations: result.message?.citations || [], pending: !!chat.pending });
    } catch (error) {
      // Never send an upstream request body, key, subject or stack to browsers.
      const message = error?.name === 'ZeniaApiError' ? error.message :
        error?.message?.startsWith('Resolve the pending') || error?.message?.startsWith('Enter a non') ||
        error?.message === 'No retryable operation.' ? error.message : 'Request unavailable. Check history or retry the same operation.';
      return json(res, error?.status === 429 ? 429 : 409, { error: message, pending: !!chat?.pending });
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = 8080;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  createDemoServer(new ZeniaClient()).listen(port, '127.0.0.1', () => {
    console.log('ZENIA integration demo: http://127.0.0.1:' + port);
  });
}
