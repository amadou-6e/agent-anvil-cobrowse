/** The verification screen must hide background controls and restore page state. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { loginProgress, pageSnapshot, actionTarget } = require('../src/page');

function fixture() {
  const roots = [];
  const element = () => ({
    attributes: new Map(), style: {}, children: [],
    setAttribute(name, value) { this.attributes.set(name, value); },
    getAttribute(name) { return this.attributes.get(name) ?? null; },
    removeAttribute(name) { this.attributes.delete(name); },
    append(...children) { this.children.push(...children); },
    attachShadow() { return element(); },
    remove() { const index = roots.indexOf(this); if (index >= 0) roots.splice(index, 1); },
  });
  const body = element(); body.inert = false; body.innerText = 'Private dashboard';
  const document = { body, title: 'Original dashboard', visibilityState: 'visible',
    getElementById: id => roots.find(root => root.id === id),
    createElement: element,
    documentElement: { append: node => roots.push(node) },
    querySelectorAll: () => assert.fail('Dashboard controls must not be exposed while covered'),
  };
  const context = vm.createContext({ document, location: { origin: 'https://hashnode.com' } });
  const call = (fn, ...args) => vm.runInContext('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')', context);
  return { document, body, call };
}

test('progress makes the background inert and restores its original title and accessibility state', () => {
  const f = fixture();
  f.body.setAttribute('aria-hidden', 'false');
  assert.equal(f.call(loginProgress), true);
  assert.equal(f.body.inert, true);
  assert.equal(f.body.getAttribute('aria-hidden'), 'true');
  assert.equal(f.document.title, 'Finishing sign-in | Agent Anvil');
  f.call(loginProgress); // Repeated installation must preserve the original state.
  f.call(loginProgress, true);
  assert.equal(f.body.inert, false);
  assert.equal(f.body.getAttribute('aria-hidden'), 'false');
  assert.equal(f.document.title, 'Original dashboard');
});

test('agent reads only the throbber state and cannot act on covered dashboard controls', () => {
  const f = fixture();
  f.call(loginProgress);
  const snapshot = f.call(pageSnapshot, 'https://hashnode.com', 'fresh');
  assert.match(snapshot.text, /Finishing sign-in/);
  assert.ok(!snapshot.text.includes('Private dashboard'));
  assert.equal(snapshot.elements.length, 0);
  assert.equal(f.call(actionTarget, 'https://hashnode.com', 'old:1', 'click').error, 'page_loading');
});

test('removing progress restores an absent aria attribute and preserves a pre-existing inert body', () => {
  const f = fixture(); f.body.inert = true;
  f.call(loginProgress); f.call(loginProgress, true);
  assert.equal(f.body.inert, true);
  assert.equal(f.body.getAttribute('aria-hidden'), null);
});
