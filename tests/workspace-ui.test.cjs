/** Exercise explicit sidebar consent and cancellation without opening account browsers. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createWorkspaceUI } = require('../src/workspace-ui');
const { loadTab } = require('./fixtures/load-tab.cjs');

/** Minimal native-host fixture; no HTTP/CDP or grant starts unless the test confirms. */
function fixture({ revealReject = false, empty = false, store, deferInspectorReady=false } = {}) {
  const tab = { url: 'https://example.org/private?token=hidden', title: 'Page' };
  const subscriptions = [], calls = [], commands = new Map(), reveals = [], panels = [];
  let provider, listener, settingsProvider;const viewProviders=new Map();let sidebarListener;let ui;let activeChange;let opened;let stateChange;let groupChange;
  const view = { webview: { options: {}, html: '', onDidReceiveMessage(fn) { listener = fn; return { dispose() {} }; } } };
  const disposable = () => ({ dispose() {} });
  const vscode = {
    EventEmitter: class { constructor() { this.event = () => disposable(); } fire() {} dispose() {} },
    ViewColumn: { Active: 1 },
    window: {
      browserTabs: empty ? [] : [tab], activeBrowserTab: empty ? undefined : tab,
      onDidChangeActiveBrowserTab(fn) { activeChange = fn; return disposable(); },
      onDidChangeBrowserTabState(fn){stateChange=fn;return disposable();},
      onDidOpenBrowserTab(fn) { opened = fn; return disposable(); },
      tabGroups: { all: [], activeTabGroup: {},onDidChangeTabGroups(fn){groupChange=fn;return disposable();} },
      createTreeView: (id,options) => {settingsProvider=options.treeDataProvider;return {dispose(){}, async reveal(...args){reveals.push(args);if(revealReject)throw new Error("tree_unavailable")}};},
      registerWebviewViewProvider(id, value) { viewProviders.set(id,value);if(id==='cobrowse.setup')provider=value;return disposable(); },
      showWarningMessage() {}, showInformationMessage() {},
      createWebviewPanel() { const panel = { webview: { html: '', postMessage(message) {this.lastMessage=message;return Promise.resolve(true);}, onDidReceiveMessage(fn) { this.receive = fn;if(!deferInspectorReady)queueMicrotask(()=>fn({command:'ready'}));return disposable(); } }, onDidDispose: disposable, dispose() {}, reveal() {} }; panels.push(panel); return panel; },
    },
    commands: { registerCommand(id, fn) { commands.set(id, fn); return disposable(); }, async executeCommand(id) { if (id === 'cobrowse.setup.focus') provider.resolveWebviewView(view); } },
  };
  const sharing = { inspect: () => undefined, useWorkspaceMenu() {}, onDidChangeAccess: disposable,
    async grantForOwner(...args) { calls.push(args); }, retainedCapture() {} };
  ui = createWorkspaceUI(vscode, { subscriptions }, sharing, {store});
  const sidebarMessages=[];
  viewProviders.get('cobrowse.sessions').resolveWebviewView({webview:{html:'',options:{},postMessage(message){
    sidebarMessages.push(message);
    if(message.reveal){const roots=ui.sessionProvider.getChildren();const node=roots.find(n=>n.id===message.selected)||roots.flatMap(n=>n.children?.()||[]).find(n=>n.id===message.selected);reveals.push([node,{select:true,focus:false,expand:true}]);if(revealReject)return Promise.reject(new Error('view_unavailable'));}
    return Promise.resolve(true);
  },onDidReceiveMessage(fn){sidebarListener=fn;return disposable();}}});
  void sidebarListener({command:'ready'});
  return { tab, calls, ui, sharing, vscode, commands, reveals, panels,stateChange:tab=>stateChange?.(tab),groupChange:()=>groupChange?.(), activate(tab) { vscode.window.activeBrowserTab = tab; activeChange?.(); }, openAfterActivation(tab) { vscode.window.browserTabs.push(tab); vscode.window.activeBrowserTab = tab; opened?.(tab); }, get treeProvider(){return ui.sessionProvider;},sidebarMessages,sidebarClick:message=>sidebarListener(message), get settingsProvider(){return settingsProvider;}, get setupHtml(){return view.webview.html;}, confirm: m => listener({ command: 'confirm', name: 'Owner session', mode: 'read_only', ...m }), cancel: () => listener({ command: 'cancel' }),
    dispose() { for (const d of subscriptions.reverse()) d.dispose(); } };
}

test('Review approves an existing tab into its named session with one access picker', async () => {
  const f = fixture(); try {
    const session = f.ui.state.create('Requested destination');
    f.ui.state.create('Another session');
    const tab = loadTab('http://127.0.0.1:55753'); tab.title = 'Preview';
    f.openAfterActivation(tab);
    const record = f.ui.state.track(tab);
    const request = f.ui.browserRequests.submitExisting({tab_id:record.id,session_id:session.id,title:'Chat preview',reason:'Inspect the preview',mode:'interact'});
    let picks = 0;
    f.vscode.window.showQuickPick = async (items, options) => {
      assert.equal(++picks, 1, 'no second session chooser');
      assert.match(options.title, /Requested destination/);
      return items.find(item => item.mode === 'interact');
    };
    await f.sidebarClick({command:'review-request',id:session.id+':browsers:'+request.request_id});
    const result = f.ui.browserRequests.status(request.request_id);
    assert.equal(result.state, 'approved'); assert.equal(result.session_id, session.id);
    assert.equal(record.session, session.id); assert.equal(f.calls[0][0], tab); assert.equal(f.calls[0][1], 'interact');
    assert.equal(f.ui.rows(session,'browsers')[0].record, record);
    assert.ok(f.sidebarMessages.at(-1).body.includes('Preview'));
    assert.ok(!tab.messages.some(message => message.method === 'Page.navigate'));
    assert.equal(f.vscode.window.browserTabs.length, 2);
  } finally { f.dispose(); }
});

test('Review without a destination still asks for a session; cancelling named approval leaves it pending', async () => {
  for (const named of [false, true]) {
    const f=fixture(); try {
      const session=f.ui.state.create('Owner destination');
      const tab=loadTab('https://example.net'); f.openAfterActivation(tab);
      const request=f.ui.browserRequests.submitExisting({tab_id:f.ui.state.track(tab).id,title:'Preview',reason:'Inspect',mode:'interact',...(named?{session_id:session.id}:{})});
      let picks=0;
      f.vscode.window.showQuickPick=async items=>{picks++; return named?undefined:picks===1?items.find(item=>item.mode==='none'):items.find(item=>item.session===session.id);};
      await f.sidebarClick({command:'review-request',id:named?session.id+':browsers:'+request.request_id:request.request_id});
      assert.equal(picks,named?1:2);
      assert.equal(f.ui.browserRequests.status(request.request_id).state,named?'pending':'approved');
      assert.equal(f.ui.state.track(tab).session,named?undefined:session.id);
      assert.equal(f.calls.length,0);
    } finally { f.dispose(); }
  }
});

test('Review never substitutes a missing requested session, including removal during approval', async () => {
  for (const during of [false,true]) {
    const f=fixture(); try {
      const session=f.ui.state.create('Requested destination'),other=f.ui.state.create('Unrelated');
      const tab=loadTab('https://example.net'); f.openAfterActivation(tab);
      const request=f.ui.browserRequests.submitExisting({tab_id:f.ui.state.track(tab).id,session_id:session.id,title:'Preview',reason:'Inspect',mode:'interact'});
      let picks=0; const warnings=[]; f.vscode.window.showWarningMessage=m=>warnings.push(m);
      f.vscode.window.showQuickPick=async items=>{picks++;f.ui.state.sessions.delete(session.id);return items.find(item=>item.mode==='interact');};
      if(!during)f.ui.state.sessions.delete(session.id);
      await f.sidebarClick({command:'review-request',id:session.id+':browsers:'+request.request_id});
      assert.equal(picks,during?1:0);assert.equal(f.calls.length,0);
      assert.equal(f.ui.state.track(tab).session,undefined);assert.equal(other.tabs.length,0);
      assert.equal(f.ui.browserRequests.status(request.request_id).state,during?'failed':'pending');
      assert.equal(warnings.length,during?1:0);
    } finally {f.dispose();}
  }
});

test('failed existing-tab approval shows a warning and never claims membership', async () => {
  const f=fixture();try{
    const session=f.ui.state.create('Destination'),tab=loadTab('https://example.net');f.openAfterActivation(tab);
    f.sharing.grantForOwner=async()=>{throw Error('grant unavailable');};
    const request=f.ui.browserRequests.submitExisting({tab_id:f.ui.state.track(tab).id,session_id:session.id,title:'Preview',reason:'Inspect',mode:'interact'});
    const warnings=[];f.vscode.window.showWarningMessage=m=>warnings.push(m);
    f.vscode.window.showQuickPick=async items=>items.find(item=>item.mode==='interact');
    await f.sidebarClick({command:'review-request',id:session.id+':browsers:'+request.request_id});
    assert.equal(f.ui.browserRequests.status(request.request_id).state,'opened_unshared');
    assert.equal(f.ui.state.track(tab).session,undefined);assert.equal(warnings.length,1);assert.match(warnings[0],/could not attach/);
  }finally{f.dispose();}
});

test('cancelling sidebar setup grants nothing and creates no session', async () => {
  const f = fixture(); try { await f.ui.beginSetup(f.tab, 'new'); await f.cancel(); await f.confirm(); assert.equal(f.calls.length, 0); assert.equal(f.ui.state.sessions.size, 0); } finally { f.dispose(); }
});

test('inspector opened during attachment replays current membership on ready, without another model change',async()=>{
 const f=fixture({deferInspectorReady:true});try{
  const session=f.ui.state.create('Delayed inspector');await f.ui.inspect(session,'browsers');
  const panel=f.panels[0];assert.match(panel.webview.html,/command:"ready"/);
  f.ui.state.attach(session,f.ui.state.track(f.tab));f.activate(f.tab);await new Promise(r=>setImmediate(r));
  assert.equal(panel.webview.lastMessage,undefined);
  await panel.webview.receive({command:'ready'});await new Promise(r=>setImmediate(r));
  assert.match(panel.webview.lastMessage.body,/class="record-entry/);assert.match(panel.webview.lastMessage.body,/Page/);
  assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});

test('Open waits for native browser activation and resolves a unique restored editor without opening another tab',async()=>{
 const f=fixture({empty:true});try{
  const a=f.tab,b={title:'Other',url:'https://other.example'};f.vscode.window.browserTabs.push(a,b);f.ui.state.track(a);f.ui.state.track(b);
  const na={label:'Page'},nb={label:'Other'},group={tabs:[na,nb],activeTab:nb,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;f.activate(b);
  f.vscode.commands.executeCommand=async(id,index)=>{if(id==='workbench.action.openEditorAtIndex'){assert.equal(index,0);group.activeTab=na;setTimeout(()=>f.activate(a),30);}};
  assert.equal(await f.ui.revealTab(a),true);assert.equal(f.vscode.window.activeBrowserTab,a);assert.equal(f.vscode.window.browserTabs.length,2);
  assert.equal(f.ui.diagnostics().operations.open.last_succeeded,true);assert.ok(f.ui.diagnostics().operations.open.last_ms>=25);
 }finally{f.dispose();}
});

test('Open refuses ambiguous unbound titles without opening or navigating a replacement',async()=>{
 const f=fixture({empty:true});try{
  const a=f.tab,b={title:'Page',url:'https://other.example'};f.vscode.window.browserTabs.push(a,b);f.ui.state.track(a);f.ui.state.track(b);
  const group={tabs:[{label:'Page'},{label:'Page'}],viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;
  let warnings=0,commands=0;f.vscode.window.showInformationMessage=()=>warnings++;f.vscode.commands.executeCommand=async()=>commands++;
  assert.equal(await f.ui.revealTab(a),false);assert.equal(commands,0);assert.equal(warnings,1);assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});

test('Open recovers the sole unclaimed editor despite a stale native title and verifies its browser identity',async()=>{
 const f=fixture({empty:true});try{
  const a=f.tab,b={title:'Second page',url:'https://other.example'};
  f.vscode.window.browserTabs.push(a,b);f.ui.state.track(a);f.ui.state.track(b);
  const na={label:'Page'},nb={label:'Old restored title'},group={tabs:[na,nb],activeTab:na,viewColumn:1};
  f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;f.activate(a);await new Promise(r=>setImmediate(r));
  f.vscode.commands.executeCommand=async(id,index)=>{if(id==='workbench.action.openEditorAtIndex'){assert.equal(index,1);group.activeTab=nb;setTimeout(()=>f.activate(b),30);}};
  assert.equal(await f.ui.revealTab(b),true);assert.equal(group.activeTab,nb);assert.equal(f.vscode.window.activeBrowserTab,b);assert.equal(f.calls.length,0);assert.equal(f.vscode.window.browserTabs.length,2);
 }finally{f.dispose();}
});

test('a sole stale-title candidate is not accepted when it activates a different browser',async()=>{
 const f=fixture({empty:true});try{
  const a=f.tab,b={title:'Second page',url:'https://other.example'};
  f.vscode.window.browserTabs.push(a,b);f.ui.state.track(a);f.ui.state.track(b);
  const na={label:'Page'},nb={label:'Old restored title'},group={tabs:[na,nb],activeTab:na,viewColumn:1};
  f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;f.activate(a);await new Promise(r=>setImmediate(r));
  f.vscode.commands.executeCommand=async(id)=>{if(id==='workbench.action.openEditorAtIndex')group.activeTab=nb;};
  assert.equal(await f.ui.revealTab(b),false);assert.equal(f.vscode.window.activeBrowserTab,a);assert.equal(f.ui.diagnostics().operations.open.last_succeeded,false);assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});

test('same-title activation lag cannot replace another browser binding, and Open verifies the native tab',async()=>{
 const f=fixture({empty:true});try{
  const a=f.tab,b={title:'Page',url:'https://other.example'};f.vscode.window.browserTabs.push(a,b);f.ui.state.track(a);f.ui.state.track(b);
  const na={label:'Page'},nb={label:'Page'},group={tabs:[na,nb],activeTab:na,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;
  f.activate(a);await new Promise(r=>setImmediate(r));group.activeTab=nb;f.activate(b);await new Promise(r=>setImmediate(r));group.activeTab=na;f.activate(b);
  f.vscode.commands.executeCommand=async(id,index)=>{if(id==='workbench.action.openEditorAtIndex'){assert.equal(index,1);group.activeTab=nb;}};
  assert.equal(await f.ui.revealTab(b),true);assert.equal(group.activeTab,nb);
 }finally{f.dispose();}
});

test('a native Open command that never activates its browser reports failure instead of success',async()=>{
 const f=fixture({empty:true});try{
  const a=f.tab,b={title:'Other',url:'https://other.example'};f.vscode.window.browserTabs.push(a,b);f.ui.state.track(a);f.ui.state.track(b);
  const na={label:'Page'},nb={label:'Other'},group={tabs:[na,nb],activeTab:nb,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;f.activate(b);
  let warnings=0;f.vscode.window.showWarningMessage=()=>warnings++;f.vscode.commands.executeCommand=async()=>{};
  assert.equal(await f.ui.revealTab(a),false);assert.equal(warnings,1);assert.equal(f.ui.diagnostics().operations.open.last_succeeded,false);
  // A failed unique candidate must not poison the next attempt while it remains open.
  na.label='Different native editor';const correct={label:'Page'};group.tabs.push(correct);
  f.vscode.commands.executeCommand=async(id,index)=>{if(id==='workbench.action.openEditorAtIndex'){assert.equal(index,2);group.activeTab=correct;f.activate(a);}};
  assert.equal(await f.ui.revealTab(a),true);assert.equal(group.activeTab,correct);
 }finally{f.dispose();}
});
test('confirm requires an unchanged live tab origin; private URL parts stay out of history', async () => {
  const f = fixture(); try {
    await f.ui.beginSetup(f.tab, 'new'); f.tab.url = 'https://other.example/'; await f.confirm(); assert.equal(f.calls.length, 0);
    assert.ok(!JSON.stringify(f.ui.state.track(f.tab).visits).includes('token'));
  } finally { f.dispose(); }
});
test('cancelling an in-flight attachment invalidates its authorization before membership publication', async () => {
  const f = fixture(); try {
    let finish, authorized;
    f.sharing.grantForOwner = async (_tab, _mode, _origin, check) => { authorized = check; await new Promise(resolve => { finish = resolve; }); };
    await f.ui.beginSetup(f.tab, 'new'); const pending = f.confirm(); assert.equal(authorized(), true);
    await f.cancel(); assert.equal(authorized(), false); finish(); await pending;
    assert.equal(f.ui.state.sessions.size, 0); assert.equal(f.ui.state.track(f.tab).session, undefined);
  } finally { f.dispose(); }
});
test('not-shared confirmation attaches metadata without enabling a capability', async () => {
  const f = fixture(); try {
    await f.ui.beginSetup(f.tab, 'new'); await f.confirm({ mode: 'none' });
    assert.equal(f.calls[0][1], 'none'); assert.equal(f.ui.state.sessions.size, 1);
    const s = [...f.ui.state.sessions.values()][0]; assert.equal(f.ui.rows(s, 'browsers')[0].fields.Access, 'Not shared / ended');
  } finally { f.dispose(); }
});
test('transfer progress accepts bounded stage metadata and never treats it as cleanup or profile proof', () => {
  const f = fixture(); try {
    const session = f.ui.state.create('Transfer'); f.ui.state.attach(session, f.ui.state.track(f.tab));
    f.ui.reportTransfer(f.tab, 'PRIVATE-COOKIE-PAYLOAD'); assert.equal(f.ui.rows(session, 'transfers').length, 0);
    f.ui.reportTransfer(f.tab, 'verifying'); const rows = f.ui.rows(session, 'transfers');
    assert.equal(rows.length, 1); assert.equal(rows[0].fields.stage, 'verifying');
    assert.match(rows[0].fields.cleanup, /Not established/); assert.match(rows[0].fields.reusableProfile, /Not established/);
  } finally { f.dispose(); }
});

test('a tree-reveal failure does not misreport successful session consent as a failed connection', async () => {
  const f = fixture({revealReject:true}); try {
    await f.ui.beginSetup(f.tab, 'new'); await f.confirm({mode:'none'});
    assert.equal(f.ui.state.sessions.size,1); assert.ok(f.ui.state.track(f.tab).session);
  } finally {f.dispose();}
});

test('a genuinely empty host exposes welcome content instead of a barren empty category', async () => {
  const f=fixture({empty:true});try {
    assert.deepEqual(f.treeProvider.getChildren(),[]);
    const {renderSessions}=require('../src/sessions-view');
    const welcome=renderSessions(f.treeProvider.getChildren());
    assert.match(welcome,/Create a session, then connect browser tabs whenever you need them\./);assert.doesNotMatch(welcome,/data-command="(?:open-browser|new-session)"/);
    f.vscode.window.showInputBox=async options=>{assert.ok(options.validateInput('https://user:password@example.org'));return 'https://example.org';};
    f.vscode.window.openBrowserTab=async url=>{assert.equal(url,'https://example.org');f.vscode.window.browserTabs.push(f.tab);return f.tab;};
    await f.commands.get('cobrowse.openBrowser')();
    assert.equal(f.calls.length,0);assert.equal(f.ui.state.sessions.size,0);
    assert.equal(f.treeProvider.getChildren()[0].children().length,1);
  }finally{f.dispose();}
});

test('opening an inspector record reveals that exact sidebar record and its ancestors', async()=>{
 const f=fixture();try{
  const session=f.ui.state.create('Navigation');const record=f.ui.state.track(f.tab);f.ui.state.attach(session,record);
  await f.ui.inspect(session,'browsers',record.id);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.reveals.at(-1)[0].selected,record.id);
  assert.deepEqual(f.reveals.at(-1)[1],{select:true,focus:false,expand:true});
  assert.match(f.panels[0].webview.html,/Collapse all entries/);
 }finally{f.dispose();}
});
test('short-lived transports appear under one local bridge, without invented agent identity',()=>{
 const f=fixture();try{
  const session=f.ui.state.create('Bridge');f.ui.state.attach(session,f.ui.state.track(f.tab));
  f.sharing.inspect=()=>({connections:[{id:'a',state:'Closed'},{id:'b',state:'Closed'}],requests:[{id:'r',connection:'a'}]});
  const rows=f.ui.rows(session,'connections');assert.equal(rows.length,1);assert.equal(rows[0].fields.Transports,2);assert.match(rows[0].fields.Identity,/Unknown/);assert.equal(rows[0].requests.length,1);
 }finally{f.dispose();}
});


test('a session without open tabs stays selectable and accepts a fresh explicit grant', async () => {
  const f = fixture(); try {
    await f.ui.beginSetup(f.tab, 'new'); await f.confirm();
    const session = [...f.ui.state.sessions.values()][0];
    f.ui.state.close(f.tab); f.vscode.window.browserTabs.length = 0;
    const fresh = { title: 'New tab', url: 'https://example.org/new' };
    f.vscode.window.browserTabs.push(fresh);
    await f.ui.beginSetup(fresh, 'existing');
    assert.ok(f.setupHtml.includes('value="' + session.id + '"'));
    assert.equal(f.calls.length, 1);
    assert.equal(f.ui.state.track(fresh).session, undefined);
    await f.confirm({ session: session.id, mode: 'read_only' });
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[1][0], fresh);
    assert.equal(f.ui.state.track(fresh).session, session.id);
    assert.equal(f.ui.state.records(session).length, 2);
    assert.equal(f.ui.state.records(session)[0].live, false);
    assert.equal(f.treeProvider.getChildren().find(n => n.session === session).description, '1 open tab');
  } finally { f.dispose(); }
});

test('an empty existing-session picker explains how to proceed', async () => {
  const f = fixture(); try {
    await f.ui.beginSetup(f.tab, 'existing');
    assert.ok(f.setupHtml.includes('No sessions yet: create a new session'));
  } finally { f.dispose(); }
});

test('new session creates an empty named inspector without opening or sharing a browser', async () => {
  const f=fixture({empty:true});try {
    f.vscode.window.showInputBox=()=>assert.fail('Session creation must stay in sidebar');
    f.vscode.window.openBrowserTab=()=>assert.fail('Empty session must not open a browser');
    await f.commands.get('cobrowse.newSession')();
    assert.equal(f.ui.state.sessions.size,0);
    assert.equal(f.sidebarMessages.at(-1).type,'begin-session');
    await f.sidebarClick({command:'create-session',name:'Research'});
    const session=[...f.ui.state.sessions.values()][0];
    assert.equal(session.name,'Research');assert.deepEqual(session.tabs,[]);
    assert.equal(f.calls.length,0);assert.equal(f.panels.length,1);
    assert.ok(f.treeProvider.getChildren().every(node=>node.id!=='new-session'));
    assert.match(f.panels[0].webview.html,/Room for a browser tab/);
  }finally{f.dispose();}
});

test('cancelled new-session naming creates no session or grant',async()=>{
 const f=fixture({empty:true});try{
  f.vscode.window.showInputBox=()=>assert.fail('No dialog');
  await f.commands.get('cobrowse.newSession')();
  assert.equal(f.ui.state.sessions.size,0);assert.equal(f.calls.length,0);assert.equal(f.panels.length,0);
 }finally{f.dispose();}
});

test('inline session validation creates nothing until a valid name is submitted', async()=>{
 const f=fixture({empty:true});try{
  for(const name of ['   ', 'a'.repeat(81), null]) {
   await f.sidebarClick({command:'create-session',name});
   assert.ok(f.sidebarMessages.at(-1).error);
   assert.equal(f.ui.state.sessions.size,0);
  }
  await f.sidebarClick({command:'create-session',name:'  Research  '});
  assert.equal([...f.ui.state.sessions.values()][0].name,'Research');
  assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});

test('settings are separate native entries and session/browser icons are distinct',()=>{
 const f=fixture();try{
  f.vscode.TreeItem=class{constructor(label,collapsibleState){this.label=label;this.collapsibleState=collapsibleState;}};
  f.vscode.ThemeIcon=class{constructor(id,color){this.id=id;this.color=color;}};
  f.vscode.TreeItemCollapsibleState={None:0,Collapsed:1};
  const session=f.ui.state.create('Research');f.ui.state.attach(session,f.ui.state.track(f.tab));
  const node=f.treeProvider.getChildren().find(n=>n.session===session);
  assert.deepEqual(f.treeProvider.getChildren(node),[]);
  const branch=f.treeProvider.getChildren().find(n=>n.session===session&&n.category==='browsers');
  const browser=branch.children()[0];
  assert.equal(f.treeProvider.getParent(browser).category,'browsers');
  const {renderSessions}=require('../src/sessions-view');
  const rendered=renderSessions(f.treeProvider.getChildren(),browser.id);
  assert.match(rendered,/class="heading/);
  assert.match(rendered,/class="record selected/);
  assert.doesNotMatch(rendered,/data-command="(?:open-browser|new-session)"/);
  assert.doesNotMatch(rendered,/Create a session, then connect browser tabs/);
  assert.deepEqual(f.settingsProvider.getChildren().map(n=>n.label),['General settings','Extension settings','Server connection']);
  const manifest=require('../package.json');
  assert.ok(manifest.contributes.views.cobrowse.some(v=>v.id==='cobrowse.settings'&&v.name==='Settings'));
  assert.ok(manifest.contributes.menus['view/title'].some(m=>m.command==='cobrowse.newSession'));
 }finally{f.dispose();}
});

test('browser port presentation does not replace labels in other inspector categories', () => {
  const f = fixture(); try {
    const session = f.ui.state.create('Sample'); f.ui.state.attach(session, f.ui.state.track(f.tab));
    f.ui.reportTransfer(f.tab, 'waiting_for_owner_login');
    const category = f.treeProvider.getChildren().find(node => node.session === session && node.category === 'transfers');
    assert.equal(category.children()[0].label, 'Transfer / waiting_for_owner_login');
  } finally { f.dispose(); }
});

test('pending browser proposals are counted separately from actual browser tabs', () => {
  const f = fixture(); try {
    const session = f.ui.state.create('Sample'); f.ui.state.attach(session, f.ui.state.track(f.tab));
    f.ui.browserRequests.submit({ url: 'http://localhost:17867', title: 'Requested page', reason: 'Test layout', mode: 'read_only', session_id: session.id });
    const category = f.treeProvider.getChildren().find(node => node.session === session && node.category === 'browsers');
    assert.equal(category.description, '1 + 1 requested'); assert.equal(category.children().length, 2);
  } finally { f.dispose(); }
});

test('switching to an unassigned browser reveals its own row instead of retaining another session highlight', async () => {
  const f = fixture(); try {
    const session = f.ui.state.create('Sample'); f.ui.state.attach(session, f.ui.state.track(f.tab));
    await f.ui.inspect(session, 'browsers', f.ui.state.track(f.tab).id);
    const unassigned = { url: 'http://localhost:17880', title: 'Unassigned browser' };
    f.vscode.window.browserTabs.push(unassigned); f.activate(unassigned);
    await new Promise(resolve => setImmediate(resolve));
    const selected = f.reveals.at(-1)[0];
    assert.equal(selected.record.tab, unassigned); assert.equal(selected.record.session, undefined);
    assert.equal(f.treeProvider.getParent(selected).id, 'unassigned'); assert.equal(f.calls.length, 0);
  } finally { f.dispose(); }
});

test('a tab registered after its active notification still becomes the selected unassigned row', async () => {
  const f = fixture(); try {
    f.activate(undefined); await new Promise(resolve => setImmediate(resolve));
    const tab = { url: 'http://localhost:17880', title: 'Late browser' };
    f.openAfterActivation(tab); await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.reveals.at(-1)[0].record.tab, tab); assert.equal(f.calls.length, 0);
  } finally { f.dispose(); }
});

test('flush sidebar rendering escapes page labels and keeps headings free of disclosure slots',()=>{
 const {renderSessions}=require('../src/sessions-view');
 const session={id:'session'};
 const heading={id:'session',label:'<img src=x onerror=alert(1)>',session};
 const category={id:'session:browsers',label:'Browser tabs',description:'1',session,category:'browsers',children:()=>[{id:'record',label:'<script>bad()</script>'}]};
 const html=renderSessions([heading,category],'record');
 assert.ok(!html.includes('<img'));assert.ok(!html.includes('<script>'));
 assert.ok(html.includes('&lt;img'));assert.ok(html.includes('&lt;script&gt;'));
 const header=html.slice(html.indexOf('<h3>'),html.indexOf('</h3>'));
 assert.ok(!header.includes('chevron'));assert.ok(!header.includes('<details'));
 assert.ok(html.includes('aria-current="true"'));
});

test('sidebar dispatch resolves current records and ignores forged identities without granting access',async()=>{
 const f=fixture();try{
  const session=f.ui.state.create('Research');f.ui.state.attach(session,f.ui.state.track(f.tab));
  await f.sidebarClick({command:'select',id:session.id+':browsers'});
  assert.equal(f.panels.length,1);assert.equal(session.category,'browsers');
  await f.sidebarClick({command:'select',id:'forged-session'});
  assert.equal(f.panels.length,1);assert.equal(f.calls.length,0);
  await new Promise(r=>setImmediate(r));await f.commands.get('cobrowse.collapseSessions')();
  assert.equal(f.sidebarMessages.at(-1).type,'collapse');
 }finally{f.dispose();}
});


test('inspector Settings is scoped to its own session and default edits affect only later creations',async()=>{
 const f=fixture({empty:true});try{
  const first=f.ui.state.create('First'),second=f.ui.state.create('Second');
  await f.ui.inspect(first,'settings');
  const panel=f.panels[0];assert.match(panel.webview.html,/data-category="settings"/);
  assert.match(panel.webview.html,/Changes apply only to First/);
  assert.ok(!panel.webview.html.includes('Clear session history'));
  await panel.webview.receive({command:'save-session-settings',id:second.id,value:{allowOpening:true,mode:'interact',preferred:true}});
  assert.equal(f.ui.agentOpening.sessionSettings(first.id).mode,'interact');
  assert.equal(f.ui.agentOpening.sessionSettings(second.id).mode,'disabled');
  f.ui.agentOpening.configureDefaults({allowOpening:true,mode:'session_data'});
  assert.equal(f.ui.agentOpening.sessionSettings(first.id).mode,'interact');
  await f.sidebarClick({command:'create-session',name:'Third'});
  const third=[...f.ui.state.sessions.values()].find(s=>s.name==='Third');
  assert.equal(third.settings.mode,'session_data');assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});


test('Connections groups the same MCP conversation without merging other or missing conversation claims',async()=>{
 const f=fixture();try{
  const session=f.ui.state.create('Attribution');f.ui.state.attach(session,f.ui.state.track(f.tab));
  const agent={client:'Sample Codex',version:'1.0',bridge:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',session:'sample-a',label:'<script>untrusted</script>'};
  f.sharing.inspect=()=>({connections:[
   {id:'a1',agent,state:'Closed'},{id:'a2',agent,state:'Closed'},
   {id:'b',agent:{...agent,session:'sample-b',label:'Other'},state:'Closed'},
   {id:'unknown',agent:{client:agent.client,bridge:agent.bridge},state:'Closed'}],
   requests:[{id:'qa',connection:'a1',operation:'read_page',outcome:'Returned',agent},
    {id:'qb',connection:'b',operation:'screenshot',outcome:'Returned',agent:{...agent,session:'sample-b'}}]});
  await f.ui.inspect(session,'connections');
  const html=f.panels[0].webview.html,groups=html.split('<details class="record-entry').slice(1);
  assert.equal(groups.length,3);assert.ok(groups[0].includes('read_page'));
  assert.ok(!groups[0].includes('screenshot'));assert.ok(groups[1].includes('screenshot'));
  assert.ok(html.includes('conversation unknown'));assert.ok(html.includes('Client-reported; not verified'));
  assert.ok(!html.includes('<script>untrusted</script>'));assert.ok(html.includes('&lt;script&gt;untrusted'));
 }finally{f.dispose();}
});

test('feedback inspector distinguishes viewport areas from legacy element notes',()=>{
 const f=fixture();try{
  const session=f.ui.state.create('Feedback');f.ui.state.attach(session,f.ui.state.track(f.tab));
  f.sharing.inspect=()=>({feedback:{feedback:[{sequence:1,note:'Area alignment',kind:'area',rect:{x:20,y:40,width:150,height:80}},
   {sequence:2,note:'Element label',element:{tag:'button',label:'Save'}}]}});
  const rows=f.ui.rows(session,'feedback');
  assert.equal(rows[0].fields.Selection,'Area');assert.equal(rows[0].fields.Area,'(20, 40) · 150 × 80 CSS px');
  assert.equal(rows[0].fields.Element,undefined);assert.equal(rows[1].fields.Selection,'Element');assert.equal(rows[1].fields.Label,'Save');
 }finally{f.dispose();}
});

test('feedback inspector renders an area crop without a durable store',async()=>{
 const f=fixture();try{
  const session=f.ui.state.create('Crop');f.ui.state.attach(session,f.ui.state.track(f.tab));
  f.sharing.inspect=()=>({feedback:{feedback:[{sequence:1,note:'Area',kind:'area',imageStatus:'captured',image:{mimeType:'image/png',data:'YQ=='},rect:{x:20,y:40,width:150,height:80}}]}});
  await f.ui.inspect(session,'feedback');assert.ok(f.panels[0].webview.html.includes('alt="Selected feedback area"'));assert.ok(f.panels[0].webview.html.includes('data:image/png;base64,YQ=='));
 }finally{f.dispose();}
});

test('renaming from sidebar preserves session identity and updates inspector title',async()=>{
 const f=fixture();try{const session=f.ui.state.create('Original');await f.ui.inspect(session,'browsers');
 await f.sidebarClick({command:'rename-session',id:session.id,name:'  Updated  '});
 assert.equal(session.name,'Updated');assert.equal(f.ui.state.sessions.get(session.id),session);assert.equal(f.panels[0].title,'Updated');
 assert.ok(f.ui.sessionProvider.getChildren().some(row=>row.label==='Updated'));
 }finally{f.dispose();}
});
test('unassigned browser closed without a close event is reconciled and cannot reappear on late events',async()=>{
 const f=fixture();try{const record=f.ui.state.track(f.tab);f.vscode.window.browserTabs=[];f.vscode.window.activeBrowserTab=undefined;f.activate(undefined);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.ui.state.find(record.id),undefined);assert.equal(f.ui.state.track(f.tab),undefined);assert.equal(f.ui.sessionProvider.getChildren().some(row=>row.id==='unassigned'),false);
 }finally{f.dispose();}
});

test('Reload acts on the same browser without creating a tab or changing its grant',async()=>{
 const f=fixture();try{const {loadTab}=require('./fixtures/load-tab.cjs'),native=loadTab('https://example.org');f.tab.startCDPSession=native.startCDPSession;native.url=f.tab.url;
 const session=f.ui.state.create('Reload'),record=f.ui.state.track(f.tab);f.ui.state.attach(session,record);await f.ui.inspect(session,'browsers');
 await f.panels[0].webview.receive({command:'reload',id:record.id});assert.equal(native.messages.filter(m=>m.method==='Page.reload').length,1);assert.equal(f.vscode.window.browserTabs.length,1);assert.equal(f.calls.length,0);assert.equal(record.session,session.id);
 }finally{f.dispose();}
});

test('session headings expose no pencil rename action',()=>{
 const {renderSessions}=require('../src/sessions-view');const session={id:'session'};
 const html=renderSessions([{id:'session',label:'My session',session}]);assert.ok(!html.includes('begin-rename'));assert.ok(html.includes('class="heading'));
});

test('closed participating browsers disappear from browser rows while retained feedback remains accessible',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{SessionStore}=require('../src/session-store');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-closed-ui-')),f=fixture({store:new SessionStore(directory,crypto.randomBytes(32))});
 try{
 const session=f.ui.state.create('History'),record=f.ui.state.track(f.tab);f.ui.state.attach(session,record);
 f.sharing.inspect=()=>({feedback:{feedback:[{sequence:1,note:'Retained owner note',element:{tag:'button',label:'Save'}}]}});
 await f.ui.inspect(session,'feedback');
 assert.equal(f.ui.rows(session,'browsers').length,1);f.ui.state.close(f.tab);f.vscode.window.browserTabs=[];f.vscode.window.activeBrowserTab=undefined;
 assert.equal(f.ui.rows(session,'browsers').length,0);assert.equal(f.ui.rows(session,'feedback')[0].label,'Retained owner note');
 const branch=f.ui.sessionProvider.getChildren().find(n=>n.session===session&&n.category==='browsers');assert.equal(branch.description,'0');assert.deepEqual(branch.children(),[]);
 await f.ui.inspect(session,'browsers');await new Promise(resolve=>setImmediate(resolve));const updated=f.panels[0].webview.lastMessage.body;assert.ok(!updated.includes('class="record-entry'));assert.ok(updated.includes('Room for a browser tab'));
 assert.equal(f.ui.state.records(session).length,1);
 }finally{f.dispose();fs.rmSync(directory,{recursive:true,force:true});}
});

test('sidebar browser context resolves live identity, closes only that tab, and ignores forged IDs',async()=>{
 const f=fixture();try{const session=f.ui.state.create('Close'),record=f.ui.state.track(f.tab);f.ui.state.attach(session,record);let closes=0;
 f.tab.close=async()=>{closes++;f.vscode.window.browserTabs=[];f.vscode.window.activeBrowserTab=undefined;};
 await f.commands.get('cobrowse.browser.close')({browserRecordId:'forged'});assert.equal(closes,0);
 const {renderSessions}=require('../src/sessions-view'),html=renderSessions(f.ui.sessionProvider.getChildren());assert.ok(html.includes('data-vscode-context'));assert.ok(html.includes('browserRecordId'));
 await f.commands.get('cobrowse.browser.close')({browserRecordId:record.id});assert.equal(closes,1);assert.equal(f.ui.rows(session,'browsers').length,0);
 }finally{f.dispose();}
});
test('owner opening a localhost port already tracked reuses it without another native tab',async()=>{
 const f=fixture();try{f.tab.url='http://127.0.0.1:17867/settings';let opens=0;f.vscode.window.openBrowserTab=async()=>{opens++;};
 await f.commands.get('cobrowse.openBrowser')('http://localhost:17867/another');assert.equal(opens,0);assert.equal(f.tab.url,'http://127.0.0.1:17867/settings');
 }finally{f.dispose();}
});

test('native open callback preserves an unbound creating duplicate instead of closing it',async()=>{
 const f=fixture();try{f.tab.url='http://127.0.0.1:17867/settings';const duplicate={url:'http://localhost:17867/another',title:'Creating browser'};let closes=0;
 duplicate.close=async()=>{closes++;};
 f.openAfterActivation(duplicate);assert.equal(closes,0);
 await new Promise(r=>setTimeout(r,550));assert.equal(closes,0);assert.equal(f.vscode.window.browserTabs.length,2);assert.equal(f.ui.state.tabs.get(duplicate).live,true);
 }finally{f.dispose();}
});

test('cleanup-only background editor matching never saves an unverified identity binding',async()=>{
 const f=fixture();try{
  f.tab.url='http://127.0.0.1:17885/first';const firstEditor={label:f.tab.title},secondEditor={label:'Duplicate'};
  const group={tabs:[firstEditor,secondEditor],activeTab:firstEditor,viewColumn:1};f.vscode.window.tabGroups={all:[group],activeTabGroup:group};
  f.activate(f.tab);await new Promise(resolve=>setImmediate(resolve));
  let closed=0;const tab={url:'http://localhost:17885/other',title:'Duplicate',async close(){closed++;}};
  f.openAfterActivation(tab);await new Promise(resolve=>setTimeout(resolve,550));
  assert.equal(closed,1,'unique cleanup readiness permits one deferred close');
  const record=f.ui.state.track(tab),diagnostic=f.ui.windowDiagnostics().tabs.find(item=>item.tab_id===record.id);
  assert.equal(diagnostic.bound_editor_present,false,'readiness match is not a verified native identity');
  assert.ok(f.vscode.window.browserTabs.includes(tab),'acknowledgment alone preserves the row');
 }finally{f.dispose();}
});

test('End access revokes sharing and moves the live browser out of its session',async()=>{
 const f=fixture();try{
 const session=f.ui.state.create('Source'),record=f.ui.state.track(f.tab);f.ui.state.attach(session,record);
 let stopped;f.sharing.stopTab=async tab=>{stopped=tab;};
 await f.ui.inspect(session,'browsers',record.id);
 await f.panels[0].webview.receive({command:'end',id:record.id});
 assert.equal(stopped,f.tab);const fresh=f.ui.state.tabs.get(f.tab);
 assert.equal(fresh.session,undefined);assert.notEqual(fresh.id,record.id);
 assert.equal(f.ui.state.find(record.id).live,false);assert.equal(f.ui.rows(session,'browsers').length,0);
 assert.equal(f.ui.sessionProvider.getChildren().find(n=>n.id==='unassigned').children()[0].record,fresh);
 }finally{f.dispose();}
});

test('dragging browsers changes membership without carrying sharing and opens destination permissions',async()=>{
 const f=fixture();try{
 const a=f.ui.state.create('Source'),b=f.ui.state.create('Destination');let stopped=0;
 f.sharing.stopTab=async()=>{stopped++;};const original=f.ui.state.track(f.tab);f.ui.state.attach(a,original);
 await f.sidebarClick({command:'move-browser',id:original.id,session:b.id});
 let current=f.ui.state.tabs.get(f.tab);assert.equal(current.session,b.id);assert.equal(stopped,1);assert.equal(f.calls.length,0);
 assert.ok(f.setupHtml.includes(b.id+'" selected'));assert.equal(f.ui.rows(a,'browsers').length,0);
 await f.cancel();await f.sidebarClick({command:'move-browser',id:current.id,session:''});
 current=f.ui.state.tabs.get(f.tab);assert.equal(current.session,undefined);assert.equal(stopped,2);
 await f.sidebarClick({command:'move-browser',id:current.id,session:a.id});
 assert.equal(f.ui.state.tabs.get(f.tab).session,a.id);assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});

test('invalid and duplicate-address drops do not revoke or move the source browser',async()=>{
 const f=fixture();try{
 const a=f.ui.state.create('Source'),b=f.ui.state.create('Destination');const source=f.ui.state.track(f.tab);f.ui.state.attach(a,source);
 const other={url:f.tab.url,title:'Other'};f.vscode.window.browserTabs.push(other);f.ui.state.attach(b,f.ui.state.track(other));
 let stopped=0;f.sharing.stopTab=async()=>{stopped++;};
 await f.sidebarClick({command:'move-browser',id:source.id,session:'missing'});
 await f.sidebarClick({command:'move-browser',id:source.id,session:b.id});
 assert.equal(stopped,0);assert.equal(source.session,a.id);
 }finally{f.dispose();}
});

test('failed revocation leaves browser membership unchanged instead of reporting disconnection',async()=>{
 const f=fixture();try{
 const source=f.ui.state.create('Source'),record=f.ui.state.track(f.tab);f.ui.state.attach(source,record);
 f.sharing.stopTab=async()=>{throw Error('revoke_failed');};
 await f.ui.inspect(source,'browsers',record.id);await f.panels[0].webview.receive({command:'end',id:record.id});
 assert.equal(f.ui.state.tabs.get(f.tab),record);assert.equal(record.session,source.id);
 }finally{f.dispose();}
});

test('sidebar browser rename updates the current record and escapes its displayed label',async()=>{
 const f=fixture();try{
 const session=f.ui.state.create('Session'),record=f.ui.state.track(f.tab);f.ui.state.attach(session,record);
   await f.sidebarClick({command:'rename-browser',id:record.id,name:'Browser <custom>'});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(record.title,'Browser <custom>');assert.equal(record.session,session.id);assert.equal(f.calls.length,0);
 assert.ok(f.sidebarMessages.at(-2)?.body?.includes('Browser &lt;custom&gt;')||f.sidebarMessages.some(m=>m.body?.includes('Browser &lt;custom&gt;')));
 await f.sidebarClick({command:'rename-browser',id:'forged',name:'Ignored'});assert.equal(record.title,'Browser <custom>');
 }finally{f.dispose();}
});

test('native opening keeps duplicates when the existing session permits them',async()=>{
 const f=fixture();try{
 const session=f.ui.state.create('Development');session.settings.allowDuplicates=true;f.ui.state.attach(session,f.ui.state.track(f.tab));
 let closed=false;const duplicate={url:f.tab.url,title:'Second browser',async close(){closed=true;}};f.openAfterActivation(duplicate);await new Promise(r=>setTimeout(r,550));
 assert.equal(closed,false);assert.equal(f.ui.state.tabs.get(duplicate).live,true);
 }finally{f.dispose();}
});


test('Open finds a prior native label after a group move while the same browser stays registered',async()=>{
 const f=fixture();try{
  const a=f.tab,b={title:'Other',url:'https://other.example'};f.openAfterActivation(b);
  const old={label:'Page'},other={label:'Other'},group={tabs:[old,other],activeTab:old,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;f.activate(a);await new Promise(r=>setImmediate(r));
  a.title='New page title';f.stateChange(a);const record=f.ui.state.track(a),id=record.id;
  const replacement={label:'Page'},moved={tabs:[replacement,other],activeTab:other,viewColumn:2};f.vscode.window.tabGroups.all=[moved];f.vscode.window.tabGroups.activeTabGroup=moved;f.activate(b);
  f.vscode.commands.executeCommand=async(id,index)=>{if(id==='workbench.action.openEditorAtIndex'){assert.equal(index,0);moved.activeTab=replacement;f.activate(a);}};
  assert.equal(await f.ui.revealTab(a),true);assert.equal(f.ui.state.track(a).id,id);assert.equal(f.vscode.window.browserTabs.length,2);assert.equal(f.calls.length,0);
 }finally{f.dispose();}
});

test('tab-group changes recover the active registered browser without waiting for a periodic refresh',async()=>{
 const f=fixture();try{
  const a=f.tab,b={title:'Page',url:'https://other.example'};f.openAfterActivation(b);const old={label:'Page'},other={label:'Page'},group={tabs:[old,other],activeTab:old,viewColumn:1};
  f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;f.activate(a);await new Promise(r=>setImmediate(r));
  const replacement={label:'Page'},moved={tabs:[replacement,other],activeTab:replacement,viewColumn:2};f.vscode.window.tabGroups.all=[moved];f.vscode.window.tabGroups.activeTabGroup=moved;
  f.groupChange();await new Promise(r=>setTimeout(r,10));assert.equal(await f.ui.revealTab(a),true);assert.equal(f.vscode.window.activeBrowserTab,a);assert.equal(f.vscode.window.browserTabs.length,2);
 }finally{f.dispose();}
});

test('concurrent Open requests are verified in order rather than stealing each others activation',async()=>{
 const f=fixture();try{
  const a=f.tab,b={title:'Other',url:'https://other.example'};f.openAfterActivation(b);const na={label:'Page'},nb={label:'Other'},group={tabs:[na,nb],activeTab:nb,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;
  const selected=[];f.vscode.commands.executeCommand=async(id,index)=>{if(id==='workbench.action.openEditorAtIndex'){selected.push(index);await new Promise(r=>setTimeout(r,20));group.activeTab=index===0?na:nb;f.activate(index===0?a:b);}};
  assert.deepEqual(await Promise.all([f.ui.revealTab(a),f.ui.revealTab(b)]),[true,true]);assert.deepEqual(selected,[0,1]);assert.equal(f.vscode.window.browserTabs.length,2);
 }finally{f.dispose();}
});

test('a registered active browser without a native editor is not reported as successfully focused',async()=>{
 const f=fixture();try{
  assert.equal(f.vscode.window.activeBrowserTab,f.tab);assert.equal(await f.ui.revealTab(f.tab),false);
  assert.equal(f.ui.diagnostics().operations.open.last_succeeded,false);assert.equal(f.vscode.window.browserTabs.length,1);
 }finally{f.dispose();}
});

test('a stable but wrong historical active pair must execute native verification and cannot poison identity',async()=>{
 const f=fixture();try{
  const a=f.tab,b={title:'Other',url:'https://other.example'};f.openAfterActivation(b);a.title='Current page';f.stateChange(a);
  const native={label:'Page'},other={label:'Unrelated'},group={tabs:[native,other],activeTab:native,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;
  f.activate(a);await new Promise(r=>setTimeout(r,10));let attempts=0;
  f.vscode.commands.executeCommand=async(id)=>{if(id==='workbench.action.openEditorAtIndex'){attempts++;f.activate(b);}};
  assert.equal(await f.ui.revealTab(a),false);assert.equal(attempts,1);
  assert.equal(f.ui.windowDiagnostics().tabs.find(item=>item.tab_id===f.ui.state.track(a).id).bound_editor_present,false);
  native.label='Other';f.activate(b);await new Promise(r=>setImmediate(r));assert.equal(await f.ui.revealTab(b),true);
 }finally{f.dispose();}
});

test('reveal overflow is bounded and queued requests cannot dispatch after disposal',async()=>{
 const f=fixture();let ended=false,release;try{
  const a=f.tab,b={title:'Other',url:'https://other.example'};f.openAfterActivation(b);const na={label:'Page'},nb={label:'Other'},group={tabs:[na,nb],activeTab:nb,viewColumn:1};f.vscode.window.tabGroups.all=[group];f.vscode.window.tabGroups.activeTabGroup=group;
  let entered;const reached=new Promise(r=>entered=r);let dispatched=0;
  f.vscode.commands.executeCommand=async(id)=>{if(id==='workbench.action.openEditorAtIndex'){dispatched++;entered();await new Promise(r=>release=r);}};
  const waiting=Array.from({length:20},()=>f.ui.revealTab(a));await reached;assert.equal(await f.ui.revealTab(a),false);
  f.dispose();ended=true;release();assert.deepEqual(await Promise.all(waiting),Array(20).fill(false));assert.equal(dispatched,1);
 }finally{release?.();if(!ended)f.dispose();}
});

test('historical titles never appear in diagnostic metadata or current rendered records',()=>{
 const f=fixture();try{f.tab.title='old-private-label';f.stateChange(f.tab);f.tab.title='Current';f.stateChange(f.tab);
  assert.ok(!JSON.stringify(f.ui.windowDiagnostics()).includes('old-private-label'));assert.ok(!JSON.stringify(f.ui.state.track(f.tab),(key,value)=>key==='tab'?undefined:value).includes('old-private-label'));
 }finally{f.dispose();}
});
