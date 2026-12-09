/** Inline rename completion should match Explorer: commit outside, cancel with Escape. */
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {sessionEntry}=require('../src/session-entry');
function fixture(kind='session') {
 const handlers=new Map(),windowHandlers=new Map(),messages=[];
 const field=()=>({listeners:{},value:'',textContent:'',hidden:true,style:{},setAttribute(){},removeAttribute(){},focus(){},select(){},scrollIntoView(){},addEventListener(type,fn){this.listeners[type]=fn;}});
 const input=field(),error=field(),form=field();form.contains=node=>node===input||node===form;form.requestSubmit=()=>form.listeners.submit({preventDefault(){}});
 const label={textContent:'Original'},heading={dataset:{id:'session-id'},querySelector:()=>label,closest:()=>row};
 const row={dataset:{browserId:'browser-id'},getBoundingClientRect:()=>({top:20}),querySelector:selector=>selector==='.record .label'?label:heading};
 const target={closest:selector=>kind==='browser'?(selector==='.record-row[data-browser-id]'?row:undefined):(selector==='h3'?row:undefined)};
 const icons=['session','browser'].map(nameIcon=>({dataset:{nameIcon},hidden:false}));
 const document={querySelectorAll:()=>icons,activeElement:input,getElementById:id=>({'session-entry':form,'session-name':input,'session-error':error}[id]),querySelector(){},addEventListener(type,fn){handlers.set(type,fn);}};
 vm.runInNewContext('('+sessionEntry.toString()+')(api)',{document,window:{addEventListener:(type,fn)=>windowHandlers.set(type,fn)},api:{postMessage:m=>messages.push(m)},setTimeout,clearTimeout});
 handlers.get('keydown')({key:'F2',target,preventDefault(){},stopImmediatePropagation(){}});
 return {input,form,messages,icons,outside:()=>handlers.get('pointerdown')({target:{}}),blur:()=>windowHandlers.get('blur')(),escape:()=>form.listeners.keydown({key:'Escape',preventDefault(){},stopPropagation(){}})};
}
test('clicking outside commits session rename once even if window also blurs',()=>{
 const f=fixture();assert.equal(f.form.hidden,false);f.input.value='New name';f.outside();f.blur();
 assert.equal(f.messages.length,1);assert.equal(f.messages[0].command,'rename-session');assert.equal(f.messages[0].name,'New name');
});
test('browser F2 editing commits on leaving the webview; Escape cancels without saving',()=>{
 const f=fixture('browser');assert.equal(f.icons.find(i=>i.dataset.nameIcon==='browser').hidden,false);assert.equal(f.icons.find(i=>i.dataset.nameIcon==='session').hidden,true);f.input.value='My app';f.blur();assert.equal(f.messages[0].command,'rename-browser');assert.equal(f.messages[0].id,'browser-id');
 const cancelled=fixture('browser');cancelled.escape();cancelled.outside();assert.equal(cancelled.form.hidden,true);assert.equal(cancelled.messages.length,0);
});
test('invalid outside rename dismisses the editor without saving an empty name',()=>{
 const f=fixture();f.input.value=' ';f.outside();assert.equal(f.form.hidden,true);assert.equal(f.messages.length,0);
});
