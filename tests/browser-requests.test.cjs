/** Requests remain proposals until owner approval; generated tabs have no accounts. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBrowserRequests } = require('../src/browser-requests');
const { WorkspaceState, localPort, tabLabel } = require('../src/workspace-state');
const { loadTab } = require('./fixtures/load-tab.cjs');
const { renderSessions } = require('../src/sessions-view');

test('owner chooser does not hold the opening queue and approved work rechecks reuse inside it',async()=>{
 const state=new WorkspaceState(),session=state.create('Owner'),tabs=[],calls=[];
 let finishChoice,releaseQueue,enteredQueue;
 const reached=new Promise(resolve=>enteredQueue=resolve);
 const browser={browserTabs:tabs,async openBrowserTab(){throw Error('must-reuse');}};
 const queue=createBrowserRequests(state,{},browser,()=>{},async()=>false,async operation=>{calls.push('queue');enteredQueue();await new Promise(resolve=>releaseQueue=resolve);return operation();});
 try{
  const request=queue.submit({url:'http://localhost:17885/preview',title:'Generated',reason:'Test reuse',mode:'none',session_id:session.id});
  const review=queue.review(request.request_id,()=>new Promise(resolve=>finishChoice=resolve));
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls,[]);
  finishChoice({session:session.id,mode:'none'});await reached;
  const tab=loadTab('http://127.0.0.1:17885/preview');tabs.push(tab);const record=state.track(tab);
  releaseQueue();await review;const receipt=queue.status(request.request_id);
  assert.equal(receipt.state,'reused');assert.equal(receipt.tab_id,record.id);assert.equal(receipt.focused,false);assert.equal(receipt.shared,false);assert.equal(record.session,undefined);assert.equal(tabs.length,1);
 }finally{releaseQueue?.();queue.dispose();}
});

function fixture() {
  const state = new WorkspaceState(), session = state.create('Sample'), tabs = [], grants = [];
  const browser = { browserTabs: tabs, async openBrowserTab(url) { const tab = loadTab(url); tabs.push(tab); return tab; } };
  const sharing = { async grantForOwner(tab, mode, origin, valid) { assert.equal(valid(), true); grants.push({ tab, mode, origin }); return { dispose() {} }; } };
  const queue = createBrowserRequests(state, sharing, browser);
  const submit = (extra = {}) => queue.submit({ url: 'http://localhost:17867/private?secret=hidden', title: 'Sample browser', reason: 'Inspect a generated page', mode: 'interact', session_id: session.id, ...extra });
  return { queue, state, session, tabs, grants, browser, sharing, submit };
}

test('withdrawal frees a pending existing tab but cannot cancel an owner review or completed decision',async()=>{
 const f=fixture(),tab=loadTab('https://example.org');f.tabs.push(tab);const id=f.state.track(tab).id;
 const request=f.queue.submitExisting({tab_id:id,session_id:f.session.id,title:'Preview',reason:'Mistaken request',mode:'interact'});
 assert.equal(f.queue.hasPendingTab(id),true);
 assert.equal(f.queue.cancel({request_id:request.request_id}).state,'cancelled');assert.equal(f.queue.hasPendingTab(id),false);
 assert.equal(f.queue.cancel({request_id:request.request_id}).state,'cancelled');
 await f.queue.review(request.request_id,()=>{throw Error('cancelled proposal must not be reviewed');});assert.equal(f.grants.length,0);
 assert.throws(()=>f.queue.cancel({request_id:request.request_id,approve:true}),/invalid_browser_request/);
 const reviewing=f.submit({url:'https://example.net'});let finish;
 const pending=f.queue.review(reviewing.request_id,()=>new Promise(r=>finish=r));
 assert.throws(()=>f.queue.cancel({request_id:reviewing.request_id}),/browser_request_not_pending/);
 finish({decline:true});await pending;
 assert.throws(()=>f.queue.cancel({request_id:reviewing.request_id}),/browser_request_not_pending/);
 const approved=f.submit({url:'https://another.example'});await f.queue.review(approved.request_id,async()=>({session:f.session.id,mode:'none'}));
 assert.throws(()=>f.queue.cancel({request_id:approved.request_id}),/browser_request_not_pending/);
});

test('submission creates a highlighted proposal without opening/granting; cancellation and decline remain harmless', async () => {
  const f = fixture(), request = f.submit();
  assert.equal(request.state, 'pending'); assert.equal(f.tabs.length, 0); assert.equal(f.grants.length, 0);
  assert.ok(!JSON.stringify(request).includes('secret'));
  assert.equal(f.submit().request_id, request.request_id);
  await f.queue.review(request.request_id, async () => undefined); assert.equal(f.queue.status(request.request_id).state, 'pending');
  await f.queue.review(request.request_id, async () => ({ decline: true })); assert.equal(f.queue.status(request.request_id).state, 'declined');
  await f.queue.review(request.request_id, async () => ({ session: f.session.id, mode: 'session_data' }));
  assert.equal(f.tabs.length, 0); assert.equal(f.grants.length, 0);
  const html = renderSessions([{ id: 'unassigned', children: () => [{ id: request.request_id, label: '<script>bad</script>', request: {}, description: 'Requested' }] }]);
  assert.match(html, /record-row requested/); assert.match(html, /review-request/); assert.ok(!html.includes('<script>bad'));
});

test('only the owner-selected session and mode apply; reviewing an approved request never opens twice', async () => {
  const f = fixture(), request = f.submit(), other = f.state.create('Owner-selected destination');
  await f.queue.review(request.request_id, async () => ({ session: other.id, mode: 'read_only' }));
  const result = f.queue.status(request.request_id);
  assert.equal(result.state, 'approved'); assert.equal(result.mode, 'read_only'); assert.equal(result.session_id, other.id); assert.equal(result.shared, true);
  assert.equal(f.grants[0].mode, 'read_only'); assert.equal(other.tabs.length, 1); assert.equal(f.session.tabs.length, 0);
  await f.queue.review(request.request_id, async () => { throw Error('must not run'); }); assert.equal(f.tabs.length, 1);
});

test('failed load and grant failure preserve one unshared opening with a receipt', async () => {
  for (const failure of ['load', 'grant']) {
    const f = fixture();
    if (failure === 'load') f.browser.openBrowserTab = async url => { const tab = loadTab(url, { errorText: 'net::ERR_CONNECTION_REFUSED' }); f.tabs.push(tab); return tab; };
    else f.sharing.grantForOwner = async () => { throw Error('private diagnostic'); };
    const request = f.submit(); await f.queue.review(request.request_id, async () => ({ session: f.session.id, mode: 'interact' }));
    const result = f.queue.status(request.request_id); assert.equal(result.state, 'opened_unshared'); assert.equal(result.shared, false); assert.ok(result.tab_id); assert.equal(f.session.tabs.length, 0);
    await f.queue.review(request.request_id, async () => ({ session: f.session.id, mode: 'interact' })); assert.equal(f.tabs.length, 1);
  }
});

test('concurrent review, owner access changes and host disposal cannot create duplicate or late grants', async () => {
  const f = fixture(), request = f.submit(); let finish;
  const reviewing = f.queue.review(request.request_id, () => new Promise(resolve => { finish = resolve; }));
  await f.queue.review(request.request_id, async () => { throw Error('duplicate review'); });
  f.queue.dispose(); finish({ session: f.session.id, mode: 'interact' }); await reviewing;
  assert.equal(f.tabs.length, 0); assert.throws(() => f.queue.status(request.request_id), /browser_request_unavailable/);
  const other = fixture(); other.sharing.hasAccessDecision = () => true;
  const item = other.submit(); await other.queue.review(item.request_id, async () => ({ session: other.session.id, mode: 'interact' }));
  assert.equal(other.queue.status(item.request_id).state, 'opened_unshared'); assert.equal(other.grants.length, 0);
});

test('requests validate native boundaries and enforce a bounded queue', () => {
  const f = fixture();
  for (const extra of [{ mode: '__proto__' }, { url: 'file:///secret' }, { title: '' }, { reason: 'x'.repeat(501) }, { session_id: 'unknown' }, { approve: true }]) assert.throws(() => f.submit(extra));
  for (let n = 0; n < 20; n++) f.submit({ url: 'http://localhost:17867/' + n });
  assert.throws(() => f.submit({ url: 'http://localhost:17867/extra' }), /browser_request_limit/);
  assert.equal(f.tabs.length, 0);
});

test('a redirect to another origin cannot inherit the initial approval; receipt identifies the actual site', async () => {
  const f = fixture();
  f.browser.openBrowserTab = async url => {
    const tab = loadTab(url), original = tab.startCDPSession;
    tab.startCDPSession = async () => { const cdp = await original(); return { ...cdp, async sendMessage(message) { await cdp.sendMessage(message); if (message.method === 'Page.navigate') tab.url = 'https://other.example/landing?private=value'; } }; };
    f.tabs.push(tab); return tab;
  };
  const request = f.submit(); await f.queue.review(request.request_id, async () => ({ session: f.session.id, mode: 'session_data' }));
  const result = f.queue.status(request.request_id);
  assert.equal(result.state, 'opened_unshared'); assert.equal(result.access_not_applied, 'site_changed'); assert.equal(result.actual_site, 'https://other.example');
  assert.equal(result.shared, false); assert.equal(f.grants.length, 0); assert.equal(f.session.tabs.length, 0); assert.equal(f.tabs.length, 1);
  assert.ok(!JSON.stringify(result).includes('private'));
});

test('an origin change during grant attachment invalidates approval and disposes that grant', async () => {
  const f = fixture(); let disposed = 0;
  f.sharing.grantForOwner = async (tab, _mode, origin, valid) => {
    assert.equal(origin, 'http://localhost:17867'); assert.equal(valid(), true);
    tab.url = 'https://other.example/'; assert.equal(valid(), false);
    return { dispose() { disposed++; } };
  };
  const request = f.submit(); await f.queue.review(request.request_id, async () => ({ session: f.session.id, mode: 'interact' }));
  assert.equal(f.queue.status(request.request_id).state, 'opened_unshared'); assert.equal(disposed, 1); assert.equal(f.session.tabs.length, 0);
});

test('localhost identifiers include effective ports, survive closure and change with navigation', () => {
  for (const [url, port] of [['http://localhost:17867/settings?secret=x', ':17867'], ['http://127.0.0.1:17880', ':17880'], ['https://[::1]', ':443'], ['http://dev.localhost', ':80'], ['https://example.org:9999', ''], ['http://localhost.evil.test:1234', ''], ['file:///localhost:1234', '']]) assert.equal(localPort(url), port);
  const state = new WorkspaceState(), tab = { title: 'Langflow', url: 'http://127.0.0.1:17867' }, record = state.track(tab), session = state.create('Sample'); state.attach(session, record);
  assert.equal(tabLabel(record), 'Langflow · :17867'); tab.url = 'http://localhost:17880'; state.track(tab); assert.equal(record.port, ':17880'); state.close(tab); assert.equal(record.port, ':17880');
});


test('existing-tab approval reuses exactly that tab without navigation or duplicate openings',async()=>{
 const f=fixture(),tab=loadTab('https://example.org/private?secret=hidden');tab.title='Existing';f.tabs.push(tab);const id=f.state.track(tab).id;
 const args={tab_id:id,title:'Existing',reason:'Inspect this tab',mode:'interact',session_id:f.session.id};
 const request=f.queue.submitExisting(args);assert.equal(f.queue.hasPendingTab(id),true);assert.equal(request.state,'pending');assert.equal(f.grants.length,0);assert.equal(tab.messages.length,0);
 assert.equal(f.queue.submitExisting(args).request_id,request.request_id);
 await f.queue.review(request.request_id,async()=>({session:f.session.id,mode:'read_only'}));
 const result=f.queue.status(request.request_id);assert.equal(f.queue.hasPendingTab(id),false);assert.equal(result.shared,true);assert.equal(result.mode,'read_only');assert.equal(result.tab_id,id);assert.equal(result.existing,true);assert.equal(f.tabs.length,1);assert.equal(tab.url,'https://example.org/private?secret=hidden');assert.ok(!tab.messages.some(m=>m.method==='Page.navigate'));assert.ok(!JSON.stringify(result).includes('secret'));
});

test('existing requests reject closed, reassigned, navigated or manually decided tabs without opening replacements',async()=>{
 for(const change of ['closed','assigned','origin','access']){
  const f=fixture(),tab=loadTab('https://example.org');f.tabs.push(tab);const record=f.state.track(tab);
  const request=f.queue.submitExisting({tab_id:record.id,title:'Existing',reason:'Review',mode:'interact'});
  await f.queue.review(request.request_id,async()=>{if(change==='closed')f.tabs.length=0;if(change==='assigned')f.state.attach(f.session,record);if(change==='origin')tab.url='https://other.org';if(change==='access')f.sharing.hasAccessDecision=()=>true;return {session:f.session.id,mode:'interact'};});
  assert.equal(f.grants.length,0);assert.ok(f.tabs.length<=1);assert.ok(!tab.messages.some(m=>m.method==='Page.navigate'));assert.equal(f.queue.status(request.request_id).shared,false);
 }
});

test('approved new browser request reuses an existing local port without moving it or granting requested access',async()=>{
 const f=fixture(),other=f.state.create('Existing owner'),tab=loadTab('http://127.0.0.1:17867/original');f.tabs.push(tab);const record=f.state.track(tab);f.state.attach(other,record);f.sharing.inspect=()=>({mode:'read_only'});let focused=0;
 const queue=createBrowserRequests(f.state,f.sharing,f.browser,()=>{},async chosen=>{assert.equal(chosen,tab);focused++;return true;});
 const request=queue.submit({url:'http://localhost:17867/different',title:'Another path',reason:'Inspect',mode:'interact',session_id:f.session.id});
 await queue.review(request.request_id,async()=>({session:f.session.id,mode:'interact'}));const receipt=queue.status(request.request_id);
 assert.equal(receipt.state,'reused');assert.equal(receipt.opened,false);assert.equal(receipt.focused,true);assert.equal(receipt.mode,'read_only');assert.equal(receipt.session_id,other.id);assert.equal(f.grants.length,0);assert.equal(f.tabs.length,1);assert.equal(focused,1);assert.equal(tab.url,'http://127.0.0.1:17867/original');
});
