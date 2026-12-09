const test=require('node:test'),assert=require('node:assert/strict');
const {createWebviewUpdates}=require('../src/webview-updates');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('readiness replays the latest snapshot; false/rejected posts retry without changing the model',async()=>{
 const sent=[];let outcome=false;
 const delivery=createWebviewUpdates(message=>{sent.push(message);if(outcome==='reject')throw Error('unavailable');return Promise.resolve(outcome);});
 delivery.offer('old','old');delivery.offer('latest','latest');await settle();assert.deepEqual(sent,[]);
 delivery.ready();await settle();assert.deepEqual(sent,['latest']);
 outcome='reject';delivery.offer('latest','latest');await settle();assert.equal(sent.length,2);
 outcome=true;delivery.offer('latest','latest');await settle();assert.equal(sent.length,3);
 delivery.offer('latest','latest');await settle();assert.equal(sent.length,3);
 delivery.ready();await settle();assert.equal(sent.length,4);delivery.dispose();
});
test('slow posts coalesce to the newest state and disposal prevents late delivery',async()=>{
 const sent=[];let finish;
 const delivery=createWebviewUpdates(message=>{sent.push(message);return new Promise(r=>finish=r);});
 delivery.ready();delivery.offer('first','first');await settle();
 delivery.offer('middle','middle');delivery.offer('last','last');assert.deepEqual(sent,['first']);
 finish(true);await settle();assert.deepEqual(sent,['first','last']);
 delivery.offer('disposed','disposed');delivery.dispose();finish(true);await settle();assert.deepEqual(sent,['first','last']);
});
test('a new ready notification during a pending send cannot be satisfied by its old receipt',async()=>{
 const sent=[];let finish;
 const delivery=createWebviewUpdates(message=>{sent.push(message);return new Promise(r=>finish=r);});
 delivery.offer('current','current');delivery.ready();await settle();delivery.ready();finish(true);await settle();
 assert.deepEqual(sent,['current','current']);delivery.dispose();finish(true);await settle();
});
test('a never-resolving post cannot block newer snapshots indefinitely',async()=>{
 const sent=[];let first=true;
 const delivery=createWebviewUpdates(message=>{sent.push(message);if(first){first=false;return new Promise(()=>{});}return Promise.resolve(true);},{timeoutMs:20});
 delivery.offer({body:'first'},'first');delivery.ready();await settle();delivery.offer({body:'newest'},'newest');
 await new Promise(r=>setTimeout(r,40));
 assert.equal(sent.length,2);assert.equal(sent[1].body,'newest');assert.ok(sent[1].revision>sent[0].revision);delivery.dispose();
});
