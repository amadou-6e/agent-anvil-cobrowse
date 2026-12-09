/** Exercise a running trial over the official MCP client without logging page contents. */
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const connectionFile = process.argv[2];
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('./server.mjs', import.meta.url)), ...(connectionFile ? ['--connection', connectionFile] : [])],
  stderr: 'pipe',
});
const client = new Client({ name: 'anvil-observation-check', version: '0.0.1' });
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'browser_trial_click', 'browser_trial_event_screenshot', 'browser_trial_events', 'browser_trial_navigate', 'browser_trial_read_page', 'browser_trial_screenshot', 'browser_trial_status', 'browser_trial_type', 'cobrowse_discover',
  ]);
  const status = await client.callTool({ name: 'browser_trial_status', arguments: {} });
  assert.equal(status.isError, undefined);
  const statusData = JSON.parse(status.content[0].text);
  assert.equal(statusData.available, true);
  const page = await client.callTool({ name: 'browser_trial_read_page', arguments: {} });
  assert.equal(page.isError, undefined);
  const pageData = JSON.parse(page.content[0].text);
  assert.equal(pageData.origin, statusData.origin);
  assert.equal(typeof pageData.title, 'string');
  const screenshot = await client.callTool({ name: 'browser_trial_screenshot', arguments: {} });
  assert.equal(screenshot.isError, undefined);
  assert.equal(screenshot.content[0].type, 'image');
  const image = Buffer.from(screenshot.content[0].data, 'base64');
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  if (process.argv[3]) {
    assert.equal(new URL(statusData.origin).hostname, 'anvil-probe.localhost', 'Only synthetic screenshots may be saved by this check');
    fs.writeFileSync(process.argv[3], image);
  }
  console.log(JSON.stringify({
    toolCount: tools.length, status: 'connected', origin: statusData.origin,
    pageTextRead: true, screenshotPng: true, screenshotBytes: image.length,
  }));
} finally {
  await client.close();
}
