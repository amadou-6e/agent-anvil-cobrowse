/** Disposable integrated-browser capability test. Never adopts existing tabs. */
const vscode = require('vscode');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { protocol } = require('./cdp');
const { verifyTransfer } = require('./service');
const { buildVerifier } = require('./verifier-image');
const { initialize, purgeSessions } = require('./lifecycle');
const { createSharingUI } = require('./sharing-ui');
const { watchHashnodeLogin } = require('./hashnode-login');
const { createConnectionUI } = require('./connection-ui');

/** Start one owned CDP stream and correlate replies without logging payloads. */
/** Exercise a synthetic login and page-scoped cookie export through the public API. */
async function runProbe(context, onBrowserReady) {
  const root = context.globalStorageUri.fsPath;
  fs.mkdirSync(root, {recursive:true});
  const output = path.join(root, 'probe-results.json');
  const report = {status:'activated', apiAvailable:typeof vscode.window.openBrowserTab === 'function', observations:[]};
  const save = () => fs.writeFileSync(output, JSON.stringify(report, null, 2));
  save();
  const marker = 'SYNTHETIC_' + crypto.randomBytes(16).toString('hex');
  let browserTab;
  let cdp;
  let connection;
  let server;
  try {
    if (!report.apiAvailable) throw new Error('proposed_browser_api_unavailable');
    let revoked = false;
    server = http.createServer((request, response) => {
      if (request.url === '/seed') {
        response.setHeader('Set-Cookie', 'anvil_probe=' + marker + '; HttpOnly; SameSite=Lax; Path=/');
        response.setHeader('Content-Type','text/html');
        response.end('<!doctype html><title>Disposable Anvil session probe</title><h1>Disposable browser-state probe</h1><p>No personal account or credentials.</p><script>localStorage.setItem("anvil-marker",'+JSON.stringify(marker)+');const r=indexedDB.open("anvil-probe",1);r.onupgradeneeded=()=>r.result.createObjectStore("state");r.onsuccess=()=>{const t=r.result.transaction("state","readwrite");t.objectStore("state").put('+JSON.stringify(marker)+',"marker");t.oncomplete=()=>{r.result.close();window.seedReady=true;};};</script>');
      } else if (request.url === '/revoke' && request.method === 'POST') {
        revoked = true; response.end('revoked');
      } else if (request.url === '/protected') {
        const authenticated = !revoked && request.headers.cookie?.split('; ').includes('anvil_probe=' + marker) === true;
        response.setHeader('Content-Type','application/json');
        response.end(JSON.stringify({authenticated}));
      } else { response.writeHead(404); response.end(); }
    });
    await new Promise(resolve => server.listen(0,'0.0.0.0',resolve));
    context.subscriptions.push({dispose:()=>server.close()});
    const origin = 'http://anvil-probe.localhost:' + server.address().port;
    report.origin = origin;
    browserTab = await vscode.window.openBrowserTab(origin + '/seed', {background:true});
    cdp = await browserTab.startCDPSession();
    connection = protocol(cdp);
    const targets = await connection.send('Target.getTargets');
    const target = targets.targetInfos.find(t => t.type === 'page' && t.url.startsWith(origin));
    if (!target) throw new Error('owned_page_target_not_found');
    const attached = await connection.send('Target.attachToTarget',{targetId:target.targetId, flatten:true});
    const targetSession = attached.sessionId;
    await connection.send('Runtime.enable',{},targetSession);
    let seeded = false;
    for (let index = 0; index < 30; index++) {
      const result = await connection.send('Runtime.evaluate',{expression:'window.seedReady === true',returnByValue:true},targetSession);
      if (result.result.value === true) { seeded=true; break; }
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    if (!seeded) throw new Error('synthetic_storage_not_ready');
    if (onBrowserReady) await onBrowserReady(browserTab);
    const evaluation = await connection.send('Runtime.evaluate',{expression:'(async()=>({cookieHidden:!document.cookie.includes("anvil_probe="),localMatches:localStorage.getItem("anvil-marker")==='+JSON.stringify(marker)+',protectedRead:(await (await fetch("/protected")).json()).authenticated,indexedMatches:await new Promise(resolve=>{const r=indexedDB.open("anvil-probe");r.onsuccess=()=>{const g=r.result.transaction("state").objectStore("state").get("marker");g.onsuccess=()=>{resolve(g.result==='+JSON.stringify(marker)+');r.result.close();};};})}))()',awaitPromise:true,returnByValue:true},targetSession);
    report.storageChecks = evaluation.result.value;
    try {
      const result = await connection.send('Storage.getCookies');
      report.browserCookieCommand = {ok:true, syntheticCookieFound:result.cookies.some(c=>c.name==='anvil_probe' && c.value===marker)};
    } catch (error) { report.browserCookieCommand = {ok:false,error:String(error.message).slice(0,160)}; }
    try {
      const result = await connection.send('Network.getCookies',{urls:[origin + '/']},targetSession);
      const cookie = result.cookies.find(c=>c.name==='anvil_probe');
      report.pageCookieCommand = {ok:true,syntheticCookieMatches:cookie?.value===marker,httpOnly:cookie?.httpOnly===true};
    } catch (error) { report.pageCookieCommand = {ok:false,error:String(error.message).slice(0,160)}; }
    report.status = report.pageCookieCommand?.syntheticCookieMatches && report.storageChecks?.protectedRead ? 'synthetic_cookie_capability_demonstrated' : 'cookie_capability_not_demonstrated';
    if (report.status === 'synthetic_cookie_capability_demonstrated') {
      report.transfer = await verifyTransfer(context, browserTab, { kind: 'synthetic', marker });
      report.status = report.transfer.status;
      if (report.transfer.status === 'verified_not_user_accepted') {
        await connection.send('Runtime.evaluate', {expression: "fetch('/revoke', {method:'POST'}).then(()=>true)", awaitPromise:true, returnByValue:true}, targetSession);
        const tabsBeforeRejected=vscode.window.browserTabs.length;
        report.revokedTransfer = await verifyTransfer(context, browserTab, {kind:'synthetic', marker});
        report.rejectedTrialOpenedNoTab=vscode.window.browserTabs.length===tabsBeforeRejected;
        report.revocationPassed = report.revokedTransfer.status === 'needs_login' && report.rejectedTrialOpenedNoTab;
      }
    }
  } catch (error) { report.status='blocked'; report.error=String(error.message).slice(0,200); }
  finally {
    save();
    connection?.dispose();
    if (cdp) await cdp.close().catch(()=>{});
    // Keep only this disposable tab visible for owner inspection; never touch existing tabs.
  }
}

/** Register a visible two-step login/export flow and retain credential-free progress. */
async function activate(context) {
  const sessionStore=vscode.window.createTreeView&&vscode.window.registerWebviewViewProvider ? await require('./session-store').openSessionStore(context) : undefined;
  context.subscriptions.push(initialize(context));
  let trialTab;
  let busy=false;
  let opening=false;
  let loginMonitor;
  let authenticatedTab;
  let waitingForAccess=false;
  let verification;
  context.subscriptions.push({ dispose: () => { loginMonitor?.dispose(); verification?.controller.abort(); } });
  const sharing = createSharingUI(vscode, context);
  const connection = createConnectionUI(vscode, context);
  const workspace = vscode.window.createTreeView && vscode.window.registerWebviewViewProvider ? require('./workspace-ui').createWorkspaceUI(vscode, context, sharing, {store:sessionStore}) : undefined;
  context.subscriptions.push(require('./window-bridge').registerWindowBridge(context, vscode, {
    identifyTab: tab => workspace?.state.track(tab).id,
    agentOpening: workspace?.agentOpening,
    withOpening: workspace?.withOpening,
    workspaceDiagnostics: workspace?.diagnostics,
    windowDiagnostics: workspace?.windowDiagnostics,
    inspectLoad: workspace?.inspectLoad,
    revealTab: tab => workspace?.revealTab(tab),
    browserRequests: workspace?.browserRequests,
  }));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.inheritChildren', () => sharing.toggleInheritance()));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.connect', () => connection.connect()));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.access.choose', () => sharing.choosePermissions()));
  for (const suffix of ['view', 'viewChecked']) {
    context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.access.' + suffix, () => sharing.selectAccess('read_only')));
  }
  for (const suffix of ['interact', 'interactChecked']) {
    context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.access.' + suffix, () => sharing.selectAccess('interact')));
  }
  for (const suffix of ['sessionData', 'sessionDataChecked']) {
    context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.access.' + suffix, () => sharing.selectAccess('session_data')));
  }
  context.subscriptions.push(sharing.onDidChangeAccess(() => {
    if (verification && sharing.sessionGrant(verification.tab) !== verification.grant) verification.controller.abort();
    if (waitingForAccess && trialTab && authenticatedTab === trialTab && sharing.sessionGrant(trialTab) && !busy) void verify();
  }));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.access.end', () => sharing.endAccess()));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.followActions', () => sharing.follow()));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.markFeedback', () => sharing.markFeedback()));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.clearFeedback', () => sharing.clearFeedback()));
  const root=context.globalStorageUri.fsPath;
  fs.mkdirSync(root,{recursive:true});
  const status=vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left,99);
  status.command='anvilBrowserState.verifyHashnode';
  status.tooltip='Login completion is detected automatically. Click to retry session verification.';
  context.subscriptions.push(status);
  function step(stage) {
    fs.writeFileSync(path.join(root,'hashnode-trial-status.json'),JSON.stringify({stage,time:new Date().toISOString()},null,2));
  }
  /** Preserve the legacy command while offering the new explicit capability choice. */
  async function enableObservation() {
    return sharing.share(trialTab || vscode.window.activeBrowserTab);
  }
  /** Revoke the local connection and remove its token without changing browser state. */
  function disableObservation() {
    return sharing.endAccess();
  }
  /** Serialize consent and transfer, rechecking the owned tab before any export. */
  async function verify(loginDetected=false) {
    if(busy)return;
    if(!trialTab){vscode.window.showErrorMessage('Open the Hashnode trial first using CoBrowse: Connect Hashnode and verify Docker.');return;}
    const selected=trialTab;
    let progress;
    busy=true;
    loginMonitor?.dispose();
    try {
      const approved=sharing.sessionGrant(selected);
      if(!approved){
        waitingForAccess=true;
        step('awaiting_session_access');status.text='$(account) Hashnode: choose Session Data';
        void Promise.resolve(vscode.window.showInformationMessage('Hashnode sign-in detected. Choose View & Interact & Session Data in CoBrowse permissions to allow session export and local Docker verification.','Choose permissions')).then(action=>{
          if(action==='Choose permissions' && trialTab===selected && waitingForAccess)return sharing.choosePermissions();
        }).catch(()=>{});
        return;
      }
      waitingForAccess=false;
      const assertSessionAccess=()=>{
        if(sharing.sessionGrant(selected)!==approved || trialTab!==selected || !vscode.window.browserTabs.includes(selected))throw new Error('capability_denied');
      };
      const controller=new AbortController();
      verification={controller,tab:selected,grant:approved};
      assertSessionAccess();
      if(trialTab!==selected || !vscode.window.browserTabs.includes(selected) || new URL(selected.url).origin!=='https://hashnode.com')throw new Error('approved_tab_changed');
      progress=await approved.showLoginProgress();
      assertSessionAccess();
      step('verifying');status.text='$(sync~spin) Hashnode: finishing sign-in';
      const result=await vscode.window.withProgress({location:vscode.ProgressLocation.Window,title:'Finishing sign-in',cancellable:false},()=>verifyTransfer(context,selected,{kind:'hashnode',assertSessionAccess,signal:controller.signal}));
      step(result.status);
      status.text=result.status==='verified_not_user_accepted'?'$(check) Hashnode: verified':'$(warning) Hashnode: '+result.status;
      if(result.status!=='verified_not_user_accepted')vscode.window.showWarningMessage('Hashnode verification: '+result.status);
      else if(result.completionDisplayed===false)vscode.window.showWarningMessage('Your session was verified, but the completion screen could not be shown.');
    } catch(_){step('verification_error');status.text='$(warning) Hashnode: verification error';vscode.window.showErrorMessage('Hashnode verification failed. See the credential-free trial status in extension storage.');}
    finally{verification=undefined;await progress?.dispose();busy=false;if(waitingForAccess && trialTab===selected && authenticatedTab===selected && sharing.sessionGrant(selected))void verify();}
  }
  /** Open or resume Hashnode and continue automatically after a verified login signal. */
  async function start() {
    if(busy || opening)return;
    opening=true;
    loginMonitor?.dispose();
    authenticatedTab=undefined;
    waitingForAccess=false;
    step('opening_login');
    status.text='$(sync~spin) Hashnode: opening login';status.show();
    try {
      const current=vscode.window.activeBrowserTab;
      let reusable=false;
      try { const url=new URL(current?.url); reusable=url.origin==='https://hashnode.com' && ['/', '/login'].includes(url.pathname); } catch (_) {}
      trialTab=reusable ? current : await vscode.window.openBrowserTab('https://hashnode.com/login',{viewColumn:vscode.ViewColumn.Active,preserveFocus:false,background:false});
      await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
      step('waiting_for_owner_login');
      status.text='$(account) Hashnode: waiting for sign-in';
      const selected=trialTab;
      loginMonitor=watchHashnodeLogin(selected,async()=>{
        if(trialTab!==selected || !vscode.window.browserTabs.includes(selected))return;
        step('login_detected');
        authenticatedTab=selected;
        await verify(true);
      });
    } catch(_){step('open_login_failed');status.text='$(warning) Hashnode: login tab failed';vscode.window.showErrorMessage('Could not open the Hashnode trial tab. See hashnode-trial-status.json in extension storage.');}
    finally{opening=false;}
  }
  context.subscriptions.push(vscode.window.onDidCloseBrowserTab(tab=>{
    if(tab===trialTab){verification?.controller.abort();loginMonitor?.dispose();trialTab=undefined;authenticatedTab=undefined;}
  }));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.connectHashnode',start));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.verifyHashnode',verify));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.runProbe',()=>runProbe(context)));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.buildVerifier',async()=>{
    try { await vscode.window.withProgress({location:vscode.ProgressLocation.Window,title:'Building trusted Docker verifier'},()=>buildVerifier(context));vscode.window.showInformationMessage('Docker verifier built and enrolled for this profile.'); }
    catch (_) { vscode.window.showErrorMessage('Docker verifier build failed. Check local Docker and retry.'); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.purgeSessions',async()=>{
    try { const result=await purgeSessions(context);if(result.unsupported)vscode.window.showWarningMessage('Session cleanup needs SecretStorage key enumeration. Use VS Code 1.144 or newer.');else vscode.window.showInformationMessage('Session exports: '+result.removed+' removed, '+result.skipped+' skipped, '+result.pending+' pending.'+(result.invalidJournals?' Invalid journals: '+result.invalidJournals+'.':'')); }
    catch (_) { vscode.window.showWarningMessage('Retained session cleanup could not complete. It will retry automatically.'); }
  }));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.enableObservation',enableObservation));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.disableObservation',disableObservation));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.shareBrowserTab',()=>sharing.share()));
  context.subscriptions.push(vscode.commands.registerCommand('anvilBrowserState.sharingSelfTest',()=>require('./sharing-trial').runSharingTrial(context, sharing)));
  if (process.env.ANVIL_COBROWSE_SELFTEST === '1') return require('./sharing-trial').runSharingTrial(context, sharing);
  if (process.env.ANVIL_COBROWSE_PROMPT_HASHNODE === '1' || process.env.ANVIL_COBROWSE_HASHNODE_LOGIN === '1') {
    // Open normal consent only. Never auto-select a permission or enable capture.
    return (async () => {
      const loginTrial = process.env.ANVIL_COBROWSE_HASHNODE_LOGIN === '1';
      let candidates = [];
      for (let attempt = 0; !loginTrial && attempt < 30; attempt++) {
        candidates = vscode.window.browserTabs.filter(tab => {
          try { return new URL(tab.url).origin === 'https://hashnode.com'; } catch (_) { return false; }
        });
        if (candidates.length) break;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      let selected = candidates.length === 1 ? candidates[0] : undefined;
      if (loginTrial || !candidates.length) {
        selected = await vscode.window.openBrowserTab(loginTrial ? 'https://hashnode.com/login' : 'https://hashnode.com/', { background: false });
        for (let attempt = 0; attempt < 50; attempt++) {
          if (selected.url.startsWith('https://hashnode.com/')) break;
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      }
      await sharing.share(selected); // Sharing now starts recording automatically.
    })();
  }
  if (process.env.ANVIL_PROBE_OBSERVE_SYNTHETIC === '1') {
    return runProbe(context, async tab => {
      await sharing.shareSynthetic(tab);
    });
  }
  if(process.env.ANVIL_PROBE_AUTORUN==='1')return runProbe(context);
  if(process.env.ANVIL_PROBE_CONNECT_HASHNODE==='1')return start();
}
exports.activate=activate;
