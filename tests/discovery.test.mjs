/** Exercise discovery and loopback access with generated data, not logged-in browsers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { startObservation } from '../src/observation.js';
import { createClient } from '../mcp/client.mjs';
import { startLocalServer } from '../mcp/local-server.mjs';

test('discovery selects live grants, refuses ambiguity and reflects revocation', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-discovery-'));
  const directory = path.join(root, 'registry');
  const handles = [];
  const client = createClient({ directory });
  try {
    assert.deepEqual((await client.discover()).sessions, []);
    await assert.rejects(client.request('status'), /browser_unavailable/);
    for (const name of ['one', 'two']) {
      handles.push(await startObservation({ globalStorageUri: { fsPath: path.join(root, name) }, subscriptions: [] },
        { url: 'https://example.org/', title: name }, {
          discoveryDirectory: directory,
          controllerFactory: async () => ({ perform: async () => ({ available: true }), dispose: async () => {} }),
        }));
      if (name === 'one') assert.equal((await client.request('status')).title, 'one');
    }
    const found = await client.discover();
    assert.equal(found.sessions.length, 2);
    assert.ok(!JSON.stringify(found).includes(root));
    assert.ok(!JSON.stringify(found).includes('token'));
    await assert.rejects(client.request('status'), /browser_selection_required/);
    assert.equal((await client.request('status', {}, found.sessions[0].id)).available, true);
    await assert.rejects(client.request('click', { ref: 'unused' }, found.sessions[0].id), /capability_denied/);
    await handles[0].dispose();
    assert.equal((await client.discover()).sessions.length, 1);
    // A crashed editor may leave a record. An unreachable pipe is never live discovery.
    fs.writeFileSync(path.join(directory, 'a'.repeat(24) + '.json'), JSON.stringify({
      version: 1, id: 'a'.repeat(24), connectionFile: path.join(root, 'missing.json'),
    }));
    assert.equal((await client.discover()).sessions.length, 1);
  } finally {
    await Promise.all(handles.map(handle => handle.dispose()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('REST binds loopback, authenticates, rejects browser origins and bounds operations', async () => {
  const token = crypto.randomBytes(32).toString('hex');
  const calls = [];
  const server = await startLocalServer({ token, port: 0, client: {
    discover: async () => ({ version: 1, sessions: [] }),
    request: async (...args) => { calls.push(args); return { available: true }; },
  } });
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  try {
    assert.equal(server.address().address, '127.0.0.1');
    assert.equal((await fetch(base + '/api/v1/sessions')).status, 401);
    assert.equal((await fetch(base + '/api/v1/sessions', { headers: { ...headers, Origin: 'https://example.org' } })).status, 403);
    assert.deepEqual(await (await fetch(base + '/api/v1/sessions', { headers })).json(), { version: 1, sessions: [] });
    const contract = await (await fetch(base + '/api/v1/openapi.json', { headers })).json();
    assert.equal(contract.openapi, '3.1.0');
    assert.ok(contract.paths['/api/v1/sessions/{browser_id}/click']);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/cookies', { method: 'POST', headers, body: '{}' })).status, 404);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/status', { method: 'POST', headers, body: '{' })).status, 400);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/type', { method: 'POST', headers, body: '{"text":123}' })).status, 400);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/status', { method: 'POST', headers, body: ' '.repeat(60001) })).status, 413);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/status', { method: 'POST', headers, body: '{}' })).status, 200);
    assert.deepEqual(calls, [['status', {}, 'selected']]);
    assert.ok(contract.paths['/api/v1/sessions/{browser_id}/feedback']);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/feedback', { method: 'POST', headers, body: '{"after":-1}' })).status, 400);
    assert.equal((await fetch(base + '/api/v1/sessions/selected/feedback', { method: 'POST', headers, body: '{}' })).status, 200);
    assert.deepEqual(calls.at(-1), ['feedback', { after: 0 }, 'selected']);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
