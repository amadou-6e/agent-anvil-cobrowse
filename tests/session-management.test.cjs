/** Session identity, exact live addresses, and profile-wide reservation regressions. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {WorkspaceState}=require('../src/workspace-state'),{SessionStore}=require('../src/session-store');

test('same-port reuse prefers an existing exact address before a different page on the server',()=>{
 const state=new WorkspaceState();try{
  const first=state.track({url:'http://127.0.0.1:17884/flows'}),second=state.track({url:'http://127.0.0.1:17884/flow/second'});
  assert.equal(state.existing(second.tab.url),second);
  assert.equal(state.existing('http://127.0.0.1:17884/flow/new'),first);
  assert.equal(state.existing(second.tab.url,tab=>tab!==second.tab),first);
  state.sessionDefaults.allowDuplicates=true;assert.equal(state.existing(second.tab.url),undefined);
  assert.equal(state.tabs.size,2);assert.equal(first.session,undefined);assert.equal(second.session,undefined);
 }finally{state.dispose();}
});
test('closed unassigned tabs stay removed while participating history remains',()=>{
 const state=new WorkspaceState(),tab={url:'https://example.com'},old=state.track(tab);state.close(tab);assert.equal(state.find(old.id),undefined);assert.equal(state.track(tab),undefined);
 const joined={url:'https://example.com'},record=state.track(joined),session=state.create('Session');state.attach(session,record);state.close(joined);assert.equal(state.records(session)[0],record);assert.equal(record.live,false);
});
test('one normalized full address per session, with release after close and independent paths/sessions',()=>{
 const state=new WorkspaceState(),session=state.create('A'),other=state.create('B');const tab={url:'https://EXAMPLE.com:443/path?q=1#x'};state.attach(session,state.track(tab));
 assert.throws(()=>state.reserve(session,'https://example.com/path?q=1#x'),/duplicate_session_address/);
 for(const url of ['https://example.com/path?q=2#x','https://example.com/other'])state.attach(session,state.track({url}));
 state.attach(other,state.track({url:tab.url}));state.close(tab);state.attach(session,state.track({url:tab.url}));
 const pending=state.reserve(session,'https://example.com/pending');assert.throws(()=>state.reserve(session,'https://example.com/pending'),/duplicate_session_address/);pending.release();state.reserve(session,'https://example.com/pending').release();state.dispose();
});
test('profile windows serialize address claims and rename without replacing concurrent settings',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-management-')),key=crypto.randomBytes(32);
 try{const a=new WorkspaceState(new SessionStore(directory,key)),session=a.create('Original'),b=new WorkspaceState(new SessionStore(directory,key)),id=session.id;
 const reservation=a.reserve(session,'https://example.com/private?token=do-not-persist');
 assert.throws(()=>b.reserve(b.sessions.get(id),'https://example.com/private?token=do-not-persist'),/duplicate_session_address/);
 b.store.saveSettings(id,{allowOpening:true,mode:'interact'},true);a.rename(id,'Renamed');b.syncPolicies();assert.equal(b.sessions.get(id).name,'Renamed');assert.equal(b.sessions.get(id).settings.mode,'interact');assert.equal(b.defaultSession,id);
 assert.ok(!JSON.stringify(a.store.catalog()).includes('do-not-persist'));reservation.release();b.reserve(b.sessions.get(id),'https://example.com/private?token=do-not-persist').release();
 for(const name of ['',' ', 'x'.repeat(81)])assert.throws(()=>a.rename(id,name),/invalid_session_name/);assert.equal(a.sessions.get(id).name,'Renamed');a.dispose();b.dispose();
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('navigation updates claims and disconnects a collision while preserving the prior record',()=>{
 const state=new WorkspaceState(),session=state.create('A'),tab={url:'https://example.com/a'},record=state.track(tab);state.attach(session,record);
 tab.url='https://example.com/b';state.track(tab);state.reserve(session,'https://example.com/a').release();
 const other={url:'https://example.com/c'};state.attach(session,state.track(other));const old=record.id;let stopped;state.onAddressConflict=t=>stopped=t;
 tab.url=other.url;state.track(tab);assert.equal(record.session,undefined);assert.equal(stopped,tab);assert.equal(state.find(old).live,false);assert.equal(state.records(session).filter(r=>r.live).length,1);state.dispose();
});

test('pre-boot claims cannot block a new browser after restart even if the PID was reused',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-reboot-')),key=crypto.randomBytes(32);try{
 const state=new WorkspaceState(new SessionStore(directory,key)),session=state.create('Reboot');state.reserve(session,'https://example.com');
 state.store.update(c=>{c.browserClaims[0].created=1;});const other=new WorkspaceState(new SessionStore(directory,key));other.reserve(other.sessions.get(session.id),'https://example.com').release();state.dispose();other.dispose();
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('independent window processes cannot claim the same session address concurrently and dead owners recover',async()=>{
 const {spawn}=require('node:child_process'),directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-claim-race-')),key=crypto.randomBytes(32);
 try{const store=new SessionStore(directory,key),state=new WorkspaceState(store),session=state.create('Concurrent'),hash=crypto.createHash('sha256').update('https://example.com/').digest('hex');
 const program=`const {SessionStore}=require(process.argv[1]),{randomUUID}=require('node:crypto');const store=new SessionStore(process.argv[2],Buffer.from(process.argv[3],'hex'));(async()=>{for(let n=0;n<100;n++){try{store.claimBrowser(process.argv[4],process.argv[5],randomUUID(),randomUUID());console.log('claimed');await new Promise(r=>setTimeout(r,700));return;}catch(e){if(e.message==='duplicate_session_address'){console.log('duplicate');return;}if(e.code!=='ELOCKED')throw e;await new Promise(r=>setTimeout(r,10));}}throw Error('lock_busy');})().catch(e=>{console.error(e.message);process.exitCode=1;});`;
 const run=()=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['-e',program,require.resolve('../src/session-store'),directory,key.toString('hex'),session.id,hash]);let out='',err='';child.stdout.on('data',s=>out+=s);child.stderr.on('data',s=>err+=s);child.on('error',reject);child.on('exit',code=>code===0?resolve(out.trim()):reject(Error(err)));});
 assert.deepEqual((await Promise.all([run(),run()])).sort(),['claimed','duplicate']);state.reserve(session,'https://example.com/').release();state.dispose();
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('localhost opening reuse matches port across standard aliases and paths but not unrelated servers',()=>{
 const state=new WorkspaceState(),tab={url:'http://127.0.0.1:17867/settings/github'},record=state.track(tab);
 assert.equal(state.existing('http://localhost:17867/different?x=1'),record);assert.equal(state.existing('http://[::1]:17867'),record);
 for(const url of ['http://localhost:17868/','https://localhost:17867/','http://example.com:17867/','http://app.localhost:17867/'])assert.equal(state.existing(url),undefined);
 state.close(tab);assert.equal(state.existing('http://localhost:17867/'),undefined);
});

test('browser rename survives native title changes and session moves without altering navigation',()=>{
 const state=new WorkspaceState(),session=state.create('A'),tab={url:'http://localhost:1234/path',title:'Native title'},record=state.track(tab);
 state.attach(session,record);state.renameBrowser(record.id,'My app');tab.title='Changed by website';state.track(tab);
 assert.equal(record.title,'My app');assert.equal(tab.title,'Changed by website');assert.equal(tab.url,'http://localhost:1234/path');
 const fresh=state.detach(record);assert.equal(fresh.title,'My app');assert.equal(fresh.customTitle,'My app');
 for(const name of ['', ' ', 'x'.repeat(81)])assert.throws(()=>state.renameBrowser(fresh.id,name),/invalid_browser_name/);
 state.close(tab);assert.throws(()=>state.renameBrowser(fresh.id,'Closed'),/session_unavailable/);
});

test('duplicate browser policy persists per session while defaults affect only new sessions',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-duplicate-policy-')),key=crypto.randomBytes(32);
 try{const state=new WorkspaceState(new SessionStore(directory,key)),original=state.create('Original');
 state.store.saveDefaults({allowOpening:true,mode:'disabled',allowDuplicates:true});state.syncPolicies();const next=state.create('New');
 assert.equal(original.settings.allowDuplicates,undefined);assert.equal(next.settings.allowDuplicates,true);
 const url='http://localhost:8765',one=state.track({url}),two=state.track({url});state.attach(next,one);state.attach(next,two);
 assert.equal(state.records(next).length,2);assert.equal(state.existing(url,()=>true,next),undefined);
 const restored=new WorkspaceState(new SessionStore(directory,key));assert.equal(restored.sessions.get(next.id).settings.allowDuplicates,true);
 state.store.saveSettings(next.id,{allowOpening:true,mode:'disabled'},false);state.syncPolicies();
 assert.throws(()=>state.reserve(next,url),/duplicate_session_address/);assert.equal(state.records(next).filter(r=>r.live).length,2);
 state.dispose();restored.dispose();
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
