/** Login detection must follow the owned flow without exporting or double prompts. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { hashnodeLoginState, probeHashnodeLogin, watchHashnodeLogin } = require('../src/hashnode-login');

/** Render minimal generated DOM signals; no account names, storage or cookies. */
function detected(origin, pathname, headings, links = ['All drafts']) {
  const elements = values => values.map(textContent => ({ textContent, getClientRects: () => [{}] }));
  return vm.runInNewContext('(' + hashnodeLoginState.toString() + ')()', {
    location: { origin, pathname },
    document: { querySelectorAll: selector => elements(selector === 'a' ? links : headings) },
  });
}

test('detects the dashboard markers, not the login page or a different site', () => {
  assert.equal(detected('https://hashnode.com', '/', ['Your publications', 'Continue writing']), true);
  assert.equal(detected('https://hashnode.com', '/login', ['Your publications', 'Continue writing']), false);
  assert.equal(detected('https://accounts.example', '/', ['Your publications', 'Continue writing']), false);
  assert.equal(detected('https://hashnode.com', '/', ['Continue writing']), false);
  assert.equal(detected('https://hashnode.com', '/', ['Your publications', 'Continue writing'], []), false);
});

test('a provider redirect is pending without attaching to or reading that provider', async () => {
  assert.equal(await probeHashnodeLogin({ url: 'https://accounts.example/login', startCDPSession: () => assert.fail('Provider page must not be probed') }), false);
});

test('login completion fires once across repeated checks, including callback cancellation', async () => {
  let authenticated = false;
  let notifications = 0;
  const monitor = watchHashnodeLogin({}, async () => { notifications++; }, { probe: async () => authenticated });
  try {
    await monitor.check();
    authenticated = true;
    await Promise.all([monitor.check(), monitor.check()]);
    await monitor.check();
    assert.equal(notifications, 1);
  } finally { monitor.dispose(); }
});

test('closing or replacing the flow prevents a late result from prompting', async () => {
  let resolve;
  let notifications = 0;
  const monitor = watchHashnodeLogin({}, async () => { notifications++; }, { probe: () => new Promise(done => { resolve = done; }) });
  const pending = monitor.check();
  monitor.dispose();
  resolve(true);
  await pending;
  assert.equal(notifications, 0);
});

test('a transient failed probe can recover on the same flow', async () => {
  let attempts = 0;
  let notifications = 0;
  const monitor = watchHashnodeLogin({}, async () => { notifications++; }, {
    probe: async () => { if (++attempts === 1) throw new Error('page_loading'); return true; },
  });
  try { await monitor.check(); await monitor.check(); assert.equal(notifications, 1); }
  finally { monitor.dispose(); }
});
