/** Membership restoration never manufactures a sharing grant or matches a URL. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {WorkspaceState}=require('../src/workspace-state');
const {SessionStore}=require('../src/session-store');
const {createBrowserMembership}=require('../src/browser-membership');
const settle=async()=>{for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));};
function fixture(){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-membership-')),store=new SessionStore(directory,crypto.randomBytes(32)),states=[],memberships=[];
 return {store,create(){const state=new WorkspaceState(store),tabs=[],warnings=[];states.push(state);const membership=createBrowserMembership(state,tab=>tabs.includes(tab),()=>{},()=>warnings.push('unavailable'));memberships.push(membership);return {state,tabs,membership,warnings};},dispose(){for(const m of memberships)m.dispose();for(const s of states)s.dispose();fs.rmSync(directory,{recursive:true,force:true});}};
}
function tab(target='exact-page',options={}){
 const listeners=new Set(),messages=[];let closed=0;
 return {url:'http://127.0.0.1:17885/private?token=never-store',title:'Preview',messages,get closed(){return closed;},async startCDPSession(){if(options.fail)throw Error('unavailable');if(options.wait)await options.wait;return {onDidReceiveMessage(fn){listeners.add(fn);return {dispose(){listeners.delete(fn)}};},async close(){closed++;},async sendMessage(message){messages.push(message.method);if(options.noReply)return;queueMicrotask(()=>{for(const fn of listeners)fn({id:message.id,result:{targetInfos:options.pages||[{type:'page',targetId:target,url:'http://127.0.0.1:17885'}]}})});}};}};
}
test('Exact page survives host reload and restores only membership and custom name',async()=>{
 const f=fixture();try{
  const a=f.create(),original=tab();a.tabs.push(original);const session=a.state.create('Saved session');a.state.attach(session,a.state.track(original));a.state.renameBrowser(a.state.track(original).id,'My preview');a.membership.sync();await settle();
  assert.equal(f.store.memberships()[0].session,session.id);assert.equal(original.closed,1);assert.deepEqual(original.messages,['Target.getTargets']);
  a.membership.dispose();a.state.dispose();
  const b=f.create(),restored=tab();b.tabs.push(restored);const record=b.state.track(restored);b.membership.sync();await settle();
  assert.equal(record.session,session.id);assert.equal(record.title,'My preview');assert.equal(record.evidence,undefined);assert.equal(record.mode,undefined);assert.equal(record.recording,undefined);assert.deepEqual(restored.messages,['Target.getTargets']);assert.equal(b.warnings.length,0);
  assert.equal(JSON.stringify(f.store.memberships()).includes('17885'),false);assert.equal(JSON.stringify(f.store.memberships()).includes('token'),false);
 }finally{f.dispose();}
});
test('Same URL with a different target and ambiguous metadata never restore membership',async()=>{
 const f=fixture();try{const a=f.create(),s=a.state.create('Destination');f.store.setMembership('saved-page',{session:s.id});
  for(const t of [tab('new-page'),tab('saved-page',{pages:[{type:'page',targetId:'saved-page'},{type:'page',targetId:'other'}]}),tab('saved-page',{fail:true})]){a.tabs.push(t);a.state.track(t);}
  a.membership.sync();await settle();assert.ok([...a.state.tabs.values()].every(r=>!r.session));assert.equal(a.warnings.length,2);
 }finally{f.dispose();}
});
test('End access and close delete mappings; late identity results cannot undo owner detach',async()=>{
 const f=fixture();try{const a=f.create(),s=a.state.create('Destination'),t=tab();a.tabs.push(t);a.state.attach(s,a.state.track(t));a.membership.sync();await settle();a.state.detach(a.state.track(t));a.membership.sync();assert.equal(f.store.memberships().length,0);
  a.state.attach(s,a.state.track(t));a.membership.sync();assert.equal(f.store.memberships().length,1);a.membership.forget(t);a.tabs.length=0;a.state.close(t);assert.equal(f.store.memberships().length,0);
  let release;const wait=new Promise(resolve=>release=resolve),late=tab('late',{wait});a.tabs.push(late);a.state.attach(s,a.state.track(late));f.store.setMembership('late',{session:s.id});a.membership.sync();a.state.detach(a.state.track(late));release();await settle();assert.equal(a.state.track(late).session,undefined);assert.equal(f.store.memberships().length,0);
 }finally{f.dispose();}
});
test('Disposal cancels pending probes and closes a session arriving late',async()=>{
 const f=fixture();try{const a=f.create();let release;const t=tab('late',{wait:new Promise(resolve=>release=resolve)});a.tabs.push(t);a.state.track(t);a.membership.sync();a.membership.dispose();release();await settle();assert.equal(t.closed,1);assert.deepEqual(t.messages,[]);assert.equal(f.store.memberships().length,0);
 }finally{f.dispose();}
});
test('Encrypted membership mutations retain other windows and reject invalid schemas',()=>{
 const f=fixture();try{const a=f.create(),s=a.state.create('Destination'),other=new SessionStore(f.store.directory,f.store.key);f.store.setMembership('page-a',{session:s.id});other.setMembership('page-b',{session:s.id});assert.deepEqual(f.store.memberships().map(x=>x.target),['page-a','page-b']);other.setMembership('page-a');assert.deepEqual(f.store.memberships().map(x=>x.target),['page-b']);assert.throws(()=>other.setMembership('../bad',{session:s.id}),/invalid_session_membership/);f.store.write('memberships.bin',Buffer.from(JSON.stringify([{target:'page',session:s.id,updated:Date.now(),url:'secret'}])));assert.throws(()=>f.store.memberships(),/session_store_corrupt/);
 }finally{f.dispose();}
});
test('Startup is bounded; a later explicit connection can still save its exact identity',async()=>{
 const f=fixture(),originalNow=Date.now;let now=originalNow();Date.now=()=>now;
 try{const a=f.create(),s=a.state.create('Destination'),t=tab('late-page');f.store.setMembership('late-page',{session:s.id});now+=16000;a.tabs.push(t);a.state.track(t);a.membership.sync();await settle();assert.equal(a.state.track(t).session,undefined);assert.deepEqual(t.messages,[]);a.state.attach(s,a.state.track(t));a.membership.sync();await settle();assert.deepEqual(t.messages,['Target.getTargets']);assert.equal(f.store.memberships()[0].session,s.id);
 }finally{Date.now=originalNow;f.dispose();}
});
test('Only four identity probes run concurrently and remaining tabs wait for the next sync',async()=>{
 const f=fixture();try{const a=f.create();let release,started=0;const wait=new Promise(resolve=>release=resolve);
  for(let i=0;i<6;i++){const t=tab('page-'+i,{wait}),open=t.startCDPSession;t.startCDPSession=()=>{started++;return open.call(t);};a.tabs.push(t);a.state.track(t);}
  a.membership.sync();assert.equal(started,4);release();await settle();a.membership.sync();await settle();assert.equal(started,6);assert.ok(a.tabs.every(t=>t.closed===1));
 }finally{f.dispose();}
});
test('Timed-out opening is closed on late arrival and cannot publish a mapping',async()=>{
 const f=fixture();try{const a=f.create();let release;const t=tab('late-timeout',{wait:new Promise(resolve=>release=resolve)});a.tabs.push(t);a.state.track(t);a.membership.sync();await new Promise(resolve=>setTimeout(resolve,2100));assert.equal(a.warnings.length,1);release();await settle();assert.equal(t.closed,1);assert.deepEqual(t.messages,[]);assert.equal(f.store.memberships().length,0);
 }finally{f.dispose();}
});
test('A temporarily blocked address reservation preserves the saved mapping for retry',async()=>{
 const f=fixture(),originalNow=Date.now;let now=originalNow();Date.now=()=>now;
 try{const a=f.create(),s=a.state.create('Destination'),t=tab('blocked');f.store.setMembership('blocked',{session:s.id});a.tabs.push(t);a.state.track(t);const attach=a.state.attach.bind(a.state);let attempts=0;a.state.attach=(...args)=>{if(++attempts===1)throw Error('duplicate_session_address');return attach(...args);};a.membership.sync();await settle();assert.equal(a.state.track(t).session,undefined);assert.equal(f.store.memberships().length,1);a.membership.sync();assert.equal(f.store.memberships().length,1);now+=31000;a.membership.sync();await settle();assert.equal(a.state.track(t).session,s.id);assert.equal(f.store.memberships().length,1);
 }finally{Date.now=originalNow;f.dispose();}
});
test('Busy durable detach retries before moving membership; terminal failure does not claim a detach',async()=>{
 const f=fixture();try{const a=f.create(),s=a.state.create('Destination'),t=tab('durable');a.tabs.push(t);a.state.attach(s,a.state.track(t));a.membership.sync();await settle();const write=f.store.setMembership.bind(f.store);let attempts=0;f.store.setMembership=(target,value)=>{if(!value&&++attempts<3){const error=Error('busy');error.code='ELOCKED';throw error;}return write(target,value);};
  await a.membership.beforeDetach(t);assert.equal(attempts,3);assert.equal(f.store.memberships().length,0);a.state.detach(a.state.track(t));a.membership.sync();assert.equal(f.store.memberships().length,0);
  a.state.attach(s,a.state.track(t));a.membership.sync();f.store.setMembership=()=>{throw Error('unavailable');};await assert.rejects(a.membership.beforeDetach(t),/Retry End access/);assert.equal(a.state.track(t).session,s.id);assert.equal(f.store.memberships().length,1);f.store.setMembership=write;
 }finally{f.dispose();}
});
test('Unassigned unknown targets do not rewrite the index',async()=>{
 const f=fixture();try{const a=f.create(),t=tab('unknown');let writes=0;const write=f.store.setMembership.bind(f.store);f.store.setMembership=(...args)=>{writes++;return write(...args);};a.tabs.push(t);a.state.track(t);a.membership.sync();await settle();assert.equal(writes,0);assert.equal(f.store.memberships().length,0);
 }finally{f.dispose();}
});
test('Protocol timeout disposal has no unhandled rejection after Promise.race settles',async()=>{
 const f=fixture();try{const a=f.create(),t=tab('no-response',{noReply:true});a.tabs.push(t);a.state.track(t);a.membership.sync();await new Promise(resolve=>setTimeout(resolve,2100));assert.equal(t.closed,1);assert.deepEqual(t.messages,['Target.getTargets']);assert.equal(f.store.memberships().length,0);
 }finally{f.dispose();}
});
test('Explicit End access retries identity after two failed automatic attempts',async()=>{
 const f=fixture(),originalNow=Date.now;let now=originalNow();Date.now=()=>now;
 try{const a=f.create(),s=a.state.create('Destination'),options={fail:true},t=tab('recovered',options);a.tabs.push(t);a.state.attach(s,a.state.track(t));f.store.setMembership('recovered',{session:s.id});let attempts=0;const open=t.startCDPSession;t.startCDPSession=()=>{attempts++;return open.call(t);};a.membership.sync();await settle();now+=31000;a.membership.sync();await settle();assert.equal(attempts,2);
  await assert.rejects(a.membership.beforeDetach(t),/Wait for the page to recover/);assert.equal(attempts,3);assert.equal(a.state.track(t).session,s.id);
  options.fail=false;await a.membership.beforeDetach(t);assert.equal(attempts,4);assert.equal(f.store.memberships().length,0);a.state.detach(a.state.track(t));a.membership.afterDetach(t);a.membership.sync();assert.equal(a.state.track(t).session,undefined);
 }finally{Date.now=originalNow;f.dispose();}
});
test('Missing membership entry gets a bounded fresh identity lookup rather than a raw error',async()=>{
 const f=fixture();try{const a=f.create(),s=a.state.create('Destination'),t=tab('no-entry');a.tabs.push(t);a.state.attach(s,a.state.track(t));await a.membership.beforeDetach(t);assert.deepEqual(t.messages,['Target.getTargets']);assert.equal(f.store.memberships().length,0);a.state.detach(a.state.track(t));a.membership.afterDetach(t);
 }finally{f.dispose();}
});
test('A failed state detach clears its write suppression before later owner edits',async()=>{
 const f=fixture();try{const a=f.create(),s=a.state.create('Destination'),t=tab('detach-failure');a.tabs.push(t);a.state.attach(s,a.state.track(t));a.membership.sync();await settle();await a.membership.beforeDetach(t);try{throw Error('fixture stale record');}catch(_){}finally{a.membership.afterDetach(t);}a.state.renameBrowser(a.state.track(t).id,'Still assigned');a.membership.sync();assert.equal(f.store.memberships()[0].name,'Still assigned');
 }finally{f.dispose();}
});
