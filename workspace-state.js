/** Shared session catalog with window-owned live browser identities; no browser credentials. */
const crypto = require('node:crypto');
const {checkSessionName}=require('./session-name');

/** Strip paths, query strings, fragments and credentials from owner navigation metadata. */
function site(url) {
  try { const u = new URL(url); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.origin : ''; }
  catch (_) { return ''; }
}

/** Canonical full web address for live duplicate checks; never persist the URL itself. */
function address(url) {try{const value=new URL(url);return site(url)?value.href:'';}catch(_){return '';}}

/** Identify common loopback development servers without exposing URL paths or query data. */
function localPort(url) {
  try {
    const value = new URL(url), host = value.hostname.toLowerCase();
    if (!site(url) || !(host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host === '0.0.0.0' || /^127\./.test(host))) return '';
    return ':' + (value.port || (value.protocol === 'https:' ? '443' : '80'));
  } catch (_) { return ''; }
}

/** Match an opening to an existing page; standard loopback aliases share a server port. */
function browserAddress(url) {
  const normalized=address(url);if(!normalized)return '';
  if(!localPort(url))return normalized;
  const value=new URL(url),host=value.hostname.toLowerCase();
  const loopback=host==='localhost'||host==='[::1]'||host==='0.0.0.0'||/^127\./.test(host);
  return value.protocol+'//'+(loopback?'loopback':host)+localPort(url);
}

/** Match sidebar and inspector browser names while keeping server identity visible. */
function tabLabel(record) { return (record.title || 'Browser tab') + (record.port ? ' · ' + record.port : ''); }

/** Track session membership separately from browser identity and live permissions. */
class WorkspaceState {
  constructor(store) { this.store=store;this.owner=crypto.randomUUID();this.closedTabs=new WeakSet();this.openingSessions=new WeakMap();this.reservations=new Map();this.disposed=false;this.sessions=new Map();this.tabs=new Map();this.archives=new Map();this.sessionDefaults={allowOpening:true,mode:'disabled'};this.defaultSession='';this.syncPolicies(); }
  /** Refresh shared metadata while preserving live object identities and invalidating changed policies. */
  syncPolicies() {
    if(!this.store)return;
    const catalog=this.store.catalog();this.sessionDefaults={...catalog.defaults};this.defaultSession=catalog.preferred;
    for(const saved of catalog.sessions){let item=this.sessions.get(saved.id);
      if(!item){item={...saved,tabs:[],category:'browsers',selected:undefined};this.sessions.set(item.id,item);}
      else{item.name=saved.name;item.epoch=saved.epoch;if(JSON.stringify(item.settings)!==JSON.stringify(saved.settings))item.settings={...saved.settings};}
    }
  }
  /** Merge remote and restarted records as archived data, never as native BrowserTab objects. */
  syncArchives() {
    if(!this.store)return;const liveIds=new Set([...this.tabs.values()].map(r=>r.id));this.archives.clear();for(const session of this.sessions.values())session.tabs=session.tabs.filter(id=>liveIds.has(id));
    for(const saved of this.store.records())if(!liveIds.has(saved.id)){const record={...saved,live:false,tab:undefined};this.archives.set(record.id,record);const session=this.sessions.get(record.session);if(session&&!session.tabs.includes(record.id))session.tabs.push(record.id);}
  }
  /** Register a live BrowserTab object once; navigation does not create a new tab. */
  track(tab) {
    if(this.closedTabs.has(tab))return undefined;
    if (!this.tabs.has(tab)) this.tabs.set(tab, { id: crypto.randomUUID(), tab, live: true, visits: [], session: undefined });
    const record = this.tabs.get(tab), origin = site(tab.url);
    record.port = localPort(tab.url);
    record.title = record.customTitle || String(tab.title || 'Browser tab').replace(/\s+\(https?:\/\/[^)]*\)$/, '').replace(/https?:\/\/[^\s)]+/g, value => site(value) || '[address]').slice(0, 160);
    if (origin && record.visits.at(-1)?.origin !== origin) {
      record.visits.push({ origin, time: new Date().toISOString() });
      if (record.visits.length > 30) record.visits.shift();
    }
    if(record.session&&address(tab.url)&&record.addressClaim?.url!==address(tab.url)){
      try{this.reserve(this.sessions.get(record.session),tab.url,record).commit(record);}
      catch(error){if(error.message!=='duplicate_session_address')throw error;
        const archived={...record,tab:undefined,live:false,addressClaim:undefined};this.archives.set(archived.id,archived);
        record.addressClaim?.release();record.addressClaim=undefined;record.id=crypto.randomUUID();record.session=undefined;record.evidence=undefined;record.savedSignature=undefined;
        this.onAddressConflict?.(tab);
      }
    }
    return record;
  }
  /** Create an explicitly named session; the bound prevents unbounded metadata retention. */
  create(name) {
    name=checkSessionName(this.sessions.values(),name);
    if (this.sessions.size >= 100) throw new Error('session_limit');
    const session = { id: crypto.randomUUID(), name: name.trim(), created: new Date().toISOString(), tabs: [], settings: { ...this.sessionDefaults }, category: 'browsers', selected: undefined };
    if(this.store){const saved=this.store.create(session);session.settings={...saved.settings};session.epoch=saved.epoch;}
    this.sessions.set(session.id, session); return session;
  }
  /** Resolve only live native tabs, without changing their address, membership or sharing. */
  existing(url,isLive=tab=>this.tabs.get(tab)?.live,session) {
    if((session?.settings||this.sessionDefaults).allowDuplicates)return undefined;
    const key=browserAddress(url);if(!key)return undefined;
    const candidates=[...this.tabs.values()].filter(record=>record.live&&isLive(record.tab)&&browserAddress(record.tab.url)===key);
    const match=candidates.find(record=>address(record.tab.url)===address(url))||candidates[0];
    if(!session&&this.sessions.get(match?.session)?.settings.allowDuplicates)return undefined;
    return match;
  }
  /** Rename a session without changing its stable ID, policies, tabs or evidence. */
  rename(id,name) {
    name=checkSessionName(this.sessions.values(),name,id);
    const session=this.sessions.get(id);if(!session)throw Error('session_unavailable');
    const saved=this.store?this.store.rename(id,name):name.trim();session.name=saved;return session;
  }
  /** Set a CoBrowse browser label without navigating or changing the website's native title. */
  renameBrowser(id,name) {
    const record=this.find(id);
    if(!record?.live||this.tabs.get(record.tab)!==record)throw Error('session_unavailable');
    if(typeof name!=='string'||!name.trim()||name.length>80)throw Error('invalid_browser_name');
    record.customTitle=name.trim();record.title=record.customTitle;return record;
  }
  /** Reserve an address before opening or granting access; concurrent windows share the encrypted claim. */
  reserve(session,url,ignore) {
    const normalized=address(url);if(this.disposed||!normalized||this.sessions.get(session.id)!==session)throw Error('session_unavailable');
    if(!session.settings.allowDuplicates&&this.records(session).some(r=>r!==ignore&&r.live&&address(r.tab.url)===normalized))throw Error('duplicate_session_address');
    if(session.settings.allowDuplicates)return {url:normalized,release(){},commit(record){this.committed=true;record.addressClaim?.release();record.addressClaim=this;}};
    const key=crypto.createHash('sha256').update(normalized).digest('hex'),id=session.id+':'+key;
    if(this.reservations.has(id))throw Error('duplicate_session_address');
    const token=crypto.randomUUID();this.store?.claimBrowser(session.id,key,this.owner,token);
    let released=false;
    const claim={url:normalized,release:()=>{if(released)return;released=true;this.reservations.delete(id);this.store?.releaseBrowser(this.owner,token);},
      commit:record=>{claim.committed=true;this.reservations.delete(id);record.addressClaim?.release();record.addressClaim=claim;}};
    this.reservations.set(id,claim);return claim;
  }
  /** Reconcile missed close notifications without turning archival evidence into a live browser. */
  reconcile(tabs) {for(const [tab,record]of this.tabs)if(record.live&&!tabs.includes(tab))this.close(tab);}
  /** Release this window's claims on extension shutdown; saved sessions and history remain. */
  dispose(){this.disposed=true;this.store?.releaseBrowser(this.owner);this.reservations.clear();}
  /** Attach a known live tab after explicit consent, without granting access here. */
  attach(session, record, reservation) {
    if (this.sessions.get(session.id) !== session || !record.live || this.tabs.get(record.tab) !== record) throw new Error('session_unavailable');
    if (record.session && record.session !== session.id) throw new Error('tab_already_connected');
    if(record.session===session.id)return record;
    let claim=reservation;
    if(claim&&claim.url!==address(record.tab.url)){claim.release();claim=undefined;}
    claim ||= this.reserve(session,record.tab.url,record);
    claim.commit(record);
    record.session = session.id; record.epoch=session.epoch;
    if (!session.tabs.includes(record.id)) session.tabs.push(record.id);
    session.selected = record.id; return record;
  }
  /** Archive the old membership and start an unconnected identity for the same live browser. */
  detach(record) {
    if(!record?.live||this.tabs.get(record.tab)!==record)throw Error('session_unavailable');
    if(!record.session)return record;
    const archived={...record,tab:undefined,live:false,addressClaim:undefined};
    record.addressClaim?.release();this.archives.set(record.id,archived);
    const fresh={id:crypto.randomUUID(),tab:record.tab,live:true,visits:[],customTitle:record.customTitle};
    this.tabs.set(record.tab,fresh);return this.track(record.tab);
  }
  /** Close a tab without ending its reusable session or granting future tabs access. */
  close(tab) {
    this.closedTabs.add(tab);
    const r = this.tabs.get(tab); if (!r) return;
    r.addressClaim?.release();r.addressClaim=undefined;
    r.live = false;
    if (!r.session) this.tabs.delete(tab);
  }
  /** Resolve records by stable local identity rather than URL or title. */
  records(session) { return [...this.tabs.values(),...this.archives.values()].filter(r => session.tabs.includes(r.id)); }
  find(id) { return [...this.tabs.values()].find(r => r.id === id)||this.archives.get(id); }
}
module.exports = { WorkspaceState, site, address, browserAddress, localPort, tabLabel };
