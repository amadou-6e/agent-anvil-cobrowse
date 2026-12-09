/** Bounded, runtime browser requests. Submission never opens tabs or grants access. */
const crypto = require('node:crypto');
const { webUrl } = require('./window-bridge');
const { inspectLoad } = require('./load-status');
const { site } = require('./workspace-state');
const { modes } = require('./permissions');

/** Keep agent proposals separate from owner decisions and actual browser membership. */
function createBrowserRequests(state, sharing, browser, changed = () => {}, reveal = async () => false, withOpening = operation => operation()) {
  const requests = new Map();
  let disposed = false;
  const publicStatus = request => ({ request_id: request.id, state: request.state, requested_mode: request.mode, site: site(request.url), ...(request.result || {}) });
  return {
    /** Accept only bounded HTTP proposals. No trusted agent identity is inferred from transport. */
    submit(args, target) {
      if (disposed) throw new Error('window_unavailable');
      if (!args || Object.keys(args).some(key => !['url', 'title', 'reason', 'mode', 'session_id'].includes(key))) throw new Error('invalid_browser_request');
      const url = webUrl(args.url);
      if (typeof args.title !== 'string' || !args.title.trim() || args.title.length > 100 || typeof args.reason !== 'string' || !args.reason.trim() || args.reason.length > 500 || typeof args.mode !== 'string' || (args.mode !== 'none' && !Object.hasOwn(modes, args.mode))) throw new Error('invalid_browser_request');
      if (args.session_id !== undefined && !state.sessions.has(args.session_id)) throw new Error('agent_session_not_allowed');
      const duplicate = [...requests.values()].find(item => ['pending', 'reviewing', 'opening'].includes(item.state) && item.target === target && item.url === url && item.mode === args.mode && item.session === args.session_id);
      if (duplicate) return publicStatus(duplicate);
      if ([...requests.values()].filter(item => ['pending', 'reviewing', 'opening'].includes(item.state)).length >= 20) throw new Error('browser_request_limit');
      while (requests.size >= 50) { const old = [...requests.values()].find(item => !['pending', 'reviewing', 'opening'].includes(item.state)); if (!old) break; requests.delete(old.id); }
      const targetRecord=target?state.track(target):undefined;
      const request = { id: crypto.randomUUID(), target, ...(targetRecord?{targetId:targetRecord.id,targetTitle:targetRecord.title,targetPort:targetRecord.port}:{}), url, title: args.title.trim(), reason: args.reason.trim(), mode: args.mode, session: args.session_id, state: 'pending' };
      requests.set(request.id, request); changed(request); return publicStatus(request);
    },
    /** Request owner approval for an exact live, unassigned tab without opening or navigating it. */
    submitExisting(args) {
      if(!args||Object.keys(args).some(key=>!['tab_id','title','reason','mode','session_id'].includes(key)))throw Error('invalid_browser_request');
      const record=state.find(args.tab_id);
      if(!record||!browser.browserTabs.includes(record.tab))throw Error('approved_tab_unavailable');
      if(record.session)throw Error('tab_already_connected');
      const {tab_id,...proposal}=args;
      return this.submit({...proposal,url:record.tab.url},record.tab);
    },
    status(id) { const request = requests.get(id); if (!request || disposed) throw new Error('browser_request_unavailable'); return publicStatus(request); },
    /** Withdraw only an untouched proposal; never race or reverse an owner decision. */
    cancel(args) {
      if (!args || Object.keys(args).some(key => key !== 'request_id')) throw Error('invalid_browser_request');
      const request = requests.get(args.request_id);
      if (!request || disposed) throw Error('browser_request_unavailable');
      if (request.state === 'cancelled') return publicStatus(request);
      if (request.state !== 'pending') throw Error('browser_request_not_pending');
      request.state = 'cancelled'; changed(); return publicStatus(request);
    },
    /** Reserve a proposed existing tab against competing automatic attachment. */
    hasPendingTab(tabId) {return [...requests.values()].some(item=>item.targetId===tabId&&['pending','reviewing','opening'].includes(item.state));},
    pending(sessionId) { return [...requests.values()].filter(item => item.session === sessionId && ['pending', 'reviewing', 'opening'].includes(item.state)); },
    /** An owner-only UI chooser returns a session/mode, decline or cancellation. Never exposed over IPC. */
    async review(id, choose) {
      const request = requests.get(id);
      if (!request || disposed || request.state !== 'pending') return;
      let reservation;
      request.state = 'reviewing'; changed();
      try {
        const decision = await choose(request);
        if (disposed) return;
        if (!decision) { request.state = 'pending'; return; }
        if (decision.decline) { request.state = 'declined'; return; }
        const session = state.sessions.get(decision.session);
        if (!session || (decision.mode !== 'none' && !Object.hasOwn(modes, decision.mode))) throw new Error('invalid_browser_request');
        await withOpening(async()=>{
        if(disposed)return;
        if(state.sessions.get(session.id)!==session)throw Error('agent_session_not_allowed');
        const existing=!request.target&&state.existing(request.url,tab=>browser.browserTabs.includes(tab),session);
        if(existing){request.result={tab_id:existing.id,reused:true,opened:false,focused:!!(await reveal(existing.tab)),session_id:existing.session||null,shared:!!sharing.inspect?.(existing.tab),mode:sharing.inspect?.(existing.tab)?.mode||'none',automatic_access:'existing_browser_preserved',guidance:'Existing browser reused without navigation, session reassignment or permission changes. Use Reload explicitly.'};request.state='reused';return;}
        reservation=state.reserve(session,request.target?.url||request.url,request.target&&state.track(request.target));
        const approvedOrigin = site(request.url);
        request.state = 'opening'; changed();
        const tab = request.target || await browser.openBrowserTab('about:blank#cobrowse-' + crypto.randomUUID(), { background: false, preserveFocus: false });
        state.openingSessions.set(tab,session);
        if (disposed) { if(!request.target)void tab.close?.().catch(() => {}); return; }
        // Once opened, every later failure preserves that tab's receipt and never retries opening.
        request.result = { tab_id: null, shared: false, ...(request.target?{existing:true}:{}) };
        if(request.target&&(!browser.browserTabs.includes(tab)||state.track(tab).session||site(tab.url)!==approvedOrigin)){request.state='opened_unshared';return;}
        request.result.tab_id = state.track(tab).id;
        const load = await inspectLoad(tab, 4000, request.target?undefined:request.url);
        request.result.load = load;
        request.result.actual_site = site(tab.url);
        const valid = () => !disposed && request.state === 'opening' && state.sessions.get(session.id) === session && browser.browserTabs.includes(tab) && !state.track(tab).session && site(tab.url) === approvedOrigin;
        if (site(tab.url) !== approvedOrigin) { request.result.access_not_applied = 'site_changed'; request.state = 'opened_unshared'; return; }
        if (load.state !== 'loaded' || !valid() || sharing.hasAccessDecision?.(tab) || sharing.inspect?.(tab)) { request.state = 'opened_unshared'; return; }
        let grant;
        try {
          if (decision.mode !== 'none') grant = await sharing.grantForOwner(tab, decision.mode, approvedOrigin, valid);
          if (!valid()) {
            request.result.actual_site = site(tab.url);
            if (site(tab.url) !== approvedOrigin) request.result.access_not_applied = 'site_changed';
            await grant?.dispose('sharing_stopped'); request.state = 'opened_unshared'; return;
          }
          state.attach(session, state.track(tab),reservation);
          request.result = { ...request.result, session_id: session.id, mode: decision.mode, shared: decision.mode !== 'none' };
          request.state = 'approved';
        } catch (_) {
          request.result.actual_site = site(tab.url);
          if (site(tab.url) !== approvedOrigin) request.result.access_not_applied = 'site_changed';
          await grant?.dispose('sharing_stopped'); request.state = 'opened_unshared';
        }
        });
      } catch (error) { request.state = request.result ? 'opened_unshared' : 'failed';if(error.message==='duplicate_session_address')request.result={...(request.result||{}),error:'duplicate_session_address',guidance:'This session already has this address. Use its existing browser or Reload.'}; }
      finally { if(reservation&&!reservation.committed)reservation.release();changed(); }
    },
    dispose() { disposed = true; requests.clear(); },
  };
}
module.exports = { createBrowserRequests };
