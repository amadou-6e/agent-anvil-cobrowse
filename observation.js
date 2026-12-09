/** Token-protected local IPC enforcing an explicit View or View + Interact grant. */
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { SharedBrowser } = require('./browser');
const { attribution, agentLabel } = require('./agent-attribution');
const { safeError } = require('./errors');
const { publishConnection } = require('./discovery');
const { modes, capabilities } = require('./permissions');

/** Require a live web document in the selected tab, across site changes. */
function assertWebTab(tab) {
  if (!tab) throw new Error('approved_tab_unavailable');
  let url;
  try { url = new URL(tab.url); } catch (_) { throw new Error('page_loading'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('page_loading');
  if (url.username || url.password) throw new Error('page_loading');
}

/** Start a disposable named-pipe server and publish connection metadata locally. */
async function startObservation(context, tab, options = {}) {
  const url = new URL(tab.url);
  const origin = url.origin;
  if (options.approvedOrigin && options.approvedOrigin !== origin) throw new Error('approved_tab_changed');
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('site_not_allowed');
  }
  const mode = options.mode || 'read_only';
  if (!modes[mode]) throw new Error('invalid_sharing_mode');
  let disposed = false;
  let invalidated = false;
  let handle;
  let discoveryFile;
  const controller = await (options.controllerFactory || SharedBrowser.open)(tab, mode, reason => {
    invalidated = true;
    if (handle) void handle.dispose(reason);
  }, options.onStateChanged);
  if (invalidated) { await controller.dispose(); throw new Error('sharing_stopped'); }
  const historyId=crypto.randomUUID();let clearRevision=0,activityRevision=0,feedbackRevision=0;
  const token = crypto.randomBytes(32).toString('hex');
  const pipe = process.platform === 'win32'
    ? '\\\\.\\pipe\\anvil-browser-' + crypto.randomUUID()
    : path.join(context.globalStorageUri.fsPath, 'observe-' + crypto.randomUUID() + '.sock');
  const connectionFile = path.join(context.globalStorageUri.fsPath, 'agent-observation-' + crypto.randomUUID() + '.json');
  let busy = false;
  const audit = [];
  const connectionStates = new Map();
  const clients = new Set();
  const server = net.createServer(socket => {
    const connectionId = crypto.randomUUID();
    const connection = { id: connectionId, identity: 'Unknown agent / authenticated local transport', state: 'Connected' };
    clients.add(socket);
    socket.on('close', () => { clients.delete(socket); connection.state = 'Closed'; });
    socket.on('error', () => {});
    socket.setTimeout(25000, () => socket.destroy());
    socket.setEncoding('utf8');
    let input = '';
    socket.on('data', async chunk => {
      input += chunk;
      if (input.length > 65536) { socket.destroy(); return; }
      if (!input.includes('\n')) return;
      socket.removeAllListeners('data');
      let acquired = false;
      let entry;
      try {
        const request = JSON.parse(input.slice(0, input.indexOf('\n')));
        const supplied = Buffer.from(typeof request.token === 'string' ? request.token : '');
        const expected = Buffer.from(token);
        if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
          socket.end(JSON.stringify({ error: 'unauthorized' }) + '\n'); return;
        }
        const agent = attribution(request.agent);
        if (agent) { connection.agent = agent; connection.identity = agentLabel(agent) + ' / client-reported, not verified'; }
        connectionStates.set(connectionId, connection);
        if (connectionStates.size > 100) connectionStates.delete(connectionStates.keys().next().value);
        entry = { id: crypto.randomUUID(), connection: connectionId, time: new Date().toISOString(), ...(agent ? { agent } : {}), operation: capabilities('session_data').includes(request.operation) ? request.operation : 'unsupported', outcome: 'Attempted' };
        audit.push(entry); if (audit.length > 100) audit.shift();
        if (disposed) throw new Error('sharing_stopped');
        assertWebTab(tab);
        if (!capabilities('session_data').includes(request.operation)) throw new Error('operation_not_supported');
        if (!capabilities(mode).includes(request.operation)) {
          entry.outcome = 'Denied';
          socket.end(JSON.stringify({ error: 'capability_denied' }) + '\n'); return;
        }
        // Retained evidence reads perform no CDP/page operation. A slow capture
        // must not prevent polling the trail or retrieving an already stored image.
        if (!['events', 'event_screenshot', 'feedback'].includes(request.operation)) {
          if (busy) { entry.outcome = 'Busy / not dispatched'; socket.end(JSON.stringify({ error: 'observation_busy' }) + '\n'); return; }
          busy = true;
          acquired = true;
        }
        const result = request.operation === 'status'
          ? { version: 1, mode, origin: new URL(tab.url).origin, title: tab.title || '', ...(await controller.perform('status')), capabilities: capabilities(mode) }
          : await controller.perform(request.operation, request.args || {});
        if (disposed) throw new Error('sharing_stopped');
        socket.end(JSON.stringify({ result }) + '\n');
        entry.outcome = 'Response handed to transport / consumption unknown';
      } catch (error) {
        if (entry) entry.outcome = safeError(error);
        // No protocol exception, private URL, or page contents in diagnostics.
        socket.end(JSON.stringify({ error: safeError(error) }) + '\n');
      } finally {
        if (acquired) busy = false;
        options.onStateChanged?.({evidenceChanged:true});
      }
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(pipe, resolve);
    });
    if (invalidated) throw new Error('sharing_stopped');
    fs.mkdirSync(context.globalStorageUri.fsPath, { recursive: true });
    fs.writeFileSync(connectionFile, JSON.stringify({ version: 1, pipe, token }), { mode: 0o600 });
    discoveryFile = publishConnection(connectionFile, options.discoveryDirectory);
  } catch (_) {
    server.close();
    try {
      if (JSON.parse(fs.readFileSync(connectionFile, 'utf8')).token === token) fs.unlinkSync(connectionFile);
    } catch (_) { /* A failed publication must not leave a usable connection file. */ }
    await controller.dispose();
    throw new Error('connection_file_unavailable');
  }
  handle = {
    connectionFile,
    mode,
    get toolbarState() { return controller.toolbarState; },
    get toolbarReason() { return controller.toolbarReason; },
    /** Read existing owner evidence only; never query the page or expose IPC secrets. */
    inspect() {
      if (disposed) return undefined;
      return { connections: [...connectionStates.values()].map(c => ({ ...c })), requests: audit.map(r => ({ ...r })),
        historyId,clearRevision,activityRevision,feedbackRevision,
        activity: controller.history?.list(0) || { events: [], historyGap: false },
        feedback: controller.feedback?.list(0, controller.history?.list(0)) || { feedback: [] } };
    },
    /** Delete recorded activity and images, preserving notes, audit records and recording state. */
    clearRecordingHistory() {
      if(disposed)return;
      const active=controller.history?.active===true;
      activityRevision++;
      controller.history?.clear();
      if (controller.history) controller.history.active = active;
    },
    /** Delete all retained owner history without revoking the grant or changing recording state. */
    async clearHistory() {
      if(disposed)return;
      clearRevision++;handle.clearRecordingHistory();
      controller.feedback?.clear();
      audit.splice(0);connectionStates.clear();
    },
    /** Retrieve an already-retained capture; this never takes a fresh screenshot. */
    retainedCapture(sequence) {
      if (disposed) return undefined;
      return controller.history?.events.find(e => e.sequence === sequence)?.image;
    },
    get origin() { try { const current = new URL(tab.url); return ['http:', 'https:'].includes(current.protocol) ? current.origin : origin; } catch (_) { return origin; } },
    setFollowing: (active, clear = false) => controller.setFollowing(active, clear),
    markFeedback: prompt => controller.markFeedback(prompt),
    clearFeedback: () => {feedbackRevision++;controller.feedback.clear();options.onStateChanged?.({evidenceChanged:true});},
    showLoginProgress: () => controller.showLoginProgress(),
    dispose(reason = 'stopped') {
      if (disposed) return handle.cleanup;
      try{options.onBeforeDispose?.();}catch(_){}
      disposed = true;
      audit.length = 0; connectionStates.clear();
      for (const client of clients) client.destroy();
      server.close();
      try {
        if (JSON.parse(fs.readFileSync(connectionFile, 'utf8')).token === token) {
          fs.unlinkSync(connectionFile);
          if (discoveryFile) fs.unlinkSync(discoveryFile);
        }
      } catch (_) { /* Already removed, or superseded by a new grant. */ }
      options.onRevoked?.(reason);
      handle.cleanup = controller.dispose();
      return handle.cleanup;
    },
  };
  context.subscriptions.push(handle);
  return handle;
}

module.exports = { startObservation };
