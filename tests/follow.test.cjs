/** Retention, cancellation and failure checks for ephemeral click evidence. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { ClickHistory } = require('../src/follow');

test('opt in, capture, incremental reads, pause and deletion', async () => {
  const history = new ClickHistory(async () => ({ data: 'png', mimeType: 'image/png' }));
  history.record({ tag: 'button' });
  assert.equal(history.sequence, 0);
  history.active = true;
  history.record({ tag: 'button' });
  await history.chain;
  assert.equal(history.list().events[0].status, 'captured');
  assert.equal(history.list().events[0].image, undefined);
  assert.equal(history.list(1).events.length, 0);
  history.pause();
  history.record({ tag: 'a' });
  assert.equal(history.sequence, 1);
  history.active = true;
  history.record({ tag: 'button' });
  history.clear();
  await history.chain;
  assert.deepEqual(history.events, []);
});

test('rapid clicks, eviction and capture failures remain explicit', async () => {
  const history = new ClickHistory(async () => { throw new Error('capture failed'); }, { limit: 4 });
  history.active = true;
  for (let index = 0; index < 6; index++) history.record({ tag: 'button' });
  assert.equal(history.list().historyGap, true);
  assert.equal(history.events.length, 4);
  assert.equal(history.events.at(-1).status, 'capture_skipped_busy');
  await history.chain;
  assert.equal(history.events[0].status, 'capture_unavailable');
});

test('trusted toolbar clicks do not become website events, while site clicks still do', () => {
  const vm = require('node:vm');
  const { followClicks } = require('../src/follow');
  const events = []; let listener;
  class Element {
    constructor(id = '') { this.id = id; this.tagName = 'BUTTON'; this.textContent = 'Website'; }
    closest() { return this; } matches() { return false; } getAttribute() { return ''; }
  }
  const scope = { Element, location: { protocol: 'https:', origin: 'https://example.org' }, devicePixelRatio: 1,
    binding: payload => events.push(JSON.parse(payload)),
    document: { addEventListener(_, fn) { listener = fn; }, removeEventListener() {} } };
  vm.runInNewContext('(' + followClicks.toString() + ')("https://example.org", "binding", true)', scope);
  for (const id of ['__cobrowse_toolbar__', '__cobrowse_sharing_frame__']) listener({ isTrusted: true, composedPath: () => [new Element(id)] });
  assert.equal(events.length, 0);
  listener({ isTrusted: true, composedPath: () => [new Element()], clientX: 10, clientY: 50, button: 0 });
  assert.equal(events.length, 1); assert.equal(events[0].label, 'Website');
});
