/** Serialize owned openings and settle native duplicates outside creation callbacks. */
function createNativeOpenings({listed, eligible, duplicate, bound, close, reveal, warn,
  now=Date.now, setTimer=setTimeout, clearTimer=clearTimeout}={}) {
  const pending=new Map(), removals=new Map(), closing=new Set();
  let owned=new WeakSet(), failed=new WeakSet(), tail=Promise.resolve(), queued=0, active=0, disposed=false;
  const cancel=tab=>{const item=pending.get(tab);if(item){clearTimer(item.timer);pending.delete(tab);}};
  const waitRemoved=tab=>new Promise(resolve=>{
    if(!listed(tab)){resolve(true);return;}
    const item={resolve};item.timer=setTimer(()=>{removals.delete(tab);resolve(!listed(tab));},2000);
    item.timer?.unref?.();removals.set(tab,item);
  });
  async function settle(tab,item) {
    if(disposed||pending.get(tab)!==item)return;
    if(!listed(tab)||owned.has(tab)||!eligible(tab)){cancel(tab);return;}
    const candidate=duplicate(tab);
    if(!candidate){cancel(tab);return;}
    // A timeout never authorizes closing an unready editor or an uncertain match.
    if(now()-item.started>=10000){cancel(tab);return;}
    if(active||now()-item.changed<500||!bound(tab)||!bound(candidate)||failed.has(candidate)){
      item.timer=setTimer(()=>void settle(tab,item),Math.min(500,10000-(now()-item.started)));item.timer?.unref?.();return;
    }
    if(closing.size>=50){cancel(tab);return;}
    closing.add(tab);cancel(tab);
    try {
      // Recheck after yielding; no close call is made by an event listener.
      if(disposed||!listed(tab)||owned.has(tab)||!eligible(tab)||duplicate(tab)!==candidate||!bound(tab)||!bound(candidate))return;
      await close(tab);
      if(disposed)return;
      if(await waitRemoved(tab)){if(!disposed&&listed(candidate))await reveal(candidate);}
      else if(!disposed){failed.add(tab);warn();}
    }catch(_){if(!disposed){failed.add(tab);warn();}}
    finally{closing.delete(tab);}
  }
  const schedule=(tab,change=false)=>{
    if(disposed||owned.has(tab)||failed.has(tab))return;
    if(active){owned.add(tab);cancel(tab);return;}
    let item=pending.get(tab);
    if(!item){if(pending.size>=50)return;item={started:now(),changed:now()};pending.set(tab,item);}
    else if(change)item.changed=now();
    clearTimer(item.timer);item.timer=setTimer(()=>void settle(tab,item),Math.max(0,Math.min(500,10000-(now()-item.started))));item.timer?.unref?.();
  };
  return {
    /** UI approval must happen before entering this queue; policy is checked inside it. */
    run(operation){
      if(disposed)return Promise.reject(Error('window_unavailable'));
      if(queued>=20)return Promise.reject(Error('window_open_pending'));
      queued++;
      const result=tail.then(async()=>{if(disposed)throw Error('window_unavailable');active++;try{return await operation();}finally{active--;}});
      tail=result.catch(()=>{}).finally(()=>{queued--;});return result;
    },
    opened(tab){schedule(tab);},
    changed(tab){if(pending.has(tab))schedule(tab,true);},
    closed(tab){cancel(tab);const item=removals.get(tab);if(item){clearTimer(item.timer);removals.delete(tab);item.resolve(true);}},
    dispose(){disposed=true;for(const tab of pending.keys())cancel(tab);for(const item of removals.values()){clearTimer(item.timer);item.resolve(false);}removals.clear();closing.clear();owned=new WeakSet();failed=new WeakSet();},
  };
}
module.exports={createNativeOpenings};
