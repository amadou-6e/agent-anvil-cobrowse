/** Lightweight self-test transport; SDK parsing and Node globals live in a child process. */
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');

/** Start the official client peer and correlate generated-page test requests. */
async function startTestClient(connectionFile, automaticDiscovery = false) {
  const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VSCODE_') && name !== 'NODE_OPTIONS' && name !== 'NODE_PATH'));
  const runtime = process.env.ANVIL_COBROWSE_TEST_NODE || process.execPath;
  const errorFile = path.join(path.dirname(connectionFile), 'sharing-client-error.log');
  fs.writeFileSync(errorFile, '');
  const child = spawn(runtime, [path.join(__dirname, 'test-peer.mjs'), ...(automaticDiscovery ? [] : [connectionFile])], {
    env: { ...environment, ELECTRON_RUN_AS_NODE: '1' },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let errorBytes = 0;
  child.stderr.on('data', chunk => {
    if (errorBytes < 16384) fs.appendFileSync(errorFile, chunk.subarray(0, 16384 - errorBytes));
    errorBytes += chunk.length;
  });
  const pending = new Map();
  let sequence = 0;
  let ready;
  let rejectReady;
  const startup = new Promise((resolve, reject) => { ready = resolve; rejectReady = reject; });
  const startupTimer = setTimeout(() => rejectReady(new Error('test_client_startup_timeout')), 30000);
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', line => {
    try {
      const message = JSON.parse(line);
      if (message.ready) { clearTimeout(startupTimer); ready(message.tools); return; }
      const waiter = pending.get(message.id);
      if (waiter) { pending.delete(message.id); clearTimeout(waiter.timer); waiter.resolve(message.result); }
    } catch (_) { /* Non-protocol startup diagnostics contain no test results. */ }
  });
  child.on('error', () => rejectReady(new Error('test_client_start_failed')));
  child.on('exit', code => {
    clearTimeout(startupTimer);
    rejectReady(new Error('test_client_exited_' + code));
    for (const waiter of pending.values()) { clearTimeout(waiter.timer); waiter.reject(new Error('test_client_exited')); }
    pending.clear();
  });
  let tools;
  try { tools = await startup; } catch (error) { child.stdin.end(); throw error; }
  return {
    tools,
    /** Send one bounded test request; these are actual official-SDK tool calls. */
    callTool({ name, arguments: args }) {
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('test_call_timeout')); }, 30000);
        pending.set(id, { resolve, reject, timer });
        child.stdin.write(JSON.stringify({ id, name, args }) + '\n');
      });
    },
    /** Close only the self-test peer; its SDK transport closes its owned server. */
    async close() {
      clearTimeout(startupTimer);
      child.stdin.end();
    },
  };
}

module.exports = { startTestClient };
