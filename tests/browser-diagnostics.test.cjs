/** Bounded passive metadata, observed action outcomes and privacy by projection. */
const {test}=require('node:test');const assert=require('node:assert/strict');
const {createBrowserDiagnostics,loadMetadata}=require('../src/browser-diagnostics');
const {loadTab}=require('./fixtures/load-tab.cjs');
function fixture() {
 let now=0,nextTimer=0;const timers=new Map(),current=[],diag=createBrowserDiagnostics({tabs:()=>current,clock:()=>now,
  setTimer:fn=>{timers.set(++nextTimer,fn);return nextTimer;},clearTimer:id=>timers.delete(id),
  identity:()=>({tab_id:'01234567-0123-0123-0123-012345678901',bound_editor_present:true,editor_group_column:2,title:'private-title',url:'https://private/?token=secret'}),
  responsiveness:()=>({uptime_ms:10,extra:'private-title',operations:{open:{count:1,last_ms:2,max_ms:3,url:'secret'}},event_loop:{p99_ms:4},slow_operations:[{operation:'open',ms:150,at_ms:1,token:'secret'}]})});
 return {diag,current,timers,tick(){now+=2000;for(const fn of [...timers.values()])fn();}};
}
test('close acknowledgment does not imply removal; observation is asynchronous and a late event is correlated',async()=>{
 const f=fixture(),tab={};f.current.push(tab);
 try {
 assert.equal(await f.diag.close(tab,()=>Promise.resolve('native receipt')),'native receipt');
 let snap=f.diag.snapshot();assert.deepEqual(snap.lifecycle.map(e=>e.kind),['close_intent','close_dispatched','close_returned']);assert.equal(f.timers.size,1);
 f.tick();snap=f.diag.snapshot();assert.equal(snap.lifecycle.at(-1).code,'not_removed_within');const corr=snap.lifecycle.at(-1).corr;
 f.current.pop();f.diag.closed(tab);snap=f.diag.snapshot();assert.equal(snap.lifecycle.at(-1).code,'late_removed');assert.equal(snap.lifecycle.at(-1).corr,corr);assert.equal(f.timers.size,0);
 }finally{f.diag.dispose();}
});
test('synchronous close events and rejected native calls preserve their exact behavior without retries',async()=>{
 const f=fixture(),tab={};f.current.push(tab);let calls=0;
 try {
 const result=await f.diag.close(tab,()=>{calls++;f.current.pop();f.diag.closed(tab);return 7;});assert.equal(result,7);assert.equal(calls,1);assert.equal(f.timers.size,0);
 const observed=f.diag.snapshot().lifecycle.find(e=>e.kind==='close_observed');assert.equal(observed.code,'removed');
 const failure=Error('private exception https://secret/?token=value');
 assert.throws(()=>f.diag.close(tab,()=>{throw failure;}),e=>e===failure);
 await assert.rejects(f.diag.close(tab,()=>Promise.reject(failure)),e=>e===failure);
 assert.ok(!JSON.stringify(f.diag.snapshot()).includes('private exception'));
 }finally{f.diag.dispose();assert.equal(f.timers.size,0);}
});
test('snapshots cannot query native content, leak getters or mutate retained metadata',()=>{
 const f=fixture(),tab={get url(){throw Error('URL accessed');},get title(){throw Error('title accessed');},startCDPSession(){throw Error('CDP accessed');}};f.current.push(tab);
 try {
 f.diag.record('open_seen',tab,{code:'ok',corr:1,url:'https://private',token:'secret',error:'private exception'});
 f.diag.record('not_a_kind',tab,{code:'private-title'});
 const snap=f.diag.snapshot(),text=JSON.stringify(snap);for(const secret of ['http','secret','private-title','token','private exception'])assert.ok(!text.includes(secret));
 assert.equal(snap.tabs[0].bound_editor_present,true);assert.equal(snap.tabs[0].editor_group_column,2);
 snap.lifecycle[0].kind='changed';assert.equal(f.diag.snapshot().lifecycle[0].kind,'open_seen');
 assert.equal(snap.lifecycle.length,1);assert.throws(()=>f.diag.snapshot(-1),/invalid_browser_request/);
 }finally{f.diag.dispose();}
});
test('ring truncation and cursor gaps are explicit and all pending close timers are bounded',async()=>{
 const f=fixture(),tab={};f.current.push(tab);
 try {
 for(let i=0;i<1000;i++)f.diag.record('state_seen',tab,{corr:i});
 const snap=f.diag.snapshot();assert.equal(snap.lifecycle.length,200);assert.equal(snap.lifecycle[0].seq,801);assert.equal(snap.truncated.lifecycle_dropped,800);assert.equal(snap.history_gap,true);
 assert.equal(f.diag.snapshot(990).lifecycle.length,10);assert.equal(f.diag.snapshot(990).history_gap,false);
 for(let i=0;i<75;i++)await f.diag.close({},()=>Promise.resolve());
 assert.ok(f.timers.size<=50);assert.ok(f.diag.snapshot().lifecycle.length<=200);
 }finally{f.diag.dispose();assert.equal(f.timers.size,0);assert.equal(f.diag.snapshot().disposed,true);assert.equal(f.diag.snapshot().lifecycle.length,0);}
});
test('existing load inspection records historical failure and reload dispatch without extra page methods on snapshot',async()=>{
 const f=fixture(),tab=loadTab('https://example.org/private?token=secret');f.current.push(tab);const start=tab.startCDPSession;
 try {
 tab.startCDPSession=async()=>{throw Error('https://private/?token=secret');};
 const failed=await f.diag.inspect(tab,100);assert.equal(failed.stage,'cdp_session');assert.equal(f.diag.snapshot().tabs[0].last_stage_failure.stage_code,'threw');
 tab.startCDPSession=start;const result=await f.diag.inspect(tab,100,undefined,true);
 assert.equal(result.state,'loaded');const messages=tab.messages.length;const snap=f.diag.snapshot();assert.equal(tab.messages.length,messages);
 assert.equal(snap.tabs[0].last_load.stage,'readiness');assert.equal(snap.tabs[0].last_stage_failure.stage,'cdp_session');
 const dispatched=snap.lifecycle.find(e=>e.kind==='reload_dispatched'),outcome=snap.lifecycle.find(e=>e.kind==='reload_result');assert.equal(dispatched.corr,outcome.corr);assert.equal(outcome.code,'ok');
 assert.ok(!JSON.stringify(snap).includes('secret'));assert.ok(!JSON.stringify(snap).includes('http'));
 }finally{f.diag.dispose();}
});
test('fixed projection drops arbitrary fields, nested metadata and invalid numeric values',()=>{
 const safe=loadMetadata({stage:'attach',stage_code:'threw',elapsed_ms:NaN,target_matches:99,url:'https://private',error:'secret',stages:[{stage:'frame',stage_code:'ok',stages:[{stage:'targets'}]}]});
 assert.equal(safe.target_matches,3);assert.equal(safe.elapsed_ms,undefined);assert.equal(safe.stages[0].stages,undefined);assert.ok(!JSON.stringify(safe).includes('secret'));assert.ok(!JSON.stringify(safe).includes('http'));
});
test('tab and serialized payload bounds hold with full retained load histories and lifecycle fields',async()=>{
 const f=fixture();try {
 for(let i=0;i<65;i++) {
 const tab=loadTab('https://example.org');f.current.push(tab);const start=tab.startCDPSession;
 tab.startCDPSession=async()=>{throw Error('generated secret');};await f.diag.inspect(tab,100);tab.startCDPSession=start;await f.diag.inspect(tab,100,undefined,true);
 }
 for(let i=0;i<1000;i++)f.diag.record('dup_decision',f.current[i%65],{corr:2147483647,candidate:2147483647,code:'close_new'});
 const snap=f.diag.snapshot();assert.ok(snap.tabs.length<=50);assert.ok(snap.truncated.tabs_omitted>=15);assert.ok(Buffer.byteLength(JSON.stringify(snap))<=60000);assert.ok(snap.lifecycle.length<=200);
 }finally{f.diag.dispose();}
});
