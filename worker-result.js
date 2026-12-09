/** Keep refreshed credentials origin-scoped and reports restricted to typed diagnostics. */
function workerResult(raw, origin) {
  if (!raw || typeof raw.authenticated !== 'boolean' || typeof raw.checkpoint !== 'boolean'
    || typeof raw.browser_version !== 'string' || !/^\d+(?:\.\d+){1,3}$/.test(raw.browser_version)
    || !Number.isFinite(raw.elapsed_seconds) || raw.elapsed_seconds < 0) throw new Error('invalid_worker_result');
  const diagnostics = { authenticated: raw.authenticated, checkpoint: raw.checkpoint, browser_version: raw.browser_version, elapsed_seconds: raw.elapsed_seconds };
  if (!raw.authenticated) return { diagnostics };
  if (!raw.state || !Array.isArray(raw.state.cookies) || !Array.isArray(raw.state.origins)) throw new Error('invalid_worker_state');
  const hostname = new URL(origin).hostname;
  const state = {
    cookies: raw.state.cookies.filter(cookie => typeof cookie.domain === 'string' && (hostname === cookie.domain.replace(/^\./, '') || hostname.endsWith('.' + cookie.domain.replace(/^\./, '')))),
    origins: raw.state.origins.filter(item => item.origin === origin),
  };
  if (state.origins.length > 1 || state.cookies.some(cookie => cookie.partitionKey || cookie.partitionKeyOpaque)) throw new Error('invalid_worker_state');
  if (Buffer.byteLength(JSON.stringify(state)) > 8000000) throw new Error('state_size_limit');
  return { diagnostics, state };
}

module.exports = { workerResult };
