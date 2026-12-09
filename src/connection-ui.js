/** Explicit server selection and one owned CoBrowse terminal, separate from grants. */
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

/** Validate a server base address; plaintext HTTP is limited to local loopback. */
function serverAddress(value) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash ||
      !['http:', 'https:'].includes(url.protocol) ||
      (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))) throw new Error('invalid_server_address');
  return url.href.replace(/\/$/, '').replace(/\/api\/v1$/, '');
}

/** Expose optional server selection through the Command Palette and manage its terminal. */
function createConnectionUI(vscode, context, dependencies = {}) {
  const request = dependencies.fetch || globalThis.fetch;
  const startServer = dependencies.startServer || (async options => {
    const { startLocalServer } = await import(pathToFileURL(path.join(context.extensionPath, 'mcp/local-server.mjs')).href);
    return startLocalServer(options);
  });
  const localServers = new Map();
  let terminal;
  let selected;
  let pending = false;
  let disposed = false;
  /** Authenticate and validate the server contract without fetching page content. */
  async function probe(address, token) {
    const response = await request(address + '/api/v1/sessions', {
      headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(5000), redirect: 'error',
    });
    if (response.status === 401) throw new Error('server_authentication_required');
    if (!response.ok) throw new Error('server_unavailable');
    const data = await response.json();
    if (data.version !== 1 || !Array.isArray(data.sessions)) throw new Error('unsupported_server');
  }

  /** Choose an address, establish the connection, then replace only our terminal. */
  async function connect() {
    if (pending || disposed) return;
    pending = true;
    try {
      const configuration = vscode.workspace.getConfiguration('cobrowse');
      const addresses = configuration.get('serverAddresses', ['http://127.0.0.1:43127']);
      const recent = context.globalState.get('cobrowse.serverAddress');
      const choices = [...new Set([selected, recent, ...addresses].filter(value => typeof value === 'string'))].map(address => ({ label: address, address }));
      const add = { label: 'Add server address…', description: 'Enter a CoBrowse server URL' };
      const choice = await vscode.window.showQuickPick([...choices, add], { title: 'Connect CoBrowse', placeHolder: 'Choose a CoBrowse server address' });
      if (!choice || disposed) return;
      const entered = choice === add ? await vscode.window.showInputBox({ title: 'CoBrowse server address', prompt: 'HTTPS address, or HTTP for a local loopback server', placeHolder: 'http://127.0.0.1:43127' }) : choice.address;
      if (!entered || disposed) return;
      const address = serverAddress(entered.trim());
      const secretName = 'cobrowse-server-token:' + address;
      let token = localServers.get(address)?.token || await context.secrets.get(secretName);
      try { await probe(address, token || ''); }
      catch (error) {
        const url = new URL(address);
        const unavailable = error.name === 'TypeError' && error.cause?.code === 'ECONNREFUSED';
        if (unavailable && url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.pathname === '/') {
          token = token || crypto.randomBytes(32).toString('hex');
          const server = await startServer({ token, port: Number(url.port || 80) });
          localServers.set(address, { token, server });
          if (disposed) { server.close(); return; }
        } else if (error.message === 'server_authentication_required') {
          token = await vscode.window.showInputBox({ title: 'CoBrowse server token', prompt: 'Bearer token for ' + address, password: true, ignoreFocusOut: true });
          if (!token || disposed) return;
        } else throw error;
        await probe(address, token);
      }
      if (disposed) return;
      await context.secrets.store(secretName, token);
      await context.globalState.update('cobrowse.serverAddress', address);
      const next = vscode.window.createTerminal({
        name: 'CoBrowse', cwd: context.extensionPath, isTransient: true,
        shellPath: configuration.get('nodePath', process.env.ANVIL_COBROWSE_TEST_NODE || 'node'),
        shellArgs: [path.join(context.extensionPath, 'mcp/console.mjs'), address],
        env: { COBROWSE_API_TOKEN: token, ELECTRON_RUN_AS_NODE: null, NODE_OPTIONS: null, NODE_PATH: null },
      });
      next.show(false);
      const previous = terminal;
      terminal = next;
      selected = address;
      previous?.dispose();
    } catch (_) {
      vscode.window.showErrorMessage('CoBrowse could not connect. Check the server address, token and Node executable, then retry. Your existing connection has been kept.');
    } finally { pending = false; }
  }

  context.subscriptions.push(vscode.window.onDidCloseTerminal(closed => {
    if (closed !== terminal) return;
    terminal = undefined;
    selected = undefined;
  }));
  context.subscriptions.push({ dispose() { disposed = true; terminal?.dispose(); for (const { server } of localServers.values()) server.close(); } });
  return { connect };
}

module.exports = { createConnectionUI, serverAddress };
