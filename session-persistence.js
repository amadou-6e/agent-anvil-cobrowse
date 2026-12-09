const crypto=require('node:crypto');
/** Coordinate durable owner evidence with window-local live sharing; never recreate grants. */
const {snapshot,archived}=require('./session-evidence');

/** Bind one window to the shared profile catalog and persist only changed allowlisted evidence. */
function createSessionPersistence(state,sharing,notify=()=>{}) {
 let disposed=false,syncing=false,lastError;
 const cache=new Map();
 const report=error=>{const code=['ELOCKED','session_history_full','session_store_corrupt'].includes(error.code||error.message)?error.code||error.message:'session_store_unavailable';if(code!==lastError){lastError=code;notify(code);}};
 function save(record,source=sharing.inspect(record.tab)) {
  if(!state.store||!record.session||record.clearing)return;
  source ||= {historyId:record.historyId||(record.historyId=crypto.randomUUID()),activity:{events:[]},feedback:{feedback:[]}};
  const signature=JSON.stringify({source,title:record.title,visits:record.visits,transfers:record.transfers,parent:record.parent});
  if(signature===record.savedSignature)return;
  const result=snapshot(record,source,record.evidence,sequence=>sharing.retainedCapture(record.tab,sequence));
  const saved={id:record.id,session:record.session,epoch:record.epoch,title:record.title,customTitle:record.customTitle,port:record.port,visits:record.visits.slice(-30),
   parent:record.parent,lineageEvidence:record.lineageEvidence,transfers:(record.transfers||[]).slice(-20),savedAt:new Date().toISOString(),evidence:result.evidence};
  if(state.store.saveRecord(saved,result.images)){record.evidence=result.evidence;record.savedSignature=signature;record.savedAt=saved.savedAt;lastError=undefined;}
 }
 function sync() {
  if(disposed||syncing||!state.store)return;syncing=true;
  try{
   state.syncPolicies();state.syncArchives();
   for(const record of state.tabs.values()){
    const session=state.sessions.get(record.session);if(!session)continue;
    if(record.epoch!==session.epoch){
     if(record.clearing)continue;record.clearing=true;record.evidence=undefined;record.savedSignature=undefined;cache.clear();
     void Promise.resolve(sharing.clearHistory(record.tab)).then(()=>{record.epoch=session.epoch;record.clearing=false;},error=>{record.clearing=false;report(error);});continue;
    }
    save(record);
   }
  }catch(error){report(error);}finally{syncing=false;}
 }
 return {
  sync,
  get error(){return lastError;},
  beforeEnd(tab){if(!state.store)return;const record=state.tabs.get(tab);if(record)try{state.syncPolicies();const session=state.sessions.get(record.session);if(session&&record.epoch===session.epoch)save(record);}catch(error){report(error);}},
  /** Clear the shared durable epoch before allowing any window to publish new history. */
  async clear(session) {
   if(state.store){session.epoch=state.store.clear(session.id);cache.clear();}
   for(const record of state.records(session)){
    record.evidence=undefined;record.savedSignature=undefined;record.transfers=[];
    if(record.live&&record.tab){record.clearing=true;try{await sharing.clearHistory(record.tab);record.epoch=session.epoch;}finally{record.clearing=false;}}
   }
   if(state.store)state.syncArchives();
  },
  /** Read durable data as archival evidence; only the current live grant provides access metadata. */
  data(record,live) {
   const current=live?sharing.inspect(record.tab):undefined;
   if(!state.store||!record.evidence)return current;
   const value=archived(record.evidence);
   if(current){value.mode=current.mode;value.recording=current.recording;value.inheritance=current.inheritance;value.connections=record.evidence.connections;}
   return value;
  },
  image(record,eventId,sequence) {
   const hash=record.evidence?.images?.[eventId];
   if(state.store&&hash){
    const key=record.session+'/'+record.epoch+'/'+record.id+'/'+hash;
    if(state.store.catalog().sessions.find(session=>session.id===record.session)?.epoch!==record.epoch)return undefined;
    if(cache.has(key))return cache.get(key);
    try{const image=state.store.image(record,hash);if(image){cache.set(key,image);let size=[...cache.values()].reduce((n,v)=>n+v.data.length,0);while(cache.size>20||size>24*1024*1024){const oldest=cache.keys().next().value;size-=cache.get(oldest).data.length;cache.delete(oldest);}return image;}}catch(error){report(error);}return undefined;
   }
   if(!record.live)return undefined;
   const source=sharing.inspect(record.tab);
   if(eventId?.startsWith('feedback:'))return source?.feedback?.feedback.find(note=>eventId==='feedback:'+(note.id||(source.historyId?source.historyId+':':'')+note.sequence))?.image;
   if(eventId&&source?.historyId&&!eventId.startsWith(source.historyId+':'))return undefined;
   return sharing.retainedCapture(record.tab,sequence);
  },
  dispose(){for(const record of state.tabs.values())if(record.live)this.beforeEnd(record.tab);disposed=true;cache.clear();},
 };
}
module.exports={createSessionPersistence};
