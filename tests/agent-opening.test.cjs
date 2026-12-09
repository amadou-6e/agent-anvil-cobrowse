/** Exercise owner preauthorization, revocation races and settings boundaries without accounts. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { WorkspaceState } = require('../src/workspace-state');
const { createAgentOpening } = require('../src/agent-opening');
const { settingsHtml, settingsForm, createGeneralSettings } = require('../src/general-settings');
const { loadTab } = require('./fixtures/load-tab.cjs');

test('interactive policy can reload a failed exact tab before retrying automatic attachment',async()=>{
 const f=fixture();f.configure('interact');const tab=loadTab('http://localhost:55753/private?token=hidden',{initialError:true});f.tabs.push(tab);const record=f.state.track(tab);
 assert.equal((await f.opening.attachExisting(record.id,f.session.id)).automatic_access,'load_not_ready');
 const reload=await f.opening.reloadExisting(record.id,f.session.id);
 assert.equal(reload.load.state,'loaded');assert.equal(reload.reloaded,true);assert.equal(reload.shared,false);assert.equal(record.session,undefined);assert.equal(f.grants.length,0);
 assert.equal((await f.opening.attachExisting(record.id,f.session.id)).shared,true);
 assert.equal(f.session.tabs[0],record.id);assert.equal(f.tabs.length,1);
 assert.equal(tab.messages.filter(m=>m.method==='Page.reload').length,1);assert.ok(!tab.messages.some(m=>m.method==='Page.navigate'));
 assert.ok(!JSON.stringify(reload).includes('hidden'));
});

test('recovery refuses missing/read-only policies, membership, pending proposals and manual decisions without reload',async()=>{
 for(const reason of ['disabled','read_only','none','assigned','pending','access']){
  const f=fixture();if(reason!=='disabled')f.configure(['read_only','none'].includes(reason)?reason:'interact');
  const tab=loadTab('https://example.org');f.tabs.push(tab);const record=f.state.track(tab);
  if(reason==='assigned')f.state.attach(f.session,record);
  if(reason==='access')f.sharing.hasAccessDecision=()=>true;
  await assert.rejects(f.opening.reloadExisting(record.id,f.session.id,()=>reason==='pending'));
  assert.equal(tab.messages.length,0);assert.equal(f.grants.length,0);
 }
});

test('policy, tab and owner changes while attaching reload diagnostics prevent late dispatch',async()=>{
 for(const change of ['policy','origin','closed','owner','pending','disposed']){
  const f=fixture();f.configure('interact');const tab=loadTab('https://example.org');f.tabs.push(tab);const record=f.state.track(tab);let blocked=false;
  const start=tab.startCDPSession;tab.startCDPSession=async()=>{const cdp=await start();return {...cdp,async sendMessage(m){if(m.method==='Network.enable'){
   if(change==='policy')f.configure('read_only');if(change==='origin')tab.url='https://other.example';if(change==='closed')f.tabs.length=0;if(change==='owner')f.sharing.hasAccessDecision=()=>true;if(change==='pending')blocked=true;if(change==='disposed')f.opening.dispose();
  }return cdp.sendMessage(m);}};};
  const result=await f.opening.reloadExisting(record.id,f.session.id,()=>blocked);
  assert.equal(result.reloaded,false);assert.equal(result.recovery,'state_changed');assert.equal(f.grants.length,0);
  assert.ok(!tab.messages.some(m=>m.method==='Page.reload'));
 }
});

function fixture() {
  const state = new WorkspaceState(), session = state.create('Research'), tabs = [], grants = [];
  const sharing = { async grantForOwner(tab, mode, origin, authorized) { assert.equal(authorized(), true); grants.push({ tab, mode, origin }); return { dispose() {} }; } };
  const opening = createAgentOpening(state, sharing, tab => tabs.includes(tab));
  const configure = (mode = 'read_only', extra = {}) => opening.configure({ allowOpening: true, defaultSession: session.id, sessions: [{ id: session.id, mode }], ...extra });
  const tab = () => { const item = { url: 'https://example.org/private?secret=hidden', title: 'Sample' }; tabs.push(item); return item; };
  return { state, session, tabs, grants, sharing, opening, configure, tab };
}

test('default remains unshared; owner preauthorization assigns two independently opened tabs at the exact chosen level', async () => {
  const f = fixture();
  assert.deepEqual(f.opening.discover().sessions, []);
  assert.equal(f.opening.prepare().session, undefined);
  await assert.rejects(async () => f.opening.prepare(f.session.id), /agent_session_not_allowed/);
  f.configure('interact');
  for (let i = 0; i < 2; i++) {
    const tab=f.tab();tab.url+='&case='+i;
    const result = await f.opening.apply(f.opening.prepare(), tab, { state: 'loaded' });
    assert.equal(result.shared, true); assert.equal(result.mode, 'interact'); assert.equal(result.session_id, f.session.id);
  }
  assert.equal(f.session.tabs.length, 2); assert.equal(f.grants.length, 2);
  assert.equal(f.grants[0].origin, 'https://example.org');
  assert.ok(!JSON.stringify(f.opening.discover()).includes('secret'));
  const fresh = createAgentOpening(new WorkspaceState(), f.sharing, () => true);
  assert.deepEqual(fresh.discover().sessions, []); assert.equal(fresh.prepare().session, undefined);
});

test('assignment-only never grants; blocked opening, unknown sessions and malformed owner forms fail closed', async () => {
  const f = fixture(); f.configure('none');
  assert.equal((await f.opening.apply(f.opening.prepare(), f.tab(), { state: 'loaded' })).shared, false);
  assert.equal(f.grants.length, 0); assert.equal(f.session.tabs.length, 1);
  const initial = f.opening.ownerSettings();
  for (const value of [{ ...initial, allowOpening: 'yes' }, { ...initial, defaultSession: 'unknown' },
    { ...initial, sessions: [{ id: f.session.id, mode: '__proto__' }] }, { ...initial, sessions: [initial.sessions[0], initial.sessions[0]] }]) {
    assert.throws(() => f.opening.configure(value), /invalid_opening_policy/);
    assert.deepEqual(f.opening.ownerSettings(), initial);
  }
  f.configure('read_only', { allowOpening: false });
  assert.throws(() => f.opening.prepare(), /agent_opening_disabled/);
  assert.deepEqual(f.opening.discover().sessions, []);
});

test('failed/loading navigation, closed tabs and changed policy never grant or attach', async () => {
  const f = fixture(); f.configure();
  for (const state of ['failed', 'loading', 'unknown']) assert.equal((await f.opening.apply(f.opening.prepare(), f.tab(), { state })).automatic_access, 'load_not_ready');
  const ticket = f.opening.prepare(), tab = f.tab(); f.configure('session_data');
  assert.equal((await f.opening.apply(ticket, tab, { state: 'loaded' })).automatic_access, 'policy_changed');
  const closed = f.tab(), pending = f.opening.prepare(); f.tabs.splice(f.tabs.indexOf(closed), 1);
  assert.equal((await f.opening.apply(pending, closed, { state: 'loaded' })).automatic_access, 'policy_changed');
  assert.equal(f.grants.length, 0); assert.equal(f.session.tabs.length, 0);
});

test('policy revocation during attachment invalidates authorization and disposes only that attempted grant', async () => {
  const f = fixture(); f.configure();
  let finish, check, disposed = 0;
  f.sharing.grantForOwner = async (_tab, _mode, _origin, valid) => { check = valid; await new Promise(resolve => { finish = resolve; }); return { dispose() { disposed++; } }; };
  const pending = f.opening.apply(f.opening.prepare(), f.tab(), { state: 'loaded' });
  assert.equal(check(), true); f.configure('none'); assert.equal(check(), false); finish();
  assert.equal((await pending).automatic_access, 'policy_changed'); assert.equal(disposed, 1); assert.equal(f.session.tabs.length, 0);
});

test('grant failure is bounded and does not attach; disposal resets and rejects in-flight policy', async () => {
  const f = fixture(); f.configure(); f.sharing.grantForOwner = async () => { throw Error('private detail'); };
  assert.deepEqual(await f.opening.apply(f.opening.prepare(), f.tab(), { state: 'loaded' }), { automatic_access: 'grant_failed' });
  const ticket = f.opening.prepare(); f.opening.dispose();
  assert.equal((await f.opening.apply(ticket, f.tab(), { state: 'loaded' })).automatic_access, 'policy_changed');
  assert.equal(f.opening.discover().allowed, false); assert.deepEqual(f.opening.ownerSettings().sessions, []);
});

test('an owner decision made while a new tab loads is not overwritten by automatic access', async () => {
  const f = fixture(); f.configure('session_data');
  f.sharing.hasAccessDecision = () => true;
  assert.deepEqual(await f.opening.apply(f.opening.prepare(), f.tab(), { state: 'loaded' }), { automatic_access: 'owner_changed_access' });
  assert.equal(f.grants.length, 0); assert.equal(f.session.tabs.length, 0);
});

test('owner settings escape labels, constrain messages and render executable nonce-bound script', () => {
  const f = fixture(); f.session.name = '<img src=x onerror=bad()> Research';
  const html = settingsHtml(f.state, f.opening);
  assert.ok(!html.includes('<img src=x')); assert.ok(!html.includes('Research'));
  assert.match(settingsForm(f.opening.sessionSettings(f.session.id), f.session.name), /&lt;img/);
  assert.match(html, /Existing sessions keep their own settings/); assert.match(html, /default-src 'none'/);
  new vm.Script(html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)[1]);
  let receive, warnings = 0;
  const panel = { webview: { onDidReceiveMessage(fn) { receive = fn; return { dispose() {} }; } }, reveal() {}, dispose() {}, onDidDispose() { return { dispose() {} }; } };
  const editor = createGeneralSettings({ ViewColumn: { Active: 1 }, window: { createWebviewPanel() { return panel; }, showWarningMessage() { warnings++; } } }, { subscriptions: [] }, f.state, f.opening);
  editor.open(); receive({ command: 'grant', value: {} }); assert.equal(warnings, 0);
  receive({ command: 'save-defaults', value: { allowOpening: true, mode: 'read_only' } });
  assert.equal(f.opening.ownerDefaults().mode, 'read_only'); assert.equal(f.session.settings.mode, 'disabled'); assert.match(panel.webview.html, /Defaults saved/);
  receive({ command: 'save-defaults', value: { allowOpening: true, mode: 'invalid' } }); assert.match(panel.webview.html, /Not saved/); assert.equal(warnings, 0);
});


test('new sessions copy defaults once; saving defaults never replaces existing session policies', () => {
 const f=fixture(), original={...f.session.settings};
 f.opening.configureDefaults({allowOpening:true, mode:'interact'});
 const next=f.state.create('New session');
 assert.deepEqual(next.settings,{allowOpening:true,mode:'interact'});
 assert.deepEqual(f.session.settings,original);
 f.opening.configureDefaults({allowOpening:false,mode:'session_data'});
 assert.deepEqual(next.settings,{allowOpening:true,mode:'interact'});
 f.opening.configureSession(next.id,{allowOpening:true,mode:'read_only',preferred:false});
 assert.deepEqual(f.opening.ownerDefaults(),{allowOpening:false,mode:'session_data'});
 assert.deepEqual(f.state.create('Later').settings,{allowOpening:false,mode:'session_data'});
 assert.equal(f.opening.prepare(next.id).mode,'read_only');
 assert.throws(()=>f.opening.prepare(),/agent_opening_disabled/);
});

test('defaults and unrelated session changes do not cancel a pending grant for an existing session', async () => {
 const f=fixture(); f.configure('interact');
 const other=f.state.create('Other'), ticket=f.opening.prepare(f.session.id);
 f.opening.configureDefaults({allowOpening:false,mode:'disabled'});
 f.opening.configureSession(other.id,{allowOpening:true,mode:'session_data',preferred:true});
 const result=await f.opening.apply(ticket,f.tab(),{state:'loaded'});
 assert.equal(result.mode,'interact'); assert.equal(result.shared,true);
 assert.equal(f.opening.prepare().session.id,other.id);
 assert.equal(f.opening.sessionSettings(f.session.id).preferred,false);
});

test('session-only revocation cancels its pending grant without affecting defaults or sibling access', async () => {
 const f=fixture();f.configure('session_data');
 const other=f.state.create('Other');f.opening.configureSession(other.id,{allowOpening:true,mode:'read_only',preferred:false});
 const own=f.opening.prepare(f.session.id), sibling=f.opening.prepare(other.id),defaults=f.opening.ownerDefaults();
 f.opening.configureSession(f.session.id,{allowOpening:false,mode:'session_data',preferred:false});
 assert.equal((await f.opening.apply(own,f.tab(),{state:'loaded'})).automatic_access,'policy_changed');
 assert.equal((await f.opening.apply(sibling,f.tab(),{state:'loaded'})).mode,'read_only');
 assert.deepEqual(f.opening.ownerDefaults(),defaults);
 assert.equal(f.opening.discover().default_session_id,null);
 for(const invalid of [{allowOpening:true,mode:'__proto__',preferred:false},{allowOpening:true,mode:'disabled',preferred:true}])
  assert.throws(()=>f.opening.configureSession(other.id,invalid),/invalid_opening_policy/);
 assert.equal(f.opening.sessionSettings(other.id).mode,'read_only');
});


test('existing tab metadata is redacted and automatic attachment uses fixed policy without navigation',async()=>{
 const {loadTab}=require('./fixtures/load-tab.cjs');const f=fixture();f.configure('interact');const tab=loadTab('http://localhost:17867/private?secret=hidden');tab.title='Sample';f.tabs.push(tab);const record=f.state.track(tab);
 const listed=f.opening.tabs();assert.equal(listed.tabs[0].tab_id,record.id);assert.equal(listed.tabs[0].port,':17867');assert.ok(!JSON.stringify(listed).includes('secret'));
 const result=await f.opening.attachExisting(record.id,f.session.id);assert.equal(result.shared,true);assert.equal(result.mode,'interact');assert.equal(f.session.tabs[0],record.id);assert.equal(f.tabs.length,1);assert.ok(!tab.messages.some(m=>m.method==='Page.navigate'));
 await assert.rejects(f.opening.attachExisting(record.id,f.session.id),/tab_already_connected/);
});

test('existing attachment preserves disabled policy and manual access; close/origin/policy races revoke attempted grants',async()=>{
 const {loadTab}=require('./fixtures/load-tab.cjs');
 for(const change of ['disabled','access','origin','closed','policy']){
  const f=fixture();const tab=loadTab('https://example.org');f.tabs.push(tab);const record=f.state.track(tab);
  if(change==='disabled'){await assert.rejects(f.opening.attachExisting(record.id,f.session.id),/agent_session_not_allowed/);assert.equal(tab.messages.length,0);continue;}
  f.configure('interact');if(change==='access'){f.sharing.hasAccessDecision=()=>true;assert.equal((await f.opening.attachExisting(record.id,f.session.id)).automatic_access,'owner_changed_access');assert.equal(f.grants.length,0);continue;}
  let disposed=0;f.sharing.grantForOwner=async(_tab,_mode,_origin,valid)=>{assert.equal(valid(),true);if(change==='origin')tab.url='https://other.org';if(change==='closed')f.tabs.length=0;if(change==='policy')f.configure('none');assert.equal(valid(),false);return {dispose(){disposed++;}};};
  assert.equal((await f.opening.attachExisting(record.id,f.session.id)).shared,false);assert.equal(disposed,1);assert.equal(f.session.tabs.length,0);
 }
});


test('existing owner grants are acknowledged and pending owner approval blocks automatic attachment',async()=>{
 const {loadTab}=require('./fixtures/load-tab.cjs');const f=fixture();f.configure('interact');const tab=loadTab('https://example.org');f.tabs.push(tab);const id=f.state.track(tab).id;
 f.sharing.inspect=()=>({mode:'read_only'});const existing=await f.opening.attachExisting(id,f.session.id);assert.equal(existing.shared,true);assert.equal(existing.existing_access,true);assert.equal(existing.access_applied,false);assert.equal(f.grants.length,0);
 f.sharing.inspect=()=>undefined;let reserved=true;const blocked=await f.opening.attachExisting(id,f.session.id,()=>reserved);assert.equal(blocked.automatic_access,'owner_approval_pending');assert.equal(tab.messages.length,0);
 reserved=false;let disposed=0;f.sharing.grantForOwner=async(_tab,_mode,_origin,valid)=>{assert.equal(valid(),true);reserved=true;assert.equal(valid(),false);return {dispose(){disposed++;}};};
 const raced=await f.opening.attachExisting(id,f.session.id,()=>reserved);assert.equal(raced.shared,false);assert.equal(disposed,1);assert.equal(f.session.tabs.length,0);
});
