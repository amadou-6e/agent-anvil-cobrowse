/** Bounded load metadata for a newly opened tab; never grants ordinary page access. */
const { protocol } = require('./cdp');
const { networkFailure } = require('./errors');
const { performance } = require('node:perf_hooks');

/** Inspect load completion or a browser-generated error, without returning page content.
 * Only the root frame is examined. Ordinary pages expose readiness only; error-code
 * contents are never inspected, including Chromium error pages. A supplied
 * destination is navigated once, after the listener is ready.
 * The deadline covers attachment and requests; late sessions are closed as well.
 */
async function inspectLoad(tab, timeout = 4000, destination, reload = false, authorized = () => true, observe = () => {}) {
  let expired = false, session, connection, listener, timer, httpStatus, dispatched = false;
  const deadline = Date.now() + timeout, started = performance.now();
  let stage = 'cdp_session', stageStarted = started, finished;
  const stages = [];
  let targetMatches;
  const notify = value => { try { observe(value); } catch (_) { /* Diagnostics cannot change load behavior. */ } };
  const elapsed = since => Math.max(0, Math.round(performance.now() - since));
  const advance = next => {
    if (expired) throw new Error('diagnostic_deadline');
    stages.push({ stage, stage_code: 'ok', elapsed_ms: elapsed(stageStarted) });
    stage = next; stageStarted = performance.now();
    notify({ stage, stage_code: 'pending', elapsed_ms: elapsed(started), navigation_dispatched: dispatched });
  };
  const finish = (result, code = 'ok') => {
    if (finished) return finished;
    stages.push({ stage, stage_code: code, elapsed_ms: elapsed(stageStarted) });
    finished = { ...result, stage, stage_code: code, elapsed_ms: elapsed(started), deadline_ms: timeout,
      stages: stages.slice(0, 8), ...(targetMatches === undefined ? {} : { target_matches: targetMatches }) };
    notify({ ...finished, navigation_dispatched: dispatched });
    return finished;
  };
  notify({ stage, stage_code: 'pending', elapsed_ms: 0, navigation_dispatched: false });
  const unknown = { state: 'unknown', reason: 'load_diagnostics_unavailable' };
  const work = (async () => {
    if (typeof tab?.startCDPSession !== 'function') return finish(unknown, 'none');
    session = await tab.startCDPSession();
    if (expired) { void session.close().catch(() => {}); return unknown; }
    connection = protocol(session);
    advance('targets');
    const { targetInfos } = await connection.send('Target.getTargets');
    advance('target_match');
    const pages = targetInfos.filter(t => t.type === 'page' && t.url === tab.url);
    targetMatches = Math.min(3, pages.length);
    if (pages.length !== 1) return finish({ state: 'unknown', reason: 'selected_page_ambiguous' }, pages.length ? 'ambiguous' : 'none');
    advance('attach');
    const { sessionId } = await connection.send('Target.attachToTarget', { targetId: pages[0].targetId, flatten: true });
    const send = (method, params = {}) => connection.send(method, params, sessionId);
    let failed, rootFrame;
    const mainRequests = new Set();
    listener = session.onDidReceiveMessage(raw => {
      const event = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (event.sessionId !== sessionId) return;
      if (event.method === 'Network.requestWillBeSent' && event.params.type === 'Document' && event.params.frameId === rootFrame) mainRequests.add(event.params.requestId);
      if (event.method === 'Network.responseReceived' && mainRequests.has(event.params.requestId) && Number.isInteger(event.params.response?.status)) httpStatus = event.params.response.status;
      if (event.method === 'Network.loadingFailed' && mainRequests.has(event.params.requestId)) failed = networkFailure(event.params.errorText);
    });
    advance('frame');
    const initialFrame = (await send('Page.getFrameTree')).frameTree.frame;
    rootFrame = initialFrame.id;
    advance('enable');
    await send('Page.enable');
    await send('Network.enable');
    if (destination || reload) advance('dispatch');
    if (destination) {
      if (expired || Date.now() >= deadline) return finish({ state: 'unknown', reason: 'load_diagnostics_timed_out' }, 'timeout');
      dispatched = true;
      notify({ stage, stage_code: 'pending', elapsed_ms: elapsed(started), navigation_dispatched: true });
      const navigation = await send('Page.navigate', { url: destination });
      if (navigation.errorText) return finish({ state: 'failed', error_code: networkFailure(navigation.errorText) }, 'rejected');
    }
    if (reload) {
      if (expired || Date.now() >= deadline) return finish(unknown, 'timeout');
      if (!authorized()) return finish({state:'unknown',reason:'reload_not_authorized'}, 'rejected');
      dispatched = true;
      notify({ stage, stage_code: 'pending', elapsed_ms: elapsed(started), navigation_dispatched: true });
      await send('Page.reload');
    }
    advance('readiness');
    while (!expired && Date.now() < deadline) {
      const { frameTree } = await send('Page.getFrameTree');
      const frame = frameTree.frame;
      // Page.reload acknowledges dispatch before replacing an old error/complete document.
      if (reload && !failed && frame.loaderId === initialFrame.loaderId) {
        await new Promise(resolve => setTimeout(resolve, 100)); continue;
      }
      if (frame.unreachableUrl && frame.url.startsWith('chrome-error://')) {
        return finish({ state: 'failed', error_code: failed || 'UNKNOWN_NETWORK_ERROR' }, 'rejected');
      }
      if (failed) return finish({ state: 'failed', error_code: failed }, 'rejected');
      if (httpStatus >= 400) return finish({ state: 'failed', error_code: 'HTTP_ERROR' }, 'rejected');
      if (frame.url.startsWith('about:blank') || frame.url.startsWith('chrome-error://')) return finish({ state: 'unknown', reason: 'navigation_not_committed' }, 'not_committed');
      const result = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
      if (result.result?.value === 'complete') return finish({ state: 'loaded', render_verified: false });
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return finish({ state: 'loading', render_verified: false }, 'timeout');
  })().catch(() => finish(unknown, expired ? 'timeout' : 'threw'));
  try {
    const result = await Promise.race([work, new Promise(resolve => {
      timer = setTimeout(() => resolve(finish({ state: 'unknown', reason: 'load_diagnostics_timed_out' }, 'timeout')), timeout);
    })]);
    return { ...result, ...(httpStatus ? { http_status: httpStatus } : {}), navigation_dispatched: dispatched };
  } finally {
    expired = true;
    clearTimeout(timer);
    listener?.dispose();
    connection?.dispose();
    if (session) void session.close().catch(() => {});
  }
}

module.exports = { inspectLoad };
