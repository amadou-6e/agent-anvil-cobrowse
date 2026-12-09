/** Never show completion when exported credentials or owned resources could not be cleaned. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

async function fixture(t, { authenticated = true, denials = 0, cleanup = false, expireAt, workerExitCode = 0 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-cleanup-'));
  t.after(() => { assert.equal(path.resolve(path.dirname(root)), path.resolve(os.tmpdir())); assert.ok(path.basename(root).startsWith('cobrowse-cleanup-')); fs.rmSync(root, { recursive: true, force: true }); });
  let cdps = 0; let finishes = 0;
  let deadline;
  const tab = { url: 'https://hashnode.com/', startCDPSession() { cdps++; throw new Error('completion_must_not_start'); } };
  const state = { cookies: [{ domain: 'hashnode.com', name: 'generated', value: 'generated-private-value' }], origins: [] };
  const secrets = new Map();
  const context = { globalStorageUri: { fsPath: root }, extensionPath: path.join(__dirname, '..'), subscriptions: [], secrets: { get: async key => secrets.get(key), store: async (key, value) => secrets.set(key, value) } };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/service.js'), 'utf8'), {
    module, Buffer, URL, AbortController, AbortSignal,
    setTimeout(callback) { deadline = callback; return { unref() {} }; }, clearTimeout() {},
    require(name) {
      if (name === 'vscode') return { window: { browserTabs: [tab] } };
      if (name === './state') return { capture: async () => { if (expireAt === 'capture') deadline(); return { state }; } };
      if (name === './docker-runtime') return { createDockerRuntime: async () => ({ run: async (args, input, timeout, signal) => {
        if (expireAt === 'worker') { deadline(); assert.equal(signal.aborted, true); throw new Error('capability_denied'); }
        return { code: workerExitCode, stdout: JSON.stringify({ authenticated, checkpoint: false, browser_version: '156.0.0.1', elapsed_seconds: 1, state }) };
      } }) };
      if (name === './verifier-image') return { trustedImage: async () => 'sha256:' + 'a'.repeat(64) };
      if (name === './egress') return { startEgress: async () => ({ workerArgs: ['--network', 'none'], denials: async () => denials }) };
      if (name === './lifecycle') return { beginRun: () => ({ labels: [], add() {}, finish: async () => { finishes++; return cleanup; } }) };
      return require(name.startsWith('.') ? path.join(__dirname, '..', 'src', name) : name);
    },
  });
  const report = await module.exports.verifyTransfer(context, tab, { kind: 'hashnode' });
  return { report, cdps, finishes, keys: secrets.size };
}

test('cleanup failure blocks completion even after both browsers authenticate', async t => {
  const { report, cdps, finishes } = await fixture(t);
  assert.equal(report.status, 'blocked_cleanup'); assert.equal(report.cleanupComplete, false);
  assert.equal(report.checks.length, 2); assert.equal(cdps, 0); assert.equal(finishes, 2);
  assert.equal(JSON.stringify(report).includes('generated-private-value'), false);
});

test('missing authentication plus optional network denials reports both without assigning a cause', async t => {
  const { report, cdps } = await fixture(t, { authenticated: false, denials: 5, cleanup: true });
  assert.equal(report.status, 'authentication_unverified');
  assert.equal(report.checks[0].authenticated, false); assert.equal(report.egressDeniedRequests, 5); assert.equal(cdps, 0);
});

test('overall deadline aborts the active worker and reports timeout rather than owner revocation', async t => {
  const { report, cdps } = await fixture(t, { expireAt: 'worker', cleanup: true });
  assert.equal(report.status, 'blocked'); assert.equal(report.error, 'verification_timeout');
  assert.equal(report.cleanupComplete, true); assert.equal(cdps, 0);
});

test('capture finishing after the deadline cannot create a key or snapshot', async t => {
  const { report, keys } = await fixture(t, { expireAt: 'capture', cleanup: true });
  assert.equal(report.error, 'verification_timeout'); assert.equal(keys, 0);
});

test('worker transport failure preserves gateway observations without asserting a cause', async t => {
  const { report } = await fixture(t, { workerExitCode: 2, denials: 5, cleanup: true });
  assert.equal(report.status, 'blocked'); assert.equal(report.error, 'browser_worker_failed');
  assert.equal(report.egressDeniedRequests, 5); assert.equal(report.checks.length, 0);
});
