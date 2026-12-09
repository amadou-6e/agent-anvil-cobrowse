/** Real local encrypted storage: restart, shared policy, durable evidence and clear barriers. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {SessionStore,openSessionStore}=require('../src/session-store');
const {WorkspaceState}=require('../src/workspace-state');
const {createAgentOpening}=require('../src/agent-opening');
const {createSessionPersistence}=require('../src/session-persistence');
const root=()=>fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-durable-'));
const disposable={dispose(){}};

function fixture(directory,key){
 const store=new SessionStore(directory,key),state=new WorkspaceState(store),tabs=[],source=new Map(),images=new Map();
 const sharing={inspect:tab=>source.get(tab),retainedCapture:(_tab,seq)=>images.get(seq),async clearHistory(tab){const old=source.get(tab);if(old)source.set(tab,{...old,clearRevision:(old.clearRevision||0)+1,activity:{events:[]},feedback:{feedback:[]},connections:[],requests:[]});}};
 const persistence=createSessionPersistence(state,sharing),grants=[];
 const opening=createAgentOpening(state,{async grantForOwner(tab,mode){grants.push(mode);return disposable;}},tab=>tabs.includes(tab));
 return {store,state,tabs,source,images,sharing,persistence,opening,grants};
}

test('stable session catalog and settings survive new windows/restart without creating tabs or grants',async()=>{
 const directory=root(),key=crypto.randomBytes(32);try{
  const a=fixture(directory,key),first=a.state.create('Saved research');
  a.opening.configureSession(first.id,{allowOpening:true,mode:'interact',preferred:true});
  a.opening.configureDefaults({allowOpening:false,mode:'session_data'});
  const b=fixture(directory,key);
  assert.equal(b.state.sessions.get(first.id).name,'Saved research');assert.equal(b.opening.prepare().mode,'interact');
  assert.equal(b.opening.discover().lifetime,'profile_persistent');assert.equal(b.tabs.length,0);assert.equal(b.grants.length,0);
  const second=b.state.create('New after defaults');assert.deepEqual(second.settings,{allowOpening:false,mode:'session_data'});
  a.state.syncPolicies();assert.ok(a.state.sessions.has(second.id));assert.equal(first.settings.mode,'interact');
  b.opening.configureSession(first.id,{allowOpening:true,mode:'read_only',preferred:true});
  assert.equal(a.opening.prepare(first.id).mode,'read_only');
  const ticket=a.opening.prepare(first.id),tab={url:'https://example.org'};a.tabs.push(tab);
  b.opening.configureSession(first.id,{allowOpening:false,mode:'read_only',preferred:false});
  const result=await a.opening.apply(ticket,tab,{state:'loaded'});assert.equal(result.automatic_access,'policy_changed');assert.equal(a.grants.length,0);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('history, images and feedback restore as archived evidence; unknown fields and credentials are excluded',async()=>{
 const directory=root(),key=crypto.randomBytes(32);try{
  const a=fixture(directory,key),session=a.state.create('History'),tab={url:'https://example.org/private?token=not-retained',title:'Generated page'};
  a.tabs.push(tab);const record=a.state.track(tab);a.state.attach(session,record);
  const historyId=crypto.randomUUID();a.images.set(1,{mimeType:'image/png',data:'YQ=='});
  a.source.set(tab,{historyId,mode:'interact',recording:true,token:'SECRET-TOKEN',cookies:[{value:'SECRET-COOKIE'}],
   activity:{events:[{sequence:1,status:'captured',time:new Date().toISOString(),label:'Sample action',private:'SECRET-ARG'}]},
   feedback:{feedback:[{sequence:1,note:'Sample retained note',token:'SECRET-NOTE',element:{tag:'button',label:'Sample'}},
     {sequence:2,kind:'area',imageStatus:'captured',image:{mimeType:'image/png',data:'Yg=='},note:'Area note',rect:{x:20,y:40,width:150,height:80},element:{label:'SECRET-AREA-LABEL'}}]},
   connections:[{id:'connection',identity:'Unknown',state:'Connected',token:'SECRET-CONNECTION'}],requests:[{id:'request',connection:'connection',operation:'read_page',outcome:'Returned',args:{text:'SECRET-REQUEST'}}]});
  a.persistence.sync();const b=fixture(directory,key);b.persistence.sync();
  const restored=b.state.records(b.state.sessions.get(session.id))[0],evidence=b.persistence.data(restored,false);
  assert.equal(restored.live,false);assert.equal(restored.tab,undefined);assert.equal(evidence.mode,undefined);assert.equal(evidence.recording,false);assert.equal(evidence.connections[0].state,'Closed');
  assert.equal(evidence.feedback.feedback[0].note,'Sample retained note');
  assert.equal(evidence.feedback.feedback[1].kind,'area');
  assert.deepEqual(evidence.feedback.feedback[1].rect,{x:20,y:40,width:150,height:80});
  assert.equal(evidence.feedback.feedback[1].element,undefined);
  assert.equal(b.persistence.image(restored,'feedback:'+evidence.feedback.feedback[1].id,2).data,'Yg==');
  assert.equal(evidence.feedback.feedback[1].image,undefined);
  assert.equal(b.persistence.image(restored,evidence.activity.events[0].id,1).data,'YQ==');
  const text=JSON.stringify(restored);for(const secret of ['SECRET-','not-retained','/private'])assert.ok(!text.includes(secret));
  for(const name of fs.readdirSync(directory)){if(fs.statSync(path.join(directory,name)).isFile())assert.ok(!fs.readFileSync(path.join(directory,name)).includes(Buffer.from('Sample retained note')));}
  const corrupt=path.join(directory,'catalog.bin'),original=fs.readFileSync(corrupt);const wrong=Buffer.from(original);wrong[wrong.length-1]^=1;fs.writeFileSync(corrupt,wrong);
  assert.throws(()=>new WorkspaceState(new SessionStore(directory,key)),/session_store_corrupt/);assert.deepEqual(fs.readFileSync(corrupt),wrong);
  fs.unlinkSync(corrupt);assert.throws(()=>a.store.catalog(),/session_store_corrupt/);
  fs.writeFileSync(corrupt,original);await b.persistence.clear(b.state.sessions.get(session.id));
  // An unobserved writer holding the old epoch must fail before recreating images.
  const stale={...restored,evidence:restored.evidence};assert.equal(a.store.saveRecord(stale,{}),false);
  a.persistence.sync();await new Promise(r=>setImmediate(r));a.persistence.sync();
  const c=fixture(directory,key);c.persistence.sync();assert.ok(c.state.records(c.state.sessions.get(session.id)).every(r=>r.evidence.activity.events.length===0));
  assert.equal(c.store.records().flatMap(r=>r.evidence.feedback.feedback).length,0);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('two SecretStorage initializations serialize one profile key; missing keys never reset existing archives',async()=>{
 const directory=root(),values=new Map();try{
  const context={globalStorageUri:{fsPath:directory},secrets:{async get(k){return values.get(k);},async store(k,v){await new Promise(r=>setTimeout(r,10));values.set(k,v);}}};
  const [a,b]=await Promise.all([openSessionStore(context),openSessionStore(context)]);
  const state=new WorkspaceState(a),session=state.create('Retained');assert.equal(new WorkspaceState(b).sessions.get(session.id).name,'Retained');
  values.clear();await assert.rejects(openSessionStore(context),/session_store_key_unavailable/);
  assert.ok(fs.existsSync(path.join(directory,'sessions-v1','catalog.bin')));
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});


test('grant replacement keeps distinct capture IDs, and narrow deletion removes images without deleting feedback',()=>{
 const directory=root(),key=crypto.randomBytes(32);try{
  const a=fixture(directory,key),session=a.state.create('Retained'),tab={url:'https://example.org',title:'Generated'};
  a.tabs.push(tab);const record=a.state.track(tab);a.state.attach(session,record);
  const first=crypto.randomUUID(),second=crypto.randomUUID();a.images.set(1,{mimeType:'image/png',data:'YQ=='});
  a.source.set(tab,{historyId:first,activity:{events:[{sequence:1,status:'captured'}]},feedback:{feedback:[{sequence:1,note:'First note'}]}});a.persistence.sync();
  a.images.set(1,{mimeType:'image/png',data:'Yg=='});a.source.set(tab,{historyId:second,activity:{events:[{sequence:1,status:'captured'}]},feedback:{feedback:[{sequence:1,note:'Second note'}]}});a.persistence.sync();
  const saved=a.store.records()[0];assert.equal(saved.evidence.activity.events.length,2);
  assert.equal(a.persistence.image(record,first+':1',1).data,'YQ==');assert.equal(a.persistence.image(record,second+':1',1).data,'Yg==');
  a.source.set(tab,{historyId:second,activityRevision:1,activity:{events:[]},feedback:{feedback:[{sequence:1,note:'Second note'}]}});a.persistence.sync();
  const updated=a.store.records()[0];assert.equal(updated.evidence.activity.events.length,0);assert.equal(updated.evidence.feedback.feedback.length,2);assert.deepEqual(updated.evidence.images,{});
  a.source.set(tab,{historyId:second,clearRevision:1,activityRevision:2,activity:{events:[]},feedback:{feedback:[]}});a.persistence.sync();
  assert.equal(a.store.records()[0].evidence.feedback.feedback.length,0);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});


test('independent processes preserve simultaneous session creations and atomic catalog recovery',async()=>{
 const directory=root(),key=crypto.randomBytes(32);try{
  const {spawn}=require('node:child_process'),modulePath=require.resolve('../src/session-store');
  const program=`const {SessionStore}=require(process.argv[1]);const {randomUUID}=require('node:crypto');const store=new SessionStore(process.argv[2],Buffer.from(process.argv[3],'hex'));(async()=>{for(let n=0;n<10;n++){let done=false;for(let retry=0;retry<200;retry++){try{store.create({id:randomUUID(),name:process.argv[4]+'-'+n,created:new Date().toISOString()});done=true;break;}catch(e){if(e.code!=='ELOCKED')throw e;await new Promise(r=>setTimeout(r,5));}}if(!done)throw Error('lock_busy');}})().catch(e=>{console.error(e.message);process.exitCode=1;});`;
  const run=label=>new Promise((resolve,reject)=>{const worker=spawn(process.execPath,['-e',program,modulePath,directory,key.toString('hex'),label],{stdio:['ignore','ignore','pipe']});let errors='';worker.stderr.on('data',s=>errors+=s);worker.on('error',reject);worker.on('exit',code=>code===0?resolve():reject(Error(errors)));});
  await Promise.all([run('Window-A'),run('Window-B')]);
  const store=new SessionStore(directory,key),catalog=store.catalog();assert.equal(catalog.sessions.length,20);assert.equal(new Set(catalog.sessions.map(s=>s.id)).size,20);
  fs.writeFileSync(path.join(directory,'catalog.bin.interrupted.tmp'),'incomplete');assert.equal(store.catalog().sessions.length,20);
  const lock=directory+'.lock';fs.mkdirSync(lock);const old=new Date(Date.now()-40000);fs.utimesSync(lock,old,old);
  store.create({id:crypto.randomUUID(),name:'After crash',created:new Date().toISOString()});assert.equal(store.catalog().sessions.length,21);
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('clearing activity preserves feedback crop; clearing feedback deletes its encrypted image',()=>{
 const directory=root(),key=crypto.randomBytes(32);try{
  const a=fixture(directory,key),session=a.state.create('Area images'),tab={url:'https://example.org'};a.tabs.push(tab);const record=a.state.track(tab);a.state.attach(session,record);
  const historyId=crypto.randomUUID(),note={sequence:1,kind:'area',note:'Area',imageStatus:'captured',image:{mimeType:'image/png',data:'YQ=='}};
  a.source.set(tab,{historyId,activity:{events:[]},feedback:{feedback:[note]}});a.persistence.sync();
  const imageId='feedback:'+historyId+':1';assert.equal(a.persistence.image(record,imageId,1).data,'YQ==');
  a.source.set(tab,{historyId,activityRevision:1,activity:{events:[]},feedback:{feedback:[note]}});a.persistence.sync();assert.equal(a.persistence.image(record,imageId,1).data,'YQ==');
  a.source.set(tab,{historyId,activityRevision:1,feedbackRevision:1,activity:{events:[]},feedback:{feedback:[]}});a.persistence.sync();assert.deepEqual(a.store.records()[0].evidence.images,{});
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
