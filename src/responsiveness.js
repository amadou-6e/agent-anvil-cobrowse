/** Runtime-only timing counters: no page data, identifiers, URLs or stored history. */
const {performance,monitorEventLoopDelay}=require('node:perf_hooks');
function createResponsiveness() {
  const delay=monitorEventLoopDelay({resolution:20});delay.enable();
  const counters={},slow=[],started=performance.now();let disposed=false;
  return {
    now:()=>performance.now(),
    record(operation,ms,succeeded){
      if(disposed||!['refresh','persistence','open'].includes(operation))return;
      const old=counters[operation]||{count:0,max_ms:0};
      counters[operation]={count:old.count+1,last_ms:Math.round(ms*10)/10,max_ms:Math.max(old.max_ms,Math.round(ms*10)/10),...(typeof succeeded==='boolean'?{last_succeeded:succeeded}:{})};
      if(ms>=100){slow.push({operation,ms:Math.round(ms),at_ms:Math.round(performance.now()-started)});if(slow.length>16)slow.shift();}
    },
    snapshot(){return {uptime_ms:Math.round(performance.now()-started),operations:structuredClone(counters),event_loop:{max_ms:Math.round(delay.max/1e6),p99_ms:Math.round(delay.percentile(99)/1e6)},slow_operations:slow.map(item=>({...item}))};},
    dispose(){disposed=true;delay.disable();},
  };
}
module.exports={createResponsiveness};
