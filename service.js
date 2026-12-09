/** Encrypted local state and two fresh, sandboxed Docker browser validations. */
const vscode=require('vscode');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const http=require('node:http');
const {capture}=require('./state');
const {protocol}=require('./cdp');
const {completionPage}=require('./completion');
const {createDockerRuntime}=require('./docker-runtime');
const {trustedImage}=require('./verifier-image');
const {workerResult}=require('./worker-result');
const {beginRun,eraseSession}=require('./lifecycle');
const {startEgress}=require('./egress');
const {RUN_TIMEOUT_MS}=require('./lifecycle-policy');
const active=new Set();

/** Retain only encrypted state, with the key in VS Code SecretStorage. */
async function persist(context,root,state,identity,assertActive=()=>{}) {
  const secretName='session-key-'+identity;
  let encoded=await context.secrets.get(secretName);
  assertActive();
  if(!encoded){encoded=crypto.randomBytes(32).toString('base64');await context.secrets.store(secretName,encoded);assertActive();}
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',Buffer.from(encoded,'base64'),iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(state),'utf8'),cipher.final()]);
  const envelope={version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
    const file=path.join(root,identity+'.encrypted.json');
  fs.writeFileSync(file,JSON.stringify(envelope),{mode:0o600});
  const retained=JSON.parse(fs.readFileSync(file,'utf8'));
  const decipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(encoded,'base64'),Buffer.from(retained.iv,'base64'));
  decipher.setAuthTag(Buffer.from(retained.tag,'base64'));
  const restored=Buffer.concat([decipher.update(Buffer.from(retained.ciphertext,'base64')),decipher.final()]);
  if(restored.toString('utf8')!==JSON.stringify(state))throw new Error('encrypted_state_roundtrip_failed');
}

/** Open a credential-free local success page only after both verifications pass. */
async function complete(context,site,ownedTab,selectedUrl=ownedTab?.url) {
  const selectedAvailable=()=>!ownedTab || (vscode.window.browserTabs.includes(ownedTab) && ownedTab.url===selectedUrl && new URL(ownedTab.url).origin==='https://hashnode.com');
  if(!selectedAvailable())throw new Error('completion_tab_changed');
  const server=http.createServer((request,response)=>{
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Cache-Control','no-store');
    response.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    response.end(completionPage(site));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  context.subscriptions.push({dispose:()=>server.close()});
  const timer=setTimeout(()=>server.close(),600000);timer.unref();
  const completionUrl='http://127.0.0.1:'+server.address().port+'/';
  const tab=ownedTab || await vscode.window.openBrowserTab(completionUrl);
  const session=await tab.startCDPSession();
  const connection=protocol(session);
  try {
    const {targetInfos}=await connection.send('Target.getTargets');
    const matches=targetInfos.filter(item=>item.type==='page'&&item.url===tab.url);
    if(matches.length!==1)throw new Error('completion_page_not_found');
    const target=matches[0];
    const {sessionId}=await connection.send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
    if(ownedTab){
      if(!selectedAvailable())throw new Error('completion_tab_changed');
      const navigation=await connection.send('Page.navigate',{url:completionUrl},sessionId);
      if(navigation.errorText)throw new Error('completion_navigation_failed');
    }
    for(let attempt=0;attempt<20;attempt++){
      try {
        const checked=await connection.send('Runtime.evaluate',{expression:'document.querySelector("h1")?.textContent === "You are all set!" && document.body.innerText.includes("Return to Agent Anvil")',returnByValue:true},sessionId);
        if(checked.result?.value===true)return true;
      } catch(error) {
        if(!/Cannot find context|Execution context was destroyed/i.test(error.message))throw error;
      }
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw new Error('completion_message_not_rendered');
  } finally {connection.dispose();await session.close().catch(()=>{});}
}

/** Capture an approved origin and verify new/replacement browsers without modifying content. */
async function verifyTransfer(context,tab,options) {
  const selectedUrl=tab.url;
  const origin=new URL(tab.url).origin;
  if(active.has(origin))throw new Error('trial_already_running');
  active.add(origin);
  const root=context.globalStorageUri.fsPath;
  fs.mkdirSync(root,{recursive:true});
  const identity=crypto.randomUUID();
  const report={version:1,identity,site:origin,status:'checking',stateRetention:'verification-only',checks:[],limitations:['No identity-provider export.','Provider expiry, simultaneous account use and takeover are unverified; OS account and Docker remain trusted.','JSON-compatible IndexedDB only; partitioned cookies unsupported.']};
  const reportPath=path.join(root,'transfer-'+identity+'.json');
  let runtime;
  let run;
  let finalized=false;
  const deadline=new AbortController();
  const expiresAt=Date.now()+RUN_TIMEOUT_MS;
  const signal=options.signal ? AbortSignal.any([deadline.signal,options.signal]) : deadline.signal;
  const timer=setTimeout(()=>deadline.abort(),RUN_TIMEOUT_MS);timer.unref?.();
  const assertActive=()=>{
    if(Date.now()>=expiresAt)deadline.abort();
    if(signal.aborted)throw new Error(options.signal?.aborted?'capability_denied':'verification_timeout');
    options.assertSessionAccess?.();
  };
  try {
    assertActive();
    runtime=await createDockerRuntime(signal);
    const imageId=await trustedImage(context,runtime,signal);
    assertActive();
    report.imageId=imageId;
    run=beginRun(context,runtime,identity);
    assertActive();
    let {state}=await capture(tab,options.kind);
    assertActive();
    if(Buffer.byteLength(JSON.stringify(state))>8000000)throw new Error('state_size_limit');
    await persist(context,root,state,identity,assertActive);
    report.encryptedStateRoundTrip=true;
    const egress=options.kind==='hashnode' ? await startEgress(runtime,run,identity,imageId,signal) : undefined;
    report.egressRestricted=!!egress;
    for(const stage of ['first-container','replacement-container']) {
      assertActive();
      const name='anvil-state-'+identity+'-'+stage;
      run.add('container',name);
      const args=['run','--rm','-i','--name',name,...run.labels,'--label','anvil.state.trial='+identity,'--stop-timeout','2','--pids-limit','512','--init','--user','pwuser','--log-driver','none',...(egress?.workerArgs || []),'--security-opt','seccomp='+path.join(context.extensionPath,'docker','seccomp.json'),'--security-opt','no-new-privileges','--cap-drop','ALL','--read-only','--tmpfs','/tmp:rw,nosuid,nodev,size=256m','--shm-size','256m','--memory','1g','--cpus','2',imageId];
      const result=await runtime.run(args,JSON.stringify({origin,state,kind:options.kind,marker:options.marker || null}),120000,signal);
      assertActive();
      if(egress)report.egressDeniedRequests=await egress.denials();
      if(result.code)throw new Error('browser_worker_failed');
      const {diagnostics:output,state:updated}=workerResult(JSON.parse(result.stdout),origin);
      report.checks.push({stage,...output});
      if(!output.authenticated){report.status=output.checkpoint?'blocked_security_checkpoint':report.egressDeniedRequests?'authentication_unverified':'needs_login';return report;}
      state=updated;
      await persist(context,root,state,identity,assertActive);
    }
    report.cleanupComplete=await run.finish();
    finalized=report.cleanupComplete;
    if(!report.cleanupComplete){report.status='blocked_cleanup';return report;}
    report.status='verified_not_user_accepted';
    assertActive();
    try {
      report.completionDisplayed=await complete(context,options.kind==='hashnode'?'Hashnode':'Synthetic site',options.kind==='hashnode'?tab:undefined,selectedUrl);
    } catch(error) {
      report.completionDisplayed=false;
      report.completionError=error.message?.match(/^[a-z_]+$/)?error.message:'completion_display_failed';
    }
    return report;
  } catch(error) {report.status='blocked';report.error=deadline.signal.aborted && !options.signal?.aborted?'verification_timeout':error.message?.match(/^[a-z_]+$/)?error.message:'trial_failed';return report;}
  finally {
    clearTimeout(timer);
    if(!finalized)report.cleanupComplete=run ? await run.finish().catch(()=>false) : await eraseSession(context,identity);
    fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
    active.delete(origin);
  }
}
module.exports={verifyTransfer};
