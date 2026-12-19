const $ = id => document.getElementById(id);
let pending = false;
function setBusy(busy) {
  $('send').disabled = busy || pending;
  $('retry').disabled = busy || !pending;
  $('new').disabled = busy || pending;
  $('history').disabled = busy;
}
async function request(path, body) {
  const response = await fetch('/api/' + path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const result = await response.json();
  pending = result.pending === true;
  if (!response.ok) throw new Error(result.error || 'Request unavailable.');
  return result;
}
function render(role, content, citations = []) {
  const box = document.createElement('article');
  box.className = 'message ' + (role === 'user' ? 'user' : 'assistant');
  const title = document.createElement('strong');
  title.textContent = role === 'user' ? 'You' : role === 'operator' ? 'Operator' : 'ZENIA';
  box.append(title, document.createTextNode(content || ''));
  for (const citation of citations) {
    try {
      const url = new URL(citation.url);
      if (!['https:', 'http:'].includes(url.protocol)) continue;
      const link = document.createElement('a');
      link.href = url.href; link.textContent = citation.title || url.hostname;
      link.target = '_blank'; link.rel = 'noopener noreferrer'; box.append(link);
    } catch { /* Invalid links are not rendered. */ }
  }
  $('messages').append(box); $('messages').scrollTop = $('messages').scrollHeight;
}
async function history() {
  const result = await request('history');
  $('messages').replaceChildren();
  for (const row of result.messages) render(row.role === 'user' ? 'user' : row.author, row.content, row.citations);
  $('status').textContent = pending ? 'Pending operation. Retry the same message to recover.' : 'History loaded.';
}
async function run(action) {
  setBusy(true);
  try { await action(); } catch (error) { $('status').textContent = error.message; }
  finally { setBusy(false); }
}
async function showOutcome(result) {
  if (result.status === 'completed') render('ai', result.answer, result.citations);
  $('status').textContent = result.status === 'pending' ? 'Pending. Retry the same operation or load history.' :
    result.status === 'operator' ? 'Message delivered to an operator. See history, or use the realtime example.' : 'Response received.';
}
document.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  const message = $('message').value.trim();
  if (!message || pending) return;
  run(async () => {
    $('message').value = ''; render('user', message); $('status').textContent = 'Waiting for response...';
    await showOutcome(await request('send', { message }));
  });
});
$('retry').addEventListener('click', () => run(async () => {
  await request('retry', {}); await history();
}));
$('history').addEventListener('click', () => run(history));
$('new').addEventListener('click', () => run(async () => {
  await request('new', {}); $('messages').replaceChildren(); $('message').value = ''; $('status').textContent = 'New conversation.';
}));
run(history);
