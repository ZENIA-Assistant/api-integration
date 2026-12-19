import { ZeniaClient } from '../lib/zenia.mjs';

try {
  const client = new ZeniaClient();
  const { apiKey, version } = await client.info();
  const scopes = apiKey?.scopes || [];
  console.log('API authentication: OK (' + version + ')');
  for (const [scope, label, check] of [
    ['workspace:read', 'Workspace', () => client.workspace()],
    ['domains:read', 'Indexed domain', () => client.domain()],
    ['usage:read', 'Current usage', () => client.usage()]
  ]) {
    if (!scopes.includes(scope)) { console.log(label + ': skipped (scope not granted)'); continue; }
    await check();
    console.log(label + ': OK');
  }
  console.log('Read-only checks complete. No AI message was sent.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
