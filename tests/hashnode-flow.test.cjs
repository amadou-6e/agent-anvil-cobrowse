/** Exercise automatic completion consent and concurrency without account data. */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** Load the real extension against isolated editor/transfer boundaries. */
function fixture({ fullAccess = true, transfer } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-login-flow-'));
  const tab = { url: 'https://hashnode.com/', title: 'Generated authenticated dashboard' };
  const commands = new Map();
  const transfers = [];
  const errors = [];
  let detected;
  let close;
  let prompts = 0;
  let changed;
  let progressActive = false;
  let progressDisposed = 0;
  const createGrant = () => ({ showLoginProgress: async () => {
    progressActive = true;
    return { dispose: async () => { progressActive = false; progressDisposed++; } };
  } });
  let grant = fullAccess ? createGrant() : undefined;
  const sharing = {
    onDidChangeAccess(fn) { changed = fn; return { dispose() {} }; },
    sessionGrant(selected) { return selected === tab ? grant : undefined; },
  };
  const vscode = {
    StatusBarAlignment: { Left: 1 }, ViewColumn: { Active: 1 }, ProgressLocation: { Notification: 1, Window: 2 },
    commands: { registerCommand(name, fn) { commands.set(name, fn); return { dispose() {} }; }, executeCommand: async () => {} },
    window: {
      browserTabs: [tab], activeBrowserTab: tab,
      createStatusBarItem: () => ({ show() {} }),
      onDidCloseBrowserTab(fn) { close = fn; return { dispose() {} }; },
      showWarningMessage: async () => { prompts++; assert.fail('No additional verification confirmation is allowed'); },
      showInformationMessage() {}, showErrorMessage(message) { errors.push(message); },
      withProgress: async (options, run) => { assert.equal(options.location, 2); assert.equal(progressActive, true); return run(); },
      openBrowserTab: () => assert.fail('Existing authenticated tab must be reused'),
    },
  };
  const context = { globalStorageUri: { fsPath: root }, subscriptions: [] };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8'), {
    exports: module.exports, module, process: { env: {} },
    require(name) {
      if (name === 'vscode') return vscode;
      if (name === './service') return { verifyTransfer: async (...args) => { transfers.push(args); return await transfer?.(...args) || { status: 'verified_not_user_accepted', completionDisplayed: true }; } };
      if (name === './window-bridge') return { registerWindowBridge: () => ({ dispose() {} }) };
      if (name === './sharing-ui') return { createSharingUI: () => sharing };
      if (name === './connection-ui') return { createConnectionUI: () => ({ connect() {} }) };
      if (name === './lifecycle') return { initialize: () => ({ dispose() {} }) };
      if (name === './hashnode-login') return { watchHashnodeLogin: (_, fn) => { detected = fn; return { dispose() {} }; } };
      return require(name.startsWith('.') ? path.join(__dirname, '..', 'src', name) : name);
    }, URL, AbortController,
  });
  module.exports.activate(context);
  return { tab, vscode, transfers, errors, commands,
    get prompts() { return prompts; },
    get progressActive() { return progressActive; },
    get progressDisposed() { return progressDisposed; },
    start: () => commands.get('anvilBrowserState.connectHashnode')(),
    detected: () => detected(), close: () => close(tab),
    setFullAccess(enabled) { grant = enabled ? createGrant() : undefined; changed(); },
    stage: () => JSON.parse(fs.readFileSync(path.join(root, 'hashnode-trial-status.json'), 'utf8')).stage,
    dispose: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test('Session Data approval continues detected login without another verification prompt', async () => {
  const flow = fixture();
  try {
    await flow.start();
    assert.equal(flow.stage(), 'waiting_for_owner_login');
    await flow.detected();
    assert.equal(flow.prompts, 0);
    assert.equal(flow.transfers.length, 1);
    assert.equal(flow.transfers[0][1], flow.tab);
    assert.equal(flow.stage(), 'verified_not_user_accepted');
    assert.equal(flow.progressDisposed, 1);
    assert.equal(flow.progressActive, false);
  } finally { flow.dispose(); }
});

test('login with View or Interact waits for Session Data approval and exports nothing', async () => {
  const flow = fixture({ fullAccess: false });
  try { await flow.start(); await flow.detected(); assert.equal(flow.transfers.length, 0); assert.equal(flow.stage(), 'awaiting_session_access'); }
  finally { flow.dispose(); }
});

test('manual and automatic verification cannot create duplicate transfers', async () => {
  let release;
  const flow = fixture({ transfer: () => new Promise(resolve => { release = resolve; }) });
  try {
    await flow.start();
    const first = flow.detected();
    await new Promise(resolve => setImmediate(resolve));
    await flow.commands.get('anvilBrowserState.verifyHashnode')();
    assert.equal(flow.prompts, 0);
    assert.equal(flow.transfers.length, 1);
    release();
    await first;
    assert.equal(flow.transfers.length, 1);
  } finally { flow.dispose(); }
});

test('closing the selected tab while waiting for permission prevents export', async () => {
  const flow = fixture({ fullAccess: false });
  try {
    await flow.start();
    await flow.detected();
    flow.vscode.window.browserTabs = [];
    flow.close();
    flow.setFullAccess(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(flow.transfers.length, 0);
    assert.equal(flow.stage(), 'awaiting_session_access');
  } finally { flow.dispose(); }
});

test('the throbber stays visible during verification and is removed on failure', async () => {
  let release;
  const flow = fixture({ transfer: () => new Promise((resolve, reject) => { release = () => reject(new Error('generated_failure')); }) });
  try {
    await flow.start();
    const pending = flow.detected();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(flow.progressActive, true);
    release(); await pending;
    assert.equal(flow.stage(), 'verification_error');
    assert.equal(flow.progressActive, false);
    assert.equal(flow.progressDisposed, 1);
  } finally { flow.dispose(); }
});

test('completion display failure stops the throbber and explains that verification passed', async () => {
  const flow = fixture({ transfer: async () => ({ status: 'verified_not_user_accepted', completionDisplayed: false }) });
  let warning;
  flow.vscode.window.showWarningMessage = message => { warning = message; };
  try {
    await flow.start(); await flow.detected();
    assert.equal(flow.progressActive, false);
    assert.match(warning, /verified, but the completion screen/);
  } finally { flow.dispose(); }
});

test('upgrading after login automatically resumes once; downgrade revokes the captured approval', async () => {
  let release;
  const flow = fixture({ fullAccess: false, transfer: () => new Promise(resolve => { release = resolve; }) });
  try {
    await flow.start(); await flow.detected();
    flow.setFullAccess(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(flow.transfers.length, 1);
    const assertAccess = flow.transfers[0][2].assertSessionAccess;
    const signal = flow.transfers[0][2].signal;
    assert.equal(signal.aborted, false);
    assert.doesNotThrow(assertAccess);
    flow.setFullAccess(false);
    assert.equal(signal.aborted, true);
    assert.throws(assertAccess, /capability_denied/);
    release();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(flow.transfers.length, 1);
  } finally { flow.dispose(); }
});

test('upgrading from the status menu resumes while the permission notice is still open', async () => {
  let dismiss;
  const flow = fixture({ fullAccess: false });
  flow.vscode.window.showInformationMessage = () => new Promise(resolve => { dismiss = resolve; });
  let pending;
  try {
    await flow.start();
    pending = flow.detected();
    flow.setFullAccess(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(flow.transfers.length, 1);
  } finally {
    dismiss?.(); await pending; await new Promise(resolve => setImmediate(resolve));
    flow.dispose();
  }
});
