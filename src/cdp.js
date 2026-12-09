/** Correlated page-target CDP requests over the declared VS Code browser API. */
function protocol(session) {
  let sequence = 0;
  const pending = new Map();
  const listener = session.onDidReceiveMessage(raw => {
    const message = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    clearTimeout(waiter.timer);
    if (message.error) {
      const error = new Error(message.error.message);
      error.protocolCode = message.error.code;
      waiter.reject(error);
    }
    else waiter.resolve(message.result || {});
  });
  return {
    send(method, params = {}, sessionId) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('protocol_timeout')); }, 15000);
        pending.set(id, {resolve, reject, timer});
        session.sendMessage({id, method, params, ...(sessionId ? {sessionId} : {})}).catch(error => {
          clearTimeout(timer);
          pending.delete(id);
          reject(error);
        });
      });
    },
    dispose() {
      listener.dispose();
      for (const waiter of pending.values()) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error('protocol_closed'));
      }
      pending.clear();
    }
  };
}


module.exports = { protocol };
