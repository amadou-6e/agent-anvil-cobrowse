/** Grant scope must survive load gaps without permitting operations on other sites. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { SharedBrowser } = require('../src/browser');
const { safeError, retryable } = require('../src/errors');

test('status exposes live visibility and advisory screenshot availability without activating the page', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  let visibility = 'hidden';
  browser.documentState = async () => ({ ready: 'complete', visibility });
  browser.evaluate = async helper => {
    assert.equal(helper.name, 'toolbarDiagnostics');
    return { scrollY: 0, viewport: { width: 800, height: 600 }, failures: [] };
  };
  browser.send = async () => assert.fail('Status must not capture or activate the page');
  const hidden = await browser.perform('status');
  assert.equal(hidden.available, true);
  assert.equal(hidden.visibility, 'hidden');
  assert.equal(hidden.screenshotAvailable, true);
  assert.equal(hidden.toolbarLayout.scrollY, 0);
  visibility = 'visible';
  const visible = JSON.parse(JSON.stringify(await browser.perform('status')));
  assert.equal(visible.visibility, 'visible');
  assert.equal(visible.screenshotAvailable, true);
  assert.equal(visible.readyState, 'complete');
  browser.evaluate = async () => { throw new Error('page_loading'); };
  const withoutDiagnostics = await browser.perform('status');
  assert.equal(withoutDiagnostics.available, true);
  assert.equal(withoutDiagnostics.toolbarLayout, undefined);
  assert.equal(withoutDiagnostics.visibility, 'visible');
});

test('screenshots do not activate the native browser view', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  const sent = [];
  browser.cleanupCommand = async method => { assert.equal(method, 'Page.stopScreencast'); sent.push(method); };
  browser.documentState = async () => ({ ready: 'complete', visibility: 'visible' });
  browser.send = async (method, params) => {
    sent.push(method);
    if (method === 'Page.startScreencast') {
      assert.deepEqual(params, { format: 'png', maxWidth: 1, maxHeight: 1, everyNthFrame: 1 });
      return {};
    }
    assert.equal(method, 'Page.captureScreenshot');
    assert.deepEqual(params, { format: 'png', fromSurface: true, captureBeyondViewport: false });
    return { data: 'fixture-image' };
  };
  assert.deepEqual(await browser.perform('screenshot', {}), {
    mimeType: 'image/png', data: 'fixture-image',
  });
  assert.deepEqual(sent, ['Page.startScreencast', 'Page.captureScreenshot', 'Page.stopScreencast']);
});

test('hidden pages capture their surface without any activation request', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  browser.documentState = async () => ({ ready: 'complete', visibility: 'hidden' });
  browser.send = async (method, params) => {
    if (method === 'Page.startScreencast') return {};
    assert.equal(method, 'Page.captureScreenshot');
    assert.deepEqual(params, { format: 'png', fromSurface: true, captureBeyondViewport: false });
    return { data: 'background-page-pixels' };
  };
  assert.equal((await browser.perform('screenshot')).data, 'background-page-pixels');
});

test('an overlay appearing during surface capture does not invalidate the page image', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => assert.fail('Unexpected revocation'));
  let checks = 0;
  browser.documentState = async () => ({ visibility: ++checks === 1 ? 'visible' : 'hidden' });
  browser.send = async () => ({ data: 'granted-page-pixels' });
  assert.equal((await browser.perform('screenshot')).data, 'granted-page-pixels');
  assert.equal(checks, 2);
  assert.equal(browser.closed, false);
});

test('recording retains background page images without changing recording consent', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => assert.fail('Unexpected revocation'));
  browser.documentState = async () => ({ visibility: 'hidden' });
  browser.send = async method => {
    if (method === 'Page.startScreencast') return {};
    assert.equal(method, 'Page.captureScreenshot');
    return { data: 'background-event-pixels' };
  };
  browser.history.active = true;
  browser.history.record({ navigation: 0 });
  await browser.history.chain;
  assert.equal(browser.history.events[0].status, 'captured');
  assert.equal((await browser.perform('event_screenshot', { sequence: 1 })).data, 'background-event-pixels');
  assert.equal(browser.history.active, true);
});

test('revocation during a background capture prevents returning its image', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  browser.documentState = async () => ({ visibility: 'hidden' });
  browser.send = async method => { if (method === 'Page.captureScreenshot') browser.closed = true; return { data: 'revoked-pixels' }; };
  await assert.rejects(browser.perform('screenshot'), /sharing_stopped/);
});

test('a document change during background capture discards the unsettled image', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  let checks = 0;
  browser.documentState = async () => { if (++checks === 2) throw new Error('page_loading'); return { visibility: 'hidden' }; };
  browser.send = async () => ({ data: 'unsettled-pixels' });
  await assert.rejects(browser.perform('screenshot'), /page_loading/);
});

test('load gaps pause access and site changes preserve the selected tab grant', () => {
  const tab = { url: 'https://example.org/' };
  const reasons = [];
  const browser = new SharedBrowser(tab, 'read_only', reason => reasons.push(reason));
  for (const url of ['', 'about:blank']) {
    tab.url = url;
    assert.throws(() => browser.assertGranted(), /page_loading/);
  }
  assert.deepEqual(reasons, []);
  tab.url = 'https://other.example/';
  browser.snapshot = 'stale-reference';
  assert.doesNotThrow(() => browser.assertGranted());
  assert.equal(browser.origin, 'https://example.org');
  // CDP navigation clears references and advances the document origin; a late
  // BrowserTab URL notification must never overwrite that newer origin.
  browser.origin = 'https://other.example';
  browser.snapshot = undefined;
  tab.url = 'https://example.org/';
  assert.doesNotThrow(() => browser.assertGranted());
  assert.equal(browser.origin, 'https://other.example');
  assert.deepEqual(reasons, []);
  for (const url of ['file:///private/file', 'javascript:alert(1)']) {
    tab.url = url;
    assert.throws(() => browser.assertGranted(), /page_loading/);
  }
});

test('marker recovery retries transient errors without revoking consent', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => assert.fail('unexpected revocation'));
  let attempts = 0;
  browser.history.active = true;
  browser.mark = async () => { if (++attempts === 1) throw new Error('context disappeared'); };
  await browser.restoreMarker();
  assert.equal(attempts, 2);
  assert.equal(browser.closed, false);
});

test('retryable codes survive redaction and do not disclose arbitrary protocol text', () => {
  for (const code of ['observation_busy', 'protocol_timeout', 'observation_timeout', 'page_loading', 'element_obscured']) {
    assert.equal(safeError(new Error(code)), code);
    assert.ok(retryable.includes(code));
  }
  assert.equal(safeError(new Error('private URL')), 'observation_failed');
  assert.equal(safeError(Object.assign(new Error('socket reset'), { code: 'ECONNRESET' })), 'connection_reset');
});

test('exhausted marker recovery pauses recording and reports it without revoking', async () => {
  const changes = [];
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => assert.fail('unexpected revocation'), state => changes.push(state));
  browser.history.active = true;
  browser.mark = async () => { throw new Error('context disappeared'); };
  await browser.restoreMarker();
  assert.equal(browser.history.active, false);
  assert.equal(browser.closed, false);
  assert.equal(changes.at(-1).error, 'marker_unavailable');
});

test('Stop drains an outstanding marker write before removing the final marker', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  let release;
  let marker = false;
  browser.renderMarker = () => new Promise(resolve => { release = () => { marker = true; resolve(); }; });
  browser.sessionId = 'fixture';
  browser.connection = { send: async method => { if (method === 'Runtime.evaluate') marker = false; }, dispose() {} };
  const pending = browser.mark();
  const stopped = browser.dispose();
  assert.equal(browser.closed, true);
  release();
  await pending;
  await stopped;
  assert.equal(marker, false);
});

test('known page action errors retain their code at the browser boundary', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'interact', () => {});
  browser.contexts = new Set();
  browser.contextId = 1;
  browser.connection = { send: async () => ({ result: { value: { error: 'element_unavailable' } } }) };
  await assert.rejects(browser.evaluate(() => {}, []), /element_unavailable/);
});

test('agent navigation waits until the verification screen is removed', async () => {
  const browser = new SharedBrowser({ url: 'https://hashnode.com/' }, 'session_data', () => {});
  let waiting = true;
  let navigations = 0;
  browser.documentState = async () => ({ verificationInProgress: waiting });
  browser.send = async method => { assert.equal(method, 'Page.navigate'); navigations++; return {}; };
  await assert.rejects(browser.perform('navigate', { url: '/next' }), /page_loading/);
  assert.equal(navigations, 0);
  waiting = false;
  await browser.perform('navigate', { url: '/next' });
  assert.equal(navigations, 1);
});

test('Stop drains an in-flight throbber write and removes the resulting screen', async () => {
  const browser = new SharedBrowser({ url: 'https://hashnode.com/' }, 'session_data', () => {});
  browser.contextId = 1; browser.contexts = new Set([1]); browser.sessionId = 'fixture';
  let release;
  let visible = false;
  browser.connection = {
    send: async (method, args) => {
      if (args.expression?.includes('function loginProgress') && args.expression.endsWith('(...[false])')) {
        return new Promise(resolve => { release = () => { visible = true; resolve({ result: { value: true } }); }; });
      }
      if (args.expression?.includes('function loginProgress')) visible = false;
      return { result: { value: true } };
    }, dispose() {},
  };
  const drawn = browser.showLoginProgress();
  const rejected = assert.rejects(drawn, /sharing_stopped/);
  const stopped = browser.dispose();
  release();
  await Promise.all([rejected, stopped]);
  assert.equal(visible, false);
});

test('cleanup failures do not skip marker removal or binding removal', async () => {
  const browser = new SharedBrowser({ url: 'about:blank' }, 'read_only', () => {});
  browser.origin = 'https://example.org';
  browser.followScript = 'old-script';
  browser.contextId = 1;
  browser.sessionId = 'fixture';
  const sent = [];
  browser.connection = {
    async send(method, params) {
      sent.push({ method, params });
      if (method === 'Page.removeScriptToEvaluateOnNewDocument' || params.contextId) throw new Error('old resource gone');
    },
    dispose() {},
  };
  await browser.dispose();
  assert.ok(sent.some(item => item.method === 'Runtime.evaluate' && !item.params.contextId));
  assert.ok(sent.some(item => item.method === 'Runtime.removeBinding'));
});

test('lost evaluation context is retryable and clears the cached context', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'interact', () => {});
  browser.contexts = new Set([1]);
  browser.contextId = 1;
  browser.connection = { send: async () => { throw new Error('Cannot find context with specified id'); } };
  await assert.rejects(browser.evaluate(() => {}, []), /page_loading/);
  assert.equal(browser.contextId, undefined);
  assert.equal(browser.contexts.has(1), false);
});

test('protocol error codes distinguish missing methods from missing targets', async () => {
  const { protocol } = require('../src/cdp');
  let listener;
  const connection = protocol({
    onDidReceiveMessage(callback) { listener = callback; return { dispose() {} }; },
    async sendMessage(message) { listener({ id: message.id, error: { code: -32601, message: 'Method not found' } }); },
  });
  await assert.rejects(connection.send('Unknown.method'), error => error.protocolCode === -32601);
  connection.dispose();
});


/** Minimal CDP transport exercises real grant initialization and cleanup. */
function recordingTab(failStart = false) {
  const listeners = new Set(), messages = [];
  const tab = { url: 'https://example.org/', messages, emit(event) { for (const listener of listeners) listener(event); }, startCDPSession: async () => ({
    onDidReceiveMessage(fn) { listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
    onDidClose() { return { dispose() {} }; }, close: async () => {},
    async sendMessage(message) {
      messages.push(message);
      if (failStart && message.method === 'Page.addScriptToEvaluateOnNewDocument') throw new Error('recording_unavailable');
      const result = {
        'Target.getTargets': { targetInfos: [{ type: 'page', url: tab.url, targetId: 'target' }] },
        'Target.attachToTarget': { sessionId: 'page' },
        'Page.getFrameTree': { frameTree: { frame: { id: 'root' } } },
        'Page.createIsolatedWorld': { executionContextId: 1 },
        'Page.addScriptToEvaluateOnNewDocument': { identifier: 'automatic' },
        'Runtime.evaluate': { result: { value: true } },
      }[message.method] || {};
      queueMicrotask(() => { for (const listener of listeners) listener({ id: message.id, result }); });
    },
  }) }; return tab;
}

test('real grant initialization starts recording before it returns in every mode', async () => {
  for (const mode of ['read_only', 'interact', 'session_data']) {
    const tab = recordingTab();
    const browser = await SharedBrowser.open(tab, mode, () => {});
    try {
      assert.equal(browser.history.active, true);
      assert.ok(tab.messages.some(m => m.method === 'Page.addScriptToEvaluateOnNewDocument'));
      await assert.rejects(browser.setFollowing(false), /recording_required/);
      assert.equal(browser.history.active, true);
    } finally { await browser.dispose(); }
  }
});

test('failure to initialize recording rejects the grant and disposes its listeners', async () => {
  const tab = recordingTab(true);
  await assert.rejects(SharedBrowser.open(tab, 'read_only', () => {}), /recording_unavailable/);
});


test('a later successful marker restore retries automatic recording after failure', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  browser.history.active = false;
  browser.send = async method => { assert.equal(method, 'Page.addScriptToEvaluateOnNewDocument'); return { identifier: 'retry' }; };
  browser.mark = async () => {};
  await browser.restoreMarker();
  assert.equal(browser.history.active, true);
  assert.equal(browser.followScript, 'retry');
});

test('toolbar lifecycle cleanup runs in the isolated world and keeps a DOM-only fallback', async () => {
  const browser = new SharedBrowser({ url: 'https://example.org/' }, 'read_only', () => {});
  browser.contextId = 12; browser.sessionId = 'fixture';
  const calls = [];
  browser.connection = { send: async (method, args) => { calls.push({ method, args }); }, dispose() {} };
  await browser.dispose();
  const cleanup = calls.filter(c => c.args.expression?.includes('function sharingFrame'));
  assert.equal(cleanup.length, 2);
  assert.equal(cleanup[0].args.contextId, 12);
  assert.equal(cleanup[1].args.contextId, undefined);
});


test('toolbar diagnostics expose only known reasons from the granted isolated context', async () => {
  const tab = recordingTab();
  const browser = await SharedBrowser.open(tab, 'read_only', () => {});
  try {
    const emit = (context, state, reason) => tab.emit({ sessionId: browser.sessionId, method: 'Runtime.bindingCalled',
      params: { name: browser.binding, executionContextId: context, payload: JSON.stringify({ kind: 'toolbar_state', state, reason }) } });
    emit(999, 'hidden_layout_conflict', 'root_layout');
    assert.equal(browser.toolbarState, undefined);
    emit(browser.contextId, 'hidden_layout_conflict', 'clipped_content');
    assert.equal(browser.toolbarReason, 'clipped_content');
    emit(browser.contextId, 'hidden_layout_conflict', 'PRIVATE-PAGE-TEXT');
    assert.equal(browser.toolbarReason, undefined);
    emit(browser.contextId, 'flow');
    assert.equal(browser.toolbarState, 'flow');
    assert.equal(browser.toolbarReason, undefined);
    assert.equal(browser.history.sequence, 0);
  } finally { await browser.dispose(); }
});

test('sidebar requests require the isolated granted context and exclude agent actions', async () => {
  const tab = recordingTab();
  const changes = [];
  const browser = await SharedBrowser.open(tab, 'read_only', () => {}, state => changes.push(state));
  try {
    const emit = context => tab.emit({ sessionId: browser.sessionId, method: 'Runtime.bindingCalled',
      params: { name: browser.binding, executionContextId: context, payload: JSON.stringify({ kind: 'sidebar_requested' }) } });
    const count = () => changes.filter(state => state.sidebarRequested).length;
    emit(999);
    assert.equal(count(), 0);
    emit(browser.contextId);
    assert.equal(count(), 1);
    browser.agentClickUntil = Date.now() + 1000;
    emit(browser.contextId);
    assert.equal(count(), 1);
    assert.equal(browser.history.sequence, 0);
  } finally { await browser.dispose(); }
});

test('recording pulses acknowledge accepted events and coalesce a burst', async () => {
  const tab = recordingTab();
  const browser = await SharedBrowser.open(tab, 'read_only', () => {});
  try {
    const pulses = [];
    browser.evaluate = async fn => { if (fn.name === 'pulseRecording') pulses.push(fn.name); };
    browser.history.record = () => { if (browser.history.active) browser.history.sequence++; };
    browser.history.active = false;
    const emit = context => tab.emit({ sessionId: browser.sessionId, method: 'Runtime.bindingCalled',
      params: { name: browser.binding, executionContextId: context, payload: JSON.stringify({ origin: browser.origin, tag: 'button' }) } });
    emit(browser.contextId);
    assert.equal(pulses.length, 0, 'Inactive recording never acknowledges an event');
    browser.history.active = true;
    emit(999);
    assert.equal(pulses.length, 0, 'Untrusted contexts cannot pulse');
    for (let i = 0; i < 10; i++) emit(browser.contextId);
    assert.equal(browser.history.sequence, 10);
    assert.equal(pulses.length, 1);
    browser.nextRecordingPulse = 0;
    emit(browser.contextId);
    assert.equal(pulses.length, 2);
  } finally { await browser.dispose(); }
});


test('overlapping captures share frames and a new capture waits for prior teardown', async () => {
  const browser = new SharedBrowser({url:'https://example.org/'}, 'read_only', () => {});
  browser.documentState = async () => ({visibility:'hidden'});
  const images = Array.from({length:3}, () => Promise.withResolvers());
  const stop = Promise.withResolvers();
  let starts=0, captures=0, stops=0;
  browser.send = async method => {
    if(method==='Page.startScreencast'){starts++;return {};}
    assert.equal(method,'Page.captureScreenshot');
    return images[captures++].promise;
  };
  browser.cleanupCommand = async method => {
    assert.equal(method,'Page.stopScreencast');
    if(++stops===1)await stop.promise;
  };
  const pending=[];
  try {
    pending.push(browser.perform('screenshot'),browser.perform('screenshot'));
    await new Promise(setImmediate);
    assert.equal(starts,1);assert.equal(captures,2);
    images[0].resolve({data:'first'});
    assert.equal((await pending[0]).data,'first');assert.equal(stops,0);
    images[1].resolve({data:'second'});
    await new Promise(setImmediate);assert.equal(stops,1);
    pending.push(browser.perform('screenshot'));
    await new Promise(setImmediate);assert.equal(starts,1);assert.equal(captures,2);
    stop.resolve();await new Promise(setImmediate);
    assert.equal(starts,2);assert.equal(captures,3);
    images[2].resolve({data:'third'});
    assert.equal((await pending[1]).data,'second');assert.equal((await pending[2]).data,'third');
    assert.equal(stops,2);assert.equal(browser.captureUsers,0);
  } finally {
    stop.resolve();for(const image of images)image.resolve({data:'cleanup'});
    await Promise.allSettled(pending);
  }
});

test('capture and frame startup failures release resources and permit a fresh capture', async () => {
  for(const failure of ['Page.startScreencast','Page.captureScreenshot']) {
    const browser = new SharedBrowser({url:'https://example.org/'},'read_only',()=>{});
    browser.documentState=async()=>({visibility:'hidden'});
    let failed=false,stops=0;
    browser.send=async method=>{
      if(method===failure&&!failed){failed=true;throw Error('protocol_timeout');}
      return {data:'fresh'};
    };
    browser.cleanupCommand=async method=>{assert.equal(method,'Page.stopScreencast');stops++;};
    await assert.rejects(browser.perform('screenshot'),/screenshot_timeout/);
    assert.equal(browser.captureUsers,0);assert.equal(stops,1);
    assert.equal((await browser.perform('screenshot')).data,'fresh');
    assert.equal(stops,2);assert.equal(browser.captureUsers,0);
  }
});

test('revocation while stopping frame production prevents returning captured pixels', async () => {
  const browser=new SharedBrowser({url:'https://example.org/'},'read_only',()=>{});
  browser.documentState=async()=>({visibility:'hidden'});
  browser.send=async()=>({data:'revoked-during-cleanup'});
  browser.cleanupCommand=async()=>{browser.closed=true;};
  await assert.rejects(browser.perform('screenshot'),/sharing_stopped/);
  assert.equal(browser.captureUsers,0);
});

test('only the selected page session can supply frame acknowledgements', async () => {
  const tab=recordingTab(),browser=await SharedBrowser.open(tab,'read_only',()=>{});
  try {
    tab.emit({sessionId:'another-page',method:'Page.screencastFrame',params:{sessionId:3,data:'ignored'}});
    tab.emit({sessionId:browser.sessionId,method:'Page.screencastFrame',params:{sessionId:74,data:'unused-tiny-frame'}});
    tab.emit({sessionId:browser.sessionId,method:'Page.screencastFrame',params:{sessionId:'invalid'}});
    await new Promise(setImmediate);
    const acks=tab.messages.filter(m=>m.method==='Page.screencastFrameAck');
    assert.equal(acks.length,1);assert.deepEqual(acks[0].params,{sessionId:74});
    assert.equal(acks[0].sessionId,browser.sessionId);
  } finally {await browser.dispose();}
});


test('a host rejecting frame production fails closed without returning an unprepared image', async () => {
  const browser=new SharedBrowser({url:'https://example.org/'},'read_only',()=>{});
  browser.documentState=async()=>({visibility:'visible'});
  let captures=0,stops=0;
  browser.send=async method=>{
    if(method==='Page.startScreencast')throw Error('unsupported_frame_source');
    captures++;return {data:'must-not-return'};
  };
  browser.cleanupCommand=async()=>{stops++;};
  await assert.rejects(browser.perform('screenshot'),/unsupported_frame_source/);
  assert.equal(captures,0);assert.equal(stops,1);assert.equal(browser.captureUsers,0);
});
