/** Flush session headings and expandable categories, rendered in one scoped webview. */
const crypto = require('node:crypto');
const { sessionEntry } = require('./session-entry');
const { browserDragDrop } = require('./browser-drag-drop');
const { modes } = require('./permissions');
const { site } = require('./workspace-state');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paths = {
  layers: ['M3 8l9-5 9 5-9 5Z', 'M3 12l9 5 9-5', 'M3 16l9 5 9-5'],
  browser: ['M3 4h18v16H3Z', 'M3 8h18'],
  plug: ['M8 3v5M16 3v5M6 8h12v4a6 6 0 0 1-12 0Z', 'M12 18v4'],
  history: ['M4 7v5h5', 'M4 12a8 8 0 1 0 2-6', 'M12 7v5l3 2'],
  camera: ['M3 7h4l2-3h6l2 3h4v13H3Z', 'M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
  comment: ['M3 4h18v13H9l-6 4Z'],
  shield: ['M12 2l8 4v6c0 5-8 10-8 10S4 17 4 12V6Z'],
  reload: ['M20 7v5h-5','M20 12a8 8 0 1 1-2-6'],
  add: ['M12 4v16M4 12h16'],
  chevron: ['M9 5l7 7-7 7'],
  open: ['M14 3h7v7M21 3l-11 11', 'M10 5H3v16h16v-7'],
};
const categoryIcons = { browsers: 'browser', connections: 'plug', activity: 'history', captures: 'camera', feedback: 'comment', transfers: 'shield' };

/** Return only fixed vector geometry; caller text never becomes SVG markup. */
function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || paths.browser).map(d => '<path d="' + d + '"></path>').join('') + '</svg>';
}

/** Render escaped model records; session headings have no chevron or reserved slot. */
function renderSessions(nodes, selected) {
  const button = (node, role, name) => '<button class="' + role + (node.id === selected ? ' selected' : '') + '"' + (role === 'heading' ? ' title="Double-click to rename (F2)"' : '') + ' data-command="select" data-id="' + escape(node.id) + '"' + (node.id === selected ? ' aria-current="true"' : '') + '>' + icon(name) + '<span class="label">' + escape(node.label) + '</span>' + (node.description && !node.request ? '<span class="count">' + escape(node.description) + '</span>' : '') + '</button>';
  const category = node => { const records = node.children(); return '<details data-key="' + escape(node.id) + '"' + (node.id === selected || records.some(record => record.id === selected) ? ' open' : '') + '><summary><span class="chevron">' + icon('chevron') + '</span>' + icon(categoryIcons[node.category] || 'plug') + '<button class="category-label' + (node.id === selected ? ' selected' : '') + '" data-command="select" data-id="' + escape(node.id) + '"' + (node.id === selected ? ' aria-current="true"' : '') + '>' + escape(node.label) + '</button><span class="count">' + escape(node.description) + '</span></summary><div class="records">' + records.map(record => '<div class="record-row' + (record.request ? ' requested' : '') + '"' + (record.record?.live && (!node.category||node.category==='browsers') ? ' draggable="true" data-browser-id="'+escape(record.record.id)+'" data-vscode-context="'+escape(JSON.stringify({webviewSection:'browser',browserRecordId:record.record.id,preventDefaultContextMenuItems:true}))+'"' : '') + '>' + button(record, 'record', categoryIcons[node.category] || 'browser') + (record.request ? '<button class="open" data-command="review-request" data-id="' + escape(record.id) + '" title="Review agent browser request" aria-label="Review agent browser request">' + 'Review</button><span class="request-context">Requested by agent &middot; ' + escape(modes[record.request.mode]?.label || 'Not shared') + '<br>' + escape(site(record.request.url)) + '</span>' : '') + (record.record?.live ? '<button class="open" data-command="reload" data-id="'+escape(record.id)+'" title="Reload browser" aria-label="Reload browser">'+icon('reload')+'</button><button class="open" data-command="open" data-id="' + escape(record.id) + '" title="Open browser" aria-label="Open browser">' + icon('open') + '</button>' : '') + '</div>').join('') + '</div></details>'; };
  let body = '';
  for (const node of nodes) {
    if (node.session && !node.category) body += '<section class="session" data-drop-session="' + escape(node.session.id) + '" aria-label="' + escape(node.label) + '"><h3>' + button(node, 'heading', 'layers') + '</h3>' + nodes.filter(n => n.session === node.session && n.category).map(category).join('') + '</section>';
    else if (node.id === 'unassigned') body += '<section class="unassigned" data-drop-session="">' + category(node) + '</section>';
  }
  if (!nodes.some(node => node.session)) body = '<p class="welcome">Create a session, then connect browser tabs whenever you need them.</p>' + body;
  return body;
}

/** Register the Sessions webview without changing session ownership or permissions. */
function createSessionsView(vscode, context, model, dispatch) {
  let view, selected, updates, ready = false, pendingEntry = false;
  const render = (reveal = false) => {
    if (!view) return;
    const body = renderSessions(model.getChildren(), selected);
    updates.offer({type:'render',body,selected,reveal},body,reveal);
  };
  const provider = { resolveWebviewView(current) {
    updates?.dispose();view = current;ready = false;
    updates=require('./webview-updates').createWebviewUpdates(message=>current.webview.postMessage(message));
    context.subscriptions.push(updates);
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    const nonce = crypto.randomBytes(18).toString('hex');
    view.webview.html = '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-' + nonce + '\'; script-src \'nonce-' + nonce + '\'"><style nonce="' + nonce + '">' +
      '[data-drop-session].drop-target{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px;background:var(--vscode-list-dropBackground)}[draggable=true]{cursor:grab}body{padding:0;margin:0;color:var(--vscode-sideBar-foreground);background:var(--vscode-sideBar-background);font:var(--vscode-font-size)/1.4 var(--vscode-font-family)}*{box-sizing:border-box}button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;text-align:left}button:focus-visible,summary:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}button:hover,summary:hover{background:var(--vscode-list-hoverBackground)}svg{width:16px;height:16px;flex:none}h3{margin:0;font:inherit;display:flex;align-items:center}.heading{flex:1;min-width:0}.session{position:relative;padding:5px 0 8px}.session+.session::before{content:"";position:absolute;top:0;left:8px;right:8px;border-top:1px solid var(--vscode-panel-border)}body::after{content:"";position:fixed;bottom:0;left:0;right:0;border-top:1px solid var(--vscode-panel-border);pointer-events:none}.heading,.record,.new-session,.welcome-action{display:flex;align-items:center;gap:6px;width:100%;padding:4px 8px;min-height:26px}.heading{font-weight:600}.label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.count{font-weight:normal;opacity:.65;white-space:nowrap;font-size:11px;margin-left:auto;padding-right:6px}.selected{background:var(--vscode-list-inactiveSelectionBackground)}summary{display:flex;align-items:center;gap:5px;padding:1px 8px;min-height:24px;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}.chevron{display:flex;width:12px}.chevron svg{width:12px;height:12px}details[open]>summary .chevron{transform:rotate(90deg)}.category-label{padding:2px 0;flex:1}.requested{flex-wrap:wrap;border-left:2px solid var(--vscode-editorWarning-foreground);background:color-mix(in srgb,var(--vscode-editorWarning-foreground) 8%,transparent)}.requested .record{font-weight:600;flex:1}.request-context{width:100%;font-size:11px;opacity:.8;padding:0 8px 6px 25px;overflow-wrap:anywhere}.record-row{display:flex;padding-left:28px;align-items:center}.record{min-width:0;padding:3px 4px}.open{padding:3px 8px;display:flex}.new-session{margin-top:6px}.welcome{padding:8px 12px;margin:0}.welcome-action{padding:6px 12px}body:has(#session-entry:not([hidden])) .new-session{display:none}#session-entry{padding:4px 8px;margin-top:6px}#session-entry[hidden]{display:none}.name-row{display:flex;align-items:center;gap:4px}#session-name{min-width:0;width:100%;font:inherit;padding:4px 6px;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);outline:none}#session-name:focus{border-color:var(--vscode-focusBorder)}#session-error{color:var(--vscode-errorForeground);font-size:11px}#session-entry button{padding:4px;display:flex}' +
      '</style></head><body><nav id="sessions" aria-label="CoBrowse sessions">' + renderSessions(model.getChildren(), selected) + '</nav><form id="session-entry" hidden><div class="name-row"><span data-name-icon="session">' + icon('layers') + '</span><span data-name-icon="browser" hidden>' + icon('browser') + '</span><input id="session-name" aria-label="Session name" aria-describedby="session-error" placeholder="Session name" autocomplete="off"></div><div id="session-error" role="status" aria-live="polite"></div></form><script nonce="' + nonce + '">' +
      'const api=acquireVsCodeApi();(' + sessionEntry.toString() + ')(api);(' + browserDragDrop.toString() + ')(api);document.addEventListener("keydown",e=>{if(!["ArrowDown","ArrowUp","Home","End","ArrowLeft","ArrowRight"].includes(e.key))return;const items=[...document.querySelectorAll("button,summary")].filter(n=>n.getClientRects().length),index=items.indexOf(document.activeElement);if(index<0)return;e.preventDefault();const detail=document.activeElement.closest("details");if(e.key==="ArrowRight"){if(detail)detail.open=true;}else if(e.key==="ArrowLeft"){if(detail){if(document.activeElement===detail.querySelector("summary"))detail.open=false;else detail.querySelector("summary").focus();}}else{const next=e.key==="Home"?0:e.key==="End"?items.length-1:Math.max(0,Math.min(items.length-1,index+(e.key==="ArrowDown"?1:-1)));items[next]?.focus();}});document.addEventListener("click",e=>{const b=e.target.closest("button[data-command]");if(b){e.stopPropagation();api.postMessage({command:b.dataset.command,id:b.dataset.id});}});let renderRevision=0;window.addEventListener("message",e=>{if(e.data.type==="render"&&Number.isSafeInteger(e.data.revision)){if(e.data.revision<=renderRevision)return;renderRevision=e.data.revision;}if(e.data.type==="collapse"){document.querySelectorAll("details").forEach(d=>d.open=false);return;}if(e.data.type!=="render")return;const focus=document.hasFocus()?document.activeElement:undefined,focusId=focus?.dataset.id,focusCommand=focus?.dataset.command,focusKey=focus?.tagName==="SUMMARY"?focus.parentElement.dataset.key:undefined;const y=scrollY,opened=new Map([...document.querySelectorAll("details[data-key]")].map(d=>[d.dataset.key,d.open]));document.getElementById("sessions").innerHTML=e.data.body;document.querySelectorAll("details[data-key]").forEach(d=>d.open=opened.get(d.dataset.key)||false);const selected=[...document.querySelectorAll("[data-id]")].find(n=>n.dataset.id===e.data.selected);if(selected&&e.data.reveal){for(let p=selected.parentElement;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;}if(focus){const restored=[...document.querySelectorAll("[data-id]")].find(n=>n.dataset.id===focusId&&n.dataset.command===focusCommand)||[...document.querySelectorAll("details[data-key]")].find(n=>n.dataset.key===focusKey)?.querySelector("summary");restored?.focus({preventScroll:true});}scrollTo(0,y);if(selected&&e.data.reveal)selected.scrollIntoView({block:"nearest"});});' +
      'api.postMessage({command: "ready"});</script></body></html>';
    view.webview.onDidReceiveMessage(async message => {
      if (message?.command === 'ready') { ready = true;render();updates.ready();if (pendingEntry) { pendingEntry = false; await view.webview.postMessage({ type: 'begin-session' }); } return; }
      if (!['select', 'open', 'reload', 'move-browser', 'rename-session', 'rename-browser', 'create-session', 'open-browser', 'review-request'].includes(message?.command)) return;
      try {
        const result = await dispatch(message);
        if (['create-session','rename-session','rename-browser'].includes(message.command)) await view.webview.postMessage({ type: 'session-created', error: result?.error });
      } catch (error) {
        if (['create-session','rename-session','rename-browser'].includes(message.command)) await view.webview.postMessage({ type: 'session-created', error: error.message==='duplicate_session_name'?'A session with this name already exists.':'Could not save the session. Try again.' });
        else await vscode.window.showWarningMessage('CoBrowse could not complete that action. Try selecting the current item again.');
      }
    }, undefined, context.subscriptions);
    render();
  } };
  context.subscriptions.push(vscode.window.registerWebviewViewProvider('cobrowse.sessions', provider));
  return { refresh: render,
    async beginSession() { pendingEntry = true; await vscode.commands.executeCommand('cobrowse.sessions.focus'); if (ready) { pendingEntry = false; return view.webview.postMessage({ type: 'begin-session' }); } },
    get selectedId() { return selected; },
    async reveal(node) { selected = node.id; render(true); },
    collapseAll() { return view?.webview.postMessage({ type: 'collapse' }); },
  };
}

module.exports = { createSessionsView, renderSessions };
