/** Exercise selection gestures without granting page access or reading editable values. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { selectFeedback } = require('../src/feedback');

/** Minimal viewport fixture exposing trusted-event handlers and explicit timer completion. */
function fixture() {
  const listeners = new Map(), messages = [], nodes = [], timers = new Map(); let timerId = 0;
  const target = { tagName: 'BUTTON', textContent: 'Save', closest: () => null, querySelector: () => null,
    getAttribute: () => null, getBoundingClientRect: () => ({ x: 100, y: 100, width: 200, height: 80 }) };
  const toolbar = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 36 }) };
  const scope = { innerWidth: 800, innerHeight: 600, location: { origin: 'https://example.org' },
    document: { title: 'Generated page', createElement() { const node = { style: {}, append() {}, attachShadow() { return { append() {} }; }, setPointerCapture() {}, remove() { this.removed = true; } }; nodes.push(node); return node; },
      documentElement: { append() {} }, getElementById: () => toolbar, elementsFromPoint: () => [nodes[0], target] },
    addEventListener: (kind, fn) => listeners.set(kind, fn), removeEventListener: kind => listeners.delete(kind),
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id),
    receive: value => messages.push(JSON.parse(value)) };
  scope.window = scope;
  vm.runInNewContext('(' + selectFeedback.toString() + ')("receive")', scope);
  const fire = (type, extra = {}) => {
    const event = { type, isTrusted: true, button: 2, buttons: 2, pointerId: 1, clientX: 100, clientY: 100,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...extra };
    listeners.get(type)?.(event); return event;
  };
  return { fire, messages, target, listeners, nodes, flush() { for (const fn of [...timers.values()]) fn(); } };
}

test('right drags normalize both directions and send an area without element text', () => {
  for (const reverse of [false, true]) {
    const f = fixture();
    f.fire('pointerdown', { clientX: reverse ? 320 : 120, clientY: reverse ? 280 : 80 });
    f.fire('pointermove', { clientX: reverse ? 120 : 320, clientY: reverse ? 80 : 280 });
    assert.equal(f.nodes[2].style.width, '200px');
    f.fire('pointerup', { clientX: reverse ? 120 : 320, clientY: reverse ? 80 : 280, buttons: 0 });
    assert.equal(f.fire('contextmenu').prevented, true);
    f.flush();
    assert.deepEqual(f.messages[0].selection.rect, { x: 120, y: 80, width: 200, height: 200 });
    assert.equal(f.messages[0].selection.kind, 'area');
    assert.equal(f.messages[0].selection.element, undefined);
    assert.equal(f.listeners.size, 0);assert.equal(f.nodes[0].removed, true);
    assert.equal(f.fire('contextmenu').prevented, undefined);
  }
});

test('right click without a drag stays in selection mode; Escape clears a pending area', () => {
  const f = fixture();f.fire('pointerdown');f.fire('pointerup', { buttons: 0 });f.flush();
  assert.equal(f.messages.length, 0);
  f.fire('pointerdown');f.fire('pointerup', { clientX: 300, clientY: 200 });
  f.fire('keydown', { key: 'Escape' });f.flush();
  assert.equal(f.messages.length, 1);assert.equal(f.messages[0].kind, 'feedback_cancelled');assert.equal(f.listeners.size, 0);
});

test('area selection excludes toolbar and clamps the viewport', () => {
  const f = fixture();f.fire('pointerdown', { clientY: 10 });f.fire('pointerup', { clientX: 200, clientY: 200 });f.flush();
  assert.equal(f.messages.length, 0);
  f.fire('pointerdown', { clientX: 100, clientY: 100 });f.fire('pointerup', { clientX: -50, clientY: -20 });f.flush();
  assert.deepEqual(f.messages[0].selection.rect, { x: 0, y: 36, width: 100, height: 64 });
});

test('cancelled pointer and untrusted input cannot submit a selection', () => {
  const f = fixture();f.fire('pointerdown', { isTrusted: false });f.fire('pointerup', { clientX: 300, clientY: 200 });f.flush();
  assert.equal(f.messages.length, 0);
  f.fire('pointerdown');f.fire('pointercancel');f.fire('pointerup', { clientX: 300, clientY: 200 });f.flush();
  assert.equal(f.messages.length, 0);
  f.fire('click', { button: 0 });assert.equal(f.messages[0].selection.kind, 'element');
});

test('element click keeps field redaction and the existing note selection', () => {
  const f = fixture();f.target.closest = selector => selector.startsWith('input,') ? {} : null;f.target.textContent = 'PRIVATE FIELD VALUE';
  f.fire('click', { button: 0 });
  assert.equal(f.messages[0].selection.kind, 'element');assert.equal(f.messages[0].selection.element.label, '[field]');
  assert.equal(JSON.stringify(f.messages).includes('PRIVATE FIELD VALUE'), false);
});
