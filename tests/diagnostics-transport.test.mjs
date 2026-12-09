/** Real authenticated IPC and fresh MCP clients; generated data only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Client} from '../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import {StdioClientTransport} from '../mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import {startWindowBridge} from '../src/window-bridge.js';
import {createWindowClient} from '../mcp/window-client.mjs';
import {requestFile} from '../mcp/client.mjs';
import {createBrowserDiagnostics} from '../src/browser-diagnostics.js';
import {loadTab} from './fixtures/load-tab.cjs';

test('passive diagnostics are authenticated, available unshared and independent of an unsettled open',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-diagnostics-')),directory=path.join(root,'registry');
 const tab=loadTab('https://private.invalid/secret-path?token=secret-token'),tabs=[tab];
 const id='01234567-0123-0123-0123-012345678901';let release,entered;
 const reached=new Promise(resolve=>{entered=resolve;});
 const diagnostics=createBrowserDiagnostics({tabs:()=>tabs,identity:()=>({tab_id:id,bound_editor_present:false})});
 diagnostics.record('open_seen',tab);
 await diagnostics.inspect(tab);const before=tab.messages.length;
 const handle=await startWindowBridge({globalStorageUri:{fsPath:root}},{window:{async openBrowserTab(url){entered();await new Promise(resolve=>{release=resolve;});return loadTab(url);}}},
  {directory,windowDiagnostics:after=>diagnostics.snapshot(after),inspectLoad:diagnostics.inspect});
 const client=createWindowClient({directory}),bound=createWindowClient({directory,windowId:handle.id});
 let opening;
 try{
  await assert.rejects(client.diagnostics(),/window_selection_required/);
  await assert.rejects(bound.diagnostics(0,'different-window'),/window_selection_required/);
  const config=JSON.parse(fs.readFileSync(handle.connectionFile)),bad=path.join(root,'wrong-token.json');
  fs.writeFileSync(bad,JSON.stringify({...config,token:'wrong'}));
  await assert.rejects(requestFile(bad,'window_diagnostics'),/unauthorized/);
  for(const args of [{after:-1},{after:0.5},{after:'1'},{probe:true}])
   await assert.rejects(requestFile(handle.connectionFile,'window_diagnostics',args),/invalid_browser_request/);
  opening=client.open('https://example.org',handle.id);await reached;
  await assert.rejects(client.open('https://example.org',handle.id),/window_open_pending/);
  const result=await bound.diagnostics(0);
  assert.equal(result.window_id,handle.id);assert.equal(result.tabs[0].tab_id,id);
  assert.equal(result.tabs[0].in_native_list,true);assert.equal(result.tabs[0].bound_editor_present,false);
  assert.equal(tab.messages.length,before);assert.ok(Buffer.byteLength(JSON.stringify(result))<64000);
  assert.ok(!/private.invalid|secret-path|secret-token|token|pipe/.test(JSON.stringify(result)));
  assert.deepEqual((await bound.diagnostics(result.latest_sequence)).lifecycle,[]);
  assert.ok((await bound.discover()).windows[0].capabilities.includes('window_diagnostics'));
 }finally{release?.();if(opening)await opening;handle.dispose();diagnostics.dispose();fs.rmSync(root,{recursive:true,force:true});}
});

test('fresh SDK client discovers a read-only bounded tool without browser sharing or page activity',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-diagnostics-mcp-')),directory=path.join(root,'registry');
 const tab=loadTab('https://private.invalid/secret-path?token=secret-token');
 const diagnostics=createBrowserDiagnostics({tabs:()=>[tab]});diagnostics.record('open_seen',tab);
 const handle=await startWindowBridge({globalStorageUri:{fsPath:root}},{window:{}},{directory,windowDiagnostics:after=>diagnostics.snapshot(after)});
 const client=new Client({name:'diagnostics-regression',version:'1.0'});
 try{
  const env={...process.env,COBROWSE_DISCOVERY_DIR:directory};delete env.COBROWSE_WINDOW_ID;
  await client.connect(new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../mcp/server.mjs',import.meta.url))],env,stderr:'pipe'}));
  const tool=(await client.listTools()).tools.find(tool=>tool.name==='cobrowse_window_diagnostics');
  assert.equal(tool.annotations.readOnlyHint,true);assert.equal(tool.inputSchema.properties.probe,undefined);
  assert.deepEqual(Object.keys(tool.inputSchema.properties).sort(),['after','window_id']);
  const response=await client.callTool({name:tool.name,arguments:{window_id:handle.id}});assert.ok(!response.isError);
  const result=JSON.parse(response.content[0].text);assert.equal(result.tabs.length,1);assert.equal(result.lifecycle[0].kind,'open_seen');
  assert.equal(tab.messages.length,0);assert.ok(!/private.invalid|secret-path|secret-token|pipe|token/.test(JSON.stringify(result)));
  const unavailable=await client.callTool({name:tool.name,arguments:{window_id:'not-a-window'}});assert.equal(unavailable.isError,true);
 }finally{await client.close();handle.dispose();diagnostics.dispose();fs.rmSync(root,{recursive:true,force:true});}
});
