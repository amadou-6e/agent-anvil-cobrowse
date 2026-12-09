// Synthetic session navigation only. No network, persistence or product actions.
const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const categories = [
  {id:'browsers',label:'Browser tabs',type:3},
  {id:'connections',label:'Connections',type:7},
  {id:'activity',label:'Activity',type:9},
  {id:'captures',label:'Captures',type:10},
  {id:'feedback',label:'Feedback',type:11},
  {id:'transfers',label:'Login transfers',type:15}
];
const sample = (id,label,type,fields={}) => ({id,label,type,fields:{...types.find(t=>t.id===type).fields,...fields}});
const current = {
  id:'CB-024',label:'Sample session: Review blog post',state:'Live sample · 2 shared tabs',
  category:'browsers',selected:'T-08',
  records:{
    browsers:[sample('T-08','Sample tab: Blog post editor',3),sample('T-09','Sample tab: Hashnode sign-in',3,{Tab:'T-09 · Sample tab: Hashnode sign-in',Parent:'T-08 · Blog post editor',Access:'View & Interact · inherited G-13',Recording:'Off',Children:'None'})],
    connections:[sample('C-04','Sample connection: Codex',7)],
    activity:[sample('EV-42','Sample event: Click Continue',9),sample('EV-43','Sample event: Recording gap',9,{Event:'EV-43 · sequence 43–45 unavailable',Target:'Not observed',Attribution:'Unknown',Evidence:'No capture available',Completeness:'Evicted or skipped; no fabricated replay'})],
    captures:[sample('SC-19','Sample capture: Editor after click',10)],
    feedback:[sample('F-06','Sample feedback: Clarify button label',11)],
    transfers:[sample('TR-03','Sample transfer: Hashnode',15)]
  }
};
const past = {
  id:'CB-023',label:'Sample session: Research article',state:'Ended sample · no active access',
  category:'browsers',selected:'T-02',
  records:{browsers:[{id:'T-02',label:'Sample tab: Article research',type:3,fields:{Tab:'T-02 · Sample tab: Article research',Location:'research.example',State:'Closed · historical metadata only',Access:'Ended · no active grant',Evidence:'Images and click/feedback content deleted'}}],connections:[],activity:[],captures:[],feedback:[],transfers:[]}
};
const sessions = {current,past};
const workspace = [sample('window','Sample workspace: Blog writing',1),sample('recent','Sample address: hashnode.example',13),sample('server','Sample server: Local bridge',14),sample('policy','History & privacy',16)];
let active='current', opened=['current'], workspaceItem=null;
// Browser editors are synthetic fixtures, separate from diagnostic editor tabs.
const browsers = {
 'T-08':{label:'Sample tab: Blog post editor',address:'hashnode.example',session:'current'},
 'T-09':{label:'Sample tab: Hashnode sign-in',address:'hashnode.example',session:'current'},
 'T-10':{label:'Sample tab: Research notes',address:'notes.example',session:null}
};
let browserEditors=['T-10'], activeBrowser=null, negotiation=null, nextSession=25;
function openBrowser(id){if(!browserEditors.includes(id))browserEditors.push(id);if(negotiation?.browser!==id)negotiation=null;activeBrowser=id;workspaceItem=null;render()}
function beginConnection(kind){negotiation={browser:activeBrowser,kind,target:'',name:'',mode:''};render();$('connection-panel').querySelector('input,select')?.focus()}
function confirmConnection(){
 const n=negotiation,b=n&&browsers[n.browser];if(!b||b.session||!n.mode)return;
 let key=n.target;
 if(n.kind==='new'){
  if(!n.name.trim())return;
  key='sample-'+nextSession;
  sessions[key]={id:'CB-0'+nextSession++,label:'Sample session: '+n.name.trim(),state:'Live sample',category:'browsers',selected:n.browser,records:Object.fromEntries(categories.map(c=>[c.id,[]]))};
 }
 if(!sessions[key]||key==='past')return;
 b.session=key;b.mode=n.mode;
 sessions[key].records.browsers.push({id:n.browser,label:b.label,type:3,fields:{Tab:n.browser+' / '+b.label,Location:b.address,Access:n.mode==='none'?'Not shared / no grant':n.mode,Recording:'Off',Session:sessions[key].id,Children:'None'}});
 expanded.add('session:'+key);expanded.add('category:'+key+':browsers');negotiation=null;render();
}
function renderNegotiation(){
 const panel=$('connection-panel');panel.replaceChildren();if(!negotiation)return;
 const n=negotiation,b=browsers[n.browser];
 panel.innerHTML='<h2>'+(n.kind==='new'?'NEW SESSION':'EXISTING SESSION')+'</h2><p>'+esc(b.label)+'</p><form id="connection-form"><div id="session-choice"></div><fieldset><legend>Sharing permission for this tab</legend>'+[['none','Not shared','Group with session only.'],['View','View','Read visible page content and capture screenshots.'],['View & Interact','View & Interact','Also click, type and navigate.'],['View & Interact & Session Data','View & Interact & Session Data','Also allow the session-data transfer workflow.']].map(([value,label,help])=>'<label class="permission-choice"><input type="radio" name="permission" value="'+esc(value)+'" '+(n.mode===value?'checked':'')+'><span>'+esc(label)+'<small>'+esc(help)+'</small></span></label>').join('')+'</fieldset><p class="hint">Recording and child-tab inheritance stay off. This prototype changes sample state only.</p><button class="related" id="confirm-connection" disabled>Confirm connection</button><button type="button" id="cancel-connection">Cancel</button></form>';
 const choice=$('session-choice');
 if(n.kind==='new'){
  choice.innerHTML='<label for="session-name">Session name</label><input id="session-name" placeholder="e.g. Research next article" maxlength="80">';$('session-name').value=n.name;$('session-name').oninput=e=>{n.name=e.target.value;validate()};
 }else{
  choice.innerHTML='<label for="session-target">Connect to</label><select id="session-target"><option value="">Choose a session</option>'+Object.entries(sessions).filter(([key])=>key!=='past').map(([key,session])=>'<option value="'+esc(key)+'">'+esc(session.label)+'</option>').join('')+'</select>';$('session-target').value=n.target;$('session-target').onchange=e=>{n.target=e.target.value;validate()};
 }
 function validate(){$('confirm-connection').disabled=!n.mode||!(n.kind==='new'?n.name.trim():n.target)}
 panel.querySelectorAll('[name="permission"]').forEach(input=>input.onchange=()=>{n.mode=input.value;validate()});
 $('connection-form').onsubmit=e=>{e.preventDefault();confirmConnection()};$('cancel-connection').onclick=()=>{negotiation=null;render()};validate();
}
function renderBrowser(){
 const b=browsers[activeBrowser],s=b.session?sessions[b.session]:null;
 $('editor-content').innerHTML='<div class="browser-toolbar"><span class="browser-navigation" aria-label="Standard browser navigation"><button disabled aria-label="Back">&#8592;</button><button disabled aria-label="Forward">&#8594;</button><button disabled aria-label="Reload">&#8635;</button></span><span class="browser-address">'+esc(b.address)+'</span><details class="browser-menu"><summary aria-label="CoBrowse browser menu" title="CoBrowse">&#9678;</summary><div class="browser-dropdown" id="browser-menu-items"></div></details></div><div class="sample-browser-page"><div class="eyebrow">Sample browser content</div><h1>'+esc(b.label)+'</h1><p>'+esc(activeBrowser==='T-10'?'Research notes for the next article.':activeBrowser==='T-09'?'Sample sign-in page placeholder.':'Sample blog post editor placeholder.')+'</p><p class="hint">Browser-content placeholder. No real website is loaded.</p></div>';
 populateBrowserMenu($('browser-menu-items'),activeBrowser);
}
function populateBrowserMenu(menu,id){
 const b=browsers[id],s=b.session?sessions[b.session]:null;
 if(s){menu.append(button('Inspect CoBrowse',()=>jump(b.session,'browsers',id)));const context=document.createElement('small');context.textContent=s.label+' / '+(b.mode==='none'?'Not shared':b.mode||'View & Interact');menu.append(context)}
 else{menu.append(button('Connect to new session',()=>{activeBrowser=id;beginConnection('new')}),button('Connect to existing session',()=>{activeBrowser=id;beginConnection('existing')}))}
}
function renderStatus(){
 const menu=$('status-connect-menu');menu.replaceChildren();$('status-connect').open=false;
 const b=activeBrowser&&browsers[activeBrowser];
 $('status-connect-label').textContent=b?.session?'CoBrowse: '+(b.mode==='none'?'Not shared':b.mode||'View & Interact'):'Connect to CoBrowse';
 if(b){const target=document.createElement('small');target.textContent=b.label;menu.append(target);populateBrowserMenu(menu,activeBrowser)}
 else{
  const hint=document.createElement('small');hint.textContent='Choose an open browser first';menu.append(hint);
  for(const id of browserEditors)menu.append(button(browsers[id].label,()=>{openBrowser(id);$('status-connect').open=true}));
  if(!browserEditors.length){const empty=document.createElement('small');empty.textContent='No browser editor is open.';menu.append(empty)}
 }
}

const expanded = new Set(['session:current','category:current:browsers']);

function fieldsMarkup(fields){return '<div class="facts">'+Object.entries(fields).map(([k,v])=>'<div class="fact"><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div>'}
function button(label,handler,cls=''){const b=document.createElement('button');b.textContent=label;b.className=cls;b.onclick=handler;return b}
function jump(key,category,record){if(!opened.includes(key))opened.push(key);active=key;activeBrowser=null;negotiation=null;workspaceItem=null;const s=sessions[key];if(category){s.category=category;s.selected=record||(s.records[category][0]?.id)}render()}
function toggle(key){expanded.has(key)?expanded.delete(key):expanded.add(key);renderTree()}
function renderTree(){
 const tree=$('session-tree');tree.replaceChildren();const query=$('search').value.trim().toLowerCase();let matches=0;
 for(const [key,s] of Object.entries(sessions)){
  const sessionMatch=s.label.toLowerCase().includes(query);
  const matching=Object.values(s.records).flat().some(r=>r.label.toLowerCase().includes(query));
  if(query&&!sessionMatch&&!matching)continue;matches++;
  const section=document.createElement('section');section.className='section';section.innerHTML='<h2>'+(key==='past'?'PAST SESSIONS':'CURRENT SESSION')+'</h2>';
  const row=document.createElement('div');row.className='nav-row';const isOpen=expanded.has('session:'+key)||!!query;
  const expand=button(isOpen?'⌄':'›',()=>toggle('session:'+key),'disclosure');expand.setAttribute('aria-label','Expand '+s.label);expand.setAttribute('aria-expanded',isOpen);
  const select=button(s.label,()=>jump(key), 'tree session-link'+(active===key&&!workspaceItem&&!activeBrowser?' active-session':''));select.innerHTML=esc(s.label)+'<small>'+esc(s.id+' · '+s.state)+'</small>';row.append(expand,select);section.append(row);
  if(isOpen)for(const cat of categories){
   const all=s.records[cat.id];const records=query&&!sessionMatch?all.filter(r=>r.label.toLowerCase().includes(query)):all;
   if(query&&!sessionMatch&&!records.length)continue;
   const path='category:'+key+':'+cat.id,open=expanded.has(path)||!!query;
   const categoryRow=document.createElement('div');categoryRow.className='nav-row category-row';
   const disclosure=button(open?'⌄':'›',()=>toggle(path),'disclosure');disclosure.setAttribute('aria-label','Expand '+cat.label+' in '+s.label);disclosure.setAttribute('aria-expanded',open);
   const selected=active===key&&!workspaceItem&&!activeBrowser&&s.category===cat.id;
   const categoryButton=button(cat.label+' · '+all.length+(cat.id==='transfers'&&all.length?' · Needs attention':''),()=>jump(key,cat.id),'tree category-link'+(selected?' selected':''));categoryButton.dataset.category=cat.id;categoryButton.dataset.session=key;categoryRow.append(disclosure,categoryButton);section.append(categoryRow);
   if(open){for(const r of records.slice(0,3)){
    const b=button(r.label,()=>jump(key,cat.id,r.id),'tree record-link'+(selected&&s.selected===r.id?' selected':''));b.dataset.record=r.id;b.dataset.session=key;if(key!=='past'&&cat.id==='browsers'){const row=document.createElement('div');row.className='browser-record-row';const reveal=button('\u2197',()=>openBrowser(r.id),'open-browser-icon');reveal.setAttribute('aria-label','Open browser: '+r.label);reveal.title='Open browser or focus its existing editor';row.append(b,reveal);section.append(row)}else section.append(b)
   }if(records.length>3)section.append(button('Show all '+all.length+' '+cat.label.toLowerCase(),()=>jump(key,cat.id),'tree record-link'));if(!records.length){const empty=document.createElement('small');empty.className='tree-empty';empty.textContent='No records in this sample';section.append(empty)}}
  }
  tree.append(section)
 }
 if(!matches){const p=document.createElement('p');p.className='foot';p.textContent='No matching sample session or record.';tree.append(p)}
 const unconnected=Object.entries(browsers).filter(([id,b])=>!b.session&&browserEditors.includes(id)&&(!query||b.label.toLowerCase().includes(query)));if(unconnected.length){const section=document.createElement('section');section.className='section';section.innerHTML='<h2>OPEN / NOT CONNECTED</h2>';for(const [id,b] of unconnected)section.append(button(b.label,()=>openBrowser(id),'tree'));tree.prepend(section)}
 const nav=$('workspace-nav');nav.replaceChildren();for(const r of workspace)nav.append(button(r.label,()=>{workspaceItem=r;activeBrowser=null;render()},'tree'+(workspaceItem?.id===r.id?' selected':'')));
}
function renderEditors(){
 const tabs=$('editor-tabs');tabs.replaceChildren();for(const key of opened){const s=sessions[key],wrap=document.createElement('div');wrap.className='editor-session'+(active===key&&!workspaceItem&&!activeBrowser?' selected':'');
 const b=button(s.label,()=>jump(key));b.setAttribute('aria-current',active===key&&!workspaceItem&&!activeBrowser?'page':'false');
 const close=button('×',()=>{opened=opened.filter(x=>x!==key);if(active===key)active=opened.at(-1);render()},'close-editor');close.setAttribute('aria-label','Close editor for '+s.label);close.title='Close editor only; sharing is unchanged';wrap.append(b,close);tabs.append(wrap)}
 for(const id of browserEditors){const b=browsers[id],wrap=document.createElement('div');wrap.className='editor-session'+(activeBrowser===id?' selected':'');wrap.dataset.browser=id;wrap.append(button(b.label,()=>openBrowser(id)));const close=button('x',()=>{browserEditors=browserEditors.filter(x=>x!==id);if(activeBrowser===id)activeBrowser=null;if(negotiation?.browser===id)negotiation=null;render()},'close-editor');close.setAttribute('aria-label','Close browser editor for '+b.label);wrap.append(close);tabs.append(wrap)}
 if(workspaceItem){const wrap=document.createElement('div');wrap.className='editor-session selected';wrap.textContent=workspaceItem.label;tabs.append(wrap)}
}
function related(category,id,label){return '<button class="related" data-jump="'+category+'" data-id="'+id+'">'+esc(label)+'</button>'}
function recordContent(s,r){
 const t=types.find(t=>t.id===r.type);let extra='';
 if(s===current&&r.id==='T-08')extra='<h3>Navigation history</h3><details><summary>V-17 · Hashnode editor · 14:03:12</summary>'+fieldsMarkup(types.find(t=>t.id===4).fields)+'</details><h3>Permission history</h3><details><summary>G-12 · View & Interact · active</summary>'+fieldsMarkup(types.find(t=>t.id===5).fields)+'</details><h3>Parent / child links</h3><p class="muted">Browser-reported opener verified; initiator unknown. Child has its own grant.</p>'+related('browsers','T-09','Open child: Sample tab: Hashnode sign-in')+related('activity','EV-42','Inspect related activity');
 if(s===current&&r.id==='T-09')extra='<h3>Parent / child links</h3>'+related('browsers','T-08','Open parent: Sample tab: Blog post editor')+'<p class="muted">G-13 · inherited View & Interact. Recording off; further child inheritance off.</p>';
 if(r.type===7)extra='<h3>Agent attribution</h3><details><summary>Sample agent: Codex · claimed, not verified</summary>'+fieldsMarkup(types.find(t=>t.id===6).fields)+'</details><h3>Requests</h3><details><summary>R-084 · read_page · allowed</summary>'+fieldsMarkup(types.find(t=>t.id===8).fields)+related('browsers','T-08','Open request target')+'</details><details><summary>R-085 · session_data · denied</summary><p>Insufficient capability. No credential disclosure.</p></details>';
 if(r.id==='EV-42')extra='<h3>Related evidence</h3>'+related('captures','SC-19','Open capture SC-19')+related('browsers','T-08','Open source browser tab');
 if(r.type===10)extra='<h3>Sample image preview</h3><div class="evidence"><h3>Sample tab: Blog post editor</h3><span class="fakebutton">Continue</span><p class="all">Synthetic screenshot placeholder · not a real capture</p></div>'+related('activity','EV-42','Open source event EV-42')+related('browsers','T-08','Open source browser tab');
 if(r.type===11)extra=related('browsers','T-08','Open note’s browser tab')+related('activity','EV-42','Open related event');
 if(r.type===15)extra='<div class="banner">Needs attention · recovery required in this sample. No saved profile is confirmed.</div>'+related('browsers','T-09','Open source sign-in tab');
 return '<div class="eyebrow">'+esc(t.name)+' · sample record</div><h2>'+esc(r.label)+'</h2>'+fieldsMarkup(r.fields)+extra+'<p class="note">'+esc(t.caution)+'</p><div class="actions">'+t.actions.map(a=>'<button disabled>'+esc(a)+'</button>').join('')+'</div>';
}
function renderContent(){
 const content=$('editor-content');
 if(activeBrowser){renderBrowser();return}
 if(workspaceItem){content.innerHTML='<div class="crumb">CoBrowse / Workspace</div><h1>'+esc(workspaceItem.label)+'</h1><p class="muted">Workspace-level information, separate from session records.</p>'+fieldsMarkup(workspaceItem.fields)+'<p class="note">'+esc(types.find(t=>t.id===workspaceItem.type).caution)+'</p>';return}
 if(!active){content.innerHTML='<h1>No session inspector open</h1><p>Choose a session in the sidebar. Closing an editor does not end sharing.</p>';return}
 const s=sessions[active],cat=categories.find(c=>c.id===s.category),records=s.records[s.category],r=records.find(r=>r.id===s.selected)||records[0];s.selected=r?.id;
 content.innerHTML='<div class="crumb">CoBrowse / '+esc(s.id)+' / '+esc(cat.label)+'</div><h1>'+esc(s.label)+'</h1><p class="muted">'+esc(s.state)+'</p><div class="tabs" id="inspector-tabs" aria-label="Session inspector sections"></div><section class="record-entries" id="record-entries" aria-label="'+esc(cat.label)+' records"><h3>'+esc(cat.label)+' / '+records.length+'</h3></section>';
 for(const c of categories){const b=button(c.label,()=>jump(active,c.id));b.classList.toggle('active',c.id===s.category);b.setAttribute('aria-pressed',c.id===s.category);$('inspector-tabs').append(b)}
 if(cat.id==='connections'&&records.length){const group=document.createElement('p');group.className='hint';group.textContent='Sample agent: Codex / identity claimed';$('record-entries').append(group)}
 for(const entry of records){
  const d=document.createElement('details');d.className='record-entry';d.dataset.record=entry.id;d.open=entry.id===r?.id;
  const summary=document.createElement('summary');summary.textContent=entry.label;
  const detail=document.createElement('div');detail.className='record-detail';detail.innerHTML=recordContent(s,entry).replace('<h2>'+esc(entry.label)+'</h2>','');
  summary.onclick=e=>{e.preventDefault();const opening=!d.open;$('record-entries').querySelectorAll(':scope > details').forEach(other=>other.open=false);d.open=opening;s.selected=opening?entry.id:undefined;renderTree()};
  if(s!==past&&s.category==='browsers'){const open=button('Open browser',()=>openBrowser(entry.id),'related');detail.prepend(open)}
  d.append(summary,detail);$('record-entries').append(d)
 }
 if(!records.length){const empty=document.createElement('div');empty.className='record-detail';empty.innerHTML='<h2>No '+esc(cat.label.toLowerCase())+' in this sample session</h2><p class="muted">No records are supplied. Past-session data is not reconstructed from the current session; deleted content remains unavailable.</p>';$('record-entries').append(empty)}
 $('record-entries').querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>jump(active,b.dataset.jump,b.dataset.id));
}
function render(){renderEditors();renderContent();renderTree();renderNegotiation();renderStatus()}
$('search').oninput=renderTree;$('overview').onclick=()=>jump('current');
render();

document.addEventListener("keydown",event=>{if(event.key==="Escape")document.querySelectorAll(".browser-menu[open],.status-connect[open]").forEach(menu=>menu.open=false)});
