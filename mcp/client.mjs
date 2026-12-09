/** Shared native client for MCP and the loopback REST adapter. */
import fs from 'node:fs';
import net from 'node:net';
import discovery from '../src/discovery.js';
import { parseArguments } from './models.mjs';

/** Send one bounded authenticated request; never expose pipe credentials in results. */
export async function requestFile(connectionFile, operation, args = {}, timeout = 25000, agent) {
  const config = JSON.parse(fs.readFileSync(connectionFile, 'utf8'));
  if (config.version !== 1 || typeof config.pipe !== 'string' || typeof config.token !== 'string') throw new Error('invalid_connection');
  if (process.platform === 'win32' && !config.pipe.startsWith('\\\\.\\pipe\\anvil-browser-')) throw new Error('invalid_local_pipe');
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(config.pipe);
    let input = '';
    let bytes = 0;
    socket.setEncoding('utf8');
    socket.setTimeout(timeout, () => socket.destroy(new Error('observation_timeout')));
    socket.on('connect', () => socket.write(JSON.stringify({ token: config.token, operation, args, ...(agent ? { agent } : {}) }) + '\n'));
    socket.on('data', chunk => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 13 * 1024 * 1024) { socket.destroy(new Error('response_too_large')); return; }
      input += chunk;
    });
    socket.on('error', reject);
    socket.on('end', () => {
      try {
        const response = JSON.parse(input);
        if (response.error) throw new Error(response.error);
        resolve(response.result);
      } catch (error) { reject(error); }
    });
  });
}

/** Construct a client with automatic discovery or an explicit legacy connection. */
export function createClient({ connectionFile, directory, attribution } = {}) {
  const records = () => {
    try { return connectionFile ? [{ id: 'selected', connectionFile }] : discovery.listConnections(directory); }
    catch (_) { throw new Error('discovery_unavailable'); }
  };
  return {
    /** Return live approved sessions, excluding stale records and private connection paths. */
    async discover(agentSession) {
      const sessions = await Promise.all(records().map(async record => {
        try {
          const status = await requestFile(record.connectionFile, 'status', {}, 1500, attribution?.(agentSession));
          return { id: record.id, ...status };
        } catch (error) {
          // A busy or loading browser is still discoverable. Do not mistake an
          // in-flight capture for revocation or silently choose another window.
          if (['observation_busy', 'observation_timeout', 'page_loading'].includes(error.message)) {
            return { id: record.id, available: false, state: error.message };
          }
          return null;
        }
      }));
      return { version: 1, sessions: sessions.filter(Boolean),
        guidance: 'Only shared tabs are listed here. For an existing unshared tab, inspect cobrowse_windows and cobrowse_tabs, then use its owner-enabled session policy. Recover failed loads before requesting authorization; absence here does not mean another manual grant is required.' };
    },
    /** Resolve exactly one live grant; never silently select among tabs or windows. */
    async request(operation, args = {}, browserId, agentSession) {
      args = parseArguments(operation, args);
      let record;
      if (browserId) record = records().find(item => item.id === browserId);
      else if (connectionFile) record = records()[0];
      else {
        const { sessions } = await this.discover(agentSession);
        if (sessions.length > 1) throw new Error('browser_selection_required');
        record = records().find(item => item.id === sessions[0]?.id);
      }
      if (!record) throw new Error('browser_unavailable');
      return requestFile(record.connectionFile, operation, args, 25000, attribution?.(agentSession));
    },
  };
}
