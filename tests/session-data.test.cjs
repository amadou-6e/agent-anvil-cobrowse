/** Current-origin export must exclude unrelated cookies and ambiguous targets. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function fixture(ambiguous = false) {
  const calls = [];
  const module = { exports: {} };
  const tab = { url: 'https://example.org/account', startCDPSession: async () => ({ close: async () => {} }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/state.js'), 'utf8'), {
    module, Buffer, URL, require() { return { protocol: () => ({ dispose() {}, async send(method) {
      calls.push(method);
      if (method === 'Target.getTargets') return { targetInfos: Array(ambiguous ? 2 : 1).fill({ type: 'page', url: tab.url, targetId: 'owned' }) };
      if (method === 'Target.attachToTarget') return { sessionId: 'owned' };
      if (method === 'Network.getCookies') return { cookies: [{ name: 'generated', value: 'test', domain: 'example.org', path: '/' }, { name: 'unrelated', value: 'excluded', domain: 'other.example', path: '/' }] };
      if (method === 'Runtime.evaluate') return { result: { value: { origin: 'https://example.org', localStorage: [], indexedDB: [] } } };
      throw new Error('unexpected_operation');
    } }) }; },
  });
  return { capture: module.exports.capture, tab, calls };
}

test('Session Data capture returns only the selected web origin state', async () => {
  const f = fixture();
  const exported = await f.capture(f.tab, 'shared');
  assert.equal(exported.origin, 'https://example.org');
  assert.deepEqual(Array.from(exported.state.cookies, cookie => cookie.name), ['generated']);
  assert.equal(exported.state.origins[0].origin, exported.origin);
});

test('ambiguous page targets and non-web tabs are refused before exporting state', async () => {
  const f = fixture(true);
  await assert.rejects(f.capture(f.tab, 'shared'), /selected_page_ambiguous/);
  assert.deepEqual(f.calls, ['Target.getTargets']);
  f.tab.url = 'file:///private';
  await assert.rejects(f.capture(f.tab, 'shared'), /site_not_allowed/);
});
