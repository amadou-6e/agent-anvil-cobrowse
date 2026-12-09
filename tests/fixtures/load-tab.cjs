/** Generated CDP tab for transport tests; records commands and never hosts real content. */
function loadTab(url = 'about:blank', options = {}) {
  const callbacks = new Set(), messages = [];
  let closed = 0, loader = 0;
  const tab = { url, messages, close: async () => {},
    startCDPSession: async () => ({
      onDidReceiveMessage(fn) { callbacks.add(fn); return { dispose: () => callbacks.delete(fn) }; },
      close: async () => { closed++; },
      async sendMessage(message) {
        messages.push(message);
        let result = {};
        if (message.method === 'Target.getTargets') result = { targetInfos: [{ type: 'page', url: tab.url, targetId: 'target' }] };
        if (message.method === 'Target.attachToTarget') result = { sessionId: 'page' };
        if (message.method === 'Page.getFrameTree') result = { frameTree: { frame: { id: 'root', loaderId: String(loader), url: options.initialError && loader === 0 ? 'chrome-error://chromewebdata/' : tab.url, ...(options.initialError && loader === 0 ? {unreachableUrl:tab.url} : {}) } } };
        if (message.method === 'Runtime.evaluate') result = { result: { value: options.ready || 'complete' } };
        if (message.method === 'Page.navigate') { if (!options.uncommitted) tab.url = message.params.url; result = { frameId: 'root', ...(options.errorText ? { errorText: options.errorText } : {}) }; }
        if (message.method === 'Page.reload') {
          options.onReload?.();
          if (!options.uncommitted) {
            if(options.reloadDelay)setTimeout(()=>loader++,options.reloadDelay);
            else loader++;
          }
        }
        queueMicrotask(() => {
          if (message.method === 'Page.navigate') {
            const emit = (method, params) => { for (const callback of callbacks) callback({ sessionId: 'page', method, params }); };
            if (options.httpStatus) {
              emit('Network.requestWillBeSent', { type: 'Document', frameId: 'root', requestId: 'main' });
              emit('Network.responseReceived', { requestId: 'main', response: { status: options.httpStatus } });
            }
            if (options.childFailure) {
              emit('Network.requestWillBeSent', { type: 'Document', frameId: 'child', requestId: 'child' });
              emit('Network.loadingFailed', { requestId: 'child', errorText: 'net::ERR_CONNECTION_REFUSED' });
            }
          }
          for (const callback of callbacks) callback({ id: message.id, result });
        });
      },
    }),
    get closedSessions() { return closed; },
    get listeners() { return callbacks.size; },
  };
  return tab;
}
module.exports = { loadTab };
