/** Verify local IPC authorization, origin scope and revocation with no private browser. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { startObservation } = require('../src/observation');

/** Send one bounded request to the live local pipe and decode its response. */
function send(config, operation, token = config.token, args = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(config.pipe);
    let input = '';
    socket.setEncoding('utf8');
    socket.on('connect', () => socket.write(JSON.stringify({ operation, token, args }) + '\n'));
    socket.on('data', chunk => { input += chunk; });
    socket.on('end', () => {
      try { resolve(JSON.parse(input)); } catch (error) { reject(error); }
    });
    socket.on('error', reject);
  });
}

test('pipe keeps the selected tab grant across origins and revokes explicitly', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anvil-observation-test-'));
  const context = { globalStorageUri: { fsPath: root }, subscriptions: [] };
  const tab = { url: 'https://hashnode.com/' };
  let handle;
  try {
    await assert.rejects(startObservation(context, { url: 'file:///private/file' }), /site_not_allowed/);
    let disposed = false;
    const controllerFactory = async () => ({
      perform: async operation => { if (operation === 'status') return { available: true, recording: false }; throw new Error('unexpected_browser_operation'); },
      dispose: async () => { disposed = true; },
    });
    await assert.rejects(startObservation(context, tab, {
      controllerFactory, approvedOrigin: 'https://example.org',
    }), /approved_tab_changed/);
    handle = await startObservation(context, tab, { controllerFactory });
    const config = JSON.parse(fs.readFileSync(handle.connectionFile, 'utf8'));
    assert.deepEqual(await send(config, 'status', 'wrong'), { error: 'unauthorized' });
    assert.equal((await send(config, 'status')).result.mode, 'read_only');
    assert.deepEqual(await send(config, 'Network.getCookies'), { error: 'operation_not_supported' });
    assert.deepEqual(await send(config, 'Runtime.evaluate'), { error: 'operation_not_supported' });
    for (const operation of ['click', 'type', 'navigate', 'session_data']) {
      assert.deepEqual(await send(config, operation), { error: 'capability_denied' });
    }
    tab.url = 'https://example.org/';
    assert.equal((await send(config, 'status')).result.origin, 'https://example.org');
    assert.equal(handle.origin, 'https://example.org');
    assert.equal((await send(config, 'status')).result.mode, 'read_only');
    assert.deepEqual(await send(config, 'click'), { error: 'capability_denied' });
    tab.url = 'about:blank';
    assert.deepEqual(await send(config, 'status'), { error: 'page_loading' });
    tab.url = 'https://hashnode.com/';
    await handle.dispose();
    assert.equal(disposed, true);
    assert.equal(fs.existsSync(handle.connectionFile), false);
    await assert.rejects(send(config, 'status'));
    assert.equal(tab.url, 'https://hashnode.com/');
  } finally {
    handle?.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('session export is denied to Interact and available only in Session Data mode', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-session-permission-'));
  try {
    for (const mode of ['interact', 'session_data']) {
      let exports = 0;
      const handle = await startObservation({ globalStorageUri: { fsPath: root }, subscriptions: [] }, { url: 'https://example.org/' }, {
        mode, controllerFactory: async () => ({
          perform: async operation => { if (operation === 'session_data') exports++; return { origin: 'https://example.org/', state: { cookies: [] } }; },
          dispose: async () => {},
        }),
      });
      try {
        const config = JSON.parse(fs.readFileSync(handle.connectionFile, 'utf8'));
        const result = await send(config, 'session_data');
        if (mode === 'interact') { assert.deepEqual(result, { error: 'capability_denied' }); assert.equal(exports, 0); }
        else { assert.ok(result.result.state); assert.equal(exports, 1); assert.ok((await send(config, 'status')).result.capabilities.includes('session_data')); }
      } finally { await handle.dispose(); }
    }
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('contention and page timeouts are explicit retryable failures, not revoked grants', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anvil-contention-test-'));
  let release;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const handle = await startObservation({ globalStorageUri: { fsPath: root }, subscriptions: [] }, { url: 'https://example.org/' }, {
    controllerFactory: async () => ({
      perform: async operation => {
        if (operation === 'read_page') { entered(); await gate; return {}; }
        throw new Error('protocol_timeout');
      },
      dispose: async () => {},
    }),
  });
  try {
    const config = JSON.parse(fs.readFileSync(handle.connectionFile, 'utf8'));
    const pending = send(config, 'read_page');
    await started;
    assert.deepEqual(await send(config, 'status'), { error: 'observation_busy' });
    release();
    await pending;
    assert.deepEqual(await send(config, 'status'), { error: 'protocol_timeout' });
    assert.equal(fs.existsSync(handle.connectionFile), true);
  } finally { release(); await handle.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});


test('retained evidence stays readable during a held capture without releasing its page lock', async () => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cobrowse-evidence-lane-'));
  const entered=Promise.withResolvers(),gate=Promise.withResolvers();
  const tab={url:'https://example.org/'};let handle,pending;
  try {
    handle=await startObservation({globalStorageUri:{fsPath:root},subscriptions:[]},tab,{
      controllerFactory:async()=>({
        perform:async operation=>{
          if(operation==='screenshot'){entered.resolve();await gate.promise;return {data:'live'};}
          if(operation==='events')return {latestSequence:42,events:[{sequence:42,status:'captured'}]};
          if(operation==='event_screenshot')return {mimeType:'image/png',data:'retained'};
          if(operation==='feedback')return {feedback:[{note:'already retained'}]};
          assert.fail('A second page operation must not dispatch');
        },dispose:async()=>{},
      }),
    });
    const config=JSON.parse(fs.readFileSync(handle.connectionFile,'utf8'));
    pending=send(config,'screenshot');await entered.promise;
    assert.deepEqual(await send(config,'events','wrong',{after:0}),{error:'unauthorized'});
    assert.equal((await send(config,'events',config.token,{after:0})).result.latestSequence,42);
    assert.equal((await send(config,'event_screenshot',config.token,{sequence:42})).result.data,'retained');
    assert.equal((await send(config,'feedback')).result.feedback[0].note,'already retained');
    assert.deepEqual(await send(config,'read_page'),{error:'observation_busy'});
    assert.deepEqual(await send(config,'session_data'),{error:'capability_denied'});
    tab.url='about:blank';assert.deepEqual(await send(config,'events'),{error:'page_loading'});
    tab.url='https://example.org/';
    assert.deepEqual(await send(config,'read_page'),{error:'observation_busy'});
    gate.resolve();assert.equal((await pending).result.data,'live');
    await handle.dispose();await assert.rejects(send(config,'events'));
  } finally {
    gate.resolve();if(pending)await pending.catch(()=>{});await handle?.dispose();
    fs.rmSync(root,{recursive:true,force:true});
  }
});
