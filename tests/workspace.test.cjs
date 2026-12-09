/** Session metadata and webview boundaries are independent of account/browser state. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { WorkspaceState, site } = require('../src/workspace-state');
const { facts, shell } = require('../src/workspace-ui');

test('sessions distinguish same-URL tabs and never restore participation to a reopened tab', () => {
  const state = new WorkspaceState(), a = { title: 'Same', url: 'https://example.org/private?secret=1#token' }, b = { ...a };
  const session = state.create('Review'), one = state.track(a), two = state.track(b);
  state.attach(session, one); assert.notEqual(one.id, two.id); assert.equal(two.session, undefined);
  assert.equal(one.visits[0].origin, 'https://example.org');
  state.close(a); assert.equal(state.records(session)[0].live, false);
  assert.throws(() => state.attach(session, one), /session_unavailable/);
  state.attach(session, two);
  assert.equal(two.session, session.id);
  assert.equal(state.records(session).length, 2);
  assert.equal(one.live, false);
  const reopened = state.track({ ...a }); assert.equal(reopened.session, undefined);
});
test('sessions cannot steal another session tab; origin metadata excludes credentials and non-web URLs', () => {
  const state = new WorkspaceState(), a = state.create('One'), b = state.create('Two'), tab = state.track({ title: 'Page', url: 'https://example.org' });
  state.attach(a, tab); assert.throws(() => state.attach(b, tab), /already_connected/);
  assert.equal(site('https://user:password@example.org/'), ''); assert.equal(site('file:///private'), '');
  assert.equal(site('https://example.org/a?token=private'), 'https://example.org');
});
test('owner evidence cannot become webview scripts or arbitrary links', () => {
  const html = shell(facts({ label: '</dd><img src=x onerror=alert(1)>', token: '<script>steal()</script>' }));
  assert.ok(html.includes('&lt;img')); assert.ok(!html.includes('<script>steal'));
  assert.ok(html.includes("default-src 'none'")); assert.ok(!html.includes('unsafe-inline'));
  assert.ok(!html.includes('https://'));
});
