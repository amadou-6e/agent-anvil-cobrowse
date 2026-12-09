/** Independent tab grants, owner controls and discovery without private accounts. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSharingUI } = require('../src/sharing-ui');
const { startObservation } = require('../src/observation');

/** Provide editor events and grant history so stale callbacks can be exercised. */
function fixture(progress=async()=>({dispose(){}})) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-tabs-'));
  const tabs = [1, 2, 3].map(n => ({ title: 'Tab ' + n, url: 'https://example.org/' + n }));
  const events = {};
  const states = new Map();
  const items = [];
  const contexts = new Map();
  const window = {
    browserTabs: tabs, activeBrowserTab: tabs[0], activeColorTheme: { kind: 2 },
    createStatusBarItem() { const item = { show() { this.visible = true; }, hide() { this.visible = false; } }; items.push(item); return item; },
    onDidOpenBrowserTab(fn) { events.open = fn; return { dispose() {} }; },
    onDidCloseBrowserTab(fn) { events.close = fn; return { dispose() {} }; },
    onDidChangeBrowserTabState(fn) { events.change = fn; return { dispose() {} }; },
    onDidChangeActiveBrowserTab(fn) { events.active = fn; return { dispose() {} }; },
    showInformationMessage: async () => 'Start recording',
    showQuickPick: async () => undefined,
    showWarningMessage() {}, showErrorMessage(message) { assert.fail(message); },
  };
  const sharing = createSharingUI({ window, StatusBarAlignment: { Left: 1 },
    commands: { executeCommand(_, key, value) { contexts.set(key, value); } },
  }, { globalStorageUri: { fsPath: root }, subscriptions: [] }, async (_, tab, options) => {
    const grant = { mode: options.mode, origin: new URL(tab.url).origin, disposed: false, calls: [],
      async showLoginProgress(){return progress();},
      async setFollowing(...args) { this.calls.push(args); }, clearFeedback() { this.cleared = true; },
      clearRecordingHistory() { this.recordingHistoryCleared = true; }, async clearHistory() { this.historyCleared = true; },
      async dispose() { this.disposed = true; options.onRevoked('stopped'); },
    };
    states.set(tab, { grant, options });
    return grant;
  });
  return { root, tabs, window, events, states, items, contexts, sharing,
    activate(tab) { window.activeBrowserTab = tab; events.active(); },
    async dispose() { await sharing.stop(); fs.rmSync(root, { recursive: true, force: true }); },
  };
}

test('host verification guard covers pending and visible screens, ends once, and clears failed starts',async()=>{
 let release,fail=false;const pending=new Promise(resolve=>{release=resolve;});
 const f=fixture(async()=>{if(fail)throw Error('progress_failed');await pending;return {dispose(){}};});
 const tab=f.tabs[0];try{
  await f.sharing.selectAccess('session_data');const grant=f.sharing.sessionGrant(tab);
  const opening=grant.showLoginProgress();assert.equal(f.sharing.isVerificationActive(tab),true);
  release();const first=await opening,second=await grant.showLoginProgress();
  await first.dispose();assert.equal(f.sharing.isVerificationActive(tab),true);
  await second.dispose();await first.dispose();assert.equal(f.sharing.isVerificationActive(tab),false);
  fail=true;await assert.rejects(grant.showLoginProgress(),/progress_failed/);assert.equal(f.sharing.isVerificationActive(tab),false);
 }finally{await f.dispose();}
});

test('multiple tabs retain distinct permissions and recording; End and closure affect only their tab', async () => {
  const f = fixture();
  const [first, second, unshared] = f.tabs;
  try {
    await f.sharing.selectAccess('session_data');
    const a = f.sharing.sessionGrant(first);
    await f.sharing.follow();
    assert.equal(f.items[0].visible, true);
    f.activate(second);
    assert.equal(f.contexts.get('cobrowse.accessMode'), 'none');
    assert.equal(f.items[0].visible, false);
    await f.sharing.selectAccess('interact');
    const b = f.states.get(second).grant;
    assert.equal(a.disposed, false);
    f.sharing.clearFeedback();
    assert.equal(b.cleared, true);
    assert.equal(a.cleared, undefined);
    assert.equal(f.sharing.interactionGrant(first), a);
    assert.equal(f.sharing.interactionGrant(second), b);
    assert.equal(f.sharing.sessionGrant(first), a);
    assert.equal(f.sharing.sessionGrant(second), undefined);
    assert.equal(f.items[1].color, '#a78bfa');
    f.activate(first);
    assert.equal(f.items[0].visible, true);
    assert.equal(f.items[0].text, '$(record) Recording');
    assert.equal(f.contexts.get('cobrowse.accessMode'), 'session_data');
    const stale = f.states.get(first).options;
    await f.sharing.selectAccess('read_only');
    const replacement = f.states.get(first).grant;
      assert.equal(f.sharing.interactionGrant(first), undefined);
    assert.equal(a.disposed, true);
    assert.equal(b.disposed, false);
    assert.equal(f.items[0].visible, true);
    stale.onRevoked('late_callback');
    assert.equal(replacement.disposed, false);
    f.activate(unshared);
    await f.sharing.endAccess();
    assert.equal(b.disposed, false);
    f.activate(first);
    await f.sharing.endAccess();
    assert.equal(replacement.disposed, true);
    assert.equal(b.disposed, false);
    f.activate(second);
    assert.equal(f.contexts.get('cobrowse.accessMode'), 'interact');
    f.events.close(second);
    assert.equal(b.disposed, true);
    assert.equal(f.contexts.get('cobrowse.accessMode'), 'none');
  } finally { await f.dispose(); }
});

test('simultaneous grants in one storage directory are independently discoverable and revocable', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-discovery-tabs-'));
  const registry = path.join(root, 'registry');
  const { createClient } = await import('../mcp/client.mjs');
  const client = createClient({ directory: registry });
  const context = { globalStorageUri: { fsPath: root }, subscriptions: [] };
  const handles = [];
  try {
    for (const [n, mode] of [[1, 'read_only'], [2, 'session_data']]) {
      handles.push(await startObservation(context, { title: 'Tab ' + n, url: 'https://example.org/' + n }, {
        mode, discoveryDirectory: registry,
        controllerFactory: async () => ({
          perform: async operation => operation === 'status' ? { available: true } : { text: 'Tab ' + n },
          dispose: async () => {},
        }),
      }));
    }
    assert.notEqual(handles[0].connectionFile, handles[1].connectionFile);
    const { sessions } = await client.discover();
    assert.equal(sessions.length, 2);
    await assert.rejects(client.request('status'), /browser_selection_required/);
    for (const session of sessions) {
      assert.equal((await client.request('status', {}, session.id)).title, session.title);
    }
    await handles[0].dispose();
    const remaining = (await client.discover()).sessions;
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].title, 'Tab 2');
    assert.equal((await client.request('read_page', {}, remaining[0].id)).text, 'Tab 2');
    await handles[1].dispose();
    assert.equal((await client.discover()).sessions.length, 0);
    assert.equal(fs.existsSync(handles[1].connectionFile), false);
  } finally {
    await Promise.all(handles.map(handle => handle.dispose()));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('closing a tab during attachment disposes the late grant instead of publishing it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-pending-tab-'));
  const tab = { url: 'http://127.0.0.1/fixture' };
  let close, finish, started;
  const attached = new Promise(resolve => { started = resolve; });
  let disposed = false;
  const window = { activeBrowserTab: tab, browserTabs: [tab],
    createStatusBarItem: () => ({ show() {}, hide() {} }),
    onDidCloseBrowserTab(fn) { close = fn; return { dispose() {} }; },
    onDidChangeBrowserTabState: () => ({ dispose() {} }),
  };
  const sharing = createSharingUI({ window, StatusBarAlignment: { Left: 1 }, commands: { executeCommand() {} } },
    { globalStorageUri: { fsPath: root }, subscriptions: [] }, async () => {
      started();
      return new Promise(resolve => { finish = () => resolve({ mode: 'session_data', async dispose() { disposed = true; } }); });
    });
  try {
    const opening = sharing.shareSynthetic(tab, 'session_data');
    await attached;
    window.browserTabs = [];
    close(tab);
    finish();
    await assert.rejects(opening, /sharing_stopped/);
    assert.equal(disposed, true);
    assert.equal(sharing.sessionGrant(tab), undefined);
  } finally { await sharing.stop(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('revocation and recording errors remain visible only on the affected tab', async () => {
  const f = fixture();
  const [first, second] = f.tabs;
  try {
    await f.sharing.selectAccess('read_only');
    const a = f.states.get(first);
    a.options.onStateChanged({ error: 'recording_unavailable', recording: false });
    f.window.showQuickPick = async items => items.includes('Retry recording') ? 'Retry recording' : undefined;
    a.grant.setFollowing = async () => { throw new Error('recording_unavailable'); };
    await f.sharing.follow();
    assert.equal(f.items[0].visible, true);
    assert.match(f.items[0].text, /warning/);
    assert.match(f.items[0].tooltip, /unavailable/);
    f.activate(second);
    await f.sharing.selectAccess('interact');
    assert.equal(f.items[0].visible, true);
    a.options.onRevoked('sharing_stopped');
    assert.equal(f.items[1].text, '$(cobrowse-link) CoBrowse: View & Interact');
    f.activate(first);
    assert.equal(f.items[1].text, '$(warning) CoBrowse');
    assert.match(f.items[1].tooltip, /Access ended: sharing_stopped/);
    await f.sharing.selectAccess('read_only');
    assert.equal(f.items[1].text, '$(cobrowse-link) CoBrowse: View');
    await f.sharing.follow();
    const fresh = f.states.get(first);
    fresh.options.onStateChanged({ error: 'page_not_visible', recording: false });
    assert.equal(f.items[0].text, '$(warning) Recording unavailable');
    f.activate(second);
    assert.equal(f.items[0].text, '$(record) Recording');
    f.activate(first);
    assert.equal(f.items[0].text, '$(warning) Recording unavailable');
  } finally { await f.dispose(); }
});

test('permission choice stays on its named tab when focus changes during the picker',async()=>{
 const f=fixture();try{
  const [first,second]=f.tabs;
  f.window.showQuickPick=async items=>{f.activate(second);return items.find(item=>item.mode==='session_data');};
  await f.sharing.choosePermissions(first);
  assert.equal(f.states.get(first).grant.mode,'session_data');assert.equal(f.states.has(second),false);
 }finally{await f.dispose();}
});


test('permission replacement clears inheritance consent before granting a broader mode', async () => {
  const f = fixture();
  try {
    await f.sharing.selectAccess('read_only');
    f.sharing.toggleInheritance();
    assert.equal(f.sharing.inspect(f.tabs[0]).inheritance, true);
    await f.sharing.selectAccess('session_data');
    assert.equal(f.sharing.inspect(f.tabs[0]).inheritance, false);
    assert.equal(f.sharing.captureInheritance(f.tabs[0]), undefined);
  } finally { await f.dispose(); }
});


test('verified opener inheritance passes through real sharing begin without deleting its candidate', async () => {
  const f = fixture();
  try {
    const [parent,child] = f.tabs;
    for (const tab of [parent,child]) tab.startCDPSession = async () => {
      const listeners = new Set();
      return {
        onDidReceiveMessage(fn) { listeners.add(fn); return {dispose(){listeners.delete(fn);}}; },
        async close() {},
        async sendMessage(message) {
          assert.equal(message.method, 'Target.getTargets');
          const result = {targetInfos:[{type:'page',targetId:'parent',url:parent.url},{type:'page',targetId:'child',openerId:'parent',url:child.url}]};
          queueMicrotask(()=>{for(const fn of listeners)fn({id:message.id,result});});
        }
      };
    };
    await f.sharing.selectAccess('interact');
    f.sharing.toggleInheritance();
    f.events.open(child);
    for(let i=0;i<20&&!f.sharing.inspect(child);i++)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.sharing.inspect(child)?.mode, 'interact');
    assert.equal(f.sharing.inspect(child)?.recording, true);
    assert.equal(f.sharing.inspect(child)?.inheritance, false);
    assert.equal(f.sharing.inspect(parent)?.inheritance, true);
  } finally { await f.dispose(); }
});


test('every shared mode records immediately; history deletion preserves recording and offers no pause', async () => {
  const f = fixture(); try {
    for (const mode of ['read_only', 'interact', 'session_data']) {
      await f.sharing.selectAccess(mode);
      assert.equal(f.sharing.inspect(f.tabs[0]).recording, true);
      f.window.showQuickPick = async items => { assert.deepEqual(items, ['Delete history']); return 'Delete history'; };
      await f.sharing.follow();
      assert.equal(f.states.get(f.tabs[0]).grant.recordingHistoryCleared, true);
      assert.equal(f.states.get(f.tabs[0]).grant.historyCleared, undefined);
      assert.equal(f.sharing.inspect(f.tabs[0]).recording, true);
    }
    f.activate(f.tabs[2]);
    assert.equal(f.sharing.inspect(f.tabs[2]), undefined);
    assert.equal(f.items[0].visible, false);
  } finally { await f.dispose(); }
});
