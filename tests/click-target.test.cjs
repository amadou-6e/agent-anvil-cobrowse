/** Verify trusted target matching without granting or reading application state. */
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {actionTarget,finishClick}=require('../src/page');
function fixture(guardInput=true){
 const listeners=new Map();let timeout;
 const element={isConnected:true,disabled:false,readOnly:false,getClientRects:()=>[{}],closest:()=>null,scrollIntoView(){},getBoundingClientRect:()=>({x:10,y:20,width:100,height:60}),contains:node=>node?.parent===element};
 const scope={location:{origin:'https://example.org'},document:{getElementById:()=>null,elementFromPoint:()=>element},innerWidth:800,innerHeight:600,__cobrowse_references__:new Map([['ref',element]]),setTimeout(fn){timeout=fn;return 1;},clearTimeout(){},addEventListener(kind,fn){listeners.set(kind,fn);},removeEventListener(kind){listeners.delete(kind);}};
 const run=helper=>vm.runInNewContext('('+helper.toString()+')("https://example.org","ref","click",'+guardInput+')',scope);
 run(actionTarget);
 const event=(target=element,extra={})=>{const e={target,type:'pointerdown',isTrusted:true,button:0,clientX:60,clientY:50,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...extra};listeners.get(e.type)?.(e);return e;};
 return {run,event,element,listeners,expire:()=>timeout()};
}
test('a moving referenced target cannot silently activate a different control at the dispatched point',()=>{
 const f=fixture(),wrong=f.event({});assert.equal(wrong.prevented,true);assert.equal(wrong.stopped,true);
 for(const type of ['mousedown','pointerup','mouseup','click']) {
  const release=f.event(f.element,{type});assert.equal(release.prevented,true);assert.equal(release.stopped,true);
 }
 assert.equal(f.run(finishClick).state,'mismatch_blocked');assert.equal(f.listeners.size,0);
});
test('matching descendants verify delivery; unrelated owner input and untrusted events are not intercepted',()=>{
 const f=fixture();assert.equal(f.event({}, {clientX:200}).prevented,undefined);assert.equal(f.event({}, {isTrusted:false}).prevented,undefined);
 assert.equal(f.event({parent:f.element}).prevented,undefined);assert.equal(f.run(finishClick).state,'matched');assert.equal(f.listeners.size,0);
});
test('missing delivery and guard expiry are explicit, and cleanup removes all capture handlers',()=>{
 const f=fixture();assert.equal(f.run(finishClick).state,'not_observed');const g=fixture();g.expire();assert.equal(g.listeners.size,0);assert.equal(g.run(finishClick).state,'unavailable');
});

const {SharedBrowser}=require('../src/browser');
test('preparation follows hover layout to the new point before pressing',async()=>{
 const points=[{x:50,y:100},{x:50,y:260},{x:50,y:260},{x:50,y:260},{x:50,y:260}],moves=[],arming=[];
 const browser={origin:'https://example.org',evaluate:async(helper,args)=>{arming.push(args[3]);return points.shift();},send:async(method,params)=>{assert.equal(method,'Input.dispatchMouseEvent');assert.equal(params.type,'mouseMoved');moves.push(params.y);}};
 assert.deepEqual(await SharedBrowser.prototype.prepareClick.call(browser,'ref'),{x:50,y:260});
 assert.deepEqual(moves,[100,260,260]);
 assert.deepEqual(arming,[false,false,false,false,true]);
});
test('replacing a control after its down handler does not mark a valid press mismatched',()=>{
 const f=fixture();f.event(f.element);f.event({},{type:'mousedown'});f.event({},{type:'pointerup'});f.event({},{type:'click'});
 assert.equal(f.run(finishClick).state,'matched');
});

test('continuous layout movement is bounded without pressing or repeating a click',async()=>{
 let reads=0,cleaned=false;const browser={origin:'https://example.org',evaluate:async helper=>{if(helper===finishClick){cleaned=true;return {state:'not_observed'};}return {x:10,y:++reads};},send:async(method,params)=>assert.equal(params.type,'mouseMoved')};
 await assert.rejects(SharedBrowser.prototype.prepareClick.call(browser,'ref'),/element_unstable/);
 assert.equal(reads,11);assert.equal(cleaned,true);
});

test('hover measurement installs no input guard',()=>{
 const f=fixture(false);assert.equal(f.listeners.size,0);
 assert.equal(f.event({}).prevented,undefined);assert.equal(f.run(finishClick).state,'unavailable');
});

test('every preparation failure attempts cleanup without masking the original error',async()=>{
 for(const failure of ['initial','move','sample','arm']) {
  let reads=0,cleaned=false;
  const browser={origin:'https://example.org',evaluate:async(helper,args)=>{
   if(helper===finishClick){cleaned=true;throw Error('cleanup failed');}
   reads++;
   if((failure==='initial'&&reads===1)||(failure==='sample'&&reads===2)||(failure==='arm'&&args[3]))throw Error('preparation failed');
   return {x:10,y:20};
  },send:async(method,params)=>{assert.equal(params.type,'mouseMoved');if(failure==='move')throw Error('preparation failed');}};
  await assert.rejects(SharedBrowser.prototype.prepareClick.call(browser,'ref'),/preparation failed/);
  assert.equal(cleaned,true,failure);
 }
});

test('movement during final arming resumes settling without a press',async()=>{
 const points=[10,10,10,30,30,30,30],moves=[];let cleanups=0;
 const browser={origin:'https://example.org',evaluate:async helper=>{
  if(helper===finishClick){cleanups++;return {state:'not_observed'};}
  return {x:50,y:points.shift()};
 },send:async(method,params)=>{assert.equal(params.type,'mouseMoved');moves.push(params.y);}};
 assert.deepEqual(await SharedBrowser.prototype.prepareClick.call(browser,'ref'),{x:50,y:30});
 assert.deepEqual(moves,[10,10,30,30]);assert.equal(cleanups,1);
});
