/** Consent and verified-opener regression checks without website account data. */
const test=require('node:test');const assert=require('node:assert/strict');
const {createTabInheritance}=require('../src/tab-inheritance');
test('owner lineage notification follows successful verified-opener inheritance only',async()=>{
 const parent={url:'https://parent.test'},child={url:'https://child.test'},grants=new Map([[parent,{mode:'read_only'}]]),seen=[];
 const policy=createTabInheritance({browserTabs:[parent,child]},tab=>grants.get(tab),async(tab)=>{grants.set(tab,{mode:'read_only'});},async tab=>tab===parent?{targetId:'p'}:{targetId:'c',openerId:'p'},(...args)=>seen.push(args));
 await policy.opened(child);assert.equal(seen.length,0);policy.toggle(parent);await policy.opened(child);
 assert.equal(seen.length,1);assert.equal(seen[0][0],child);assert.equal(seen[0][1],parent);assert.equal(seen[0][2],'Browser opener verified');policy.dispose();
});
function fixture(){
 const parent={url:'https://source.test'},child={url:'https://child.test'},other={url:'https://other.test'};
 const window={browserTabs:[parent,child,other]};const grants=new Map([[parent,{mode:'session_data'}]]);const calls=[];
 const info=new Map([[parent,{targetId:'parent'}],[child,{targetId:'child',openerId:'parent'}],[other,{targetId:'other'}]]);
 const policy=createTabInheritance(window,tab=>grants.get(tab),async(tab,mode,origin,authorized)=>{if(authorized()){calls.push({tab,mode,origin});grants.set(tab,{mode});}},async tab=>info.get(tab));
 return{parent,child,other,window,grants,calls,info,policy};
}
test('default off; only verified child of opted-in live grant inherits capability',async()=>{
 const f=fixture();await f.policy.opened(f.child);assert.equal(f.calls.length,0);
 f.policy.toggle(f.parent);await f.policy.opened(f.other);assert.equal(f.calls.length,0);
 await f.policy.opened(f.child);assert.equal(f.calls.length,1);assert.equal(f.calls[0].mode,'session_data');
 assert.equal(f.policy.enabled(f.child),false);assert.equal(f.grants.get(f.child).recording,undefined);
 f.policy.forget(f.parent);assert.equal(f.grants.get(f.child).mode,'session_data');
});
test('explicit extension opens use captured source identity; replacement and End invalidate it',async()=>{
 const f=fixture();f.policy.toggle(f.parent);const token=f.policy.capture(f.parent);
 f.grants.set(f.parent,{mode:'read_only'});await f.policy.inherit(f.child,token);assert.equal(f.calls.length,0);
 const next=f.policy.capture(f.parent);f.policy.forget(f.parent);await f.policy.inherit(f.child,next);assert.equal(f.calls.length,0);
});
test('unknown opener, blank page, URL credentials and closed child grant nothing',async()=>{
 const f=fixture();f.policy.toggle(f.parent);f.info.get(f.child).openerId='unrelated';await f.policy.opened(f.child);
 const token=f.policy.capture(f.parent);f.child.url='about:blank';await f.policy.inherit(f.child,token);
 f.child.url='https://user:pass@child.test';await f.policy.inherit(f.child,token);
 f.child.url='https://child.test';f.window.browserTabs.splice(1,1);await f.policy.inherit(f.child,token);assert.equal(f.calls.length,0);
});
test('revocation during target lookup cannot resurrect a source grant',async()=>{
 const f=fixture();let release;
 const policy=createTabInheritance(f.window,tab=>f.grants.get(tab),async()=>assert.fail('grant after revocation'),tab=>tab===f.child?new Promise(resolve=>{release=()=>resolve(f.info.get(tab));}):Promise.resolve(f.info.get(tab)));
 policy.toggle(f.parent);const attempt=policy.opened(f.child);policy.forget(f.parent);release();await attempt;
});
test('late navigation can resolve a genuine child; parallel events attach once',async()=>{
 const f=fixture();f.policy.toggle(f.parent);f.child.url='about:blank';await f.policy.opened(f.child);assert.equal(f.calls.length,0);
 f.child.url='https://child.test';await Promise.all([f.policy.opened(f.child),f.policy.opened(f.child)]);assert.equal(f.calls.length,1);
});


test('enabling inheritance later cannot retroactively share an existing candidate',async()=>{
 const f=fixture();await f.policy.opened(f.child);f.policy.toggle(f.parent);f.policy.changed(f.child);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(f.calls.length,0);
});
test('ending a candidate while opener lookup is pending prevents a late grant',async()=>{
 const f=fixture();let release;
 const policy=createTabInheritance(f.window,tab=>f.grants.get(tab),async()=>assert.fail('ended child must stay private'),tab=>tab===f.child?new Promise(resolve=>{release=()=>resolve(f.info.get(tab));}):Promise.resolve(f.info.get(tab)));
 policy.toggle(f.parent);const attempt=policy.opened(f.child);policy.forget(f.child);release();await attempt;
});


test('extension cancellation eligibility is checked before and during attachment',async()=>{
 const f=fixture();f.policy.toggle(f.parent);const token=f.policy.capture(f.parent);
 await f.policy.inherit(f.child,token,()=>false);assert.equal(f.calls.length,0);
 let allowed=true,finish,guard;
 const policy=createTabInheritance(f.window,tab=>f.grants.get(tab),async(tab,mode,origin,valid)=>{guard=valid;await new Promise(resolve=>{finish=resolve;});assert.equal(valid(),false);});
 policy.toggle(f.parent);const pending=policy.inherit(f.child,policy.capture(f.parent),()=>allowed);
 allowed=false;assert.equal(guard(),false);finish();await pending;
});
test('loaded unrelated pages are not repeatedly inspected after missing opener',async()=>{
 const f=fixture();let reads=0;
 const policy=createTabInheritance(f.window,tab=>f.grants.get(tab),async()=>assert.fail('unrelated grant'),async()=>{reads++;return {targetId:'other'};});
 policy.toggle(f.parent);await policy.opened(f.other);policy.changed(f.other);policy.changed(f.other);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,1);
});

test('duplicate restored source tabs use exact active identity and reject inactive ambiguity',()=>{
 const {selectInheritanceSource}=require('../src/tab-inheritance');const first={},second={},other={};
 assert.equal(selectInheritanceSource([first,second],second),second);
 assert.equal(selectInheritanceSource([first,second],other),undefined);
 assert.equal(selectInheritanceSource([first],other),first);
 assert.equal(selectInheritanceSource([],other),undefined);
});


test('a state change during stale target lookup retries after the pending lookup settles', async () => {
 const f=fixture();let release,reads=0;
 const policy=createTabInheritance(f.window,tab=>f.grants.get(tab),async(tab,mode,_origin,authorized)=>{if(authorized())f.grants.set(tab,{mode});},async tab=>{
  if(tab===f.child&&reads++===0)return new Promise((_resolve,reject)=>{release=()=>reject(new Error('selected_page_ambiguous'));});
  return f.info.get(tab);
 });
 policy.toggle(f.parent);
 const pending=policy.opened(f.child);policy.changed(f.child);release();await pending;
 for(let i=0;i<20&&!f.grants.get(f.child);i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.grants.get(f.child)?.mode,'session_data');assert.equal(reads,2);policy.dispose();
});
