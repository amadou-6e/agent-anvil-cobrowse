/** Owner-only runtime policies: new-session defaults are copied, never inherited live. */
const { site } = require('./workspace-state');
const { inspectLoad } = require('./load-status');
const { modes } = require('./permissions');

/** Validate owner controls without accepting arbitrary modes or implicit coercion. */
function settings(value) {
  if (!value || typeof value.allowOpening !== 'boolean' || typeof value.mode !== 'string' ||
      !['disabled', 'none', ...Object.keys(modes)].includes(value.mode) || value.allowDuplicates!==undefined&&typeof value.allowDuplicates!=='boolean') throw new Error('invalid_opening_policy');
  return { allowOpening: value.allowOpening, mode: value.mode, ...(value.allowDuplicates?{allowDuplicates:true}:{}) };
}

/** Bind session-specific authorizations to live tab identity; saved policies apply only to newly opened tabs. */
function createAgentOpening(state, sharing, isLive, changed = () => {}, inspect = inspectLoad) {
  let disposed = false;
  const session = id => state.sessions.get(id);
  const eligible = item => item?.settings.allowOpening && item.settings.mode !== 'disabled';
  const chosenDefault = () => eligible(session(state.defaultSession)) ? state.defaultSession : '';
  const sync = () => state.syncPolicies?.();
  return {
    existing(url,selected){return state.existing(url,isLive,selected);},
    openingTab(tab,ticket){if(ticket?.session)state.openingSessions.set(tab,ticket.session);},
    existingReceipt(record){const source=sharing.inspect?.(record.tab);return {tab_id:record.id,session_id:record.session||null,shared:!!source,mode:source?.mode||'none',reused:true,opened:false,automatic_access:'existing_browser_preserved'};},
    ownerDefaults() { return { ...state.sessionDefaults }; },
    /** Change defaults for future creations only; pending tickets for existing sessions survive. */
    configureDefaults(value) {
      if (disposed) throw new Error('invalid_opening_policy');
      const next=settings(value);state.store?.saveDefaults(next);state.sessionDefaults=next;changed();
    },
    sessionSettings(id) {
      const item = session(id); if (!item) throw new Error('agent_session_not_allowed');
      return { ...item.settings, preferred: chosenDefault() === id };
    },
    /** Replace only this session's policy; object identity invalidates its pending grants. */
    configureSession(id, value) {
      const item = session(id), next = settings(value);
      if (disposed || !item || typeof value.preferred !== 'boolean' || value.preferred && (!next.allowOpening || next.mode === 'disabled')) throw new Error('invalid_opening_policy');
      state.store?.saveSettings(id,next,value.preferred);item.settings = next;
      if (value.preferred) state.defaultSession = id;
      else if (state.defaultSession === id) state.defaultSession = '';
      changed();
    },
    /** Compatibility snapshot for existing owner integrations; never exposes secrets. */
    ownerSettings() {
      return { allowOpening: state.sessionDefaults.allowOpening, defaultSession: chosenDefault(),
        sessions: disposed ? [] : [...state.sessions.values()].filter(eligible).map(item => ({id: item.id, mode: item.settings.mode})) };
    },
    /** Legacy atomic owner configuration retained for existing native callers. */
    configure(value) {
      if (disposed || !value || typeof value.allowOpening !== 'boolean' || typeof value.defaultSession !== 'string' || !Array.isArray(value.sessions) || value.sessions.length > 100) throw new Error('invalid_opening_policy');
      const seen = new Map();
      for (const item of value.sessions) {
        if (!item || typeof item.id !== 'string' || !session(item.id) || seen.has(item.id) || !['none', ...Object.keys(modes)].includes(item.mode)) throw new Error('invalid_opening_policy');
        seen.set(item.id, item.mode);
      }
      if (value.defaultSession && !seen.has(value.defaultSession)) throw new Error('invalid_opening_policy');
      state.store?.update(c => { c.defaults.allowOpening=value.allowOpening; c.preferred=value.defaultSession; for(const item of c.sessions) if(state.sessions.has(item.id)) item.settings={...item.settings,allowOpening:value.allowOpening,mode:seen.get(item.id)||'disabled'}; });
      state.sessionDefaults = { ...state.sessionDefaults, allowOpening: value.allowOpening };
      for (const item of state.sessions.values()) item.settings = { ...item.settings, allowOpening: value.allowOpening, mode: seen.get(item.id) || 'disabled' };
      state.defaultSession = value.defaultSession; changed();
    },
    /** Expose eligible session choices, plus the distinct policy for unassigned openings. */
    discover() {
      sync();
      const available = disposed ? [] : [...state.sessions.values()].filter(eligible);
      return { allowed: !disposed && (state.sessionDefaults.allowOpening || available.length > 0), lifetime: state.store ? 'profile_persistent' : 'current_window',
        unassigned_opening_allowed: !disposed && state.sessionDefaults.allowOpening,
        default_session_id: disposed ? null : chosenDefault() || null,
        sessions: available.map(item => ({ session_id: item.id, name: item.name, mode: item.settings.mode })) };
    },
    /** List bounded native tab metadata only; IDs are scoped to this window, never page-access grants. */
    tabs() {
      return {tabs:[...state.tabs.values()].filter(record=>isLive(record.tab)&&site(record.tab.url)).slice(0,100).map(record=>{
        state.track(record.tab);return {tab_id:record.id,title:record.title,site:site(record.tab.url),port:record.port,
          session_id:record.session||null,shared:!!sharing.inspect?.(record.tab),access_decided:!!sharing.hasAccessDecision?.(record.tab)};
      })};
    },
    /** Reload connected tabs under their live grant; unassigned tabs use owner policy. */
    async reloadExisting(tabId, selectedId, blocked = () => false) {
      const record = state.find(tabId);
      if (!record || !isLive(record.tab)) throw Error('approved_tab_unavailable');
      if(record.session){
        if(record.session!==selectedId||!session(selectedId))throw Error('agent_session_not_allowed');
        const membership=session(selectedId),grant=sharing.interactionGrant?.(record.tab),url=record.tab.url;
        if(!grant)throw Error('capability_denied');
        if(!site(url))throw Error('invalid_url');
        const current=()=>!disposed&&isLive(record.tab)&&state.find(tabId)===record&&record.session===selectedId&&
          session(selectedId)===membership&&sharing.interactionGrant?.(record.tab)===grant&&
          !sharing.isVerificationActive?.(record.tab)&&!blocked()&&!!site(record.tab.url);
        if(!current())throw Error('browser_recovery_not_allowed');
        const load=await inspect(record.tab,4000,undefined,true,()=>current()&&record.tab.url===url);
        const preserved=current(),changed=!preserved||(!load.navigation_dispatched&&record.tab.url!==url);
        return {tab_id:tabId,session_id:selectedId,existing:true,reloaded:load.navigation_dispatched,shared:preserved,
          ...(preserved?{mode:grant.mode}:{}),load,recovery:changed?'state_changed':load.state==='loaded'?'verify_shared_browser':'load_not_ready',
          guidance:changed?'The tab, membership or access decision changed. Rediscover current state; no access was granted.':
            load.state==='loaded'?'Existing shared tab reloaded under its unchanged grant. Rediscover browser_id and verify the rendered result; do not attach or request sharing again.':
            'Reload did not establish a loaded document. Diagnose this same tab and server, then retry reload under its existing grant; do not attach or queue approval.'};
      }
      const ticket = this.prepare(selectedId);
      if (!ticket.session || !['interact','session_data'].includes(ticket.mode)) throw Error('capability_denied');
      const url = record.tab.url;
      if (!site(url)) throw Error('invalid_url');
      const valid = () => {
        sync();
        return !disposed && session(ticket.session.id) === ticket.session && ticket.session.settings === ticket.settings &&
          isLive(record.tab) && state.find(tabId) === record && !record.session && record.tab.url === url &&
          !blocked() && !sharing.hasAccessDecision?.(record.tab) && !sharing.inspect?.(record.tab);
      };
      if (!valid()) throw Error('browser_recovery_not_allowed');
      const load = await inspect(record.tab, 4000, undefined, true, valid);
      const current = valid();
      return {tab_id:tabId,existing:true,reloaded:load.navigation_dispatched,shared:false,load,
        recovery:!current?'state_changed':load.state==='loaded'?'retry_automatic_attachment':'load_not_ready',
        guidance:!current?'The tab, policy or owner decision changed. Inspect current metadata before another action; no access was granted by reload.':load.state==='loaded'?'Reload completed. Retry cobrowse_attach_browser with the same tab/session; no access was granted by reload.':'Resolve the server/address or browser diagnostics before retrying this same tab. Approval cannot repair a failed load; do not queue another request.'};
    },
    /** Attach an exact existing native tab using only the owner's saved session policy, without navigation. */
    async attachExisting(tabId,selectedId,blocked=()=>false) {
      const record=state.find(tabId);
      if(!record||!isLive(record.tab))throw Error('approved_tab_unavailable');
      const ticket=this.prepare(selectedId);
      if(!ticket.session)throw Error('agent_session_not_allowed');
      if(record.session)throw Error('tab_already_connected');
      if(blocked())return {tab_id:tabId,existing:true,shared:!!sharing.inspect?.(record.tab),access_applied:false,automatic_access:'owner_approval_pending'};
      ticket.blocked=blocked;
      ticket.origin=site(record.tab.url);
      if(!ticket.origin)throw Error('invalid_url');
      const ownerAccess=()=>({tab_id:tabId,existing:true,shared:!!sharing.inspect?.(record.tab),existing_access:!!sharing.inspect?.(record.tab),access_applied:false,automatic_access:'owner_changed_access',guidance:'Owner access decision preserved. If existing_access is true, rediscover browser_id; do not request sharing again.'});
      if(sharing.hasAccessDecision?.(record.tab)||sharing.inspect?.(record.tab))return ownerAccess();
      ticket.reservation=state.reserve(ticket.session,record.tab.url,record);
      try {
      const load=await inspect(record.tab);
      const access=await this.apply(ticket,record.tab,load);
      if(access.automatic_access==='owner_changed_access')return {...ownerAccess(),load};
      return {tab_id:tabId,existing:true,shared:false,load,...access};
      }finally{if(!ticket.reservation.committed)ticket.reservation.release();}
    },
    /** Snapshot the selected session policy before opening; agents cannot choose access modes. */
    prepare(selectedId, url) {
      sync();
      if (disposed) throw new Error('agent_opening_disabled');
      const id = selectedId ?? (chosenDefault() || undefined);
      if (id === undefined) {
        if (!state.sessionDefaults.allowOpening) throw new Error('agent_opening_disabled');
        return { session: undefined, mode: 'none' };
      }
      if (typeof id !== 'string' || !eligible(session(id))) throw new Error('agent_session_not_allowed');
      const item = session(id);
      return { session: item, settings: item.settings, mode: item.settings.mode, ...(url?{reservation:state.reserve(item,url)}:{}) };
    },
    /** Apply only the original session authorization after a successful live browser load. */
    async apply(ticket, tab, load) {
      if (!ticket.session) return {};
      const valid = () => { sync(); return !disposed && session(ticket.session.id) === ticket.session && eligible(ticket.session) &&
        ticket.settings === ticket.session.settings && isLive(tab) && (!ticket.origin||site(tab.url)===ticket.origin) && !ticket.blocked?.() && !state.track(tab).session; };
      if (!valid()) return { automatic_access: 'policy_changed' };
      if (sharing.hasAccessDecision?.(tab) || sharing.inspect?.(tab)) return { automatic_access: 'owner_changed_access' };
      if (load.state !== 'loaded') return { automatic_access: 'load_not_ready' };
      const origin = site(tab.url);
      if (!origin) return { automatic_access: 'load_not_ready' };
      ticket.reservation ||= state.reserve(ticket.session,tab.url,state.track(tab));
      let grant;
      try {
        if (ticket.mode !== 'none') grant = await sharing.grantForOwner(tab, ticket.mode, origin, valid);
        if (!valid()) { await grant?.dispose('sharing_stopped'); return { automatic_access: 'policy_changed' }; }
        state.attach(ticket.session, state.track(tab), ticket.reservation); changed();
        return { session_id: ticket.session.id, mode: ticket.mode, shared: ticket.mode !== 'none', automatic_access: 'applied' };
      } catch (_) {
        await grant?.dispose('sharing_stopped');
        return { automatic_access: valid() ? 'grant_failed' : 'policy_changed' };
      }finally{if(!ticket.reservation.committed)ticket.reservation.release();}
    },
    /** Forget runtime authorizations; current grants retain their independently owned lifetime. */
    dispose() {
      disposed = true;
    },
  };
}
module.exports = { createAgentOpening };
