/** Shared MCP/REST schemas and real IPC capability enforcement. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import net from 'node:net';
import {parseArguments,operations} from '../mcp/models.mjs';
import {startObservation} from '../src/observation.js';
const send=(config,operation,args)=>new Promise((resolve,reject)=>{const s=net.createConnection(config.pipe);let text='';s.setEncoding('utf8');s.on('connect',()=>s.write(JSON.stringify({token:config.token,operation,args})+'\n'));s.on('data',c=>text+=c);s.on('end',()=>resolve(JSON.parse(text)));s.on('error',reject);});
test('MCP and REST share strict bounded schemas and actionable dropdown guidance',()=>{
 assert.deepEqual(parseArguments('press',{ref:'ref',key:'Enter'}),{ref:'ref',key:'Enter'});
 assert.deepEqual(parseArguments('select',{ref:'ref',value:''}),{ref:'ref',value:''});
 for(const key of ['Ctrl+A','F12','text','Shift+Tab'])assert.throws(()=>parseArguments('press',{ref:'ref',key}));
 assert.throws(()=>parseArguments('select',{ref:'ref',value:'x'.repeat(513)}));
 assert.throws(()=>parseArguments('press',{ref:'ref',key:'Enter',modifiers:2}));
 assert.match(operations.find(o=>o[1]==='read_page')[2],/Read again after opening a popup/);
});
test('real pipe denies View, admits Interact, and records both operation names without values',async()=>{
 for(const mode of ['read_only','interact']) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dropdown-contract-'));let handle;const dispatched=[];
 try {
 handle=await startObservation({globalStorageUri:{fsPath:root},subscriptions:[]},{url:'https://example.org'},{mode,discoveryDirectory:path.join(root,'registry'),controllerFactory:async()=>({perform:async(operation,args)=>{dispatched.push(operation);return {status:'action_dispatched'};},dispose:async()=>{}})});
 const config=JSON.parse(fs.readFileSync(handle.connectionFile,'utf8'));
 for(const [operation,args] of [['press',{ref:'ref',key:'Enter'}],['select',{ref:'ref',value:'private-value'}]]) {
 const result=await send(config,operation,args);assert.equal(result.error,mode==='read_only'?'capability_denied':undefined);
 }
 assert.deepEqual(dispatched,mode==='interact'?['press','select']:[]);
 const audit=handle.inspect().requests;assert.deepEqual(audit.map(r=>r.operation),['press','select']);assert.ok(!JSON.stringify(audit).includes('private-value'));
 }finally{await handle?.dispose();fs.rmSync(root,{recursive:true,force:true});}
 }
});
