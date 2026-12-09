/** Interaction authorization, bounded dispatch, cleanup and receipt semantics. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SharedBrowser}=require('../src/browser');
const {controlAction}=require('../src/page');
const {capabilities}=require('../src/permissions');
const snapshot='01234567-0123-0123-0123-012345678901',ref=snapshot+':0';
function browser(mode='interact') {
  const calls=[];
  const target={mode,snapshot,origin:'https://example.org',calls,assertGranted(){},
    async evaluate(helper,args){calls.push({helper,args});return args[2]==='keyresult'?{target_verification:'matched'}:args[2]==='selected'?{retained:true,value_after:args[3]}:{focused:true,value_before:'before',option_index:1};},
    async send(method,args){calls.push({method,args});},pressKey:SharedBrowser.prototype.pressKey};
  return target;
}
test('both interaction tools require Interact and fresh refs before touching the page',async()=>{
  assert.ok(!capabilities('read_only').includes('press'));assert.ok(!capabilities('read_only').includes('select'));
  for(const operation of ['press','select']) {
    assert.ok(capabilities('interact').includes(operation));assert.ok(capabilities('session_data').includes(operation));
    const denied=browser('read_only');await assert.rejects(SharedBrowser.prototype.perform.call(denied,operation,{ref,key:'Enter',value:'a'}),/capability_denied/);assert.equal(denied.calls.length,0);
    const stale=browser();await assert.rejects(SharedBrowser.prototype.perform.call(stale,operation,{ref:'old:0',key:'Enter',value:'a'}),/fresh_page_reference_required/);assert.equal(stale.calls.length,0);
  }
});
test('all declared keys send correct bounded CDP events with a release and result verification',async()=>{
  const codes={ArrowUp:38,ArrowDown:40,ArrowLeft:37,ArrowRight:39,Home:36,End:35,Enter:13,Escape:27,Space:32,Tab:9};
  for(const [key,code] of Object.entries(codes)) {
    const b=browser(),result=await SharedBrowser.prototype.perform.call(b,'press',{ref,key});
    const events=b.calls.filter(c=>c.method);assert.equal(events.length,2);assert.equal(events[0].method,'Input.dispatchKeyEvent');assert.equal(events[0].args.windowsVirtualKeyCode,code);assert.equal(events[1].args.type,'keyUp');
    assert.equal(events[0].args.key,key==='Space'?' ':key);assert.equal(events[0].args.text,key==='Space'?' ':key==='Enter'?'\r':undefined);
    assert.deepEqual(b.calls.filter(c=>c.helper===controlAction).map(c=>c.args[2]),['focus','keycheck','keyresult']);
    assert.equal(result.target_verification,'matched');assert.equal(result.side_effect_possible,['Enter','Space','Tab'].includes(key));
  }
});
test('arbitrary keys and invalid values are rejected without page or input dispatch',async()=>{
 for(const key of ['Control+L','F12','a','toString','__proto__',null]) {const b=browser();await assert.rejects(SharedBrowser.prototype.perform.call(b,'press',{ref,key}),/invalid_key/);assert.equal(b.calls.length,0);}
 for(const value of [null,5,'x'.repeat(513)]) {const b=browser();await assert.rejects(SharedBrowser.prototype.perform.call(b,'select',{ref,value}),/invalid_selection/);assert.equal(b.calls.length,0);}
});
test('focus loss refuses keyDown and still cleans the guard',async()=>{
 const b=browser();b.evaluate=async(_helper,args)=>{b.calls.push({args});if(args[2]==='keycheck')throw Error('keyboard_target_unfocused');return {};};
 await assert.rejects(b.pressKey(ref,'Enter'),/keyboard_target_unfocused/);assert.ok(!b.calls.some(c=>c.method));assert.equal(b.calls.at(-1).args[2],'keyresult');
});
test('failed keyDown attempts one release, never retries and cleans the guard',async()=>{
 const b=browser();b.send=async(method,args)=>{b.calls.push({method,args});if(args.type!=='keyUp')throw Error('protocol_timeout');};
 await assert.rejects(b.pressKey(ref,'Enter'),/protocol_timeout/);assert.deepEqual(b.calls.filter(c=>c.method).map(c=>c.args.type),['keyDown','keyUp']);assert.equal(b.calls.at(-1).args[2],'keyresult');
});
test('wrong-target and absent delivery are explicit failures',async()=>{
 for(const [state,error] of [['mismatch_blocked','key_target_mismatch'],['not_observed','key_not_observed']]) {
 const b=browser();b.evaluate=async(_helper,args)=>args[2]==='keyresult'?{target_verification:state}:{};
 await assert.rejects(b.pressKey(ref,'Enter'),new RegExp(error));}
});
test('native selection uses exact value once and distinguishes a controlled reset from retained selection',async()=>{
 for(const retained of [true,false]) {
 const b=browser();b.evaluate=async(helper,args)=>{b.calls.push({helper,args});return args[2]==='select'?{value_before:'before',option_index:2}:{retained,value_after:retained?'chosen':'before'};};
 const result=await SharedBrowser.prototype.perform.call(b,'select',{ref,value:'chosen'});
 assert.equal(result.method,'dom_value_events');assert.equal(result.trusted_input,false);assert.equal(result.retained,retained);assert.equal(result.value_after,retained?'chosen':'before');
 assert.deepEqual(b.calls.map(c=>c.args[2]),['select','selected']);assert.ok(!b.calls.some(c=>c.method));}
});

const vm=require('node:vm');
/** Small fresh DOM boundary fixture for adversarial focus and event races. */
function keyboardPage() {
 const listeners=new Map();let timer;const control={isConnected:true,tagName:'BUTTON',getAttribute:()=>null,matches:()=>false,closest:()=>null,getClientRects:()=>[{}],checkVisibility:()=>true};
 const document={activeElement:control,getElementById:()=>null};control.focus=()=>{document.activeElement=control;};
 const scope={location:{origin:'https://example.org'},document,__cobrowse_references__:new Map([[ref,control]]),setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>{},addEventListener:(k,fn)=>listeners.set(k,fn),removeEventListener:k=>listeners.delete(k)};
 const context=vm.createContext(scope),run=(phase,key='Enter')=>vm.runInContext('('+controlAction.toString()+')(...'+JSON.stringify(['https://example.org',ref,phase,key])+')',context);
 return {control,scope,listeners,document,run,expire:()=>timer()};
}
test('keyboard page guard suppresses a trusted key redirected to a password field and cleans immediately',()=>{
 const f=keyboardPage();assert.equal(f.run('focus').focused,true);
 const secret={tagName:'INPUT',type:'password',getAttribute:()=>null};f.document.activeElement=secret;
 assert.equal(f.run('keycheck').error,'keyboard_target_unfocused');
 const event={isTrusted:true,key:'Enter',target:secret,type:'keydown',preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};
 f.listeners.get('keydown')(event);assert.equal(event.prevented,true);assert.equal(event.stopped,true);assert.equal(f.run('keyresult').target_verification,'mismatch_blocked');assert.equal(f.listeners.size,0);
});
test('page operations refuse origin changes, progress, disconnected, sensitive and editable controls',()=>{
 for(const phase of ['focus','select']) {
 const f=keyboardPage();f.scope.location.origin='https://other.org';assert.equal(f.run(phase).error,'page_loading');
 const g=keyboardPage();g.document.getElementById=()=>({});assert.equal(g.run(phase).error,'page_loading');
 const h=keyboardPage();h.control.isConnected=false;assert.equal(h.run(phase).error,'element_unavailable');
 }
 for(const type of ['password','file','hidden']) {const f=keyboardPage();f.control.tagName='INPUT';f.control.type=type;assert.equal(f.run('focus').error,'keyboard_target_required');assert.equal(f.listeners.size,0);}
 const f=keyboardPage();f.control.isContentEditable=true;assert.equal(f.run('focus').error,'keyboard_target_required');
});
test('guard cleanup survives target removal and origin change; expiry releases all handlers',()=>{
 for(const change of ['remove','origin','expiry']) {
 const f=keyboardPage();f.run('focus');if(change==='remove')f.scope.__cobrowse_references__.clear();else if(change==='origin')f.scope.location.origin='https://other.org';else f.expire();
 const result=f.run('keyresult');if(change==='origin')assert.equal(result.target_verification,'unavailable');assert.equal(f.listeners.size,0);
 }
});

test('a valid Tab down may move focus; cleanup reports delivery instead of rejecting its release',()=>{
 const f=keyboardPage();f.run('focus','Tab');f.listeners.get('keydown')({isTrusted:true,key:'Tab',target:f.control,type:'keydown'});
 f.document.activeElement={tagName:'BUTTON',getAttribute:()=>null};assert.equal(f.listeners.has('keyup'),false);assert.equal(f.run('keyresult','Tab').target_verification,'matched');assert.equal(f.listeners.size,0);
});

test('post-dispatch select readback failures preserve an honest receipt, redact errors and never repeat the change',async()=>{
 for(const [failure,publicCode] of [['element_unavailable','element_unavailable'],['page_loading','page_loading'],['sharing_stopped','sharing_stopped'],['protocol_timeout','protocol_timeout'],['private protocol details','observation_failed']]) {
 const b=browser();b.evaluate=async(helper,args)=>{b.calls.push({helper,args});if(args[2]==='selected')throw Error(failure);return {value_before:'before',option_index:1};};
 const result=await SharedBrowser.prototype.perform.call(b,'select',{ref,value:'after'});
 assert.equal(result.status,'action_dispatched');assert.equal(result.retained,'unknown');assert.equal(result.readback_error,publicCode);assert.equal(result.trusted_input,false);assert.equal(result.observeResultBeforeContinuing,true);
 assert.deepEqual(b.calls.map(c=>c.args[2]),['select','selected']);assert.ok(!JSON.stringify(result).includes('private protocol details'));
 }
});
