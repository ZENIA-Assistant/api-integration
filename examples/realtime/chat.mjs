import { io } from 'socket.io-client';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { NativeConversation, ZeniaClient } from '../../lib/zenia.mjs';

// Run on the integrating backend, not in the browser. The subject/key never
// appear in a URL or in the console.
const client = new ZeniaClient();
const chat = new NativeConversation(client);
const { apiKey, domain: domainHostname, baseUrl } = client.config;
const archiveSubject = chat.subject;
const scope = { domainHostname, archiveSubject };
const socket = io(new URL('/api-chat', baseUrl).href, {
  transports: ['websocket'],
  auth: { apiKey, domainHostname, archiveSubject },
  autoConnect: false
});
const terminal = createInterface({ input: process.stdin, output: process.stdout });
let sequence = 0, subscriptionId, control, handoffRequest, requested, lastSession, chain = Promise.resolve();
let shownMode, shownHandoff, shownExecution, shownAvailability;
const say = text => console.log('\n' + text);

async function emit(event, payload) {
  if (!socket.connected) throw new Error('Realtime is disconnected.');
  const ack = await socket.timeout(10_000).emitWithAck(event, payload);
  if (!ack?.ok) throw new Error(ack?.code || 'Realtime request unavailable.');
  return ack;
}
function applyState(data) {
  if (data.control) {
    control = data.control;
    if (control.mode !== shownMode) { shownMode = control.mode; say('Mode: ' + control.mode); }
  }
  if ('handoffRequest' in data) {
    handoffRequest = data.handoffRequest;
    const value = handoffRequest?.status || 'none';
    if (value !== shownHandoff) { shownHandoff = value; say('Handoff: ' + value); }
  }
}
function subscribe() {
  chain = chain.catch(() => {}).then(async () => {
    if (!socket.connected) return;
    if (lastSession !== chat.sessionId) {
      sequence = 0; lastSession = chat.sessionId; control = null; handoffRequest = null;
      shownMode = shownHandoff = shownExecution = undefined;
    }
    await emit('buildbot:web:presence:subscribe', {
      ...scope, sessionId: chat.sessionId || null, invitationEligible: false
    });
    if (!chat.sessionId) return;
    subscriptionId = randomUUID();
    await emit('buildbot:web:realtime:subscribe', {
      ...scope, sessionId: chat.sessionId, subscriptionId, afterSequence: sequence,
      ...(chat.pending?.executionId ? { pendingExecutionId: chat.pending.executionId } : {})
    });
  });
  return chain;
}
function onReconnect() { void subscribe().catch(error => say(error.message)); }
socket.on('connect', onReconnect);
socket.on('web:realtime:ready', onReconnect);
socket.on('buildbot:web:presence:register', onReconnect);
socket.on('connect_error', () => say('Realtime connection unavailable; check key, scopes and plan.'));
socket.on('web:realtime:unavailable', () => say('Realtime unavailable; wait for ready or use explicit archive recovery.'));
socket.on('buildbot:web:operator-availability', data => {
  // Availability is informational. The server authorizes each handoff.
  const text = JSON.stringify(data);
  if (text !== shownAvailability) { shownAvailability = text; say('Operator availability updated.'); }
});
socket.on('buildbot:web:realtime', page => {
  if (page.subscriptionId !== subscriptionId) return;
  if (!page.ok) return say('Realtime: ' + (page.code || 'unavailable'));
  for (const message of page.messages || []) {
    if (!Number.isSafeInteger(message.webSequence) || message.webSequence <= sequence) continue;
    say(`[${message.author}] ${message.content}`);
    sequence = message.webSequence;
  }
  if (Number.isSafeInteger(page.nextSequence)) sequence = Math.max(sequence, page.nextSequence);
  applyState(page);
  if (page.execution?.state && page.execution.state !== shownExecution) {
    shownExecution = page.execution.state; say('Execution: ' + shownExecution);
  }
  // No automatic read/delivery receipts: a server receiving a push is not
  // proof that a real end user has received or viewed the message.
});

socket.connect();
say('Type a question, /retry, /history, /handoff, /cancel, /resume, or /quit.');
say('Messages may consume your live quota. /handoff explicitly requests a human operator.');
try {
  while (true) {
    const input = (await terminal.question('> ')).trim();
    if (input === '/quit') break;
    if (!input) continue;
    try {
      if (input === '/history') {
        for (const row of await chat.history()) say(`[${row.author}] ${row.content}`);
      } else if (input === '/retry') {
        const result = await chat.retry(); say('Status: ' + result.status); await subscribe();
      } else if (input === '/handoff') {
        if (!chat.sessionId) throw new Error('Send a message first.');
        if (chat.pending) throw new Error('Resolve the pending AI request first.');
        // Keep the same request ID if this ACK is lost. No duplicate consent.
        requested ||= { ...scope, sessionId: chat.sessionId, requestId: randomUUID(),
          previousRequestId: handoffRequest?.requestId ?? null };
        const result = await emit('buildbot:web:handoff:request', requested);
        requested = null; applyState(result);
      } else if (input === '/cancel') {
        if (!handoffRequest || handoffRequest.status !== 'pending') throw new Error('No pending handoff.');
        await emit('buildbot:web:handoff:cancel', { ...scope, sessionId: chat.sessionId, requestId: handoffRequest.requestId });
      } else if (input === '/resume') {
        if (control?.mode !== 'operator') throw new Error('No active operator conversation.');
        applyState(await emit('buildbot:web:handoff:resume', { ...scope, sessionId: chat.sessionId, revision: control.revision }));
      } else if (input.startsWith('/')) {
        say('Unknown command.');
      } else {
        const result = await chat.send(input);
        say('Status: ' + result.status);
        if (!socket.connected && result.message?.reply) say(result.message.reply);
        await subscribe();
      }
    } catch (error) { say(error.message); }
  }
} catch (error) {
  if (error?.code !== 'ERR_USE_AFTER_CLOSE') process.exitCode = 1;
} finally {
  terminal.close();
  socket.disconnect();
}
