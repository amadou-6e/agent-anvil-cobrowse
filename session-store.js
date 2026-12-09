/** Profile-local encrypted sessions and evidence; no live grants or browser storage on disk. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const lockfile = require('proper-lockfile');
const {checkSessionName}=require('./session-name');
const { modes } = require('./permissions');
const uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const defaults = () => ({allowOpening:true,mode:'disabled'});
const validSettings = value => value && typeof value.allowOpening === 'boolean' && (value.allowDuplicates===undefined||typeof value.allowDuplicates==='boolean') && ['disabled','none',...Object.keys(modes)].includes(value.mode);

/** Atomic, authenticated local storage. Callers must surface failures rather than reset unreadable data. */
class SessionStore {
  constructor(directory, key) {
    this.directory = path.resolve(directory); this.key = key;
    if (!Buffer.isBuffer(key) || key.length !== 32) throw Error('session_store_key_unavailable');
    fs.mkdirSync(this.directory,{recursive:true,mode:0o700});
  }
  /** Resolve only extension-owned paths beneath this exact profile root. */
  file(relative) {
    const result=path.resolve(this.directory,relative);
    if (result!==this.directory && !result.startsWith(this.directory+path.sep)) throw Error('invalid_session_store_path');
    return result;
  }
  /** Authenticate file location as well as ciphertext; moved/tampered records cannot be accepted. */
  read(relative, limit=1024*1024) {
    const target=this.file(relative);
    try {
      if(fs.statSync(target).size>limit)throw Error('session_store_corrupt');
      const data=fs.readFileSync(target);
      if(data[0]!==1||data.length<29)throw Error('session_store_corrupt');
      const cipher=crypto.createDecipheriv('aes-256-gcm',this.key,data.subarray(1,13));
      cipher.setAAD(Buffer.from(relative));cipher.setAuthTag(data.subarray(13,29));
      return Buffer.concat([cipher.update(data.subarray(29)),cipher.final()]);
    }catch(error){if(error.code==='ENOENT')return undefined;throw Error('session_store_corrupt');}
  }
  /** Flush a complete temporary ciphertext before atomically replacing the last valid record. */
  write(relative, plain) {
    const target=this.file(relative),temporary=target+'.'+crypto.randomUUID()+'.tmp';
    fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
    const nonce=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',this.key,nonce);
    cipher.setAAD(Buffer.from(relative));const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
    const data=Buffer.concat([Buffer.from([1]),nonce,cipher.getAuthTag(),encrypted]);
    let handle;
    try{handle=fs.openSync(temporary,'wx',0o600);fs.writeFileSync(handle,data);fs.fsyncSync(handle);fs.closeSync(handle);handle=undefined;fs.renameSync(temporary,target);}
    finally{if(handle!==undefined)fs.closeSync(handle);try{fs.unlinkSync(temporary);}catch(_){}}
  }
  /** Serialize mutations across extension hosts; busy callers retry without overwriting current data. */
  mutate(action) {
    let compromised=false;
    const release=lockfile.lockSync(this.directory,{stale:30000,update:10000,onCompromised:()=>{compromised=true;}});
    try{const result=action();if(compromised)throw Error('session_store_lock_lost');return result;}finally{release();}
  }
  /** Read and validate the complete catalog before using saved authorization. */
  catalog() {
    const data=this.read('catalog.bin',256*1024);
    if(!data){if(fs.existsSync(this.file('evidence')))throw Error('session_store_corrupt');return {version:1,defaults:defaults(),preferred:'',sessions:[]};}
    let value;try{value=JSON.parse(data.toString('utf8'));}catch(_){throw Error('session_store_corrupt');}
    if(value.version!==1||!validSettings(value.defaults)||typeof value.preferred!=='string'||!Array.isArray(value.sessions)||value.sessions.length>100)throw Error('session_store_corrupt');
    if(value.browserClaims!==undefined&&(!Array.isArray(value.browserClaims)||value.browserClaims.length>1000||value.browserClaims.some(claim=>!claim||!uuid(claim.session)||!uuid(claim.owner)||!uuid(claim.token)||!/^[a-f0-9]{64}$/.test(claim.key)||!Number.isSafeInteger(claim.pid)||claim.pid<=0||(claim.created!==undefined&&(!Number.isFinite(claim.created)||claim.created<=0)))))throw Error('session_store_corrupt');
    const seen=new Set();
    for(const item of value.sessions){if(!item||!uuid(item.id)||seen.has(item.id)||!uuid(item.epoch)||typeof item.name!=='string'||!item.name.trim()||item.name.length>80||!validSettings(item.settings)||typeof item.created!=='string')throw Error('session_store_corrupt');seen.add(item.id);}
    if(value.preferred&&!seen.has(value.preferred))throw Error('session_store_corrupt');
    return value;
  }
  /** Apply metadata changes against the newest catalog, never a stale whole-window snapshot. */
  update(action) {return this.mutate(()=>{const catalog=this.catalog();const result=action(catalog);this.write('catalog.bin',Buffer.from(JSON.stringify(catalog)));return result;});}
  create(item) {
    return this.update(catalog=>{if(catalog.sessions.length>=100)throw Error('session_limit');if(catalog.sessions.some(s=>s.id===item.id))throw Error('session_exists');
      const name=checkSessionName(catalog.sessions,item.name);
      const saved={id:item.id,name,created:item.created,settings:{...catalog.defaults},epoch:crypto.randomUUID()};catalog.sessions.push(saved);return saved;});
  }
  /** Rename against the current encrypted catalog without replacing settings or history identity. */
  rename(id,name) {
    if(typeof name!=='string'||!name.trim()||name.length>80)throw Error('invalid_session_name');
    return this.update(c=>{const item=c.sessions.find(s=>s.id===id);if(!item)throw Error('session_unavailable');item.name=checkSessionName(c.sessions,name,id);return item.name;});
  }
  /** Reserve a hashed address across this profile's windows while its owning process is alive. */
  claimBrowser(session,key,owner,token) {
    return this.update(c=>{
      if(!c.sessions.some(s=>s.id===session))throw Error('session_unavailable');
      c.browserClaims=(c.browserClaims||[]).filter(claim=>{if(claim.created&&claim.created<Date.now()-os.uptime()*1000-5000)return false;try{process.kill(claim.pid,0);return true;}catch(error){return error.code==='EPERM';}});
      const existing=c.browserClaims.find(claim=>claim.session===session&&claim.key===key);
      if(existing&&(existing.owner!==owner||existing.token!==token))throw Error('duplicate_session_address');
      if(!existing&&c.browserClaims.length>=1000)throw Error('session_limit');
      if(!existing)c.browserClaims.push({session,key,owner,token,pid:process.pid,created:Date.now()});
    });
  }
  /** Release only this window's exact claim; another window's records cannot be removed. */
  releaseBrowser(owner,token) {return this.update(c=>{c.browserClaims=(c.browserClaims||[]).filter(claim=>claim.owner!==owner||(token&&claim.token!==token));});}
  saveDefaults(value) {if(!validSettings(value))throw Error('invalid_opening_policy');return this.update(c=>{c.defaults={...value};});}
  /** Exact retained page identities only; no addresses, access levels or browsing state. */
  memberships() {
    const bytes=this.read('memberships.bin',256*1024);if(!bytes)return [];
    let entries;try{entries=JSON.parse(bytes.toString('utf8'));}catch(_){throw Error('session_store_corrupt');}
    if(!Array.isArray(entries)||entries.length>1000||entries.some(item=>!item||!Object.keys(item).every(key=>['target','session','name','updated'].includes(key))||
      typeof item.target!=='string'||!/^[a-zA-Z0-9-]{1,128}$/.test(item.target)||!uuid(item.session)||!Number.isSafeInteger(item.updated)||
      (item.name!==undefined&&(typeof item.name!=='string'||!item.name.trim()||item.name.length>80)))||new Set(entries.map(item=>item.target)).size!==entries.length)throw Error('session_store_corrupt');
    return entries.filter(item=>item.updated>Date.now()-30*24*60*60*1000);
  }
  /** Mutate one target atomically, retaining other windows' mappings. */
  setMembership(target,value) {
    if(typeof target!=='string'||!/^[a-zA-Z0-9-]{1,128}$/.test(target)||value&&(!uuid(value.session)||value.name!==undefined&&(typeof value.name!=='string'||!value.name.trim()||value.name.length>80)))throw Error('invalid_session_membership');
    return this.mutate(()=>{
      const entries=this.memberships().filter(item=>item.target!==target);
      if(value){if(!this.catalog().sessions.some(session=>session.id===value.session))throw Error('session_unavailable');if(entries.length>=1000)throw Error('session_limit');entries.push({target,session:value.session,...(value.name?{name:value.name}:{}),updated:Date.now()});}
      const bytes=Buffer.from(JSON.stringify(entries));if(bytes.length>256*1024)throw Error('session_limit');
      this.write('memberships.bin',bytes);
    });
  }
  saveSettings(id,value,preferred) {
    if(!validSettings(value)||typeof preferred!=='boolean')throw Error('invalid_opening_policy');
    return this.update(c=>{const item=c.sessions.find(s=>s.id===id);if(!item)throw Error('session_unavailable');item.settings={...value};if(preferred)c.preferred=id;else if(c.preferred===id)c.preferred='';});
  }
  /** History is inaccessible immediately after its epoch changes; stale writers cannot resurrect it. */
  clear(id) {
    return this.mutate(()=>{const catalog=this.catalog(),item=catalog.sessions.find(s=>s.id===id);if(!item)throw Error('session_unavailable');item.epoch=crypto.randomUUID();this.write('catalog.bin',Buffer.from(JSON.stringify(catalog)));
      const target=this.file('evidence/'+id);if(!target.startsWith(this.directory+path.sep))throw Error('invalid_session_store_path');fs.rmSync(target,{recursive:true,force:true});return item.epoch;});
  }
  /** Enumerate small encrypted metadata; image pixels are loaded only when explicitly displayed. */
  records(catalog=this.catalog()) {
    const result=[];
    for(const session of catalog.sessions){const dir=this.file('evidence/'+session.id);let names;try{names=fs.readdirSync(dir);}catch(error){if(error.code==='ENOENT')continue;throw error;}
      for(const name of names.filter(n=>/^[a-f0-9-]{36}\.bin$/.test(n)).slice(0,100)){
        const bytes=this.read('evidence/'+session.id+'/'+name);if(!bytes)continue;
        let record;try{record=JSON.parse(bytes.toString('utf8'));}catch(_){throw Error('session_store_corrupt');}
        if(record.id+'.bin'!==name||record.session!==session.id||!record.evidence||typeof record.title!=='string')throw Error('session_store_corrupt');
        if(record.epoch===session.epoch)result.push(record);
      }
    }return result;
  }
  /** Persist one window-owned browser record; images are independently encrypted and bounded. */
  saveRecord(record, images) {
    if(!uuid(record.id)||!uuid(record.session)||!uuid(record.epoch))throw Error('invalid_session_store_record');
    return this.mutate(()=>{
      const session=this.catalog().sessions.find(s=>s.id===record.session);if(!session||session.epoch!==record.epoch)return false;
      const base='evidence/'+record.session+'/',directory=this.file(base);fs.mkdirSync(directory,{recursive:true,mode:0o700});
      const count=fs.readdirSync(directory).filter(n=>/^[a-f0-9-]{36}\.bin$/.test(n)).length;
      if(!fs.existsSync(this.file(base+record.id+'.bin'))&&count>=100)throw Error('session_history_full');
      const plain=Buffer.from(JSON.stringify(record));if(plain.length>1024*1024)throw Error('session_history_full');
      let budget=0;
      const keep=new Set(Object.values(record.evidence.images || {}));
      for(const id of keep){if(!/^[a-f0-9]{64}$/.test(id))throw Error('invalid_session_store_image');const existing=this.file(base+record.id+'/'+id+'.bin');if(fs.existsSync(existing))budget+=fs.statSync(existing).size;}
      for(const [id,image]of Object.entries(images)){
        if(!/^[a-f0-9]{64}$/.test(id)||image.mimeType!=='image/png'||typeof image.data!=='string'||!/^[A-Za-z0-9+/=]+$/.test(image.data))throw Error('invalid_session_store_image');
        if(!fs.existsSync(this.file(base+record.id+'/'+id+'.bin')))budget+=Buffer.byteLength(image.data,'base64');if(budget>24*1024*1024)throw Error('session_history_full');
        const relative=base+record.id+'/'+id+'.bin';if(!fs.existsSync(this.file(relative)))this.write(relative,Buffer.from(image.data,'base64'));
      }
      this.write(base+record.id+'.bin',plain);
      const imageDir=this.file(base+record.id);if(fs.existsSync(imageDir))for(const name of fs.readdirSync(imageDir))if(/^[a-f0-9]{64}\.bin$/.test(name)&&!keep.has(name.slice(0,-4)))fs.unlinkSync(path.join(imageDir,name));
      return true;
    });
  }
  image(record,id) {
    if(!uuid(record.id)||!uuid(record.session)||!/^[a-f0-9]{64}$/.test(id))return undefined;
    const session=this.catalog().sessions.find(s=>s.id===record.session);if(session?.epoch!==record.epoch)return undefined;
    const image=this.read('evidence/'+record.session+'/'+record.id+'/'+id+'.bin',24*1024*1024);return image?{mimeType:'image/png',data:image.toString('base64')}:undefined;
  }
}

/** Load one encryption key from VS Code SecretStorage while holding the profile initialization lock. */
async function openSessionStore(context) {
  if(!context.globalStorageUri?.fsPath||!context.secrets)throw Error('session_store_unavailable');
  const directory=path.join(context.globalStorageUri.fsPath,'sessions-v1');fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const release=await lockfile.lock(directory,{stale:30000,update:10000,retries:{retries:12,minTimeout:25,maxTimeout:250},onCompromised:()=>{}});
  try{
    let key=await context.secrets.get('cobrowse.sessions.key.v1');
    if(!key){if(fs.readdirSync(directory).length)throw Error('session_store_key_unavailable');key=crypto.randomBytes(32).toString('hex');await context.secrets.store('cobrowse.sessions.key.v1',key);}
    if(!/^[a-f0-9]{64}$/.test(key))throw Error('session_store_key_unavailable');
    return new SessionStore(directory,Buffer.from(key,'hex'));
  }finally{await release();}
}
module.exports={SessionStore,openSessionStore};
