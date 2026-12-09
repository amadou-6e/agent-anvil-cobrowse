/** Native menu state and explicit mode choices must stay scoped to the active browser. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSharingUI } = require('../src/sharing-ui');

test('checked menu labels decode to real checkmarks without mojibake', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8'));
  const commands = manifest.contributes.commands;
  assert.equal(commands.find(command => command.command.endsWith('access.viewChecked')).title, '\u2713 View');
  assert.equal(commands.find(command => command.command.endsWith('access.interactChecked')).title, '\u2713 View & Interact');
  assert.equal(commands.find(command => command.command.endsWith('access.sessionDataChecked')).title, '\u2713 View & Interact & Session Data');
});

test('access menu grants explicit modes, checks only the active tab and ends access', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-menu-'));
  const first = { url: 'https://example.org/', title: 'Example' };
  const second = { url: 'https://other.example/', title: 'Other' };
  const contexts = new Map();
  const messages = [];
  const statuses = [];
  let activeChanged;
  let themeChanged;
  let disposed = 0;
  let opened = 0;
  const vscode = {
    StatusBarAlignment: { Left: 1 },
    commands: { async executeCommand(command, key, value) { assert.equal(command, 'setContext'); contexts.set(key, value); } },
    window: {
      activeBrowserTab: first, browserTabs: [first, second],
      activeColorTheme: { kind: 2 },
      createStatusBarItem: () => { const item = { show() {}, hide() {} }; statuses.push(item); return item; },
      onDidCloseBrowserTab: () => ({ dispose() {} }),
      onDidChangeBrowserTabState: () => ({ dispose() {} }),
      onDidChangeActiveBrowserTab(callback) { activeChanged = callback; return { dispose() {} }; },
      onDidChangeActiveColorTheme(callback) { themeChanged = callback; return { dispose() {} }; },
      showInformationMessage(message) { messages.push(message); },
      showQuickPick: async items => items.find(item => item.mode === 'none'),
      showWarningMessage(message) { messages.push(message); },
      showErrorMessage(message) { assert.fail(message); },
    },
  };
  const sharing = createSharingUI(vscode, { globalStorageUri: { fsPath: root }, subscriptions: [] }, async (_, tab, options) => {
    opened++;
    return { mode: options.mode, origin: new URL(tab.url).origin, async dispose() { disposed++; } };
  });
  try {
    assert.equal(contexts.get('cobrowse.accessMode'), 'none');
    await sharing.selectAccess('read_only');
    assert.equal(statuses[1].text, '$(cobrowse-link) CoBrowse: View');
    assert.equal(statuses[1].color, '#22c55e');
    assert.equal(statuses[1].command, 'anvilBrowserState.access.choose');
    assert.equal(contexts.get('cobrowse.accessMode'), 'read_only');
    await sharing.selectAccess('read_only');
    assert.equal(opened, 1);
    vscode.window.activeBrowserTab = second;
    activeChanged();
    assert.equal(contexts.get('cobrowse.accessMode'), 'none');
    assert.equal(statuses[1].color, undefined);
    await sharing.endAccess();
    assert.equal(disposed, 0);
    vscode.window.activeBrowserTab = first;
    activeChanged();
    await sharing.selectAccess('interact');
    assert.equal(disposed, 1);
    assert.equal(contexts.get('cobrowse.accessMode'), 'interact');
    assert.equal(statuses[1].color, '#a78bfa');
    vscode.window.activeColorTheme.kind = 1; themeChanged();
    assert.equal(statuses[1].color, '#6d28d9');
    vscode.window.activeColorTheme.kind = 2; themeChanged();
    await sharing.selectAccess('session_data');
    assert.equal(sharing.sessionGrant(first).mode, 'session_data');
    assert.equal(sharing.sessionGrant(second), undefined);
    assert.equal(statuses[1].color, '#f87171');
    await sharing.choosePermissions();
    assert.equal(disposed, 3);
    assert.equal(sharing.sessionGrant(first), undefined);
    assert.equal(statuses[1].color, undefined);
    assert.equal(contexts.get('cobrowse.accessMode'), 'none');
    assert.equal(statuses[1].command, 'anvilBrowserState.access.choose');
  } finally { await sharing.stop(); fs.rmSync(root, { recursive: true, force: true }); }
});
