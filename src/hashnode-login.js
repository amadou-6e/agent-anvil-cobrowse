/** Detect the owned Hashnode login completing without reading credentials. */
const { protocol } = require('./cdp');

/** Return only a dashboard-authentication signal from the current web document. */
function hashnodeLoginState() {
  if (location.origin !== 'https://hashnode.com' || /^\/(login|signup)(\/|$)/.test(location.pathname)) return false;
  const visible = element => element.getClientRects().length > 0;
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')].filter(visible).map(element => element.textContent.trim());
  const drafts = [...document.querySelectorAll('a')].some(element => visible(element) && element.textContent.trim() === 'All drafts');
  return headings.includes('Your publications') && headings.includes('Continue writing') && drafts;
}

/** Probe only the selected Hashnode tab; provider redirects are simply pending.
 * No cookies, storage, page text or screenshots are returned or exported.
 */
async function probeHashnodeLogin(tab) {
  try { if (new URL(tab.url).origin !== 'https://hashnode.com') return false; } catch (_) { return false; }
  const session = await tab.startCDPSession();
  const connection = protocol(session);
  try {
    const { targetInfos } = await connection.send('Target.getTargets');
    const targets = targetInfos.filter(target => target.type === 'page' && target.url === tab.url);
    if (targets.length !== 1) throw new Error('selected_page_ambiguous');
    const { sessionId } = await connection.send('Target.attachToTarget', { targetId: targets[0].targetId, flatten: true });
    const result = await connection.send('Runtime.evaluate', {
      expression: '(' + hashnodeLoginState.toString() + ')()', returnByValue: true,
    }, sessionId);
    return new URL(tab.url).origin === 'https://hashnode.com' && result.result?.value === true;
  } finally { connection.dispose(); await session.close().catch(() => {}); }
}

/** Poll one login flow and notify once; disposal cancels late detections.
 * Failed/navigation-time probes are retried. The callback owns export consent
 * and verification; cancelling it never causes another automatic prompt.
 */
function watchHashnodeLogin(tab, onAuthenticated, { probe = probeHashnodeLogin, intervalMs = 1000 } = {}) {
  let disposed = false;
  let detected = false;
  let pending;
  const timer = setInterval(() => { void check(); }, intervalMs);
  timer.unref?.();
  /** Serialize probes and suppress completion after closure or replacement. */
  function check() {
    if (disposed || detected) return Promise.resolve();
    if (pending) return pending;
    pending = (async () => {
      let authenticated;
      try { authenticated = await probe(tab); } catch (_) { return; }
      if (!authenticated || disposed || detected) return;
      detected = true;
      clearInterval(timer);
      await onAuthenticated();
    })().catch(() => {}).finally(() => { pending = undefined; });
    return pending;
  }
  void check();
  return {
    check,
    /** End polling without navigating, exporting or changing the owner's tab. */
    dispose() { disposed = true; clearInterval(timer); },
  };
}

module.exports = { hashnodeLoginState, probeHashnodeLogin, watchHashnodeLogin };
