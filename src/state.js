/** Site-scoped capture through an explicitly granted browser-tab CDP session. */
const {protocol} = require('./cdp');

/** Export JSON-compatible IndexedDB and localStorage; refuse unsupported values. */
async function originStorage() {
  function assertJson(value) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
    if (typeof value === 'number' && Number.isFinite(value)) return;
    if (Array.isArray(value)) { value.forEach(assertJson); return; }
    if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) { Object.values(value).forEach(assertJson); return; }
    throw new Error('unsupported_storage_type');
  }
  const databases = [];
  for (const descriptor of await indexedDB.databases()) {
    if (!descriptor.name) throw new Error('unnamed_indexed_database');
    const database = await new Promise((resolve,reject)=>{
      const request = indexedDB.open(descriptor.name);
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(new Error('indexed_database_open_failed'));
    });
    try {
      const stores=[];
      for (const name of database.objectStoreNames) {
        const transaction=database.transaction(name,'readonly');
        const store=transaction.objectStore(name);
        const indexes=Array.from(store.indexNames).map(indexName=>{
          const index=store.index(indexName);
          return {name:index.name,keyPath:index.keyPath,multiEntry:index.multiEntry,unique:index.unique};
        });
        const records=await new Promise((resolve,reject)=>{
          const values=[];
          const cursor=store.openCursor();
          cursor.onerror=()=>reject(new Error('indexed_database_read_failed'));
          cursor.onsuccess=()=>{
            try {
              const item=cursor.result;
              if (!item) { resolve(values); return; }
              assertJson(item.value);
              if (store.keyPath === null) assertJson(item.primaryKey);
              values.push(store.keyPath === null ? {key:item.primaryKey,value:item.value} : {value:item.value});
              item.continue();
            } catch (_) { reject(new Error('unsupported_storage_type')); }
          };
        });
        stores.push({name:store.name,autoIncrement:store.autoIncrement,...(store.keyPath === null ? {} : {keyPath:store.keyPath}),records,indexes});
      }
      databases.push({name:database.name,version:database.version,stores});
    } finally { database.close(); }
  }
  return {origin:location.origin,localStorage:Object.keys(localStorage).map(name=>({name,value:localStorage.getItem(name)})),indexedDB:databases};
}

/** Capture only the supplied tab's approved origin; never inspect unrelated targets. */
async function capture(tab, kind) {
  const origin=new URL(tab.url).origin;
  const url=new URL(tab.url);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('site_not_allowed');
  if (kind !== 'shared' && (kind === 'hashnode' ? origin !== 'https://hashnode.com' : url.hostname !== 'anvil-probe.localhost')) throw new Error('site_not_allowed');
  const session=await tab.startCDPSession();
  const connection=protocol(session);
  try {
    const targets=await connection.send('Target.getTargets');
    const matches=targets.targetInfos.filter(item=>item.type==='page' && item.url===tab.url);
    if (matches.length!==1) throw new Error('selected_page_ambiguous');
    const target=matches[0];
    const {sessionId}=await connection.send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
    const {cookies}=await connection.send('Network.getCookies',{urls:[origin+'/',tab.url]},sessionId);
    const hostname=new URL(origin).hostname;
    const selected=cookies.filter(cookie=>hostname===cookie.domain.replace(/^\./,'') || hostname.endsWith('.'+cookie.domain.replace(/^\./,'')));
    if (selected.some(cookie=>cookie.partitionKey || cookie.partitionKeyOpaque)) throw new Error('partitioned_cookies_not_supported');
    const result=await connection.send('Runtime.evaluate',{expression:'('+originStorage.toString()+')()',awaitPromise:true,returnByValue:true},sessionId);
    if (result.exceptionDetails || !result.result.value || result.result.value.origin!==origin) throw new Error('origin_storage_export_failed');
    if (new URL(tab.url).origin!==origin) throw new Error('site_changed_during_export');
    const state={cookies:selected.map(cookie=>({name:cookie.name,value:cookie.value,domain:cookie.domain,path:cookie.path,expires:cookie.session?-1:cookie.expires,httpOnly:cookie.httpOnly,secure:cookie.secure,sameSite:cookie.sameSite || 'Lax'})),origins:[result.result.value]};
    if (Buffer.byteLength(JSON.stringify(state))>8000000) throw new Error('state_size_limit');
    return {origin,state};
  } finally { connection.dispose(); await session.close().catch(()=>{}); }
}
module.exports={capture};
