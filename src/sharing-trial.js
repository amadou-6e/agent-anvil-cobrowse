/** Real integrated-browser/MCP checks using only generated local test content. */
const vscode = require('vscode');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { startTestClient } = require('../mcp/test-client.cjs');
const { protocol } = require('./cdp');

/** Inspect or navigate only the self-test's owned tab, outside the public tool surface. */
async function direct(tab, method, params) {
  const session = await tab.startCDPSession();
  const connection = protocol(session);
  try {
    const { targetInfos } = await connection.send('Target.getTargets');
    const matches = targetInfos.filter(target => target.type === 'page' && target.url === tab.url);
    assert.equal(matches.length, 1);
    const { sessionId } = await connection.send('Target.attachToTarget', { targetId: matches[0].targetId, flatten: true });
    let result;
    for (const command of Array.isArray(method) ? method : [{ method, params }]) {
      result = await connection.send(command.method, command.params, sessionId);
    }
    return result;
  } finally { connection.dispose(); await session.close().catch(() => {}); }
}

/** Keep one input session across press/release; detach can cancel a pending press. */
async function directClick(tab, x, y) {
  return direct(tab, [
    { method: 'Input.dispatchMouseEvent', params: { type: 'mousePressed', x, y, button: 'left', clickCount: 1 } },
    { method: 'Input.dispatchMouseEvent', params: { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 } },
  ]);
}

/** Wait briefly for an observable state, never assume a navigation or revocation completed. */
async function until(check) {
  for (let index = 0; index < 50; index++) {
    try { if (await check()) return; } catch (_) { /* A navigation can replace its context. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('expected_state_not_observed');
}

/** Validate sharing in real browser processes, without adopting or modifying account tabs. */
async function runSharingTrial(context, sharing) {
  const root = context.globalStorageUri.fsPath;
  fs.mkdirSync(root, { recursive: true });
  const originalTabs = [...vscode.window.browserTabs];
  const report = { status: 'running', phase: 'opening_fixture', checks: {}, timingsMs: [], limits: [
    'Native permission-dialog and tab-picker owner flows are not accepted by this automated trial.',
    'Same-chat MCP tool discovery remains separate from official-client checks.',
    'No owner-agreed responsiveness/FPS/CPU/memory/GPU acceptance thresholds.',
  ] };
  const save = () => fs.writeFileSync(path.join(root, 'sharing-check-results.json'), JSON.stringify(report, null, 2));
  save();
  let client;
  let tab;
  let server;
  let alternate;
  try {
    await vscode.commands.executeCommand('notifications.clearAll');
    server = http.createServer((request, response) => {
      const next = request.url === '/next';
      const port = server.address().port;
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end('<!doctype html><html><head><title>CoBrowse sharing check</title><style>body{font:18px system-ui;padding:36px;background:#fff;color:#1f2937}input,button{font:inherit;padding:8px}a{display:block;margin-top:18px}</style></head><body><h1>' +
        (next ? 'Next page' : 'CoBrowse sharing check') + '</h1><p>Disposable local test. No accounts or credentials.</p><p>Check phrase: Violet Otter</p><label for="sample">Check text</label> <input id="sample" aria-label="Check text"><button id="show">Show phrase</button><p id="result"></p><a href="/next">Next page</a><a href="http://localhost:' + port + '/away">Different site</a><script>document.getElementById("show").onclick=()=>{document.getElementById("result").textContent="Result: "+document.getElementById("sample").value;};</script></body></html>');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    context.subscriptions.push({ dispose: () => server.close() });
    const origin = 'http://127.0.0.1:' + server.address().port;
    alternate = http.createServer((request, response) => response.end('<!doctype html><h1>Different local origin</h1>'));
    await new Promise(resolve => alternate.listen(0, '127.0.0.1', resolve));
    context.subscriptions.push({ dispose: () => alternate.close() });
    const alternateOrigin = 'http://127.0.0.1:' + alternate.address().port;
    tab = await vscode.window.openBrowserTab(origin + '/', { background: false });
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })).result.value === 'complete');
    const scopeSession = await tab.startCDPSession();
    const scopeConnection = protocol(scopeSession);
    try {
      const result = await scopeConnection.send('Runtime.evaluate', { expression: 'true', returnByValue: true });
      report.unattachedPageEvaluation = result.result?.value === true;
    } catch (_) { report.unattachedPageEvaluation = false; }
    finally { scopeConnection.dispose(); await scopeSession.close().catch(() => {}); }

    report.phase = 'granting_view'; save();
    const grant = await sharing.shareSynthetic(tab, 'read_only');
    report.phase = 'starting_mcp_client'; save();
    client = await startTestClient(grant.connectionFile, true);
    assert.equal(client.tools.length, 10);
    report.checks.tenMcpTools = true;
    const discovery = JSON.parse((await client.callTool({ name: 'cobrowse_discover', arguments: {} })).content[0].text);
    assert.ok(discovery.sessions.some(session => session.origin === origin));
    report.checks.automaticDiscovery = true;
    // Exercise native editor occlusion, not a page-local imitation of VS Code UI.
    report.phase = 'checking_native_stacking'; save();
    const visibility = async () => (await direct(tab, 'Runtime.evaluate', {
      expression: 'document.visibilityState', returnByValue: true,
    })).result.value;
    await vscode.commands.executeCommand('workbench.action.openWalkthrough');
    await until(async () => (await visibility()) === 'hidden');
    const hiddenStatus = JSON.parse((await client.callTool({ name: 'browser_trial_status', arguments: {} })).content[0].text);
    assert.equal(hiddenStatus.visibility, 'hidden');
    assert.equal(hiddenStatus.screenshotAvailable, true);
    const hiddenCapture = await client.callTool({ name: 'browser_trial_screenshot', arguments: {} });
    report.hiddenCaptureSucceeded = !hiddenCapture.isError;
    assert.ok(!hiddenCapture.isError, 'Hidden capture must return the shared page image');
    assert.equal(hiddenCapture.content[0].type, 'image');
    assert.equal(await visibility(), 'hidden', 'Capturing must not reveal the browser over Welcome');
    report.checks.welcomeOccludesBrowserDuringCapture = true;
    report.phase = 'returning_from_welcome'; save();
    await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    report.afterWelcomeClose = { activeBrowser: vscode.window.activeBrowserTab === tab, visibility: await visibility() }; save();
    await until(async () => (await visibility()) === 'visible');
    const visibleStatus = JSON.parse((await client.callTool({ name: 'browser_trial_status', arguments: {} })).content[0].text);
    assert.equal(visibleStatus.visibility, 'visible');
    assert.equal(visibleStatus.screenshotAvailable, true);
    report.checks.statusReportsLiveVisibility = true;
    report.notificationStates = [];
    for (const severity of ['Information', 'Warning']) {
      report.phase = 'checking_' + severity.toLowerCase() + '_notification'; save();
      void vscode.window['show' + severity + 'Message']('CoBrowse stacking check: this native ' + severity.toLowerCase() + ' notification must remain readable.');
      // A toast need not overlap the browser in every editor layout. Record the
      // state without mistaking visibility for evidence of native composition.
      await new Promise(resolve => setTimeout(resolve, 300));
      const before = await visibility();
      const capture = await client.callTool({ name: 'browser_trial_screenshot', arguments: {} });
      assert.ok(!capture.isError, 'Capture must succeed while native notifications remain usable');
      assert.equal(capture.content[0].type, 'image');
      if (before === 'hidden') {
        assert.equal(await visibility(), 'hidden', 'Capturing must not reveal a hidden native view');
      }
      report.notificationStates.push({ severity, before, after: await visibility(), captureRefused: !!capture.isError,
        occlusionExercised: before === 'hidden' });
      await vscode.commands.executeCommand('notifications.clearAll');
      await until(async () => (await visibility()) === 'visible');
    }
    report.checks.notificationCapturePreservesVisibility = true;
    report.checks.browserReturnsAfterOverlayDismissal = true;
    await grant.setFollowing(true);
    report.phase = 'checking_recording_occlusion'; save();
    await directClick(tab, 100, 100);
    void vscode.window.showWarningMessage('CoBrowse recording check: pending click capture must preserve this warning.');
    await new Promise(resolve => setTimeout(resolve, 300));
    const recordingVisibility = await visibility();
    report.recordingOcclusionExercised = recordingVisibility === 'hidden';
    await until(async () => {
      const reply = await client.callTool({ name: 'browser_trial_events', arguments: { after: 0 } });
      return JSON.parse(reply.content[0].text).events.some(event => event.status !== 'pending');
    });
    const firstRecorded = JSON.parse((await client.callTool({ name: 'browser_trial_events', arguments: { after: 0 } })).content[0].text).events[0];
    const firstRecordedImage = await client.callTool({ name: 'browser_trial_event_screenshot', arguments: { sequence: firstRecorded.sequence } });
    if (report.recordingOcclusionExercised) {
      assert.equal(firstRecorded.status, 'captured');
      assert.equal(await visibility(), 'hidden', 'Recording must not reveal the browser over a warning');
      assert.ok(!firstRecordedImage.isError);
      assert.equal(firstRecordedImage.content[0].type, 'image');
      report.checks.recordingCapturePreservesOverlay = true;
    } else {
      // A toast outside this layout's viewport need not hide the browser. Do not
      // claim hidden-page coverage when the native overlay never occluded it.
      assert.equal(firstRecorded.status, 'captured');
      assert.equal(firstRecordedImage.content[0].type, 'image');
      report.checks.recordingCaptureWhenUnoccluded = true;
    }
    await vscode.commands.executeCommand('notifications.clearAll');
    await until(async () => (await visibility()) === 'visible');
    await grant.clearHistory();
    await grant.setFollowing(true);
    report.phase = 'checking_recording_recovery'; save();
    const exposed = await direct(tab, 'Runtime.evaluate', { expression: 'Object.getOwnPropertyNames(globalThis).filter(key=>key.startsWith("__cobrowse_click_")).length', returnByValue: true });
    assert.equal(exposed.result.value, 0);
    report.checks.bindingHiddenFromPageScripts = true;
    await directClick(tab, 100, 100);
    await until(async () => {
      const reply = await client.callTool({ name: 'browser_trial_events', arguments: { after: 0 } });
      const events = JSON.parse(reply.content[0].text).events;
      return events.some(event => event.status === 'captured');
    });
    const recorded = JSON.parse((await client.callTool({ name: 'browser_trial_events', arguments: { after: 0 } })).content[0].text);
    assert.equal(recorded.events.length, 1);
    assert.equal(recorded.events[0].origin, origin);
    assert.equal(recorded.events[0].image, undefined);
    const clickImage = await client.callTool({ name: 'browser_trial_event_screenshot', arguments: { sequence: recorded.events[0].sequence } });
    assert.equal(clickImage.content[0].type, 'image');
    fs.writeFileSync(path.join(root, 'follow-click.png'), Buffer.from(clickImage.content[0].data, 'base64'));
    assert.equal(recorded.recording, true);
    await direct(tab, 'Page.navigate', { url: origin + '/next' });
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'Boolean(document.getElementById("__cobrowse_sharing_frame__"))', returnByValue: true })).result.value);
    await directClick(tab, 110, 100);
    await until(async () => {
      const reply = await client.callTool({ name: 'browser_trial_events', arguments: { after: recorded.latestSequence } });
      return JSON.parse(reply.content[0].text).events.some(event => event.status === 'captured');
    });
    const afterNavigation = JSON.parse((await client.callTool({ name: 'browser_trial_events', arguments: { after: recorded.latestSequence } })).content[0].text);
    assert.equal(afterNavigation.events.length, 1);
    const beforeRoute = afterNavigation.latestSequence;
    await direct(tab, 'Runtime.evaluate', { expression: 'document.addEventListener("click",()=>history.pushState({},"","/next?route=changed"),{once:true})', returnByValue: true });
    await directClick(tab, 110, 100);
    await until(async () => {
      const reply = await client.callTool({ name: 'browser_trial_events', arguments: { after: beforeRoute } });
      const events = JSON.parse(reply.content[0].text).events;
      return events.length === 1 && events[0].status === 'captured' && events[0].navigatedBeforeCapture;
    });
    report.checks.singleClickAndSpaNavigation = true;
    report.checks.automaticClickAndNavigation = true;
    await grant.clearHistory();
    assert.deepEqual(JSON.parse((await client.callTool({ name: 'browser_trial_events', arguments: { after: 0 } })).content[0].text).events, []);
    const deletedImage = await client.callTool({ name: 'browser_trial_event_screenshot', arguments: { sequence: recorded.events[0].sequence } });
    assert.equal(deletedImage.isError, true);
    await direct(tab, 'Page.navigate', { url: origin + '/' });
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })).result.value === 'complete');
    report.checks.clickCaptureAndDelete = true;

    /** Call a real MCP tool, recording durations without page text or credentials. */
    async function call(name, args = {}) {
      const started = Date.now();
      const response = await client.callTool({ name: 'browser_trial_' + name, arguments: args });
      report.timingsMs.push({ operation: name, elapsed: Date.now() - started });
      return response;
    }

    /** Read structured page output and reject protocol/tool failures. */
    async function read() {
      const response = await call('read_page');
      assert.notEqual(response.isError, true);
      return JSON.parse(response.content[0].text);
    }

    report.phase = 'checking_view'; save();
    const first = await read();
    report.pageVisibilityBeforeCapture = first.visibility; save();
    assert.match(first.text, /Violet Otter/);
    const field = first.elements.find(element => element.label === 'Check text');
    const button = first.elements.find(element => element.label === 'Show phrase');
    assert.ok(field && button);
    for (const [operation, args] of [
      ['click', { ref: button.ref }], ['type', { ref: field.ref, text: 'Forbidden' }], ['navigate', { url: origin + '/next' }],
    ]) {
      const response = await call(operation, args);
      assert.equal(response.isError, true);
      assert.equal(JSON.parse(response.content[0].text).code, 'capability_denied');
    }
    const viewImage = await call('screenshot');
    assert.equal(viewImage.content[0].type, 'image');
    fs.writeFileSync(path.join(root, 'sharing-view.png'), Buffer.from(viewImage.content[0].data, 'base64'));
    report.checks.viewReadsAndRejectsInteractions = true;
    await direct(tab, 'Page.navigate', { url: origin + '/next' });
    await sharing.stop();
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })).result.value === 'complete');
    assert.equal(fs.existsSync(grant.connectionFile), false);
    const markerAfterStop = await direct(tab, 'Runtime.evaluate', { expression: 'Boolean(document.getElementById("__cobrowse_sharing_frame__"))', returnByValue: true });
    assert.equal(markerAfterStop.result.value, false);
    assert.equal((await call('status')).isError, true);
    report.checks.stopRemovesMarkerAndRejectsAccess = true;
    report.checks.stopDuringNavigationRemovesMarker = true;

    report.phase = 'checking_interactions'; save();
    const interactiveGrant = await sharing.shareSynthetic(tab, 'interact');
    const editable = await read();
    const inputRef = editable.elements.find(element => element.label === 'Check text').ref;
    const buttonRef = editable.elements.find(element => element.label === 'Show phrase').ref;
    assert.notEqual((await call('type', { ref: inputRef, text: 'CoBrowse works' })).isError, true);
    assert.notEqual((await call('click', { ref: buttonRef })).isError, true);
    await until(async () => (await read()).text.includes('Result: CoBrowse works'));
    report.checks.interactTypesAndClicks = true;
    const interactImage = await call('screenshot');
    fs.writeFileSync(path.join(root, 'sharing-interact.png'), Buffer.from(interactImage.content[0].data, 'base64'));
    assert.equal((await call('navigate', { url: 'file:///private/file' })).isError, true);
    assert.equal(new URL(tab.url).origin, origin);
    assert.notEqual((await call('navigate', { url: origin + '/next' })).isError, true);
    await until(async () => (await read()).text.includes('Next page'));
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'Boolean(document.getElementById("__cobrowse_sharing_frame__"))', returnByValue: true })).result.value);
    report.checks.sameOriginNavigationRetainsMarker = true;
    const fresh = await read();
    const staleRef = fresh.elements[0].ref;
    await read();
    assert.equal((await call('click', { ref: staleRef })).isError, true);
    report.checks.staleReferencesRejected = true;

    // The owner's tab grant follows sign-in redirects and other web navigation.
    await interactiveGrant.setFollowing(true);
    const beforeSiteChange = JSON.parse((await call('events', { after: 0 })).content[0].text).latestSequence;
    await direct(tab, 'Page.navigate', { url: alternateOrigin + '/away' });
    await until(() => new URL(tab.url).origin === alternateOrigin);
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'Boolean(document.getElementById("__cobrowse_sharing_frame__"))', returnByValue: true })).result.value);
    assert.equal(fs.existsSync(grant.connectionFile), true);
    assert.match((await read()).text, /Different local origin/);
    const changedStatus = JSON.parse((await call('status')).content[0].text);
    assert.equal(changedStatus.origin, alternateOrigin);
    assert.equal(changedStatus.mode, 'interact');
    await directClick(tab, 100, 100);
    await until(async () => JSON.parse((await call('events', { after: beforeSiteChange })).content[0].text).events.some(event => event.origin === alternateOrigin && event.status === 'captured'));
    report.checks.siteChangePreservesGrantAndRecording = true;
    assert.notEqual((await call('navigate', { url: origin + '/' })).isError, true);
    await until(() => new URL(tab.url).origin === origin);
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })).result.value === 'complete');
    assert.match((await read()).text, /Violet Otter/);
    report.checks.returnNavigationPreservesGrant = true;

    // Verify the real rendered waiting screen without using an account or exporting state.
    const progressGrant = await sharing.shareSynthetic(tab, 'session_data');
    const progress = await progressGrant.showLoginProgress();
    try {
      const waiting = await read();
      assert.match(waiting.text, /Finishing sign-in/);
      assert.equal(waiting.elements.length, 0);
      assert.ok(!waiting.text.includes('Violet Otter'));
      const blockedNavigation = await call('navigate', { url: origin + '/next' });
      assert.equal(blockedNavigation.isError, true);
      assert.equal(JSON.parse(blockedNavigation.content[0].text).code, 'page_loading');
      assert.equal(JSON.parse((await call('status')).content[0].text).verificationInProgress, true);
      report.checks.loginProgressBlocksAgentNavigation = true;
      await direct(tab, 'Runtime.evaluate', { expression: 'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))', awaitPromise: true, returnByValue: true });
      const waitingImage = await call('screenshot');
      assert.notEqual(waitingImage.isError, true);
      fs.writeFileSync(path.join(root, 'login-progress.png'), Buffer.from(waitingImage.content[0].data, 'base64'));
      report.checks.loginProgressCoversDashboard = true;
    } finally { await progress.dispose(); }
    assert.match((await read()).text, /Violet Otter/);
    const restored = await direct(tab, 'Runtime.evaluate', { expression: '({inert:document.body.inert,progress:!!document.getElementById("__cobrowse_login_progress__")})', returnByValue: true });
    assert.equal(restored.result.value.inert, false);
    assert.equal(restored.result.value.progress, false);
    report.checks.loginProgressRestoresPage = true;
    await progressGrant.showLoginProgress();
    await sharing.stop();
    const endedProgress = await direct(tab, 'Runtime.evaluate', { expression: '({inert:document.body.inert,progress:!!document.getElementById("__cobrowse_login_progress__"),marker:!!document.getElementById("__cobrowse_sharing_frame__")})', returnByValue: true });
    assert.equal(endedProgress.result.value.inert, false);
    assert.equal(endedProgress.result.value.progress, false);
    assert.equal(endedProgress.result.value.marker, false);
    report.checks.endRemovesLoginProgress = true;
    await sharing.shareSynthetic(tab, 'session_data');
    await tab.close();
    await until(() => !fs.existsSync(grant.connectionFile));
    report.checks.tabCloseRevokesAccess = true;
    assert.ok(originalTabs.every(original => vscode.window.browserTabs.includes(original)));
    report.checks.unrelatedTabsPreserved = true;

    // Leave one disposable marked page for the owner to inspect and stop sharing.
    tab = await vscode.window.openBrowserTab(origin + '/', { background: false });
    await until(async () => (await direct(tab, 'Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })).result.value === 'complete');
    await sharing.shareSynthetic(tab, 'interact');
    report.status = 'mechanism_verified_not_owner_accepted';
    report.phase = 'complete';
    report.sourceHashes = Object.fromEntries(['extension.js', 'hashnode-login.js', 'permissions.js', 'state.js', 'service.js', 'observation.js', 'browser.js', 'follow.js', 'errors.js', 'page.js', 'sharing-ui.js', 'sharing-trial.js', 'discovery.js', 'mcp/server.mjs', 'mcp/client.mjs', 'mcp/models.mjs', 'mcp/local-server.mjs'].map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(context.extensionPath, file.startsWith('mcp/') ? file : 'src/' + file))).digest('hex')]));
    vscode.window.showInformationMessage('CoBrowse sharing checks passed. Inspect the permission-colored frame and choose End to stop sharing. Owner acceptance is still required.');
  } catch (error) {
    report.status = 'failed';
    try {
      report.captureDiagnostics = {
        status: await client.callTool({ name: 'browser_trial_status', arguments: {} }),
        events: await client.callTool({ name: 'browser_trial_events', arguments: { after: 0 } }),
      };
    } catch (_) { /* A revoked pipe is already a meaningful failure. */ }
    // This trial uses generated local content only; diagnostics never contain account data.
    report.failure = { name: error.name, message: String(error.message).slice(0, 400) };
    await sharing.stop();
    vscode.window.showErrorMessage('CoBrowse sharing checks failed. See sharing-check-results.json in extension storage; account tabs were not used.');
  } finally {
    await client?.close().catch(() => {});
    save();
  }
  return report;
}

module.exports = { runSharingTrial };
