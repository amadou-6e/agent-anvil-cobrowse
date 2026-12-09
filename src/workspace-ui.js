/** Native owner workspace: session discovery, bounded evidence and explicit sidebar consent. */
const crypto = require('node:crypto');
const {checkSessionName}=require('./session-name');
const { attribution, agentLabel } = require('./agent-attribution');
const { createSessionPersistence } = require('./session-persistence');
const workspaceStyle = require('node:fs').readFileSync(require('node:path').join(__dirname, 'workspace.css'), 'utf8');
const { WorkspaceState, site, tabLabel } = require('./workspace-state');
const { createBrowserRequests } = require('./browser-requests');
const { modes } = require('./permissions');
const { createBrowserDiagnostics } = require('./browser-diagnostics');
const { createNativeOpenings } = require('./native-openings');
const {createBrowserEditors}=require('./browser-editors');
const { createSessionsView } = require('./sessions-view');
const { createAgentOpening } = require('./agent-opening');
const { createGeneralSettings, settingsForm, settingsClient, style: settingsStyle } = require('./general-settings');
const collapseIcon = require('node:fs').readFileSync(require('node:path').join(__dirname,'..','media','collapse-all.svg'),'utf8');
const minimizeIcon = require('node:fs').readFileSync(require('node:path').join(__dirname,'..','media','chrome-minimize.svg'),'utf8');
const categories = ['browsers', 'connections', 'activity', 'captures', 'feedback', 'transfers'];
const inspectorCategories = [...categories, 'settings'];
const labels = { settings: 'Settings', browsers: 'Browser tabs', connections: 'Connections', activity: 'Activity', captures: 'Captures', feedback: 'Feedback', transfers: 'Login transfers' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Render only escaped text and fixed command buttons; page data never becomes markup. */
function facts(data) {
  return '<dl>' + Object.entries(data).map(([key, value]) => '<div><dt>' + escape(key) + '</dt><dd>' + escape(typeof value === 'object' ? JSON.stringify(value, null, 2) : value) + '</dd></div>').join('') + '</dl>';
}

/** Create a CSP-bound webview shell. Messages contain local record IDs, never scripts. */
function shell(body, selection = '') {
  const nonce = crypto.randomBytes(18).toString('hex');
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'nonce-' + nonce + '\'; script-src \'nonce-' + nonce + '\'"><style nonce="' + nonce + '">' + workspaceStyle + settingsStyle + '</style></head><body><main id="root">' + body + '</main><script nonce="' + nonce + '">const api=acquireVsCodeApi();let selection=' + JSON.stringify(selection) + ';(' + settingsClient.toString() + ')(api);document.addEventListener("click",e=>{const b=e.target.closest("button[data-command]");if(b)api.postMessage({command:b.dataset.command,id:b.dataset.id,category:b.dataset.category});});document.addEventListener("toggle",e=>{const d=e.target;if(d.matches("details.record-entry")&&d.open)api.postMessage({command:"select",id:d.dataset.key,category:document.querySelector("nav button[aria-current=true]")?.dataset.category});},true);document.addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.target);api.postMessage({command:"confirm",name:f.get("name"),session:f.get("session"),mode:f.get("mode")});});let renderRevision=0;window.addEventListener("message",e=>{if(e.data.type==="render"&&Number.isSafeInteger(e.data.revision)){if(e.data.revision<=renderRevision)return;renderRevision=e.data.revision;}if(e.data.type==="collapse"){document.querySelectorAll("details").forEach(d=>d.open=false);return;}if(e.data.type!=="render")return;const y=scrollY,opened=new Map([...document.querySelectorAll("details[data-key]")].map(d=>[d.dataset.key,d.open]));document.getElementById("root").innerHTML=e.data.body;if(selection===e.data.selection)document.querySelectorAll("details[data-key]").forEach(d=>{if(opened.has(d.dataset.key))d.open=opened.get(d.dataset.key)});selection=e.data.selection;scrollTo(0,y);});api.postMessage({command:"ready"});</script></body></html>';
}

/** Show decorative sample rows without implying loading or fabricated evidence. */
function emptyState(category) {
  const messages = {
    browsers: ['Room for a browser tab', 'Browser tabs added to this session will appear here.'],
    connections: ['A little quiet here', 'Agent connections will appear here when available.'],
    activity: ['The story starts here', 'Recorded activity will appear here when available.'],
    captures: ['Nothing in the frame yet', 'Available screenshots will appear here.'],
    feedback: ['Room for your thoughts', 'Feedback notes will appear here when available.'],
    transfers: ['No login transfers here yet', 'Login transfer progress will appear here when available.']
  };
  const message = messages[category];
  return '<section class="empty-state"><div class="ghost-list" aria-hidden="true"><div><i></i><span></span><b></b></div><div><i></i><span></span><b></b></div><div><i></i><span></span><b></b></div></div><h2>' + message[0] + '</h2><p>' + message[1] + '</p><small>No retained records in this section</small></section>';
}

/** Register native trees, sidebar permission negotiation and one editor per session. */
function createWorkspaceUI(vscode, context, sharing, {store} = {}) {
  const responsiveness=require('./responsiveness').createResponsiveness();context.subscriptions.push(responsiveness);
  const state = new WorkspaceState(store), panels = new Map(), bindings = new Map(), settingsNotices = new Map();
  const editorBindings=createBrowserEditors(vscode.window,bindings);context.subscriptions.push(editorBindings);
  const lifecycle = createBrowserDiagnostics({ tabs: () => vscode.window.browserTabs,
    responsiveness: () => responsiveness.snapshot(), identity: tab => {
      const native = bindings.get(tab), group = vscode.window.tabGroups?.all.find(g => g.tabs.includes(native));
      return { tab_id: state.tabs.get(tab)?.id, bound_editor_present: !!group, editor_group_column: group?.viewColumn };
    } });
  context.subscriptions.push(lifecycle);
  state.onAddressConflict=tab=>{void sharing.stopTab?.(tab);vscode.window.showWarningMessage('This address is already open in that session. The navigating tab was disconnected; use the existing browser or Reload.');};
  const changed = new vscode.EventEmitter();
  let setup, sidebar, disposed = false, busy = false;
  for (const tab of vscode.window.browserTabs) { state.track(tab); lifecycle.record('open_seen', tab, {code:'initial'}); }
  const persistence = createSessionPersistence(state, sharing);
  context.subscriptions.push(persistence);
  const membership=require('./browser-membership').createBrowserMembership(state,tab=>vscode.window.browserTabs.includes(tab),()=>refresh(),()=>vscode.window.showWarningMessage('CoBrowse could not save or restore this tab’s session membership. Existing access is unchanged.'));
  context.subscriptions.push(membership);
  const live = record => record?.live && vscode.window.browserTabs.includes(record.tab);
  const agentOpening = createAgentOpening(state, sharing, tab => !disposed && vscode.window.browserTabs.includes(tab), () => refresh(), lifecycle.inspect);
  const generalSettings = createGeneralSettings(vscode, context, state, agentOpening);
  context.subscriptions.push(agentOpening, generalSettings);
  const nativeBound=tab=>{
    if(!tab)return false;
    const editors=vscode.window.tabGroups?.all.flatMap(group=>group.tabs)||[];
    if(editors.includes(bindings.get(tab)))return true;
    const title=value=>String(value.title).replace(/\s+\(https?:\/\/[^)]*\)$/, '');
    const unbound=vscode.window.browserTabs.filter(other=>title(other)===title(tab)&&!editors.includes(bindings.get(other)));
    const candidates=editors.filter(editor=>editor.input===undefined&&editor.label===title(tab)&&![...bindings].some(([other,bound])=>other!==tab&&bound===editor&&vscode.window.browserTabs.includes(other)));
    if(unbound.length===1&&unbound[0]===tab&&candidates.length===1)return true;
    return false;
  };
  const openings=createNativeOpenings({listed:tab=>!disposed&&vscode.window.browserTabs.includes(tab),
    eligible:tab=>!!site(tab.url)&&setup?.record.tab!==tab&&!browserRequests.hasPendingTab(state.tabs.get(tab)?.id)&&!state.tabs.get(tab)?.session&&!sharing.inspect?.(tab)&&!sharing.hasAccessDecision?.(tab),
    duplicate:tab=>state.existing(tab.url,other=>other!==tab&&vscode.window.browserTabs.includes(other)&&nativeBound(other),state.openingSessions.get(tab))?.tab,
    bound:nativeBound,close:tab=>{const candidate=state.existing(tab.url,other=>other!==tab&&vscode.window.browserTabs.includes(other)&&nativeBound(other),state.openingSessions.get(tab));lifecycle.record('dup_decision',tab,{code:'close_new',candidate:lifecycle.generation(candidate?.tab)});return lifecycle.close(tab,()=>tab.close());},
    reveal:tab=>reveal(state.tabs.get(tab)),warn:()=>vscode.window.showWarningMessage('CoBrowse could not confirm closing a duplicate browser. Its entry was preserved; check the native editor before retrying.')});
  context.subscriptions.push(openings);
  const browserRequests = createBrowserRequests(state, sharing, vscode.window, request => {
    refresh();
    if (request?.session) void syncTree(state.sessions.get(request.session), 'browsers', request.id);
    else if (request) void tree.reveal({ id: request.id });
  },tab=>reveal(state.tabs.get(tab)),operation=>openings.run(operation));
  context.subscriptions.push(browserRequests);
  const requestRows = sessionId => browserRequests.pending(sessionId).map(request => ({ id: request.id, label: request.targetId ? 'Existing tab / ' + request.targetId.slice(0,8) + ' - ' + request.targetTitle : request.title, request,
    description: 'Requested', fields: { State: 'Requested by agent / ' + request.state, ...(request.targetId ? {Target:'Existing tab', 'Native title':request.targetTitle,Port:request.targetPort, 'Tab reference':request.targetId, 'Request title':request.title} : {}), Site: site(request.url), 'Requested access': request.mode === 'none' ? 'Not shared' : modes[request.mode].label, Reason: request.reason, Identity: 'Authenticated local transport; agent identity not verified' } }));
  async function reviewRequest(id) {
    await browserRequests.review(id, async request => {
      const address = new URL(request.url);
      const requestedSession = request.session && state.sessions.get(request.session);
      if (request.session && !requestedSession) {
        vscode.window.showWarningMessage('The requested CoBrowse session is no longer available. No browser was attached.');
        return;
      }
      const choice = await vscode.window.showQuickPick([
        ...['none', ...Object.keys(modes)].map(mode => ({ label: 'Approve · ' + (mode === 'none' ? 'Not shared' : modes[mode].label), mode,
          description: mode === request.mode ? 'Requested by agent' : undefined, detail: mode === 'none' ? 'Assign only; no agent access.' : modes[mode].description })),
        { label: 'Decline request', decline: true },
      ], { title: 'Agent browser request · ' + (requestedSession ? requestedSession.name + ' · ' : '') + address.origin, placeHolder: (request.target ? 'Existing tab: ' : '') + request.title + ' — ' + address.pathname.slice(0, 120) + ' · ' + request.reason });
      if (!choice || choice.decline) return choice;
      if (requestedSession) return { session: requestedSession.id, mode: choice.mode };
      if (!state.sessions.size) {
        const name = await vscode.window.showInputBox({ title: 'Name the session for this browser', validateInput: value => !value.trim() || value.length > 80 ? 'Enter a name of 1–80 characters.' : undefined });
        if (!name?.trim()) return;
        return { session: state.create(name).id, mode: choice.mode };
      }
      const target = await vscode.window.showQuickPick([...state.sessions.values()].map(session => ({ label: session.name, session: session.id,
        description: request.session === session.id ? 'Requested session' : undefined })), { title: 'Assign approved browser to session', placeHolder: 'Choose the session for this tab, or Escape to cancel.' });
      return target ? { session: target.session, mode: choice.mode } : undefined;
    });
    if (disposed) return;
    const result = browserRequests.status(id);
    if (result.state === 'approved') {
      const session = state.sessions.get(result.session_id);
      if (session) await syncTree(session, 'browsers', result.tab_id);
    } else if (['failed', 'opened_unshared'].includes(result.state)) {
      vscode.window.showWarningMessage('CoBrowse could not attach the requested browser. ' + (result.guidance || 'The tab may have changed, failed to load, or received another access decision. Review its current state before requesting it again.'));
    }
  }
  const bindActive=()=>editorBindings.bindActive();
  bindActive();
  const data = record => persistence.data(record, live(record));
  /** Build rows from currently retained evidence, never fabricate a historical record. */
  function rows(session, category) {
    const records = state.records(session);
    if (category === 'browsers') return [...requestRows(session.id), ...records.filter(live).map(r => ({ id: r.id, label: tabLabel(r), record: r, fields: { Site: r.visits.at(-1)?.origin || 'Unavailable', Browser: live(r) ? 'Open' : 'Closed', Access: data(r)?.mode ? modes[data(r).mode].label : 'Not shared / ended', Recording: data(r)?.recording ? 'On' : 'Off', Inheritance: data(r)?.inheritance ? 'On' : 'Off', 'Origin visit records': r.visits.length, 'Parent lineage': r.parent ? (state.find(r.parent)?.title || 'Closed parent') + ' / ' + r.lineageEvidence : 'Unknown / no verified source', Children: records.filter(child => live(child) && child.parent === r.id).map(child => child.title).join(', ') || 'None' } }))];
    const result = [];
    if (category === 'transfers') return records.flatMap(r => (r.transfers || []).map(run => ({id:run.id,label:'Transfer / '+run.stage,record:r,fields:run})));
    for (const r of records) {
      const snapshot = data(r);
      if (!snapshot) continue;
      if (category === 'connections') {
        const groups = new Map();
        for (const connection of snapshot.connections || []) {
          const agent = attribution(connection.agent);
          const key = agent ? crypto.createHash('sha256').update(JSON.stringify([agent.bridge || connection.id, agent.client, agent.session || ''])).digest('hex').slice(0, 20) : 'bridge';
          if (!groups.has(key)) groups.set(key, { agent, connections: [] });
          groups.get(key).connections.push(connection);
        }
        for (const [key, group] of groups) {
          const ids = new Set(group.connections.map(c => c.id)), agent = group.agent;
          result.push({ id: r.id + ':' + key, label: agent ? agentLabel(agent) : 'Local bridge / ' + (r.title || 'Browser tab'), record: r,
            fields: { Identity: agent ? 'Client-reported; not verified' : 'Unknown; authenticated local transport does not identify an agent',
              ...(agent ? { Client: agent.client, 'Client version': agent.version || 'Not supplied', 'Agent session': agent.session || 'Not supplied',
                'Session label': agent.label || 'Not supplied', 'MCP connection': agent.bridge || 'Not supplied' } : {}),
              State: group.connections.some(c => c.state === 'Connected') ? 'Connected' : 'Idle', Transports: group.connections.length },
            requests: snapshot.requests?.filter(request => ids.has(request.connection)) });
        }
        continue;
      }
      const source = category === 'connections' ? snapshot.connections : category === 'activity' || category === 'captures' ? snapshot.activity?.events : category === 'feedback' ? snapshot.feedback?.feedback : [];
      for (const entry of source || []) {
        if (category === 'captures' && entry.status !== 'captured') continue;
        const id = r.id + ':' + (entry.id || entry.sequence);
        const fields = category === 'connections' ? { Connection: entry.id, Identity: entry.identity, ...(entry.agent ? { Client: entry.agent.client, 'Client version': entry.agent.version || 'Not supplied', 'Agent session': entry.agent.session || 'Not supplied', 'Session label': entry.agent.label || 'Not supplied', 'MCP connection': entry.agent.bridge || 'Not supplied', Verification: 'Client-reported; not verified' } : {}), State: entry.state } : category === 'feedback' ? {Note:entry.note,Time:entry.time,Site:site(entry.origin),Selection:entry.kind === 'area' ? 'Area' : 'Element',...(entry.kind === 'area' ? {Screenshot:entry.imageStatus || 'Not retained',Area:'(' + Math.round(entry.rect.x) + ', ' + Math.round(entry.rect.y) + ') · ' + Math.round(entry.rect.width) + ' × ' + Math.round(entry.rect.height) + ' CSS px'} : {Element:entry.element?.tag,Label:entry.element?.label}),'Context gap':entry.context?.historyGap ? 'Yes' : 'No'} : entry;
        result.push({ id, label: category === 'connections' ? agentLabel(entry.agent) + (entry.agent ? '' : ' / ' + entry.id.slice(0, 8)) : category === 'feedback' ? entry.note.slice(0, 80) : category === 'captures' ? 'Capture / event ' + entry.sequence : 'Event ' + entry.sequence + ' / ' + entry.status, record: r, fields, requests: category === 'connections' ? snapshot.requests?.filter(a => a.connection === entry.id) : undefined, sequence: entry.sequence, captureKey: entry.id });
      }
    }
    return result;
  }
  function control(command, id, text, category) { return '<button data-command="' + command + '" data-id="' + escape(id) + '"' + (category ? ' data-category="' + category + '"' : '') + '>' + escape(text) + '</button>'; }
  function inspectorBody(session) {
    const records = session.category === 'settings' ? [] : rows(session, session.category), selected = session.selected;
    let html = '<h1>' + escape(session.name) + '</h1><p>' + (state.records(session).some(live) ? 'Open browser tabs in this window' : 'No open browser tabs in this window') + '</p><nav>' + inspectorCategories.map(c => '<button aria-current="' + (session.category === c) + '" data-command="category" data-category="' + c + '">' + labels[c] + '</button>').join('') + '</nav>' + (session.category === 'settings' ? '' : '<div class="inspector-tools"><button data-command="clear">Clear session history</button><button data-command="collapse" title="Collapse all entries" aria-label="Collapse all entries">' + collapseIcon + '</button></div>');
    if (persistence.error) html += '<p role="status">History could not be saved. Keep this window open and retry, or clear old session history if storage is full.</p>';
    if (session.category === 'settings') return html + settingsForm(agentOpening.sessionSettings(session.id), session.name, settingsNotices.get(session.id));
    if (!records.length) return html + emptyState(session.category);
    html += '<div class="record-columns" aria-hidden="true"><span>Name</span><span>Status / context</span><span>Reference</span></div>';
    for (const row of records) {
      const status = row.fields.Access || row.fields.State || row.fields.stage || row.fields.status || 'Retained record';
      html += '<details class="record-entry' + (row.request ? ' requested-browser' : '') + '" data-key="' + escape(row.id) + '" ' + ((!selected && row === records[0]) || selected === row.id ? 'open' : '') + '><summary><span class="record-name">' + escape(row.label) + '</span><span class="record-status">' + escape(status) + '</span><span class="record-id">' + escape(row.id.slice(-8)) + '</span></summary><section>';
      if (session.category === 'browsers' && live(row.record)) html += control('open', row.record.id, 'Open browser') + control('reload',row.record.id,'Reload') + control('permissions', row.record.id, 'Change permissions') + control('end', row.record.id, 'End access');
      html += facts(row.fields);
      if (row.request) html += control('review-request', row.request.id, 'Review browser request');
      if (session.category === 'browsers' && row.record) {
        html += '<details data-key="visits:' + escape(row.id) + '"><summary>Navigation origin history</summary><section>' + row.record.visits.map(v => '<p>' + escape(v.time + ' / ' + v.origin) + '</p>').join('') + '<small>Origin changes only; this is not a full page-navigation log.</small></section></details>';
        if (row.record.parent) html += control('select', row.record.parent, 'Inspect parent browser', 'browsers');
        for (const child of state.records(session).filter(r => live(r) && r.parent === row.record.id)) html += control('select', child.id, 'Inspect child: ' + child.title, 'browsers');
      }
      if (session.category === 'connections') html += '<h3>Requests</h3>' + (row.requests?.length ? row.requests.map(request => '<details data-key="' + escape(request.id) + '"><summary>' + escape(request.operation + ' / ' + request.outcome) + '</summary><section>' + facts({Time:request.time,Operation:request.operation,Outcome:request.outcome,'Agent identity':agentLabel(request.agent),'Agent session':attribution(request.agent)?.session || 'Not supplied',Verification:request.agent ? 'Client-reported; not verified' : 'Unknown; transport token is not an agent identity'}) + '</section></details>').join('') : '<p>No retained requests.</p>');
      if (session.category === 'activity') html += control('select', row.id, 'Inspect retained capture', 'captures');
      if (session.category === 'feedback' && row.fields.Selection === 'Area') {
        const image = persistence.image(row.record, 'feedback:' + (row.captureKey || row.sequence), row.sequence);
        if (image?.mimeType === 'image/png' && typeof image.data === 'string' && image.data.length <= 1024 * 1024 && /^[A-Za-z0-9+/=]+$/.test(image.data)) html += '<img alt="Selected feedback area" style="max-width:100%;height:auto" src="data:image/png;base64,' + image.data + '">';
      }
      if (session.category === 'captures') {
        const image = persistence.image(row.record, row.captureKey, row.sequence);
        if (image?.mimeType === 'image/png' && typeof image.data === 'string' && image.data.length <= 16 * 1024 * 1024 && /^[A-Za-z0-9+/=]+$/.test(image.data)) html += '<details class="capture-preview" open><summary title="Minimize or expand image" aria-label="Minimize or expand image">' + minimizeIcon + '</summary><img alt="Retained capture from event ' + row.sequence + '" src="data:image/png;base64,' + image.data + '"></details>';

      }
      html += '</section></details>';
    }
    return html;
  }
  /** Refresh only changed evidence; opening diagnostics never performs CDP operations. */
  function refresh() {
    const started=responsiveness.now();
    try{renderRefresh();}finally{responsiveness.record('refresh',responsiveness.now()-started);}
  }
  function renderRefresh() {
    if (disposed) return;
    for (const record of state.tabs.values()) if (record.live && !vscode.window.browserTabs.includes(record.tab)) lifecycle.record('reconcile_removed', record.tab);
    state.reconcile(vscode.window.browserTabs);
    for(const tab of vscode.window.browserTabs){state.track(tab);editorBindings.remember(tab);}
    membership.sync();
    const started=responsiveness.now();
    try{persistence.sync();}finally{responsiveness.record('persistence',responsiveness.now()-started);}
    bindActive();
    for (const [id, panel] of panels) {
      const session = state.sessions.get(id), body = inspectorBody(session);panel.title=session.name;
      panel.updates.offer({type:'render',body,selection:session.id+':'+session.category+':'+session.selected},body);
    }
    changed.fire();
    tree.refresh();
    const tab = vscode.window.activeBrowserTab, record = tab && state.track(tab);
    // Resolve late registry entries and late inspector notifications against the
    // actual active browser; an active inspector has no activeBrowserTab.
    const browserSelection = record && (record.session ? record.session + ':browsers:' + record.id : record.id);
    if (record && tree.selectedId !== browserSelection) {
      queueMicrotask(() => {
        if (disposed || vscode.window.activeBrowserTab !== tab) return;
        const session = state.sessions.get(record.session);
        if (session) void syncTree(session, 'browsers', record.id);
        else void tree.reveal({ id: record.id }).catch(() => {});
      });
    }
    void vscode.commands.executeCommand('setContext', 'cobrowse.sessionConnected', !!record?.session);
    void vscode.commands.executeCommand('setContext', 'cobrowse.hasBrowsers', vscode.window.browserTabs.length > 0);
    void vscode.commands.executeCommand('setContext', 'cobrowse.hasSessions', state.sessions.size > 0);
  }
  async function inspect(session, category, id) {
    if (category && inspectorCategories.includes(category)) { if (session.category !== category) session.selected = undefined; session.category = category; }
    if (id) session.selected = id;
    let panel = panels.get(session.id);
    if (!panel) {
      panel = vscode.window.createWebviewPanel('cobrowse.inspector', session.name, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [] });
      panel.updates=require('./webview-updates').createWebviewUpdates(message=>panel.webview.postMessage(message));
      panel.webview.html = shell(inspectorBody(session), session.id + ':' + session.category + ':' + session.selected);
      panels.set(session.id, panel);
      panel.onDidDispose(() => {panel.updates.dispose();panels.delete(session.id);});
      if(panel.onDidChangeViewState)panel.onDidChangeViewState(()=>{if(panel.active && !vscode.window.activeBrowserTab)void syncTree(session,session.category,session.selected);});
      panel.webview.onDidReceiveMessage(async message => {
        if (!message || typeof message.command !== 'string') return;
        if(message.command==='ready'){refresh();panel.updates.ready();return;}
        try {
          if (message.command === 'save-session-settings') {
            try { agentOpening.configureSession(session.id, message.value); settingsNotices.set(session.id, 'Session settings saved.'); }
            catch (_) { settingsNotices.set(session.id, 'Not saved. Check the access level and try again.'); }
            refresh(); return;
          }
          if(message.command==='clear'){const confirmed=await vscode.window.showWarningMessage('Clear saved activity, screenshots, feedback and connection history for this session in every window? Browser tabs and sharing permissions stay unchanged.',{modal:true},'Clear history');if(confirmed==='Clear history'){await persistence.clear(session);session.selected=undefined;refresh();}return;}
          if(message.command==='collapse'){await panel.webview.postMessage({type:'collapse'});return;}
          if (message.command === 'review-request' && browserRequests.pending(session.id).some(request => request.id === message.id)) { await reviewRequest(message.id); return; }
          if (['category', 'select'].includes(message.command) && inspectorCategories.includes(message.category)) { session.category = message.category; session.selected = message.id; refresh(); void syncTree(session,session.category,session.selected); return; }
          const r = state.records(session).find(r => r.id === message.id);
          if (!live(r)) return;
          if (message.command === 'reload') await reload(r);
          if (message.command === 'open') await reveal(r);
          if (message.command === 'permissions') await beginSetup(r.tab, 'existing', session.id);
          if (message.command === 'end') await disconnect(r);
        } catch (_) { vscode.window.showWarningMessage('CoBrowse action could not complete. Observe the current state before retrying.'); }
      }, undefined, context.subscriptions);
    } else panel.reveal();
    refresh();
    void syncTree(session,session.category,session.selected);
  }
  /** Expand the selected record's ancestors and reveal it without stealing editor focus. */
  async function syncTree(session,category,id){
    const roots=provider.getChildren();
    const root=roots.find(n=>n.id===session.id);if(!root)return;
    const branch=roots.find(n=>n.session===session&&n.category===category);
    const target=id&&branch?.children().find(n=>n.selected===id);
    await tree.reveal(target||branch||root,{select:true,focus:false,expand:true}).catch(()=>{});
  }
  /** Focus the exact native editor binding; never duplicate an ambiguous browser by URL. */
  let revealTail=Promise.resolve(), revealPending=0;
  function reveal(record){
    if(disposed||revealPending>=20)return Promise.resolve(false);
    revealPending++;const result=revealTail.then(()=>revealNow(record));
    revealTail=result.catch(()=>{}).finally(()=>{revealPending--;});return result;
  }
  async function revealNow(record) {
    const started=responsiveness.now(), corr=lifecycle.revealStarted(record?.tab);let succeeded=false;
    try{succeeded=await revealNative(record);return succeeded;}finally{responsiveness.record('open',responsiveness.now()-started,succeeded);lifecycle.revealFinished(record?.tab,corr,succeeded);}
  }
  async function revealNative(record) {
    if (disposed||!live(record)) return false;
    bindActive();
    const native=editorBindings.candidate(record.tab);
    if(editorBindings.verified(record.tab,native)&&vscode.window.activeBrowserTab===record.tab&&vscode.window.tabGroups.activeTabGroup?.activeTab===native){editorBindings.confirm(record.tab,native);return true;}
    const group = vscode.window.tabGroups.all.find(g => g.tabs.includes(native));
    if (!group || group.viewColumn < 1 || group.viewColumn > 9) { vscode.window.showInformationMessage('Select this browser editor once so CoBrowse can bind its native editor identity. No duplicate browser was opened.'); return false; }
    const commands = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth'];
    await vscode.commands.executeCommand('workbench.action.focus' + commands[group.viewColumn - 1] + 'EditorGroup');
    const waitFor=async check=>{const end=Date.now()+750;while(!disposed&&live(record)&&!check()&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,25));return !disposed&&live(record)&&check();};
    if(!await waitFor(()=>vscode.window.tabGroups.activeTabGroup===group)){if(!disposed)vscode.window.showWarningMessage('CoBrowse could not focus this browser. Select its editor tab once, then try Open again.');return false;}
    const index = group.tabs.indexOf(native);
    if (index >= 0 && live(record)) {
      await vscode.commands.executeCommand('workbench.action.openEditorAtIndex', index);
      if(await waitFor(()=>vscode.window.activeBrowserTab===record.tab&&group.activeTab===native)){editorBindings.confirm(record.tab,native);return true;}
    }

    if(!disposed)vscode.window.showWarningMessage('CoBrowse could not focus this browser. Select its editor tab once, then try Open again.');
    return false;
  }
  async function reload(record){if(!live(record))return;const result=await lifecycle.inspect(record.tab,4000,undefined,true);if(result.state==='failed')vscode.window.showWarningMessage('Browser reload failed: '+result.error_code);else if(result.state!=='loaded')vscode.window.showWarningMessage('Reload requested; loading could not be verified yet.');refresh();}
  async function target() {
    const active = vscode.window.activeBrowserTab;
    if (active) return active;
    const choice = await vscode.window.showQuickPick(vscode.window.browserTabs.map(tab => ({ label: tab.title || 'Browser tab', description: site(tab.url), tab })), { title: 'CoBrowse: choose browser' });
    return choice?.tab;
  }
  /** Revoke before changing membership; preserve the old session's retained evidence. */
  async function disconnect(record) {
    if(!live(record))return;
    persistence.beforeEnd(record.tab);
    await sharing.stopTab(record.tab);
    await membership.beforeDetach(record.tab);
    let fresh;
    try{fresh=state.detach(record);}finally{membership.afterDetach(record.tab);}
    if(setup?.record===record){setup=undefined;renderSetup();}
    refresh();return fresh;
  }
  /** Owner drag/drop moves membership only; destination sharing needs fresh consent. */
  async function moveBrowser(id,destination) {
    if(busy)return;
    const record=state.find(id),session=destination?state.sessions.get(destination):undefined;
    if(!live(record)||(destination&&!session)||record.session===session?.id)return;
    let reservation;
    busy=true;
    try{
      if(session)reservation=state.reserve(session,record.tab.url,record);
      const fresh=await disconnect(record);
      if(!live(fresh))return;
      if(session)state.attach(session,fresh,reservation);
    }finally{if(reservation&&!reservation.committed)reservation.release();busy=false;refresh();}
    if(session)await beginSetup(record.tab,'existing',session.id);
  }
  /** Bind sidebar setup to one live tab and origin; cancellation never changes a grant. */
  async function beginSetup(tab, kind, session) {
    if (busy) return;
    if (!tab) tab = await target();
    if (!tab || !vscode.window.browserTabs.includes(tab) || !site(tab.url)) return;
    setup = { record: state.track(tab), kind, session, origin: site(tab.url) };
    await vscode.commands.executeCommand('setContext', 'cobrowse.setup', true);
    await vscode.commands.executeCommand('cobrowse.setup.focus');
    renderSetup();
  }
  function renderSetup() {
    if (!sidebar) return;
    if (!setup) { sidebar.webview.html = shell('<p>Choose Connect to new/existing session from the browser toolbar or status bar.</p>'); return; }
    const choices = [...state.sessions.values()];
    const html = '<h2>' + (setup.kind === 'new' ? 'New session' : 'Existing session') + '</h2><p>' + escape(setup.record.title) + '</p><small>' + escape(setup.origin) + '</small><form>' + (setup.kind === 'new' ? '<label>Session name<input name="name" type="text" maxlength="80" required></label>' : '<label>Connect to<select name="session" required><option value="">' + (choices.length ? 'Choose a session' : 'No sessions yet: create a new session') + '</option>' + choices.map(s => '<option value="' + s.id + '" ' + (setup.session === s.id ? 'selected' : '') + '>' + escape(s.name) + '</option>').join('') + '</select></label>') + '<fieldset><legend>Sharing permission for this tab</legend><label><input type="radio" name="mode" value="none" required>Not shared<small>Group with this session only.</small></label>' + Object.entries(modes).map(([mode, d]) => '<label><input type="radio" name="mode" value="' + mode + '" required>' + escape(d.label) + '<small>' + escape(d.description) + '</small></label>').join('') + '</fieldset><p>Shared tabs automatically record clicks, navigation and screenshots, which can include visible personal information. Child inheritance still requires an explicit choice. End access to stop recording.</p><button type="submit">Confirm connection</button><button type="button" data-command="cancel">Cancel</button></form>';
    sidebar.webview.html = shell(html);
  }
  const setupProvider = { resolveWebviewView(view) {
    sidebar = view; view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.onDidReceiveMessage(async m => {
      if (m?.command === 'cancel') { setup = undefined; renderSetup(); void vscode.commands.executeCommand('setContext', 'cobrowse.setup', false); return; }
      const pending = setup;
      if (m?.command !== 'confirm' || !pending || busy || !['none', ...Object.keys(modes)].includes(m.mode)) return;
      const { record, origin } = pending;
      const valid = () => setup === pending && live(record) && site(record.tab.url) === origin;
      let session = state.sessions.get(m.session);
      if (!valid() || (pending.kind !== 'new' && !session)) return;
      if (record.session && record.session !== session?.id) { vscode.window.showWarningMessage('This browser already belongs to a session. Inspect its existing session instead.'); return; }
      if (pending.kind === 'new' && (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 80 || state.sessions.size >= 100)) return;
      busy = true;let reservation;
      try {
        if(pending.kind==='new')checkSessionName(state.store?state.store.catalog().sessions:state.sessions.values(),m.name);
        if(session&&!record.session)reservation=state.reserve(session,record.tab.url,record);
        if (sharing.inspect(record.tab)?.mode !== m.mode) await sharing.grantForOwner(record.tab, m.mode, origin, valid);
        if (!valid()) return;
        if(pending.kind==='new'){try{session=state.create(m.name);}catch(error){if(error.message==='duplicate_session_name')await sharing.stopTab?.(record.tab);throw error;}}
        state.attach(session, record,reservation); setup = undefined; renderSetup();
        await vscode.commands.executeCommand('setContext', 'cobrowse.setup', false);
        await inspect(session, 'browsers', record.id);
        // A tree-navigation failure must not report a successfully attached grant as failed.
        await tree.reveal(provider.getChildren().find(node => node.id === session.id), { expand: 1, select: true, focus: false }).catch(() => {});
      } catch (error) { vscode.window.showWarningMessage(error.message==='duplicate_session_name'?'A session with this name already exists.':error.message==='duplicate_session_address'?'This session already has this address. Use the existing browser or Reload.':'CoBrowse connection did not complete. Check current permissions before retrying.'); }
      finally { if(reservation&&!reservation.committed)reservation.release();busy = false; refresh(); }
    }, undefined, context.subscriptions);
    renderSetup();
  } };
  const provider = {
    onDidChangeTreeData: changed.event,
    getParent(node) {
      const roots = provider.getChildren();
      if (!node.session) return node.record ? roots.find(root => root.id === 'unassigned') : undefined;
      return node.selected ? roots.find(category => category.session === node.session && category.category === node.category) : undefined;
    },
    getChildren(node) {
      if (node?.children) return node.children();
      if (node) return [];
      const unassigned = [...requestRows(undefined), ...[...state.tabs.values()].filter(r => live(r) && !r.session).map(r => ({ id: r.id, label: r.title || 'Browser tab', description: r.port, record: r }))];
      const sessions = [...state.sessions.values()].flatMap(session => {
        const count = state.records(session).filter(live).length;
        // Session headings are always-visible leaves: no disclosure arrow.
        // Their categories remain independent expandable rows below the heading.
        return [
          { id: session.id, label: session.name, description: count + (count === 1 ? ' open tab' : ' open tabs'), session },
          ...categories.map(category => ({
            id: session.id + ':' + category, label: labels[category], description: category === 'browsers' && browserRequests.pending(session.id).length ? state.records(session).filter(live).length + ' + ' + browserRequests.pending(session.id).length + ' requested' : String(rows(session, category).length), session, category,
            children: () => rows(session, category).slice(0, 100).map(row => ({
              id: session.id + ':' + category + ':' + row.id, label: category === 'browsers' ? row.record?.title || row.label : row.label, description: row.request ? 'Requested' : category === 'browsers' ? row.record?.port : undefined, request: row.request, session, category,
              selected: row.id, record: category === 'browsers' ? row.record : undefined,
            })),
          })),
        ];
      });
      if (!unassigned.length && !sessions.length) return [];
      return [...((unassigned.length||sessions.length) ? [{ id: 'unassigned', label: 'Open / not connected', children: () => unassigned }] : []), ...sessions];
    }
  };
  const findNode = id => {
    const roots = provider.getChildren();
    return roots.find(node => node.id === id) || roots.flatMap(node => node.children?.() || []).find(node => node.id === id);
  };
  const tree = createSessionsView(vscode, context, provider, async message => {
    if(message.command==='rename-browser'){const record=state.find(message.id);if(!live(record))throw Error('session_unavailable');state.renameBrowser(message.id,message.name);refresh();renderSetup();return {};}
    if(message.command==='move-browser')return moveBrowser(message.id,message.session);
    if(message.command==='rename-session'){state.rename(message.id,message.name);refresh();renderSetup();return {};}
    if (message.command === 'create-session') {
      const name = message.name;
      if (typeof name !== 'string' || !name.trim()) return { error: 'Enter a session name.' };
      if (name.length > 80) return { error: 'Use at most 80 characters.' };
      if (state.sessions.size >= 100) return { error: 'This window can hold up to 100 sessions.' };
      const session = state.create(name); refresh();
      try { await inspect(session, 'browsers'); } catch (_) { /* The session already exists; do not invite a duplicate retry. */ }
      return {};
    }
    if (message.command === 'open-browser') return commands['cobrowse.openBrowser']();
    const node = findNode(message.id);
    if (!node) return;
    if (node.request && (message.command === 'review-request' || !node.session)) return reviewRequest(node.request.id);
    if(message.command==='reload')return reload(node.record);
    if (message.command === 'open' || !node.session && node.record) return reveal(node.record);
    if (node.session) return commands['cobrowse.inspect'](node);
  });
  const settingsTree = vscode.window.createTreeView('cobrowse.settings', { treeDataProvider: {
    getChildren: () => [
      { label: 'General settings', icon: 'settings-gear', command: 'cobrowse.generalSettings' },
      { label: 'Extension settings', icon: 'settings-gear', command: 'cobrowse.openSettings' },
      { label: 'Server connection', icon: 'plug', command: 'anvilBrowserState.connect' },
    ],
    getTreeItem(node) {
      const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.None);
      item.iconPath = new vscode.ThemeIcon(node.icon);
      item.command = { command: node.command, title: node.label };
      return item;
    },
  } });
  context.subscriptions.push(settingsTree, changed, vscode.window.registerWebviewViewProvider('cobrowse.setup', setupProvider));
  const commands = {
    'cobrowse.generalSettings': () => generalSettings.open(),
    'cobrowse.collapseSessions': () => tree.collapseAll(),
    'cobrowse.openSettings': () => vscode.commands.executeCommand('workbench.action.openSettings', '@ext:anvil-local.browser-state-probe'),
    'cobrowse.newSession': () => tree.beginSession(),
    'cobrowse.openBrowser': async requested => {
      const url = typeof requested==='string'?requested:await vscode.window.showInputBox({title:'Open integrated browser',prompt:'Enter the website address. Opening it does not grant CoBrowse access.',placeHolder:'https://example.com',validateInput:value=>site(value)?undefined:'Enter an HTTP/HTTPS address without embedded credentials.'});
      if (!url || !site(url)) return;
      return openings.run(async()=>{
        const existing=state.existing(url,tab=>vscode.window.browserTabs.includes(tab));if(existing)return reveal(existing);
        const tab = await vscode.window.openBrowserTab(url,{background:false,preserveFocus:false});
        if(!disposed&&vscode.window.browserTabs.includes(tab)){state.track(tab);refresh();}
      });
    },
    'cobrowse.inspect': async node => { const r = node?.record || (vscode.window.activeBrowserTab && state.track(vscode.window.activeBrowserTab)); const s = node?.session || state.sessions.get(r?.session); if (s) await inspect(s, node?.category || 'browsers', node?.selected || r?.id); else await vscode.commands.executeCommand('cobrowse.sessions.focus'); },
    'cobrowse.browser.open': node => reveal(node?.record),
    'cobrowse.browser.reload': node => reload(state.find(node?.browserRecordId||node?.record?.id)),
    'cobrowse.browser.close': async node => {const record=state.find(node?.browserRecordId||node?.record?.id);if(!live(record))return;persistence.beforeEnd(record.tab);await lifecycle.close(record.tab,()=>record.tab.close());refresh();},
    'cobrowse.connectNew': () => beginSetup(undefined, 'new'),
    'cobrowse.connectExisting': () => beginSetup(undefined, 'existing'),
    'cobrowse.menu': async () => { const tab = await target(); if (!tab) return; const r = state.track(tab); const choice = await vscode.window.showQuickPick(r.session ? ['Inspect CoBrowse', 'Change permissions', 'End access'] : ['Connect to new session', 'Connect to existing session'], { title: 'CoBrowse' }); if (choice === 'Inspect CoBrowse') return inspect(state.sessions.get(r.session), 'browsers', r.id); if (choice === 'End access') return disconnect(r); if (choice) return beginSetup(tab, choice === 'Connect to new session' ? 'new' : 'existing', r.session); }
  };
  for (const [id, handler] of Object.entries(commands)) context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  sharing.useWorkspaceMenu('cobrowse.menu');
  const subscribe = (event, fn) => { if (event) context.subscriptions.push(event(fn)); };
  subscribe(vscode.window.onDidOpenBrowserTab, tab => {lifecycle.record('open_seen',tab);state.track(tab);editorBindings.remember(tab);openings.opened(tab);refresh();});
  subscribe(vscode.window.onDidChangeBrowserTabState, tab => {lifecycle.record('state_seen',tab);if(!vscode.window.browserTabs.includes(tab)||state.closedTabs.has(tab))return;state.track(tab);editorBindings.remember(tab);openings.changed(tab);refresh();});
  subscribe(vscode.window.onDidChangeActiveBrowserTab, () => {editorBindings.schedule();queueMicrotask(() => { if (!disposed) refresh(); });});
  subscribe(vscode.window.tabGroups?.onDidChangeTabs, ()=>editorBindings.schedule());
  subscribe(vscode.window.tabGroups?.onDidChangeTabGroups, ()=>editorBindings.schedule());
  subscribe(vscode.window.onDidCloseBrowserTab, tab => { membership.forget(tab);openings.closed(tab);lifecycle.closed(tab);persistence.beforeEnd(tab); state.close(tab); bindings.delete(tab); if (setup?.record.tab === tab) setup = undefined; renderSetup(); refresh(); });
  context.subscriptions.push(sharing.onDidChangeAccess(refresh));
  if(sharing.onWillEndAccess)context.subscriptions.push(sharing.onWillEndAccess(tab=>persistence.beforeEnd(tab)));
  if (sharing.onDidInherit) context.subscriptions.push(sharing.onDidInherit(({child,parent,evidence}) => {
    const source = state.track(parent), target = state.track(child);if(!source||!target)return;const session = state.sessions.get(source.session);
    target.parent = source.id; target.lineageEvidence = evidence;
    if (session && !target.session)try{state.attach(session,target);}catch(error){if(error.message==='duplicate_session_address'){void sharing.stopTab(child);vscode.window.showWarningMessage('This session already has this address. The new tab remains outside the session; use Reload on the existing browser.');}else throw error;}
    refresh();
  }));
  const timer = setInterval(refresh, 2000);
  context.subscriptions.push({ dispose() { persistence.dispose(); disposed = true;state.dispose(); clearInterval(timer); for (const panel of panels.values()) panel.dispose(); panels.clear(); } });
  refresh();
  return { state, rows, inspect, beginSetup,withOpening:operation=>openings.run(operation),revealTab:tab=>reveal(state.tabs.get(tab)),diagnostics:()=>responsiveness.snapshot(), windowDiagnostics:after=>lifecycle.snapshot(after), inspectLoad:lifecycle.inspect, sessionProvider: provider, agentOpening, browserRequests,
    /** Accept only the extension's bounded stage codes; no transfer payload or profile reference. */
    reportTransfer(tab, stage) {
      if (!tab || !vscode.window.browserTabs.includes(tab)) return;
      const allowed = ['opening_login','waiting_for_owner_login','login_detected','awaiting_session_access','verifying','building_verifier','verified_not_user_accepted','verification_error','cancelled','open_login_failed','verified'];
      const record = state.track(tab); record.transfers ||= [];
      if (!allowed.includes(stage)) return;
      if (!record.transfers.length || stage === 'waiting_for_owner_login') record.transfers.push({id:crypto.randomUUID(),stage,time:new Date().toISOString(),cleanup:'Not established by stage metadata',reusableProfile:'Not established by stage metadata'});
      const run = record.transfers.at(-1); run.stage = stage; run.time = new Date().toISOString();
      if (record.transfers.length > 20) record.transfers.shift(); refresh();
    }
  };
}
module.exports = { createWorkspaceUI, shell, facts };
