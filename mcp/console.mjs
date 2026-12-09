/** Interactive CoBrowse terminal for one explicitly selected REST server. */
import readline from 'node:readline/promises';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { serverAddress } from '../src/connection-ui.js';

const address = serverAddress(process.argv[2]);
const token = process.env.COBROWSE_API_TOKEN;
if (!token) throw new Error('CoBrowse server token is missing. Reconnect using Connect CoBrowse.');
const input = readline.createInterface({ input: process.stdin, output: process.stdout });

/** Request only declared operations; never print protocol exceptions or credentials. */
async function call(route, args) {
  const response = await fetch(address + '/api/v1/' + route, {
    method: args ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Bearer ' + token, ...(args ? { 'Content-Type': 'application/json' } : {}) },
    ...(args ? { body: JSON.stringify(args) } : {}),
  });
  if (!response.ok) throw new Error('server_request_failed');
  return response.json();
}

try {
  await call('sessions');
  console.log('CoBrowse connected to ' + address + '\nCommands: sessions, status [id], read [id], screenshot [id], exit.\nPermissions are selected with CoBrowse in the editor.');
  while (true) {
    const line = await input.question('CoBrowse> ').catch(() => 'exit');
    const [command, id] = line.trim().split(/\s+/);
    if (command === 'exit') break;
    try {
      const found = await call('sessions');
      if (command === 'sessions') { console.log(JSON.stringify(found, null, 2)); continue; }
      const operation = { status: 'status', read: 'read_page', screenshot: 'screenshot' }[command];
      if (!operation) { console.log('Use sessions, status, read, screenshot or exit.'); continue; }
      const selected = id || (found.sessions.length === 1 ? found.sessions[0].id : undefined);
      if (!selected || !/^[a-f0-9]{24}$/.test(selected) || !found.sessions.some(session => session.id === selected)) {
        console.log('Use sessions, then supply the intended session id.'); continue;
      }
      const result = await call('sessions/' + selected + '/' + operation, {});
      if (operation === 'screenshot') {
        const file = path.join(os.tmpdir(), 'cobrowse-' + crypto.randomUUID() + '.png');
        fs.writeFileSync(file, Buffer.from(result.data, 'base64'), { mode: 0o600 });
        console.log('Screenshot saved locally: ' + file);
      } else console.log(JSON.stringify(result, null, 2));
    } catch (_) { console.log('CoBrowse request failed. Check sharing permissions and server connectivity, then retry.'); }
  }
} catch (_) { console.error('CoBrowse connection failed. Click the server address in the editor to reconnect.'); process.exitCode = 1; }
finally { input.close(); }
