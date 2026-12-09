const {test}=require('node:test');const assert=require('node:assert/strict');
const {createBrowserEditors}=require('../src/browser-editors');
function fixture(){const a={title:'Initial'},b={title:'Other'},na={label:'Initial'},nb={label:'Other'},group={tabs:[na,nb],activeTab:nb};
 const window={browserTabs:[a,b],activeBrowserTab:b,tabGroups:{all:[group],activeTabGroup:group}},bindings=new Map();
 return {a,b,na,nb,group,window,bindings,editors:createBrowserEditors(window,bindings)};}
test('historical label resolves a continuously registered browser without saving an unverified candidate',()=>{
 const f=fixture();try{f.editors.remember(f.a);f.a.title='Current';f.editors.remember(f.a);assert.equal(f.editors.candidate(f.a),f.na);assert.equal(f.bindings.has(f.a),false);
 }finally{f.editors.dispose();}
});
test('overlapping past labels remain ambiguous and cannot select an unrelated editor',()=>{
 const f=fixture();try{f.editors.remember(f.a);f.b.title='Initial';f.editors.remember(f.b);f.a.title='A';f.b.title='B';f.nb.label='Initial';
  assert.equal(f.editors.candidate(f.a),undefined);assert.equal(f.bindings.size,0);
 }finally{f.editors.dispose();}
});
test('a replaced editor object drops the stale binding and finds the known prior label',()=>{
 const f=fixture();try{f.editors.remember(f.a);f.bindings.set(f.a,f.na);f.a.title='Current';const replacement={label:'Initial'};f.group.tabs=[replacement,f.nb];
  assert.equal(f.editors.candidate(f.a),replacement);assert.equal(f.bindings.has(f.a),false);
 }finally{f.editors.dispose();}
});
test('coalesced events never turn a historical candidate into a verified identity',async()=>{
 const f=fixture();try{f.editors.remember(f.a);f.a.title='Current';f.window.activeBrowserTab=f.a;f.group.activeTab=f.na;f.editors.bindActive();assert.equal(f.bindings.has(f.a),false);
  f.window.activeBrowserTab=f.b;f.group.activeTab=f.nb;await new Promise(r=>setTimeout(r,10));assert.equal(f.bindings.has(f.a),false);
  f.window.activeBrowserTab=f.a;f.group.activeTab=f.na;f.editors.schedule();await new Promise(r=>setTimeout(r,10));assert.equal(f.bindings.has(f.a),false);assert.equal(f.editors.candidate(f.a),f.na);f.editors.confirm(f.a,f.na);assert.equal(f.bindings.get(f.a),f.na);
 }finally{f.editors.dispose();}
});
test('title history is bounded, address-safe, copied and cleared on disposal',()=>{
 const f=fixture();for(let i=0;i<10;i++){f.a.title='Title'+i;f.editors.remember(f.a);}f.a.title='Preview https://example.org/path?secret=hidden';f.editors.remember(f.a);
 const values=f.editors.values(f.a);assert.equal(values.length,5);assert.ok(!JSON.stringify(values).includes('hidden'));assert.ok(!JSON.stringify(values).includes('/path'));
 values.length=0;assert.equal(f.editors.values(f.a).length,5);f.editors.dispose();assert.equal(f.editors.candidate(f.a),undefined);
});
