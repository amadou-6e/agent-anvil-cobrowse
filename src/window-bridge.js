/** Window-scoped opening IPC; automatic access requires explicit runtime owner policy. */
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { publishConnection, discoveryDirectory } = require('./discovery');
const { safeError } = require('./errors');
const { inspectLoad } = require('./load-status');

/** Validate an absolute web destination without echoing private inputs in errors. */
function webUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) throw new Error('invalid_url');
  let url;
  try { url = new URL(value); } catch (_) { throw new Error('invalid_url'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('invalid_url');
  return url.href;
}

/** Publish one running extension window independently of browser sharing grants. */
async function startWindowBridge(context, vscode, options = {}) {
  const inspect = options.inspectLoad || inspectLoad;
  const instance = crypto.randomBytes(12).toString('hex');
  const token = crypto.randomBytes(32).toString('hex');
  const root = context.globalStorageUri.fsPath;
  fs.mkdirSync(root, { recursive: true });
  const pipe = process.platform === 'win32' ? '\\\\.\\pipe\\anvil-browser-' + crypto.randomUUID()
    : path.join(root, 'window-' + crypto.randomUUID() + '.sock');
  const connectionFile = path.join(root, 'agent-window-' + instance + '.json');
  const id = crypto.createHash('sha256').update(path.resolve(connectionFile)).digest('hex').slice(0, 24);
  const sockets = new Set();
  let publication;
  let disposed = false;
  let busy = false;
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.setTimeout(25000, () => socket.destroy());
    socket.setEncoding('utf8');
    let input = '';
    socket.on('data', async chunk => {
      input += chunk;
      if (Buffer.byteLength(input) > 65536) { socket.destroy(); return; }
      if (!input.includes('\n')) return;
      socket.removeAllListeners('data');
      let acquired = false, ticket;
      try {
        const request = JSON.parse(input.slice(0, input.indexOf('\n')));
        const supplied = Buffer.from(typeof request.token === 'string' ? request.token : '');
        const expected = Buffer.from(token);
        if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) throw new Error('unauthorized');
        if (disposed) throw new Error('window_unavailable');
        if (['request_browser', 'request_existing_browser', 'browser_request_status', 'cancel_browser_request'].includes(request.operation)) {
          if (!options.browserRequests) throw new Error('operation_not_supported');
          const result = request.operation === 'request_browser' ? options.browserRequests.submit(request.args) : request.operation === 'request_existing_browser' ? options.browserRequests.submitExisting(request.args) : request.operation === 'cancel_browser_request' ? options.browserRequests.cancel(request.args) : options.browserRequests.status(request.args?.request_id);
          socket.end(JSON.stringify({ result }) + '\n'); return;
        }
        if (request.operation === 'window_diagnostics') {
          if (!options.windowDiagnostics) throw new Error('operation_not_supported');
          const args = request.args || {};
          if (Object.keys(args).some(key => key !== 'after') ||
            args.after !== undefined && (!Number.isSafeInteger(args.after) || args.after < 0)) throw new Error('invalid_browser_request');
          socket.end(JSON.stringify({ result: { window_id: id, ...options.windowDiagnostics(args.after || 0) } }) + '\n');
          return;
        }
        if (request.operation === 'window_status') {
          socket.end(JSON.stringify({ result: { id, label: vscode.workspace?.name || 'VS Code window', capabilities: ['open_browser',...(options.agentOpening?['list_tabs','attach_browser','reload_browser']:[]),...(options.windowDiagnostics?['window_diagnostics']:[])],
            ...(options.workspaceDiagnostics?{responsiveness:options.workspaceDiagnostics()}:{}),
            ...(options.agentOpening ? { agent_opening: options.agentOpening.discover() } : {}),
            ...(options.browserRequests ? { browser_requests: { supported: true, cancel_pending: true, approval: 'owner_ui', lifetime: 'current_window' } } : {}) } }) + '\n');
          return;
        }
        if (['list_tabs','attach_browser','reload_browser'].includes(request.operation)) {
          if(!options.agentOpening)throw Error('operation_not_supported');
          const args=request.args||{};
          if(Object.keys(args).some(key=>!(request.operation==='list_tabs'?[]:['tab_id','session_id']).includes(key)))throw Error('invalid_browser_request');
          if(request.operation==='list_tabs'){socket.end(JSON.stringify({result:{window_id:id,...options.agentOpening.tabs()}})+'\n');return;}
          if(typeof args.tab_id!=='string'||typeof args.session_id!=='string')throw Error('invalid_browser_request');
          if(busy)throw Error('window_open_pending');busy=true;acquired=true;
          const operation = request.operation === 'reload_browser' ? 'reloadExisting' : 'attachExisting';
          socket.end(JSON.stringify({result:{window_id:id,...await options.agentOpening[operation](args.tab_id,args.session_id,()=>!!options.browserRequests?.hasPendingTab?.(args.tab_id))}})+'\n');return;
        }
        if (request.operation !== 'open_browser') throw new Error('operation_not_supported');
        if (!request.args || Object.keys(request.args).some(key => !['url', 'session_id'].includes(key))) throw new Error('invalid_url');
        const url = webUrl(request.args.url);
        if (request.args.session_id !== undefined && (typeof request.args.session_id !== 'string' || !/^[a-f0-9-]{36}$/.test(request.args.session_id))) throw new Error('agent_session_not_allowed');
        if (request.args.session_id !== undefined && !options.agentOpening) throw new Error('agent_session_not_allowed');
        if (busy) throw new Error('window_open_pending');
        busy=true;acquired=true;
        await (options.withOpening || (operation=>operation()))(async()=>{
        if(disposed)throw Error('window_unavailable');
        const selection=options.agentOpening?.prepare(request.args.session_id);
        const existing=options.agentOpening?.existing(url,selection?.session);
        if(existing){
          const focused=!!(await options.revealTab?.(existing.tab));
          const load=await inspect(existing.tab);
          socket.end(JSON.stringify({result:{window_id:id,...options.agentOpening.existingReceipt(existing),focused,load,guidance:'Existing browser reused without navigation, reload, permission changes or session reassignment. Use Reload explicitly if needed.'}})+'\n');return;
        }
        ticket = options.agentOpening?.prepare(request.args.session_id,url);
        if (typeof vscode.window.openBrowserTab !== 'function') throw new Error('browser_api_unavailable');
        const tab = await vscode.window.openBrowserTab('about:blank#cobrowse-' + crypto.randomUUID(), { background: false, preserveFocus: false });
        options.agentOpening?.openingTab(tab,ticket);
        let tabId = null;
        try { tabId = options.identifyTab?.(tab) || null; }
        catch (_) { /* The open already succeeded; metadata failure must not invite a duplicate. */ }
        const load = await inspect(tab, 4000, url);
        if (!load.navigation_dispatched) {
          void tab.close?.().catch(() => {});
          throw new Error('browser_load_diagnostics_unavailable');
        }
        let access = {};
        try { if (ticket) access = await options.agentOpening.apply(ticket, tab, load); }
        catch (_) { access = { automatic_access: 'grant_failed' }; }
        socket.end(JSON.stringify({ result: { window_id: id, tab_id: tabId, shared: false, load, ...access } }) + '\n');
        });
      } catch (error) { socket.end(JSON.stringify({ error: safeError(error) }) + '\n'); }
      finally { if(ticket?.reservation&&!ticket.reservation.committed)ticket.reservation.release();if (acquired) busy = false; }
    });
  });
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const socket of sockets) socket.destroy();
    server.close();
    for (const file of [publication, connectionFile]) {
      if (file) try { fs.unlinkSync(file); } catch (_) { /* Already removed. */ }
    }
  };
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(pipe, resolve); });
    fs.writeFileSync(connectionFile, JSON.stringify({ version: 1, pipe, token }), { mode: 0o600 });
    publication = publishConnection(connectionFile, path.join(options.directory || discoveryDirectory(), 'windows'));
    // The registry ID is deliberately not the process ID or any workspace path.
    return { id, connectionFile, dispose };
  } catch (_) { dispose(); throw new Error('window_bridge_unavailable'); }
}

/** Keep startup disposable even when the extension closes before the pipe is ready. */
function registerWindowBridge(context, vscode, options = {}) {
  let disposed = false;
  let handle;
  const ready = startWindowBridge(context, vscode, options).then(value => {
    handle = value;
    if (disposed) handle.dispose();
  }).catch(() => {
    if (!disposed) vscode.window.showErrorMessage('CoBrowse window tools could not start. Existing sharing remains available; reload the window to retry.');
  });
  const command = vscode.commands.registerCommand('cobrowse.showWindowId', async () => {
    await ready;
    if (disposed || !handle) return;
    const choice = await vscode.window.showInformationMessage('CoBrowse window ID: ' + handle.id, 'Copy ID');
    if (choice === 'Copy ID') await vscode.env.clipboard.writeText(handle.id);
  });
  return { ready, dispose() { disposed = true; command.dispose(); handle?.dispose(); } };
}

module.exports = { startWindowBridge, registerWindowBridge, webUrl };
