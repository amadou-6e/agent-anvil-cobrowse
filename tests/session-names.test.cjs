const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {WorkspaceState}=require('../src/workspace-state'),{SessionStore}=require('../src/session-store');
test('session names are unique on creation and rename, ignoring case and surrounding spaces',()=>{
 const state=new WorkspaceState(),a=state.create('Development'),b=state.create('Testing');
 assert.throws(()=>state.create(' development '),/duplicate_session_name/);
 assert.throws(()=>state.rename(b.id,' DEVELOPMENT '),/duplicate_session_name/);
 assert.equal(state.sessions.size,2);assert.equal(b.name,'Testing');
 assert.equal(state.rename(a.id,' DEVELOPMENT ').name,'DEVELOPMENT');
});
test('stale windows cannot create or rename into a name saved by another window',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-names-')),key=crypto.randomBytes(32);
 try{
 const a=new WorkspaceState(new SessionStore(directory,key)),b=new WorkspaceState(new SessionStore(directory,key));
 const first=a.create('Development');assert.throws(()=>b.create(' development '),/duplicate_session_name/);
 const second=b.create('Testing');a.rename(first.id,'Production');
 assert.throws(()=>b.rename(second.id,' production '),/duplicate_session_name/);
 const catalog=b.store.catalog();assert.equal(catalog.sessions.length,2);assert.equal(catalog.sessions.find(s=>s.id===second.id).name,'Testing');
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
