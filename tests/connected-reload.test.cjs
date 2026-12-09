/** Connected recovery uses a live grant, never a future-tab access policy. */
const test=require('node:test'),assert=require('node:assert/strict');
const {WorkspaceState}=require('../src/workspace-state');
const {createAgentOpening}=require('../src/agent-opening');
const {loadTab}=require('./fixtures/load-tab.cjs');

function fixture(mode='interact',options={}){
 const state=new WorkspaceState(),session=state.create('Connected'),tab=loadTab('http://127.0.0.1:55753/private?secret=hidden',{initialError:true,...options}),tabs=[tab];
 const record=state.track(tab);state.attach(session,record);
 let grant={mode},verifying=false;const sharing={interactionGrant:()=>['interact','session_data'].includes(grant?.mode)?grant:undefined,isVerificationActive:()=>verifying};
 const opening=createAgentOpening(state,sharing,t=>tabs.includes(t));
 return {state,session,tab,tabs,record,opening,grant,replace(value){grant=value;},verify(value){verifying=value;},dispose(){opening.dispose();state.dispose();}};
}

test('connected interactive reload bypasses stale document and disabled future-tab policy, preserving identity',async()=>{
 for(const mode of ['interact','session_data']){
  const f=fixture(mode);try{
   const originalTabs=f.session.tabs.slice(),originalSettings=f.session.settings;
   const result=await f.opening.reloadExisting(f.record.id,f.session.id);
   assert.equal(result.reloaded,true);assert.equal(result.shared,true);assert.equal(result.mode,mode);assert.equal(result.load.state,'loaded');assert.equal(result.recovery,'verify_shared_browser');
   assert.equal(result.session_id,f.session.id);assert.equal(f.record.session,f.session.id);assert.deepEqual(f.session.tabs,originalTabs);assert.equal(f.session.settings,originalSettings);assert.equal(f.tabs.length,1);
   assert.equal(f.tab.messages.filter(m=>m.method==='Page.reload').length,1);assert.ok(!f.tab.messages.some(m=>m.method==='Page.navigate'));assert.ok(!JSON.stringify(result).includes('hidden'));
  }finally{f.dispose();}
 }
});

test('connected recovery refuses missing/read-only grant, wrong session and pending review before CDP',async()=>{
 for(const reason of ['unshared','read_only','wrong_session','pending','verification']){
  const f=fixture(reason==='read_only'?'read_only':'interact');try{
   if(reason==='unshared')f.replace(undefined);
   if(reason==='verification')f.verify(true);
   await assert.rejects(f.opening.reloadExisting(f.record.id,reason==='wrong_session'?f.state.create('Other').id:f.session.id,()=>reason==='pending'));
   assert.equal(f.tab.messages.length,0);assert.equal(f.record.session,f.session.id);
  }finally{f.dispose();}
 }
});

test('revocation, replacement, membership, URL, close and pending changes prevent late connected reload dispatch',async()=>{
 for(const change of ['revoke','replace','mode','membership','url','closed','pending','disposed','verification']){
  const f=fixture();let pending=false;try{
   const start=f.tab.startCDPSession;f.tab.startCDPSession=async()=>{const cdp=await start();return {...cdp,async sendMessage(m){if(m.method==='Network.enable'){
    if(change==='revoke')f.replace(undefined);if(change==='replace')f.replace({mode:'interact'});if(change==='mode')f.grant.mode='read_only';
    if(change==='verification')f.verify(true);
    if(change==='membership')f.record.session=f.state.create('Other').id;if(change==='url')f.tab.url='http://127.0.0.1:55753/changed';if(change==='closed')f.tabs.length=0;if(change==='pending')pending=true;if(change==='disposed')f.opening.dispose();
   }return cdp.sendMessage(m);}};};
   const result=await f.opening.reloadExisting(f.record.id,f.session.id,()=>pending);
   assert.equal(result.reloaded,false);assert.ok(!f.tab.messages.some(m=>m.method==='Page.reload'));
   assert.equal(result.recovery,'state_changed');
  }finally{f.dispose();}
 }
});

test('revocation after dispatch never reports preserved access or creates a replacement grant',async()=>{
 let f;f=fixture('interact',{onReload:()=>f.replace(undefined)});try{
  const result=await f.opening.reloadExisting(f.record.id,f.session.id);
  assert.equal(result.reloaded,true);assert.equal(result.shared,false);assert.equal(result.mode,undefined);assert.equal(result.recovery,'state_changed');assert.equal(f.tabs.length,1);
 }finally{f.dispose();}
});

test('a redirect after reload dispatch retains the same live grant and membership',async()=>{
 let f;f=fixture('interact',{onReload:()=>{f.tab.url='http://127.0.0.1:55753/redirected';}});try{
  const result=await f.opening.reloadExisting(f.record.id,f.session.id);
  assert.equal(result.reloaded,true);assert.equal(result.shared,true);assert.equal(result.recovery,'verify_shared_browser');assert.equal(f.record.session,f.session.id);
 }finally{f.dispose();}
});
