/** Exact ownership, concurrent editor protection and prompt secret deletion regressions. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { beginRun, recover, purgeSessions, records } = require('../src/lifecycle');
const { RUN_LEASE_MS } = require('../src/lifecycle-policy');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-owned-'));
  t.after(() => { assert.equal(path.resolve(path.dirname(root)), path.resolve(os.tmpdir())); assert.ok(path.basename(root).startsWith('cobrowse-owned-')); fs.rmSync(root, { recursive: true, force: true }); });
  const secrets = new Map();
  const resources = new Map();
  const calls = [];
  let failDelete = false;
  let unavailable = false;
  const context = { globalStorageUri: { fsPath: root }, secrets: {
    keys: async () => [...secrets.keys()],
    delete: async key => { if (failDelete) throw new Error('generated_unavailable'); secrets.delete(key); },
  } };
  const runtime = { endpoint: 'npipe:////./pipe/generated', async run(args) {
    calls.push(args);
    if (unavailable) return { code: 1, stdout: '' };
    if (args[1] === 'inspect') {
      const labels = resources.get(args[2]);
      return labels ? { code: 0, stdout: JSON.stringify([args[0] === 'container' ? { Config: { Labels: labels } } : { Labels: labels }]) } : { code: 1, stdout: '' };
    }
    if (args[0] === 'rm' || (args[0] === 'volume' && args[1] === 'rm')) { resources.delete(args.at(-1)); return { code: 0, stdout: '' }; }
    if (args[0] === 'ps' || (args[0] === 'volume' && args[1] === 'ls')) return { code: 0, stdout: '' };
    throw new Error('unexpected_operation');
  } };
  function session(id) { secrets.set('session-key-' + id, 'generated-key'); fs.writeFileSync(path.join(root, id + '.encrypted.json'), 'generated-ciphertext'); }
  function owned(run, type, name) {
    run.add(type, name);
    resources.set(name, Object.fromEntries(run.labels.filter((_, i) => i % 2 === 1).map(value => { const at = value.indexOf('='); return [value.slice(0, at), value.slice(at + 1)]; })));
  }
  return { root, context, runtime, calls, secrets, resources, session, owned,
    failDelete: value => { failDelete = value; }, unavailable: value => { unavailable = value; } };
}

test('journal precedes creation and finish removes only exact resources, snapshot and key', async t => {
  const f = fixture(t); const id = crypto.randomUUID();
  const run = beginRun(f.context, f.runtime, id);
  assert.equal(records(f.context)[0].phase, 'running');
  assert.equal(f.calls.length, 0);
  f.session(id); f.secrets.set('unrelated', 'preserve'); f.secrets.set('docker-verifier-image-generated', 'preserve');
  f.owned(run, 'volume', 'anvil-state-' + id + '-egress');
  f.owned(run, 'container', 'anvil-state-' + id + '-gateway');
  assert.equal(JSON.stringify(records(f.context)).includes('generated-key'), false);
  assert.equal(await run.finish(), true);
  assert.equal(f.resources.size, 0); assert.equal(records(f.context).length, 0);
  assert.equal(f.secrets.has('session-key-' + id), false);
  assert.equal(fs.existsSync(path.join(f.root, id + '.encrypted.json')), false);
  assert.equal(f.secrets.get('unrelated'), 'preserve');
  assert.equal(f.secrets.get('docker-verifier-image-generated'), 'preserve');
});

test('recovery protects live concurrent owners and removes a demonstrably dead owner', async t => {
  const f = fixture(t); const id = crypto.randomUUID();
  const run = beginRun(f.context, f.runtime, id); f.session(id);
  f.owned(run, 'container', 'anvil-state-' + id + '-first-container');
  assert.deepEqual(await recover(f.context, f.runtime, () => true), { recovered: 0, pending: 0 });
  assert.equal(f.resources.size, 1);
  assert.deepEqual(await purgeSessions(f.context, () => true), { removed: 0, skipped: 1, pending: 0 });
  assert.deepEqual(await recover(f.context, f.runtime, () => false), { recovered: 1, pending: 0 });
  assert.equal(f.resources.size, 0); assert.equal(f.secrets.size, 0);
});

test('mismatched labels and an unavailable daemon keep retryable journals', async t => {
  const f = fixture(t); const id = crypto.randomUUID();
  const run = beginRun(f.context, f.runtime, id); f.session(id);
  const name = 'anvil-state-' + id + '-gateway'; f.owned(run, 'container', name);
  const correct = f.resources.get(name); f.resources.set(name, { ...correct, 'anvil.cobrowse.owner': crypto.randomUUID() });
  assert.deepEqual(await recover(f.context, f.runtime, () => false), { recovered: 0, pending: 1 });
  assert.equal(f.resources.has(name), true); assert.equal(records(f.context).length, 1);
  f.resources.set(name, correct); f.unavailable(true);
  assert.equal((await recover(f.context, f.runtime, () => false)).pending, 1);
  assert.equal(records(f.context).length, 1);
  f.unavailable(false);
  assert.equal((await recover(f.context, f.runtime, () => false)).recovered, 1);
});

test('purge handles legacy snapshots and orphan keys while preserving another active run', async t => {
  const f = fixture(t); const active = crypto.randomUUID(); const legacy = crypto.randomUUID(); const orphan = crypto.randomUUID();
  beginRun(f.context, f.runtime, active); f.session(active); f.session(legacy);
  f.secrets.set('session-key-' + orphan, 'generated-orphan'); f.secrets.set('session-key-not-a-uuid', 'preserve');
  const otherContext = { ...f.context };
  assert.deepEqual(await purgeSessions(otherContext, () => true), { removed: 2, skipped: 1, pending: 0 });
  assert.equal(f.secrets.has('session-key-' + active), true);
  assert.equal(f.secrets.get('session-key-not-a-uuid'), 'preserve');
});

test('failed key deletion keeps the snapshot and finished journal for a retry', async t => {
  const f = fixture(t); const id = crypto.randomUUID();
  const run = beginRun(f.context, f.runtime, id); f.session(id); f.failDelete(true);
  assert.equal(await run.finish(), false);
  assert.equal(records(f.context)[0].phase, 'finished');
  assert.equal(fs.existsSync(path.join(f.root, id + '.encrypted.json')), true);
  f.failDelete(false);
  assert.equal((await recover(f.context, f.runtime, () => true)).recovered, 1);
});

test('malformed journals protect uncertain active state and never drive resource deletion', async t => {
  const f = fixture(t); const id = crypto.randomUUID();
  beginRun(f.context, f.runtime, id); f.session(id);
  fs.writeFileSync(path.join(f.root, 'runs', id + '.json'), '{broken');
  assert.equal((await recover(f.context, f.runtime, () => false)).pending, 1);
  assert.equal((await purgeSessions(f.context, () => false)).skipped, 1);
  assert.equal(f.calls.length, 0);
});

test('overlapping recovery remains idempotent for the same abandoned resource set', async t => {
  const f = fixture(t); const id = crypto.randomUUID(); const run = beginRun(f.context, f.runtime, id); f.session(id);
  f.owned(run, 'container', 'anvil-state-' + id + '-gateway');
  await Promise.all([recover(f.context, f.runtime, () => false), recover(f.context, f.runtime, () => false)]);
  assert.equal(records(f.context).length, 0); assert.equal(f.resources.size, 0); assert.equal(f.secrets.size, 0);
});

test('expired run lease overrides a reused live PID and purges the abandoned export', async t => {
  const f = fixture(t); const id = crypto.randomUUID(); const run = beginRun(f.context, f.runtime, id); f.session(id);
  f.owned(run, 'container', 'anvil-state-' + id + '-gateway');
  const file = path.join(f.root, 'runs', id + '.json'); const record = JSON.parse(fs.readFileSync(file));
  record.startedAt = Date.now() - RUN_LEASE_MS - 1000; fs.writeFileSync(file, JSON.stringify(record));
  assert.equal((await recover(f.context, f.runtime, () => true)).recovered, 1);
  assert.equal(f.secrets.size, 0); assert.equal(f.resources.size, 0);
});

test('expired malformed journal cannot retain a key indefinitely and remains visible for diagnosis', async t => {
  const f = fixture(t); const id = crypto.randomUUID(); beginRun(f.context, f.runtime, id); f.session(id);
  const file = path.join(f.root, 'runs', id + '.json'); fs.writeFileSync(file, '{broken');
  const old = new Date(Date.now() - RUN_LEASE_MS - 1000); fs.utimesSync(file, old, old);
  const purge = await purgeSessions(f.context, () => true);
  assert.equal(purge.removed, 1); assert.equal(purge.invalidJournals, 1); assert.equal(purge.skipped, 0);
  assert.equal(f.calls.length, 0); assert.equal(f.secrets.size, 0);
});

test('legacy journals use bounded file time and credentials are erased before Docker waits', async t => {
  const f = fixture(t); const id = crypto.randomUUID(); const run = beginRun(f.context, f.runtime, id); f.session(id);
  f.owned(run, 'container', 'anvil-state-' + id + '-gateway');
  const file = path.join(f.root, 'runs', id + '.json'); const record = JSON.parse(fs.readFileSync(file)); delete record.startedAt;
  fs.writeFileSync(file, JSON.stringify(record)); const old = new Date(Date.now() - RUN_LEASE_MS - 1000); fs.utimesSync(file, old, old);
  const original = f.runtime.run; f.runtime.run = async args => { assert.equal(f.secrets.has('session-key-' + id), false); return original(args); };
  assert.equal((await recover(f.context, f.runtime, () => true)).recovered, 1);
});

test('future-dated malformed metadata cannot extend credential protection indefinitely', async t => {
  const f = fixture(t); const id = crypto.randomUUID(); beginRun(f.context, f.runtime, id); f.session(id);
  const file = path.join(f.root, 'runs', id + '.json'); fs.writeFileSync(file, '{broken');
  const future = new Date(Date.now() + 86400000); fs.utimesSync(file, future, future);
  const purge = await purgeSessions(f.context, () => true);
  assert.equal(purge.removed, 1); assert.equal(purge.invalidJournals, 1); assert.equal(purge.skipped, 0);
});
