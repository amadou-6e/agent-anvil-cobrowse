/** Address selection and terminal lifecycle must never alter browser permissions. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createConnectionUI, serverAddress } = require('../src/connection-ui');

function fixture() {
  const terminals = [];
  const secrets = new Map();
  const state = new Map();
  const errors = [];
  let close;
  let choice = 0;
  let fail = false;
  let listening = false;
  let serverClosed = false;
  const context = { extensionPath: '/cobrowse', subscriptions: [],
    secrets: { get: async key => secrets.get(key), store: async (key, value) => secrets.set(key, value) },
    globalState: { get: key => state.get(key), update: async (key, value) => state.set(key, value) },
  };
  const vscode = {
    StatusBarAlignment: { Left: 1 },
    workspace: { getConfiguration: () => ({ get: (key, fallback) => key === 'serverAddresses' ? ['http://127.0.0.1:43127', 'https://cobrowse.example'] : fallback }) },
    window: {
      createStatusBarItem: () => assert.fail('Optional endpoint connection must not create a status-bar item'),
      showQuickPick: async (items, options) => { assert.equal(options.title, 'Connect CoBrowse'); return items[choice]; },
      showErrorMessage: message => errors.push(message),
      onDidCloseTerminal(fn) { close = fn; return { dispose() {} }; },
      createTerminal(options) { const terminal = { options, shown: false, disposed: false,
        show() { this.shown = true; }, dispose() { this.disposed = true; close(this); },
      }; terminals.push(terminal); return terminal; },
    },
  };
  const connection = createConnectionUI(vscode, context, {
    async fetch(address, options) {
      assert.match(address, /\/api\/v1\/sessions$/);
      assert.equal(options.redirect, 'error');
      if (fail) throw new Error('server_unavailable');
      if (!listening) { const error = new TypeError('fetch failed'); error.cause = { code: 'ECONNREFUSED' }; throw error; }
      assert.match(options.headers.Authorization, /^Bearer [a-f0-9]{64}$/);
      return { ok: true, status: 200, json: async () => ({ version: 1, sessions: [] }) };
    },
    async startServer() { listening = true; return { close() { serverClosed = true; } }; },
  });
  return { connection, terminals, errors, context,
    choose(index) { choice = index; }, fail() { fail = true; },
    get serverClosed() { return serverClosed; },
  };
}

test('server addresses reject embedded credentials, redirects in the URL and plaintext remote hosts', () => {
  assert.equal(serverAddress('http://127.0.0.1:43127/api/v1/'), 'http://127.0.0.1:43127');
  assert.equal(serverAddress('https://cobrowse.example/'), 'https://cobrowse.example');
  for (const address of ['http://remote.example', 'https://user:secret@cobrowse.example', 'file:///private', 'https://cobrowse.example/?token=secret', 'https://cobrowse.example/#secret']) assert.throws(() => serverAddress(address));
});

test('connecting with no terminal starts the local server and opens a dedicated CoBrowse terminal', async () => {
  const f = fixture();
  await f.connection.connect();
  assert.equal(f.errors.length, 0);
  assert.equal(f.terminals.length, 1);
  assert.equal(f.terminals[0].options.name, 'CoBrowse');
  assert.equal(f.terminals[0].options.isTransient, true);
  assert.equal(f.terminals[0].shown, true);
  assert.ok(!JSON.stringify(f.terminals[0].options.shellArgs).includes(f.terminals[0].options.env.COBROWSE_API_TOKEN));
  f.terminals[0].dispose();
  for (const subscription of f.context.subscriptions) subscription.dispose?.();
  assert.equal(f.serverClosed, true);
});

test('cancelling or failing reselection keeps the current connection and terminal', async () => {
  const f = fixture();
  await f.connection.connect();
  f.choose(-1); await f.connection.connect();
  assert.equal(f.terminals.length, 1);
  f.choose(1); f.fail(); await f.connection.connect();
  assert.equal(f.terminals[0].disposed, false);
  assert.equal(f.errors.length, 1);
});

test('reselecting an endpoint replaces only the owned CoBrowse terminal', async () => {
  const f = fixture();
  await f.connection.connect(); await f.connection.connect();
  assert.equal(f.terminals.length, 2);
  assert.equal(f.terminals[0].disposed, true);
  assert.equal(f.terminals[1].disposed, false);
});
