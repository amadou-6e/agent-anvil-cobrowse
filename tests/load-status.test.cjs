/** Load-only diagnostics must stay bounded and never inspect ordinary page content. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectLoad } = require('../src/load-status');
const { navigationError, safeError, networkFailure } = require('../src/errors');
const { SharedBrowser } = require('../src/browser');
const { loadTab } = require('./fixtures/load-tab.cjs');

test('reload waits for a replacement document instead of retaining the old error or reporting stale complete', async () => {
  for (const initialError of [false,true]) {
    const tab=loadTab('http://127.0.0.1:55753',{initialError,reloadDelay:40});
    const before=await inspectLoad(tab,100);
    assert.equal(before.state,initialError?'failed':'loaded');
    const result=await inspectLoad(tab,500,undefined,true);
    assert.equal(result.state,'loaded');assert.equal(result.navigation_dispatched,true);
    assert.equal(tab.messages.filter(m=>m.method==='Page.reload').length,1);
    assert.ok(!tab.messages.some(m=>m.method==='Page.navigate'));
  }
});

test('reload checks authorization after diagnostics attach and never reports an uncommitted reload as loaded', async () => {
  const tab=loadTab('https://example.org');
  const denied=await inspectLoad(tab,100,undefined,true,()=>false);
  assert.equal(denied.reason,'reload_not_authorized');assert.equal(denied.navigation_dispatched,false);
  assert.ok(!tab.messages.some(m=>m.method==='Page.reload'));
  const stalled=await inspectLoad(loadTab('https://example.org',{uncommitted:true}),30,undefined,true);
  assert.notEqual(stalled.state,'loaded');assert.equal(stalled.navigation_dispatched,true);
});

test('refused navigation preserves only the network code and disposes temporary CDP access', async () => {
  const tab = loadTab('about:blank#generated', { errorText: 'net::ERR_CONNECTION_REFUSED' });
  const result = await inspectLoad(tab, 100, 'http://127.0.0.1:1234/private?token=not-returned');
  assert.equal(result.state, 'failed');
  assert.equal(result.error_code, 'ERR_CONNECTION_REFUSED');
  assert.equal(result.navigation_dispatched, true);
  assert.equal(tab.closedSessions, 1);
  assert.equal(tab.listeners, 0);
  assert.equal(tab.messages.filter(m => m.method === 'Page.navigate').length, 1);
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.ok(!tab.messages.some(m => /Runtime|capture|Cookie|Storage/.test(m.method)));
});

test('normal page reports completion, never proof of rendered UI or a content grant', async () => {
  const tab = loadTab();
  const result = await inspectLoad(tab, 100, 'https://example.org');
  assert.equal(result.state, 'loaded');
  assert.equal(result.render_verified, false);
  const expressions = tab.messages.filter(m => m.method === 'Runtime.evaluate').map(m => m.params.expression);
  assert.deepEqual(expressions, ['document.readyState']);
  assert.equal(tab.closedSessions, 1);
  assert.equal(tab.listeners, 0);
});

test('timeout before attachment does not dispatch navigation and closes a late session', async () => {
  let resolve, closed = 0;
  const tab = { startCDPSession: () => new Promise(r => { resolve = r; }) };
  const result = await inspectLoad(tab, 20, 'https://example.org');
  assert.equal(result.reason, 'load_diagnostics_timed_out');
  assert.equal(result.navigation_dispatched, false);
  resolve({ close: async () => { closed++; } });
  await new Promise(r => setImmediate(r));
  assert.equal(closed, 1);
});

test('unknown diagnostics after dispatch do not erase the successful tab opening', async () => {
  const tab = loadTab('about:blank', { ready: 'loading' });
  const result = await inspectLoad(tab, 30, 'https://example.org');
  assert.ok(['unknown', 'loading'].includes(result.state));
  assert.equal(result.navigation_dispatched, true);
  assert.equal(tab.messages.filter(m => m.method === 'Page.navigate').length, 1);
  assert.equal(tab.closedSessions, 1);
  assert.equal(tab.listeners, 0);
});

test('navigation reasons are allowlisted across the shared browser boundary', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org' }, 'interact', () => {});
  browser.documentState = async () => ({ verificationInProgress: false });
  for (const [reason, code] of [['net::ERR_CONNECTION_REFUSED','navigation_connection_refused'], ['net::ERR_NAME_NOT_RESOLVED','navigation_name_not_resolved'], ['net::ERR_CERT_DATE_INVALID','navigation_certificate_error'], ['https://private/?token=secret','navigation_failed']]) {
    browser.send = async () => ({ errorText: reason });
    await assert.rejects(browser.perform('navigate', { url: '/graph' }), error => safeError(error) === code);
    assert.equal(safeError(navigationError(reason)), code);
  }
  assert.equal(networkFailure('ERR_CONNECTION_REFUSED private-token'), 'UNKNOWN_NETWORK_ERROR');
});


test('main-document HTTP errors are explicit while failed child frames are excluded', async () => {
  const missing = await inspectLoad(loadTab('about:blank', { httpStatus: 404 }), 100, 'https://example.org/missing');
  assert.equal(missing.state, 'failed');
  assert.equal(missing.error_code, 'HTTP_ERROR');
  assert.equal(missing.http_status, 404);
  const child = await inspectLoad(loadTab('about:blank', { childFailure: true }), 100, 'https://example.org');
  assert.equal(child.state, 'loaded');
  assert.equal(child.error_code, undefined);
});


test('a unique temporary blank document is never reported as the destination loaded', async () => {
  const tab = loadTab('about:blank#cobrowse-test', {uncommitted:true});
  const result = await inspectLoad(tab, 100, 'https://example.org');
  assert.equal(result.state, 'unknown');
  assert.equal(result.reason, 'navigation_not_committed');
  assert.equal(result.navigation_dispatched, true);
  assert.ok(!tab.messages.some(message => message.method === 'Runtime.evaluate'));
});


/** Inject native/protocol failures without exposing raw generated exception details. */
function diagnosticFault({method,sessionFailure=false,targets=1,readinessFailure=false}={}) {
  const tab=loadTab('https://example.org/private?token=generated-secret'),start=tab.startCDPSession;
  tab.startCDPSession=async()=>{
    if(sessionFailure)throw Error('private https://example.org/?token=generated-secret');
    const session=await start(),send=session.sendMessage.bind(session),listen=session.onDidReceiveMessage.bind(session);let frames=0;
    session.sendMessage=async message=>{
      if(message.method==='Page.getFrameTree')frames++;
      if(message.method===method||readinessFailure&&message.method==='Page.getFrameTree'&&frames===2)throw Error('private protocol https://example.org/?token=generated-secret');
      return send(message);
    };
    session.onDidReceiveMessage=fn=>listen(message=>{
      if(message.result?.targetInfos)message={...message,result:{targetInfos:Array.from({length:targets},()=>({type:'page',url:tab.url,targetId:'generated-target'}))}};
      fn(message);
    });return session;
  };return tab;
}
test('load faults identify each native/protocol stage with safe codes and preserved legacy reasons',async()=>{
  const cases=[['cdp_session',{sessionFailure:true}],['targets',{method:'Target.getTargets'}],['attach',{method:'Target.attachToTarget'}],['frame',{method:'Page.getFrameTree'}],['enable',{method:'Page.enable'}],['enable',{method:'Network.enable'}],['dispatch',{method:'Page.navigate'}],['readiness',{method:'Runtime.evaluate'}],['readiness',{readinessFailure:true}]];
  for(const [stage,options] of cases) {
    const tab=diagnosticFault(options),result=await inspectLoad(tab,100,'https://example.org/destination');
    assert.equal(result.state,'unknown');assert.equal(result.reason,'load_diagnostics_unavailable');assert.equal(result.stage,stage);assert.equal(result.stage_code,'threw');
    assert.ok(result.elapsed_ms>=0);assert.equal(result.deadline_ms,100);assert.ok(result.stages.length<=8);
    assert.ok(!JSON.stringify(result).includes('generated-secret'));assert.ok(!JSON.stringify(result).includes('https:'));
    assert.equal(tab.listeners,0);assert.equal(tab.closedSessions,options.sessionFailure?0:1);
  }
});
test('zero, ambiguous and capped target counts remain distinct without target URLs or identifiers',async()=>{
 for(const count of [0,2,7]) {
 const result=await inspectLoad(diagnosticFault({targets:count}),100);
 assert.equal(result.reason,'selected_page_ambiguous');assert.equal(result.stage,'target_match');assert.equal(result.stage_code,count?'ambiguous':'none');assert.equal(result.target_matches,Math.min(count,3));assert.equal(result.navigation_dispatched,false);assert.ok(!JSON.stringify(result).includes('generated-target'));
 }
});
test('metadata observers cannot change load outcome and diagnostics use only the existing readiness expression',async()=>{
 const tab=loadTab('https://example.org');const result=await inspectLoad(tab,100,undefined,false,()=>true,()=>{throw Error('observer failed');});
 assert.equal(result.state,'loaded');assert.equal(result.stage,'readiness');assert.equal(result.stage_code,'ok');
 assert.deepEqual(tab.messages.filter(m=>m.method==='Runtime.evaluate').map(m=>m.params.expression),['document.readyState']);
 assert.ok(result.stages.every(stage=>stage.stage_code==='ok'));assert.ok(!JSON.stringify(result).includes('observer failed'));
});
test('deadline reports the in-progress stage and late attachment cannot replace the finalized evidence',async()=>{
 let resolve,closed=0;const observations=[];const tab={startCDPSession:()=>new Promise(r=>resolve=r)};
 const result=await inspectLoad(tab,15,undefined,false,()=>true,item=>observations.push(item));
 assert.equal(result.stage,'cdp_session');assert.equal(result.stage_code,'timeout');assert.equal(result.reason,'load_diagnostics_timed_out');
 const finalCount=observations.length;resolve({close:async()=>{closed++;}});await new Promise(r=>setImmediate(r));
 assert.equal(closed,1);assert.equal(observations.length,finalCount);assert.equal(result.stage_code,'timeout');
});
