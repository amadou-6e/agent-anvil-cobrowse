/** Restore membership by retained native page identity, never by URL or a saved grant. */
const {protocol}=require('./cdp');

/** Probe only metadata, cap concurrency and close every temporary debugging connection. */
function createBrowserMembership(state,listed,changed=()=>{},warn=()=>{}) {
 let disposed=false,running=0,reported=false;
 const report=()=>{if(!reported){reported=true;warn();}};
 const entries=new Map(),started=Date.now();
 const store=state.store;
 const live=tab=>!disposed&&listed(tab)&&state.tabs.get(tab)?.live;
 async function identify(tab,entry) {
  running++;entry.attempts=(entry.attempts||0)+1;
  let session,connection,timer,active=true;
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('identity_timeout')),2000);});
  try{
   const operation=(async()=>{
    const opened=await tab.startCDPSession();
    if(!active||entry.cancelled){await opened.close();return;}
    session=opened;connection=protocol(session);
    const {targetInfos}=await connection.send('Target.getTargets');
    const pages=targetInfos?.filter(target=>target.type==='page');
    if(pages?.length!==1||typeof pages[0].targetId!=='string'||!/^[a-zA-Z0-9-]{1,128}$/.test(pages[0].targetId))throw Error('identity_unavailable');
    return pages[0].targetId;
   })();
   const target=await Promise.race([operation,timeout]);
   if(!target||!live(tab)||entry.cancelled)return;
   const record=state.tabs.get(tab);
   const saved=store.memberships().find(item=>item.target===target);entry.saved=!!saved;
   // Current owner actions win over a probe started earlier.
   if(!record.session&&record===entry.record&&!entry.decided&&saved){
    const session=state.sessions.get(saved.session);
    if(session){state.attach(session,record);if(saved.name)state.renameBrowser(record.id,saved.name);}
   }
   entry.target=target;persist(tab,entry);reported=false;changed();
  }catch(_){entry.retry=Date.now()+30000;if(live(tab))report();}
  finally{active=false;entry.cancelled=true;clearTimeout(timer);connection?.dispose();if(session)void session.close().catch(()=>{});entry.pending=false;running--;}
 }
 function persist(tab,entry){
  if(!entry.target||!live(tab)||entry.detaching)return;
  const record=state.tabs.get(tab),value=record.session?{session:record.session,...(record.customTitle?{name:record.customTitle}:{})}:undefined;
  const signature=JSON.stringify(value);
  if(entry.signature===signature&&Date.now()-(entry.savedAt||0)<12*60*60*1000)return;
  if(value||entry.saved)store.setMembership(entry.target,value);
  entry.saved=!!value;entry.signature=signature;entry.savedAt=Date.now();
 }
 return {
  sync(){
   if(disposed||!store?.memberships)return;
   for(const [tab,entry]of entries)if(!listed(tab)){this.forget(tab);}
   for(const [tab,record]of state.tabs){
    if(!live(tab))continue;
    let entry=entries.get(tab);
    if(!entry){if(!record.session&&Date.now()-started>15000)continue;entry={record,pending:false,signature:null,lastSession:record.session};entries.set(tab,entry);}
    if(record!==entry.record)entry.detaching=false;
    if(entry.lastSession!==record.session){entry.attempts=0;entry.retry=0;entry.lastSession=record.session;}
    if(record!==entry.record||record.session)entry.decided=true;
    if(entry.target){try{persist(tab,entry);}catch(_){report();}continue;}
    if(!entry.pending&&(entry.attempts||0)<2&&running<4&&(!entry.retry||entry.retry<Date.now())){entry.pending=true;entry.cancelled=false;entry.operation=identify(tab,entry);}
   }
  },
  /** Do not report a membership detach until its durable mapping is gone. Access is revoked first. */
  async beforeDetach(tab){
   if(!store?.memberships)return;
   let entry=entries.get(tab);
   try{
    if(!live(tab))throw Error('session_membership_unavailable');
    if(!entry){entry={record:state.tabs.get(tab),pending:false,signature:null,lastSession:state.tabs.get(tab).session};entries.set(tab,entry);}
    entry.decided=true;entry.detaching=true;
    await entry.operation;
    // An explicit owner retry is a new bounded decision, not an exhausted startup retry.
    if(!entry.target&&running<4){entry.attempts=0;entry.retry=0;entry.pending=true;entry.cancelled=false;entry.operation=identify(tab,entry);await entry.operation;}
    if(!live(tab)||!entry.target)throw Error('session_membership_unavailable');
    for(let attempt=0;;attempt++){
     try{store.setMembership(entry.target,undefined);break;}
     catch(error){if(error.code!=='ELOCKED'||attempt>=9)throw error;await new Promise(resolve=>setTimeout(resolve,100));if(!live(tab))throw Error('session_membership_unavailable');}
    }
    entry.saved=false;entry.signature=undefined;entry.savedAt=Date.now();
   }catch(_){if(entry)entry.detaching=false;throw Error(entry?.target?'Access ended, but the saved session membership could not be removed. Retry End access before reloading.':'Access ended, but browser identity is unavailable. Wait for the page to recover and retry End access, or close the tab. Session membership has not changed.');}
  },
  afterDetach(tab){const entry=entries.get(tab);if(entry)entry.detaching=false;},
  forget(tab){const entry=entries.get(tab);if(!entry)return;entry.cancelled=true;entries.delete(tab);if(entry.target)try{store.setMembership(entry.target,undefined);}catch(_){report();}},
  dispose(){disposed=true;for(const entry of entries.values())entry.cancelled=true;entries.clear();},
 };
}
module.exports={createBrowserMembership};
