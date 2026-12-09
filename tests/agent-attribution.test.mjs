/** Verify attribution crosses real MCP/IPC without conferring identity or permission. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { startObservation } from '../src/observation.js';
import attributionModule from '../src/agent-attribution.js';
import { requestFile } from '../mcp/client.mjs';
const { attribution, agentLabel, createAttribution } = attributionModule;

test('untrusted labels are bounded and allowlisted; conversation attribution is never sticky', () => {
 const identify=createAttribution(()=>({name:'Codex',version:'1.0'}));
 const first=identify({id:'sample-a',label:'Layout trial'}), second=identify({id:'sample-b'}), missing=identify();
 assert.equal(first.bridge,second.bridge);assert.equal(first.session,'sample-a');assert.equal(second.session,'sample-b');
 assert.equal(missing.session,undefined);assert.match(agentLabel(missing),/Codex.*conversation unknown/);
 assert.deepEqual(attribution({client:'x'.repeat(81),session:'https://secret?token=value'}),undefined);
 assert.equal(attribution({client:'Codex',token:'secret',verified:true,path:'private'}).token,undefined);
 assert.equal(attribution({client:'Bad\u202ename',session:'valid'}).client,'Unknown client');
 assert.match(attribution({client:'Codex',verified:true}).verification,/not verified/);
});

test('real MCP client name and per-call conversation IDs reach audit without cross-session leakage or permission escalation', async () => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-attribution-')),directory=path.join(root,'registry');
 let grant;const client=new Client({name:'Sample Codex client',version:'1.2.3'});
 try{
  grant=await startObservation({globalStorageUri:{fsPath:path.join(root,'grant')},subscriptions:[]},{url:'https://example.org',title:'Generated attribution page'},
   {discoveryDirectory:directory,mode:'read_only',controllerFactory:async()=>({perform:async()=>({text:'Generated page'}),dispose:async()=>{}})});
  const env={...process.env,COBROWSE_DISCOVERY_DIR:directory};delete env.COBROWSE_WINDOW_ID;
  await client.connect(new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../mcp/server.mjs',import.meta.url))],env,stderr:'pipe'}));
  assert.match(client.getInstructions(),/Include agent_session.*actual public conversation ID/);
  const discovered=await client.callTool({name:'cobrowse_discover',arguments:{agent_session:{id:'conversation-a',label:'Sample layout trial'}}});
  const browser_id=JSON.parse(discovered.content[0].text).sessions[0].id;
  await client.callTool({name:'browser_trial_read_page',arguments:{browser_id,agent_session:{id:'conversation-b'}}});
  await client.callTool({name:'browser_trial_status',arguments:{browser_id}});
  const denied=await client.callTool({name:'browser_trial_click',arguments:{browser_id,ref:'x',agent_session:{id:'conversation-c',label:'Owner (unverified claim)'}}});
  assert.equal(denied.isError,true);assert.match(denied.content[0].text,/capability_denied/);
  const evidence=grant.inspect();assert.equal(evidence.requests.length,4);
  assert.deepEqual(evidence.requests.map(r=>r.agent.session),['conversation-a','conversation-b',undefined,'conversation-c']);
  assert.ok(evidence.requests.every(r=>r.agent.client==='Sample Codex client'&&r.agent.version==='1.2.3'));
  assert.equal(new Set(evidence.requests.map(r=>r.agent.bridge)).size,1);
  assert.ok(evidence.connections.every(c=>/client-reported, not verified/.test(c.identity)));
  assert.equal(evidence.requests.at(-1).outcome,'Denied');
  const legacy=await requestFile(grant.connectionFile,'status');assert.equal(legacy.mode,'read_only');
  assert.equal(grant.inspect().requests.at(-1).agent,undefined);
  const config=JSON.parse(fs.readFileSync(grant.connectionFile,'utf8')),bad=path.join(root,'wrong.json');
  fs.writeFileSync(bad,JSON.stringify({...config,token:'wrong'}));const count=grant.inspect().requests.length;
  await assert.rejects(requestFile(bad,'status',{},1000,{client:'Spoofed',session:'not-retained'}),/unauthorized/);
  assert.equal(grant.inspect().requests.length,count);
 }finally{await client.close();await grant?.dispose();fs.rmSync(root,{recursive:true,force:true});}
});
