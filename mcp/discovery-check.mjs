/** Verify automatic discovery through the official MCP client, even with no shared tab. */
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';

const client = new Client({ name: 'cobrowse-discovery-check', version: '0.1.0' });
try {
  await client.connect(new StdioClientTransport({ command: process.execPath,
    args: [fileURLToPath(new URL('./server.mjs', import.meta.url))], stderr: 'pipe' }));
  const { tools } = await client.listTools();
  assert.equal(tools.length, 10);
  assert.ok(tools.some(tool => tool.name === 'cobrowse_discover'));
  const result = await client.callTool({ name: 'cobrowse_discover', arguments: {} });
  assert.ok(!result.isError);
  const found = JSON.parse(result.content[0].text);
  assert.equal(found.version, 1);
  assert.ok(Array.isArray(found.sessions));
  console.log(JSON.stringify({ tools: tools.length, discovery: 'connected', liveSessions: found.sessions.length }));
} finally { await client.close(); }
