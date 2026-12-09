/** Generate reviewable MCP snippets without editing global agent configuration. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const values = process.argv.slice(2);
const [connectionFile, outputFolder] = values.length === 1 ? [undefined, values[0]] : values;
if (!outputFolder) {
  console.error('Usage: node setup.mjs [agent-observation.json] <output-folder>');
  process.exit(2);
}
const args = [fileURLToPath(new URL('./server.mjs', import.meta.url)), ...(connectionFile ? ['--connection', path.resolve(connectionFile)] : [])];
const server = { type: 'stdio', command: process.execPath, args };
fs.mkdirSync(outputFolder, { recursive: true });
fs.writeFileSync(path.join(outputFolder, 'vscode-mcp.json'), JSON.stringify({ servers: { 'anvil-browser-trial': server } }, null, 2) + '\n');
fs.writeFileSync(path.join(outputFolder, 'mcp.json'), JSON.stringify({
  mcpServers: { 'anvil-browser-trial': { command: server.command, args } },
}, null, 2) + '\n');
fs.writeFileSync(path.join(outputFolder, 'codex-mcp.toml'),
  '[mcp_servers.anvil_browser_trial]\ncommand = ' + JSON.stringify(server.command.replaceAll('\\', '/')) +
  '\nargs = ' + JSON.stringify(args.map(arg => arg.replaceAll('\\', '/'))) + '\n');
console.log('Generated MCP snippets. No agent settings were modified.');
