/** Creation callbacks, confirmed removal, bounded cleanup and cross-entry-point ordering. */
const {test}=require('node:test');const assert=require('node:assert/strict');
const {createNativeOpenings}=require('../src/native-openings');
function fixture(){
 let time=0,next=0;const timers=new Map(),first={},tabs=[first],bound=new Set([first]),protectedTabs=new Set(),closes=[],reveals=[],warnings=[];
 const coordinator=createNativeOpenings({listed:tab=>tabs.includes(tab),eligible:tab=>!protectedTabs.has(tab),
  duplicate:tab=>tabs.find(other=>other!==tab&&bound.has(other)),bound:tab=>bound.has(tab),
  close:async tab=>{closes.push(tab);},reveal:async tab=>reveals.push(tab),warn:()=>warnings.push('failed'),
  now:()=>time,setTimer:(fn,ms)=>{timers.set(++next,{fn,at:time+ms});return next;},clearTimer:id=>timers.delete(id)});
 const add=()=>{const tab={};tabs.push(tab);coordinator.opened(tab);return tab;};
 const remove=tab=>{tabs.splice(tabs.indexOf(tab),1);coordinator.closed(tab);};
 const advance=async ms=>{time+=ms;for(let i=0;i<30;i++){const due=[...timers].filter(([,t])=>t.at<=time);if(!due.length)break;for(const [id,t]of due){timers.delete(id);t.fn();}await new Promise(r=>setImmediate(r));}};
 return {coordinator,tabs,first,bound,protectedTabs,closes,reveals,warnings,timers,add,remove,advance};
}
test('native creation is never closed synchronously; binding and quiet time are required and reveal waits for removal',async()=>{
 const f=fixture();try{const tab=f.add();assert.equal(f.closes.length,0);
  await f.advance(500);assert.equal(f.closes.length,0);f.bound.add(tab);f.coordinator.changed(tab);
  await f.advance(499);assert.equal(f.closes.length,0);await f.advance(1);assert.deepEqual(f.closes,[tab]);assert.deepEqual(f.reveals,[]);
  f.remove(tab);await new Promise(r=>setImmediate(r));assert.deepEqual(f.reveals,[f.first]);assert.equal(f.warnings.length,0);
 }finally{f.coordinator.dispose();assert.equal(f.timers.size,0);}
});
test('close acknowledgment without removal is warned once, never retried, and does not reveal another tab',async()=>{
 const f=fixture();try{const tab=f.add();f.bound.add(tab);await f.advance(500);await f.advance(2000);
  assert.deepEqual(f.closes,[tab]);assert.equal(f.warnings.length,1);assert.equal(f.reveals.length,0);assert.ok(f.tabs.includes(tab));
  f.coordinator.changed(tab);await f.advance(10000);assert.equal(f.closes.length,1);assert.equal(f.warnings.length,1);
 }finally{f.coordinator.dispose();}
});
test('unknown candidate bindings, protected tabs, readiness deadline and disposal all preserve the browser',async()=>{
 const f=fixture();try{f.bound.delete(f.first);const tab=f.add();f.bound.add(tab);await f.advance(10000);assert.equal(f.closes.length,0);
  f.bound.add(f.first);const protectedTab=f.add();f.bound.add(protectedTab);f.protectedTabs.add(protectedTab);await f.advance(500);assert.equal(f.closes.length,0);
  const pending=f.add();f.bound.add(pending);f.coordinator.dispose();await f.advance(10000);assert.equal(f.closes.length,0);assert.equal(f.timers.size,0);
 }finally{f.coordinator.dispose();}
});
test('continuous native state changes cannot extend the ten-second readiness deadline',async()=>{
 const f=fixture();try{const tab=f.add();for(let i=0;i<20;i++){f.coordinator.changed(tab);await f.advance(500);}assert.equal(f.closes.length,0);assert.equal(f.timers.size,0);
 }finally{f.coordinator.dispose();}
});
test('owned operations serialize across callers and their creations are exempt from native cleanup',async()=>{
 const f=fixture();let release;const order=[];try{
  const a=f.coordinator.run(async()=>{order.push('first');await new Promise(r=>release=r);const tab=f.add();f.bound.add(tab);return tab;});
  const b=f.coordinator.run(async()=>{order.push('second');return f.tabs.length;});
  await new Promise(r=>setImmediate(r));assert.deepEqual(order,['first']);release();const tab=await a;assert.equal(await b,2);
  await f.advance(10000);assert.equal(f.closes.length,0);assert.ok(f.tabs.includes(tab));
  await assert.rejects(f.coordinator.run(async()=>{throw Error('native-failure');}),/native-failure/);
  assert.equal(await f.coordinator.run(async()=>7),7);
 }finally{f.coordinator.dispose();}
});
test('pending work is bounded and disposal rejects queued operations without dispatch',async()=>{
 const f=fixture();let release;try{
  for(let i=0;i<1000;i++)f.add();assert.equal(f.timers.size,50);
  const active=f.coordinator.run(()=>new Promise(r=>release=r));await new Promise(r=>setImmediate(r));
  const waiting=Array.from({length:19},()=>f.coordinator.run(()=>{throw Error('must-not-dispatch');}));
  await assert.rejects(f.coordinator.run(()=>{}),/window_open_pending/);
  f.coordinator.dispose();release();await active;for(const p of waiting)await assert.rejects(p,/window_unavailable/);
  assert.equal(f.timers.size,0);
 }finally{f.coordinator.dispose();}
});
