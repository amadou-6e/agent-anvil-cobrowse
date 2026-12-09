/** Official MCP test client in a separate Node process, never inside VS Code's globals. */
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'cobrowse-generated-page-check', version: '0.1.0' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('./server.mjs', import.meta.url)), ...(process.argv[2] ? ['--connection', process.argv[2]] : [])],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  stderr: 'pipe',
});
await client.connect(transport);
console.log(JSON.stringify({ ready: true, tools: (await client.listTools()).tools.map(tool => tool.name) }));
const lines = readline.createInterface({ input: process.stdin });
for await (const line of lines) {
  try {
    const request = JSON.parse(line);
    const result = await client.callTool({ name: request.name, arguments: request.args });
    console.log(JSON.stringify({ id: request.id, result }));
  } catch (_) {
    console.log(JSON.stringify({ error: 'test_client_failed' }));
  }
}
await client.close();
