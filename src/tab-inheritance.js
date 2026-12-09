const {protocol}=require('./cdp');

/** Read only browser-owned target identity; never infer an opener from URL or focus. */
async function targetInfo(tab){
  const session=await tab.startCDPSession();const client=protocol(session);
  try{
    const {targetInfos}=await client.send('Target.getTargets');
    const pages=targetInfos.filter(info=>info.type==='page'&&info.url===tab.url);
    if(pages.length!==1)throw new Error('selected_page_ambiguous');
    return pages[0];
  }
  finally{client.dispose();await session.close().catch(()=>{});}
}

/** Optional, in-memory consent for verified child tabs; histories never propagate. */
function createTabInheritance(window,getGrant,begin,readInfo=targetInfo,onInherited=()=>{}){
  const enabled=new Set(),checking=new Set(),recheck=new Set(),candidates=new Map();
  let disposed=false;
  const live=tab=>window.browserTabs.includes(tab);
  const valid=token=>!disposed&&live(token.source)&&enabled.has(token.source)&&getGrant(token.source)===token.grant;
  function capture(source){const grant=getGrant(source);return grant&&enabled.has(source)&&live(source)?{source,grant}:undefined;}
  async function inherit(tab,token,eligible=()=>true,evidence='Explicit inheritance source'){
    if(!token||!eligible()||!valid(token)||!live(tab)||getGrant(tab))return;
    let url;try{url=new URL(tab.url);}catch(_){return;}
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return;
    try{const result=await begin(tab,token.grant.mode,url.origin,()=>eligible()&&valid(token));if(getGrant(tab)){try{onInherited(tab,token.source,evidence);}catch(_){/* Owner diagnostics cannot change an attached grant. */}}return result;}
    catch(_){/* Inheritance failure leaves the child private; normal sharing remains available. */}
  }
  async function opened(tab){
    if(disposed||getGrant(tab)||!live(tab))return;
    if(checking.has(tab)){recheck.add(tab);return;}
    if(!candidates.has(tab)){
      const tokens=[...enabled].map(capture).filter(Boolean);
      if(!tokens.length)return;
      candidates.set(tab,tokens);
    }
    const tokens=candidates.get(tab);checking.add(tab);
    try{
      const child=await readInfo(tab);
      if(!child?.openerId){
        try{if(['http:','https:'].includes(new URL(tab.url).protocol))candidates.delete(tab);}catch(_){}
        return;
      }
      for(const token of tokens){
        if(!valid(token))continue;
        const parent=await readInfo(token.source);
        if(parent?.targetId!==child.openerId)continue;
        await inherit(tab,token,()=>candidates.get(tab)===tokens,'Browser opener verified');if(getGrant(tab))candidates.delete(tab);return;
      }
    }catch(_){/* Unknown relationships never grant access; a state change may retry. */}
    finally{checking.delete(tab);if(recheck.delete(tab)&&candidates.has(tab))queueMicrotask(()=>{void opened(tab);});}
  }
  return {
    enabled:tab=>enabled.has(tab),capture,inherit,opened,
    /** Reset source consent without cancelling an in-flight child candidate. */
    resetConsent(tab){enabled.delete(tab);},
    toggle(tab){if(!getGrant(tab)||!live(tab))return false;if(enabled.has(tab)){enabled.delete(tab);return false;}enabled.add(tab);return true;},
    forget(tab){enabled.delete(tab);candidates.delete(tab);recheck.delete(tab);},
    changed(tab){if(candidates.has(tab))void opened(tab);},
    dispose(){disposed=true;enabled.clear();candidates.clear();recheck.clear();},
  };
}
/** Prefer the exact active source; do not guess between inactive same-origin tabs. */
function selectInheritanceSource(sources,current){return sources.includes(current)?current:sources.length===1?sources[0]:undefined;}
module.exports={createTabInheritance,targetInfo,selectInheritanceSource};
