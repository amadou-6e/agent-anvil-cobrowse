/** Completion display must not replace a page changed during verification. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function fixture() {
  const tab = { url: 'https://hashnode.com/', startCDPSession: async () => ({ close: async () => {} }) };
  const window = { browserTabs: [tab] };
  const calls = [];
  const connection = { dispose() {}, async send(method, args) {
    calls.push(method);
    if (method === 'Target.getTargets') return { targetInfos: [{ type: 'page', url: tab.url, targetId: 'owned' }] };
    if (method === 'Target.attachToTarget') return { sessionId: 'owned-session' };
    if (method === 'Runtime.evaluate') return { result: { value: true } };
    return {};
  } };
  const module = { exports: {} };
  const context = { subscriptions: [] };
  const source = fs.readFileSync(path.join(__dirname, '../src/service.js'), 'utf8');
  vm.runInNewContext(source + '\nmodule.exports.complete = complete;', {
    module, Buffer, URL, setTimeout: () => ({ unref() {} }),
    require(name) {
      if (name === 'vscode') return { window };
      if (name === './state') return {};
      if (name === './cdp') return { protocol: () => connection };
      if (name === './completion') return require('../src/completion');
      if (name === './docker-runtime') return {};
      if (name === './verifier-image') return {};
      if (name === './worker-result') return {};
      if (name === './lifecycle') return {};
      if (name === './egress') return {};
      if (name === 'node:http') return { createServer: () => ({ listen(port, host, callback) { callback(); }, address: () => ({ port: 1234 }), close() {} }) };
      return require(name.startsWith('.') ? path.join(__dirname, '..', 'src', name) : name);
    },
  });
  return { tab, window, calls, context, complete: module.exports.complete };
}

test('completion preserves a closed tab or a page changed during Docker verification', async () => {
  const f = fixture();
  f.tab.url = 'https://hashnode.com/drafts/changed';
  await assert.rejects(f.complete(f.context, 'Hashnode', f.tab, 'https://hashnode.com/'), /completion_tab_changed/);
  f.tab.url = 'https://hashnode.com/';
  f.window.browserTabs = [];
  await assert.rejects(f.complete(f.context, 'Hashnode', f.tab), /completion_tab_changed/);
  assert.deepEqual(f.calls, []);
});

test('completion navigates the unchanged selected tab and checks its rendered message', async () => {
  const f = fixture();
  assert.equal(await f.complete(f.context, 'Hashnode', f.tab), true);
  assert.deepEqual(f.calls, ['Target.getTargets', 'Target.attachToTarget', 'Page.navigate', 'Runtime.evaluate']);
});
