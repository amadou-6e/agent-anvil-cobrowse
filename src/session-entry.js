/** Wire the sidebar-local session name editor; refreshes only replace the adjacent list. */
function sessionEntry(api) {
  const form = document.getElementById('session-entry');
  const input = document.getElementById('session-name');
  const error = document.getElementById('session-error');
  let pending = false, renameId, renameKind, headingClick;
  const validate = () => !input.value.trim() ? 'Enter a session name.' : input.value.length > 80 ? 'Use at most 80 characters.' : '';
  const showError = message => { error.textContent = message; input.setAttribute('aria-invalid', String(Boolean(message))); };
  const begin = (id,name,row,kind='session') => {if(pending)return;clearTimeout(headingClick);renameId=id;renameKind=kind;document.querySelectorAll('[data-name-icon]').forEach(icon=>{icon.hidden=icon.dataset.nameIcon!==kind;});showError('');input.setAttribute('aria-label',kind==='browser'?'Browser tab name':'Session name');input.value=name||'';form.style&&(form.style.cssText=id?'position:fixed;left:'+(kind==='browser'?'28px':'0')+';right:0;top:'+row.getBoundingClientRect().top+'px;margin:0;background:var(--vscode-sideBar-background);z-index:10':'');form.hidden=false;input.focus();input.select?.();input.scrollIntoView({block:'nearest'});};
  const cancel = () => { if (pending) return; form.hidden = true; input.value = ''; showError(''); document.querySelector('[data-command="new-session"]')?.focus(); };
  const finish = () => {if(form.hidden||pending||!renameId)return;if(validate())cancel();else form.requestSubmit();};
  document.addEventListener('pointerdown',event=>{if(!form.contains(event.target))finish();},true);
  window.addEventListener('blur',finish);
  input.addEventListener('blur',()=>setTimeout(()=>{if(!form.contains(document.activeElement))finish();},0));
  document.addEventListener('click', event => {
    const browser=event.target.closest('.record-row[data-browser-id] .record');
    if(browser){event.preventDefault();event.stopImmediatePropagation();if(event.detail<2){clearTimeout(headingClick);headingClick=setTimeout(()=>api.postMessage({command:'select',id:browser.dataset.id}),500);}return;}

    const heading=event.target.closest('.heading');if(heading){event.preventDefault();event.stopImmediatePropagation();if(event.detail<2){clearTimeout(headingClick);headingClick=setTimeout(()=>api.postMessage({command:'select',id:heading.dataset.id}),500);}return;}
    if (event.target.closest('[data-command="new-session"]')) { event.preventDefault(); event.stopImmediatePropagation(); begin(); }
  });
  const editable = target => {
    const browser=target.closest('.record-row[data-browser-id]');
    if(browser)return {id:browser.dataset.browserId,name:browser.querySelector('.record .label').textContent,row:browser,kind:'browser'};
    const heading=target.closest('h3')?.querySelector('.heading');
    if(heading)return {id:heading.dataset.id,name:heading.querySelector('.label').textContent,row:heading.closest('h3'),kind:'session'};
  };
  document.addEventListener('dblclick',event=>{if(!event.target.closest('.label'))return;const item=editable(event.target);if(!item)return;event.preventDefault();event.stopImmediatePropagation();begin(item.id,item.name,item.row,item.kind);});
  document.addEventListener('keydown',event=>{if(event.key!=='F2')return;const item=editable(event.target);if(!item)return;event.preventDefault();event.stopImmediatePropagation();begin(item.id,item.name,item.row,item.kind);});
  form.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); cancel(); }
  });
  input.addEventListener('input', () => showError(validate()));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (pending) return;
    const message = validate(); showError(message);
    if (message) { input.focus(); return; }
    pending = true; form.setAttribute('aria-busy', 'true');
    api.postMessage({command: renameId?(renameKind==='browser'?'rename-browser':'rename-session'):'create-session', ...(renameId?{id:renameId}:{}), name: input.value});
  });
  window.addEventListener('message', event => {
    if (event.data.type === 'begin-session') begin();
    if (event.data.type !== 'session-created') return;
    pending = false; form.removeAttribute('aria-busy');
    if (event.data.error) { showError(event.data.error); input.focus(); }
    else { form.hidden = true; input.value = ''; showError(''); }
  });
}
module.exports = { sessionEntry };
