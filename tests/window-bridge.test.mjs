/** Exercise real local transport with fake windows; never use accounts or page data. */
import test from 'node:test';
import { loadTab } from './fixtures/load-tab.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startWindowBridge, registerWindowBridge } from '../src/window-bridge.js';
import { createWindowClient } from '../mcp/window-client.mjs';
import { createClient, requestFile } from '../mcp/client.mjs';
import { WorkspaceState } from '../src/workspace-state.js';
import { createAgentOpening } from '../src/agent-opening.js';
import { createNativeOpenings } from '../src/native-openings.js';

test('shared opening queue serializes owner and MCP preflight and never replaces an unfocusable existing tab',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-owned-opening-')),directory=path.join(root,'registry');
 const state=new WorkspaceState(),tabs=[];let release,entered,opens=0;
 const reached=new Promise(resolve=>entered=resolve),opening=createAgentOpening(state,{},tab=>tabs.includes(tab));
 const coordinator=createNativeOpenings({listed:tab=>tabs.includes(tab),eligible:()=>false});
 const native=async url=>{opens++;entered();await new Promise(resolve=>release=resolve);const tab=loadTab(url);tabs.push(tab);state.track(tab);coordinator.opened(tab);return tab;};
 const handle=await startWindowBridge({globalStorageUri:{fsPath:root}},{window:{openBrowserTab:native}},
  {directory,agentOpening:opening,withOpening:coordinator.run,identifyTab:tab=>state.track(tab).id,revealTab:async()=>false});
 const client=createWindowClient({directory,windowId:handle.id});let remote;
 try{
  const owner=coordinator.run(()=>native('http://127.0.0.1:17885/first'));await reached;
  remote=client.open('http://localhost:17885/another');await new Promise(resolve=>setTimeout(resolve,20));assert.equal(opens,1);
  release();await owner;const receipt=await remote;
  assert.equal(receipt.reused,true);assert.equal(receipt.opened,false);assert.equal(receipt.focused,false);assert.equal(opens,1);assert.equal(tabs.length,1);
  assert.equal(state.track(tabs[0]).session,undefined);assert.ok(!tabs[0].messages.some(m=>['Page.navigate','Page.reload'].includes(m.method)));
 }finally{release?.();if(remote)await remote;handle.dispose();opening.dispose();coordinator.dispose();fs.rmSync(root,{recursive:true,force:true});}
});

test('window tools expose only opted-in sessions and apply owner policy twice without an agent mode parameter', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-window-policy-'));
  const state = new WorkspaceState(), session = state.create('Sample session'), privateSession = state.create('Private name');
  const tabs = [], grants = [];
  const opening = createAgentOpening(state, { async grantForOwner(tab, mode, origin, valid) { assert.equal(valid(), true); grants.push({ tab, mode, origin }); } }, tab => tabs.includes(tab));
  const directory = path.join(root, 'registry');
  let failLoad = false;
  const handle = await startWindowBridge({ globalStorageUri: { fsPath: root } }, { window: { async openBrowserTab(url) { const tab = loadTab(url, failLoad ? { errorText: 'net::ERR_CONNECTION_REFUSED' } : {}); tabs.push(tab); return tab; } } },
    { directory, identifyTab: tab => state.track(tab).id, agentOpening: opening });
  const client = createWindowClient({ directory, windowId: handle.id });
  try {
    assert.deepEqual((await client.discover()).windows[0].agent_opening.sessions, []);
    opening.configure({ allowOpening: true, defaultSession: '', sessions: [{ id: session.id, mode: 'read_only' }] });
    const discovery = JSON.stringify(await client.discover()); assert.ok(!discovery.includes(privateSession.name));
    for (let i = 0; i < 2; i++) {
      const result = await client.open('https://example.org/path-'+i, undefined, session.id);
      assert.equal(result.shared, true); assert.equal(result.session_id, session.id); assert.equal(result.mode, 'read_only');
    }
    const reused=await client.open('https://example.org/path-0',undefined,session.id);assert.equal(reused.reused,true);assert.equal(reused.opened,false);assert.equal(reused.tab_id,state.track(tabs[0]).id);
    assert.equal(tabs.length,2);
    assert.equal(grants.length, 2); assert.equal(session.tabs.length, 2);
    const unassigned = await client.open('https://example.org'); assert.equal(unassigned.shared, false); assert.equal(unassigned.session_id, undefined);
    await assert.rejects(client.open('https://example.org', undefined, privateSession.id), /agent_session_not_allowed/);
    await assert.rejects(requestFile(handle.connectionFile, 'open_browser', { url: 'https://example.org', session_id: session.id, mode: 'session_data' }), /invalid_url/);
    assert.equal(tabs.length, 3);
    failLoad = true;
    const failed = await client.open('http://127.0.0.1:1', undefined, session.id);
    assert.equal(failed.load.state, 'failed'); assert.equal(failed.shared, false); assert.equal(failed.automatic_access, 'load_not_ready'); assert.equal(grants.length, 2);
    opening.configure({ allowOpening: false, defaultSession: '', sessions: [] });
    await assert.rejects(client.open('https://example.org'), /agent_opening_disabled/); assert.equal(tabs.length, 4);
  } finally { handle.dispose(); opening.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('opening works without shared tabs, requires window selection and cannot grant access', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-window-'));
  const directory = path.join(root, 'registry');
  const calls = [];
  const handles = [];
  try {
    for (const name of ['one', 'two']) handles.push(await startWindowBridge(
      { globalStorageUri: { fsPath: path.join(root, name) } },
      { workspace: { name }, window: { openBrowserTab: async (...args) => { calls.push([name, ...args]); return loadTab(args[0]); } } },
      { directory, identifyTab: () => 'workspace-tab-' + name }));
    const client = createWindowClient({ directory });
    const found = await client.discover();
    assert.deepEqual(found.windows.map(w => w.label).sort(), ['one', 'two']);
    assert.ok(!JSON.stringify(found).includes(root));
    assert.ok(!JSON.stringify(found).includes('token'));
    assert.deepEqual((await createClient({ directory }).discover()).sessions, []);
    await assert.rejects(client.open('https://example.org'), /window_selection_required/);
    const result = await client.open('https://example.org', handles[0].id);
    assert.equal(result.window_id, handles[0].id);
    assert.equal(result.shared, false);
    assert.equal(result.tab_id, 'workspace-tab-one');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'one');
    assert.match(calls[0][1], /^about:blank#cobrowse-/);
    assert.deepEqual(calls[0][2], { background: false, preserveFocus: false });
    assert.equal(result.load.state, 'loaded');
    assert.deepEqual((await createClient({ directory }).discover()).sessions, []);
    await assert.rejects(requestFile(handles[0].connectionFile, 'read_page'), /operation_not_supported/);
    await assert.rejects(requestFile(handles[0].connectionFile, 'open_browser', { url: 'https://example.org', mode: 'session_data' }), /invalid_url/);
    const bound = createWindowClient({ directory, windowId: handles[0].id });
    assert.equal((await bound.discover()).windows.length, 1);
    await assert.rejects(bound.open('https://example.org', handles[1].id), /window_selection_required/);
    await bound.open('https://example.org/next');
    assert.equal(calls.at(-1)[0], 'one');
    await handles[0].dispose();
    await assert.rejects(bound.open('https://example.org'), /window_unavailable/);
    assert.equal((await client.discover()).windows.length, 1);
    assert.equal(calls.length, 2);
  } finally {
    handles.forEach(handle => handle.dispose());
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('URL and token validation protects the window endpoint itself, not just the adapter', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-window-auth-'));
  let opened = 0;
  const handle = await startWindowBridge({ globalStorageUri: { fsPath: root } },
    { window: { openBrowserTab: async () => { opened++; } } }, { directory: path.join(root, 'registry') });
  try {
    for (const url of ['file:///tmp/x', 'command:workbench.action.closeWindow', 'javascript:alert(1)',
      'https://user:secret@example.org', '/relative', '', 'a'.repeat(8193)]) {
      await assert.rejects(requestFile(handle.connectionFile, 'open_browser', { url }), /invalid_url/);
    }
    const config = JSON.parse(fs.readFileSync(handle.connectionFile));
    const bad = path.join(root, 'wrong-token.json');
    fs.writeFileSync(bad, JSON.stringify({ ...config, token: 'wrong' }));
    await assert.rejects(requestFile(bad, 'open_browser', { url: 'https://example.org' }), /unauthorized/);
    assert.equal(opened, 0);
  } finally { handle.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('an unsettled opening blocks duplicates, while identity failure still reports the successful open', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-window-pending-'));
  let finish;
  let entered;
  const reached = new Promise(resolve => { entered = resolve; });
  let opens = 0;
  const handle = await startWindowBridge({ globalStorageUri: { fsPath: root } },
    { window: { openBrowserTab: async url => { opens++; entered(); await new Promise(resolve => { finish = resolve; }); return loadTab(url); } } },
    { directory: path.join(root, 'registry'), identifyTab: () => { throw new Error('private metadata detail'); } });
  try {
    const opening = requestFile(handle.connectionFile, 'open_browser', { url: 'https://example.org' });
    await reached;
    await assert.rejects(requestFile(handle.connectionFile, 'open_browser', { url: 'https://example.org' }), /window_open_pending/);
    assert.equal(opens, 1);
    finish();
    const result = await opening;
    const {stage,stage_code,elapsed_ms,deadline_ms,stages,target_matches,...legacyLoad}=result.load;
    assert.deepEqual({...result,load:legacyLoad}, { window_id: handle.id, tab_id: null, shared: false, load: { state: 'loaded', render_verified: false, navigation_dispatched: true } });
    assert.equal(stage,'readiness');assert.equal(stage_code,'ok');assert.equal(deadline_ms,4000);
    assert.equal(target_matches,1);assert.ok(elapsed_ms>=0);assert.ok(stages.length<=8);
  } finally { finish?.(); handle.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('the owner command identifies this exact window and copies only after choosing Copy ID', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-window-owner-'));
  let command;
  let copied;
  let text;
  let answer;
  const handle = registerWindowBridge({ globalStorageUri: { fsPath: root } }, {
    commands: { registerCommand: (name, fn) => { assert.equal(name, 'cobrowse.showWindowId'); command = fn; return { dispose() {} }; } },
    window: { showInformationMessage: async message => { text = message; return answer; }, showErrorMessage: message => assert.fail(message) },
    env: { clipboard: { writeText: async value => { copied = value; } } },
  }, { directory: path.join(root, 'registry') });
  try {
    await handle.ready;
    const client = createWindowClient({ directory: path.join(root, 'registry') });
    const id = (await client.discover()).windows[0].id;
    await command();
    assert.equal(text, 'CoBrowse window ID: ' + id);
    assert.equal(copied, undefined);
    answer = 'Copy ID'; await command();
    assert.equal(copied, id);
  } finally { handle.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});


test('window existing-tab transport requires exact window/tab/session and rejects agent-selected access',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-existing-')),state=new WorkspaceState(),session=state.create('Sample'),tabs=[loadTab('https://example.org/private?secret=hidden')],grants=[];
 const id=state.track(tabs[0]).id;const opening=createAgentOpening(state,{async grantForOwner(tab,mode){grants.push({tab,mode});}},tab=>tabs.includes(tab));opening.configureSession(session.id,{allowOpening:true,mode:'read_only',preferred:true});
 const directory=path.join(root,'registry');const handle=await startWindowBridge({globalStorageUri:{fsPath:root}},{window:{browserTabs:tabs}},{directory,agentOpening:opening});
 try{const client=createWindowClient({directory,windowId:handle.id});const list=await client.tabs();assert.equal(list.tabs[0].tab_id,id);assert.ok(!JSON.stringify(list).includes('secret'));
 await assert.rejects(requestFile(handle.connectionFile,'attach_browser',{tab_id:id,session_id:session.id,mode:'session_data'}),/invalid_browser_request/);
 await assert.rejects(client.attach(id,session.id,'a'.repeat(24)),/window_selection_required/);
 assert.equal((await client.attach(id,session.id)).shared,true);assert.equal(grants[0].tab,tabs[0]);assert.equal(grants[0].mode,'read_only');assert.equal(tabs.length,1);
 }finally{handle.dispose();opening.dispose();fs.rmSync(root,{recursive:true,force:true});}
});

test('agent opening respects duplicate-browser setting for the selected session',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-duplicates-')),state=new WorkspaceState(),session=state.create('Duplicates'),tabs=[];
 const opening=createAgentOpening(state,{inspect(){},async grantForOwner(){}},tab=>tabs.includes(tab));
 opening.configureSession(session.id,{allowOpening:true,mode:'none',preferred:false,allowDuplicates:true});
 const handle=await startWindowBridge({globalStorageUri:{fsPath:root}},{window:{async openBrowserTab(url){const tab=loadTab(url);tabs.push(tab);return tab;}}},{directory:path.join(root,'registry'),identifyTab:tab=>state.track(tab).id,agentOpening:opening});
 try{const client=createWindowClient({directory:path.join(root,'registry'),windowId:handle.id});
 for(let i=0;i<2;i++){const result=await client.open('http://localhost:8765',undefined,session.id);assert.equal(result.automatic_access,'applied');assert.equal(result.reused,undefined);}
 assert.equal(tabs.length,2);assert.equal(state.records(session).length,2);
 opening.configureSession(session.id,{allowOpening:true,mode:'none',preferred:false,allowDuplicates:false});
 const reused=await client.open('http://localhost:8765',undefined,session.id);assert.equal(reused.reused,true);assert.equal(tabs.length,2);
 }finally{handle.dispose();opening.dispose();fs.rmSync(root,{recursive:true,force:true});}
});
