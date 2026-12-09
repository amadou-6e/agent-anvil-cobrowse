/** Runtime-only title evidence; candidate matching never establishes editor identity. */
const {site}=require('./workspace-state');
function label(value){return String(value||'').replace(/\s+\(https?:\/\/[^)]*\)$/, '').replace(/https?:\/\/[^\s)]+/g,url=>site(url)||'[address]').slice(0,160);}
function createBrowserEditors(window,bindings){
 let history=new WeakMap(),timer,disposed=false;
 const editors=()=>window.tabGroups.all.flatMap(group=>group.tabs);
 const live=tab=>window.browserTabs.includes(tab);
 const remember=(tab,value=tab.title)=>{
  if(disposed||!tab)return;
  const text=label(value),values=history.get(tab)||[];
  if(text){history.set(tab,[...values.filter(item=>item!==text),text].slice(-5));}
 };
 const values=tab=>[...new Set([...(history.get(tab)||[]),label(tab.title)].filter(Boolean))];
 const claimed=(tab,native)=>[...bindings].some(([other,bound])=>other!==tab&&bound===native&&live(other));
 const uniqueHistory=(tab,text)=>!window.browserTabs.some(other=>other!==tab&&values(other).includes(text));
 const pair=()=>({tab:window.activeBrowserTab,native:window.tabGroups.activeTabGroup?.activeTab});
 function bindActive(){
  if(disposed)return;
  const {tab,native}=pair();if(!tab||!live(tab)||!native||native.input!==undefined||claimed(tab,native))return;
  remember(tab);
  if(native.label===String(tab.title||'').replace(/\s+\(https?:\/\/[^)]*\)$/, '')){bindings.set(tab,native);return;}

 }
 function schedule(){
  if(disposed)return;clearTimeout(timer);const before=pair();
  timer=setTimeout(()=>{timer=undefined;const after=pair();if(!disposed&&before.tab===after.tab&&before.native===after.native)bindActive();},0);
 }
 return {
  remember,values,bindActive,schedule,
  confirm(tab,native){bindings.set(tab,native);remember(tab,native.label);},
  verified(tab,native){return !!native&&bindings.get(tab)===native;},

  candidate(tab){
   if(disposed||!live(tab))return;
   remember(tab);const all=editors(),cached=bindings.get(tab);
   if(all.includes(cached))return cached;
   bindings.delete(tab);
   const names=values(tab),current=label(tab.title);
   const matches=all.filter(native=>native.input===undefined&&!claimed(tab,native)&&names.includes(label(native.label)));
   const safe=matches.filter(native=>label(native.label)===current?
    window.browserTabs.filter(other=>label(other.title)===current).length===1:uniqueHistory(tab,label(native.label)));
   if(safe.length===1)return safe[0];
   if(matches.length===0){const unclaimed=all.filter(native=>native.input===undefined&&!claimed(tab,native));if(unclaimed.length===1)return unclaimed[0];}
  },
  dispose(){disposed=true;clearTimeout(timer);history=new WeakMap();},
 };
}
module.exports={createBrowserEditors};
