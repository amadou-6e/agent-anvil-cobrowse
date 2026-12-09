/** Verify instructions reach a fresh MCP client and never substitute for an owner grant. */
import test from 'node:test';
import { loadTab } from './fixtures/load-tab.cjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { startWindowBridge } from '../src/window-bridge.js';
import { startObservation } from '../src/observation.js';
import { WorkspaceState } from '../src/workspace-state.js';
import { createAgentOpening } from '../src/agent-opening.js';
import { createBrowserRequests } from '../src/browser-requests.js';

/** Parse text-only protocol responses, asserting tool errors at the call site. */
function payload(result) { return JSON.parse(result.content[0].text); }

test('fresh agent can recover a failed existing tab and withdraw a mistaken pending request over MCP', async () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-recovery-')),directory=path.join(root,'registry');
  const state=new WorkspaceState(),session=state.create('Chat'),tab=loadTab('http://127.0.0.1:55753',{initialError:true}),tabs=[tab],grants=[];
  const sharing={async grantForOwner(_tab,mode,_origin,valid){assert.equal(valid(),true);grants.push(mode);}};
  const opening=createAgentOpening(state,sharing,t=>tabs.includes(t)),window={browserTabs:tabs};
  opening.configureSession(session.id,{allowOpening:true,mode:'interact',preferred:false});const record=state.track(tab);
  const queue=createBrowserRequests(state,sharing,window),handle=await startWindowBridge({globalStorageUri:{fsPath:root}},{window},{directory,agentOpening:opening,browserRequests:queue});
  const client=new Client({name:'recovery-regression',version:'1.0'});
  try{
    const env={...process.env,COBROWSE_DISCOVERY_DIR:directory};delete env.COBROWSE_WINDOW_ID;
    await client.connect(new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../mcp/server.mjs',import.meta.url))],env,stderr:'pipe'}));
    assert.match(client.getInstructions(),/Do not queue owner approval to fix load_not_ready/);
    const args={window_id:handle.id,tab_id:record.id,session_id:session.id},call=async(name,args)=>payload(await client.callTool({name,arguments:args}));
    const failed=await call('cobrowse_attach_browser',args);assert.equal(failed.automatic_access,'load_not_ready');assert.match(failed.guidance,/cobrowse_reload_browser/);
    const request=await call('cobrowse_request_existing_browser',{...args,title:'Mistaken request',reason:'Recovery test',mode:'interact'});
    const blocked=await call('cobrowse_attach_browser',args);assert.equal(blocked.automatic_access,'owner_approval_pending');assert.match(blocked.guidance,/cobrowse_cancel_browser_request/);
    assert.equal((await call('cobrowse_cancel_browser_request',{window_id:handle.id,request_id:request.request_id})).state,'cancelled');
    const reload=await call('cobrowse_reload_browser',args);assert.equal(reload.reloaded,true);assert.equal(reload.load.state,'loaded');assert.equal(reload.shared,false);assert.equal(grants.length,0);assert.equal(record.session,undefined);
    const attached=await call('cobrowse_attach_browser',args);assert.equal(attached.shared,true);assert.equal(attached.session_id,session.id);assert.deepEqual(grants,['interact']);
    assert.equal(tabs.length,1);assert.equal(tab.messages.filter(m=>m.method==='Page.reload').length,1);assert.ok(!tab.messages.some(m=>m.method==='Page.navigate'));
    const liveGrant={mode:'interact'};sharing.interactionGrant=()=>liveGrant;
    opening.configureSession(session.id,{allowOpening:false,mode:'disabled',preferred:false});
    const connected=await call('cobrowse_reload_browser',args);assert.equal(connected.reloaded,true);assert.equal(connected.shared,true);assert.equal(connected.recovery,'verify_shared_browser');
    assert.equal(connected.session_id,session.id);assert.equal(record.session,session.id);assert.deepEqual(grants,['interact']);assert.equal(tabs.length,1);
    assert.equal(tab.messages.filter(m=>m.method==='Page.reload').length,2);
    assert.match(client.getInstructions(),/connected tab with a live View & Interact/);
    const tools=(await client.listTools()).tools,reloadSchema=tools.find(t=>t.name==='cobrowse_reload_browser').inputSchema.properties;
    assert.equal(reloadSchema.url,undefined);assert.equal(reloadSchema.mode,undefined);assert.ok(reloadSchema.tab_id);
  }finally{await client.close();handle.dispose();opening.dispose();queue.dispose();fs.rmSync(root,{recursive:true,force:true});}
});

test('fresh agents learn multi-tab settings and can queue/poll a proposal but cannot approve it over MCP', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-request-handoff-')), directory = path.join(root, 'registry');
  const state = new WorkspaceState(), session = state.create('Sample'), tabs = [];
  const window = { browserTabs: tabs, async openBrowserTab(url) { const tab = loadTab(url); tabs.push(tab); return tab; } };
  const queue = createBrowserRequests(state, {}, window);
  const handle = await startWindowBridge({ globalStorageUri: { fsPath: root } }, { window }, { directory, browserRequests: queue });
  const client = new Client({ name: 'request-regression', version: '1.0.0' });
  try {
    const env = { ...process.env, COBROWSE_DISCOVERY_DIR: directory }; delete env.COBROWSE_WINDOW_ID;
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../mcp/server.mjs', import.meta.url))], env, stderr: 'pipe' }));
    assert.match(client.getInstructions(), /several tabs.*General settings.*instead of manually opening/);
    assert.match(client.getInstructions(), /already enabled.*without asking again/);
    const tools = await client.listTools(); assert.ok(!tools.tools.some(tool => /approve/.test(tool.name)));
    const result = payload(await client.callTool({ name: 'cobrowse_request_browser', arguments: { window_id: handle.id, url: 'http://localhost:17867/private?token=hidden', title: 'Generated preview', reason: 'Inspect layout', mode: 'interact', session_id: session.id } }));
    assert.equal(result.state, 'pending'); assert.equal(tabs.length, 0); assert.ok(!JSON.stringify(result).includes('hidden'));
    const pending = payload(await client.callTool({ name: 'cobrowse_browser_request_status', arguments: { window_id: handle.id, request_id: result.request_id } })); assert.equal(pending.state, 'pending');
    await queue.review(result.request_id, async () => ({ session: session.id, mode: 'none' }));
    const approved = payload(await client.callTool({ name: 'cobrowse_browser_request_status', arguments: { window_id: handle.id, request_id: result.request_id } }));
    assert.equal(approved.state, 'approved'); assert.equal(approved.shared, false); assert.equal(approved.mode, 'none'); assert.equal(tabs.length, 1);
  } finally { await client.close(); handle.dispose(); queue.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('fresh MCP agents can select only owner-enabled sessions and receive automatic-access guidance', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-policy-handoff-')), directory = path.join(root, 'registry');
  const state = new WorkspaceState(), session = state.create('Sample development'), tabs = [], grants = [];
  const opening = createAgentOpening(state, { async grantForOwner(_tab, mode, _origin, valid) { assert.equal(valid(), true); grants.push(mode); } }, tab => tabs.includes(tab));
  const handle = await startWindowBridge({ globalStorageUri: { fsPath: root } }, { window: { async openBrowserTab(url) { const tab = loadTab(url); tabs.push(tab); return tab; } } }, { directory, agentOpening: opening });
  const client = new Client({ name: 'owner-policy-regression', version: '1.0.0' });
  try {
    const env = { ...process.env, COBROWSE_DISCOVERY_DIR: directory }; delete env.COBROWSE_WINDOW_ID;
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../mcp/server.mjs', import.meta.url))], env, stderr: 'pipe' }));
    const tools = await client.listTools();
    const schema = tools.tools.find(item => item.name === 'cobrowse_open_browser').inputSchema.properties;
    assert.ok(schema.session_id); assert.equal(schema.mode, undefined);
    opening.configure({ allowOpening: true, defaultSession: '', sessions: [{ id: session.id, mode: 'read_only' }] });
    const windows = payload(await client.callTool({ name: 'cobrowse_windows', arguments: {} }));
    assert.equal(windows.windows[0].agent_opening.sessions[0].session_id, session.id);
    const opened = payload(await client.callTool({ name: 'cobrowse_open_browser', arguments: { url: 'https://example.org', window_id: handle.id, session_id: session.id } }));
    assert.equal(opened.shared, true); assert.equal(opened.mode, 'read_only'); assert.equal(opened.next_step, 'discover_and_verify');
    assert.match(opened.guidance, /without asking for another grant/); assert.deepEqual(grants, ['read_only']);
    opening.configure({ allowOpening: false, defaultSession: '', sessions: [] });
    const denied = await client.callTool({ name: 'cobrowse_open_browser', arguments: { url: 'https://example.org', window_id: handle.id } });
    assert.equal(denied.isError, true); assert.equal(payload(denied).code, 'agent_opening_disabled'); assert.match(payload(denied).guidance, /No tab was created/); assert.equal(tabs.length, 1);
  } finally { await client.close(); handle.dispose(); opening.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('fresh agents receive an actionable handoff; opening alone never grants page access', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-handoff-'));
  const directory = path.join(root, 'registry');
  let opens = 0, reads = 0, grant, refuse = false;
  const handle = await startWindowBridge({ globalStorageUri: { fsPath: root } }, {
    workspace: { name: 'Generated graph workspace' },
    window: { openBrowserTab: async url => { opens++; return loadTab(url, refuse ? { errorText: 'net::ERR_CONNECTION_REFUSED' } : {}); } },
  }, { directory, identifyTab: () => 'workspace-only-id' });
  const client = new Client({ name: 'new-agent-regression', version: '1.0.0' });
  try {
    const environment = { ...process.env, COBROWSE_DISCOVERY_DIR: directory };
    delete environment.COBROWSE_WINDOW_ID;
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../mcp/server.mjs', import.meta.url))],
      env: environment,
      stderr: 'pipe',
    }));
    const instructions = client.getInstructions();
    assert.match(instructions, /during or after CoBrowse, always include a clickable server link/);
    assert.match(instructions, /including the localhost port/);
    assert.match(instructions, /approval, sign-in, reload, inspection, confirmation and follow-up requests/);
    assert.match(instructions, /known VS Code window, session and tab labels/);
    assert.match(instructions, /strip URL userinfo, query parameters and fragments/);
    assert.match(instructions, /Do not guess a URL/);
    assert.match(instructions, /HTTP 200.*not a rendered graph/);
    assert.match(instructions, /Wait for the owner.*cobrowse_discover/);
    assert.match(instructions, /Do not grant permissions yourself/);
    assert.match(instructions, /no parent grant/);
    assert.match(instructions, /Shared background tabs support screenshots/);
    assert.match(instructions, /Sharing automatically records clicks/);
    assert.match(instructions, /Poll browser_trial_events regularly/);
    assert.doesNotMatch(instructions, /If hidden, ask the owner to reveal/);
    const tools = await client.listTools();
    assert.match(tools.tools.find(t => t.name === 'browser_trial_screenshot').description, /including background tabs/);
    assert.match(tools.tools.find(t => t.name === 'cobrowse_open_browser').description, /ask the owner.*rediscover/);
    const empty = payload(await client.callTool({ name: 'cobrowse_discover', arguments: {} }));
    assert.deepEqual(empty.sessions, []);
    assert.equal(empty.next_step, 'inspect_window_tabs_and_policy');
    assert.match(empty.guidance, /always include a clickable server link/);
    assert.match(empty.guidance, /square-link CoBrowse menu.*View for inspection/);
    const opened = payload(await client.callTool({ name: 'cobrowse_open_browser', arguments: { url: 'https://example.org/graph', window_id: handle.id } }));
    assert.equal(opened.shared, false);
    assert.equal(opened.tab_id, 'workspace-only-id');
    assert.equal(opened.next_step, 'owner_share_then_discover_and_verify');
    assert.match(opened.guidance, /always include a clickable server link/);
    assert.match(opened.guidance, /fresh browser_id, never.*tab_id/);
    assert.match(opened.guidance, /Do not reopen/);
    const denied = await client.callTool({ name: 'browser_trial_read_page', arguments: {} });
    assert.equal(denied.isError, true);
    assert.match(payload(denied).guidance, /Ask them to use the square-link/);
    assert.equal(reads, 0);
    assert.deepEqual(payload(await client.callTool({ name: 'cobrowse_discover', arguments: {} })).sessions, []);
    // Simulate an explicit owner grant only after observing the unshared responses.
    grant = await startObservation({ globalStorageUri: { fsPath: path.join(root, 'grant') }, subscriptions: [] }, {
      url: 'https://example.org/graph', title: 'Generated graph',
    }, { discoveryDirectory: directory, mode: 'interact', controllerFactory: async () => ({
      perform: async operation => { if (operation === 'navigate') throw new Error('navigation_connection_refused'); if (operation === 'read_page') reads++; return { text: 'Generated graph rendered' }; },
      dispose: async () => {},
    }) });
    const shared = payload(await client.callTool({ name: 'cobrowse_discover', arguments: {} }));
    assert.equal(shared.sessions.length, 1);
    assert.equal(shared.next_step, undefined);
    const inspected = await client.callTool({ name: 'browser_trial_read_page', arguments: { browser_id: shared.sessions[0].id } });
    assert.ok(!inspected.isError);
    assert.equal(payload(inspected).text, 'Generated graph rendered');
    assert.equal(reads, 1);
    assert.equal(opens, 1);
    const navigation = await client.callTool({ name: 'browser_trial_navigate', arguments: { browser_id: shared.sessions[0].id, url: 'https://example.org/refused' } });
    assert.equal(navigation.isError, true);
    assert.equal(payload(navigation).code, 'navigation_connection_refused');
    assert.match(payload(navigation).guidance, /do not request a new sharing grant/);
    refuse = true;
    const failed = payload(await client.callTool({ name: 'cobrowse_open_browser', arguments: { url: 'https://example.org/refused', window_id: handle.id } }));
    assert.equal(failed.shared, false);
    assert.equal(failed.load.error_code, 'ERR_CONNECTION_REFUSED');
    assert.equal(failed.next_step, 'resolve_load_failure_before_sharing');
    assert.match(failed.guidance, /Diagnose the intended server/);
    assert.equal(opens, 2);
    assert.ok(!JSON.stringify(opened).includes(root));
  } finally {
    await client.close();
    await grant?.dispose();
    handle.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
