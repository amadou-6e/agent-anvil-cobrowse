/** Explicit per-tab sharing choices and a persistent editor-owned Stop sharing control. */
const { startObservation } = require('./observation');
const fs = require('node:fs');
const path = require('node:path');
const { modes } = require('./permissions');

/** Ask the owner which capabilities to grant; cancellation never creates access. */
async function chooseAccess(vscode, tab, currentMode, inheritChildren = false) {
  const items = Object.entries(modes).map(([mode, details]) => ({ label: details.label, description: mode === currentMode ? 'Current' : undefined, detail: details.description, mode }));
  if(currentMode) items.push({label:inheritChildren?'Disable child-tab inheritance':'Inherit permissions on child tabs',detail:'Inherit: '+modes[currentMode].label+'. Child activity is recorded automatically.',mode:'inherit_children'});
  items.push({ label: 'End', description: 'End access. Saved named-session history remains available.', mode: 'none' });
  return (await vscode.window.showQuickPick(items, {
    title: 'CoBrowse permissions',
    placeHolder: new URL(tab.url).origin + ' — access follows this tab until End or closure',
    matchOnDescription: true,
  }))?.mode;
}

/** Route editor controls to independent tab grants and their lifecycle events. */
function promptForFeedback(vscode, selection, platform = process.platform) {
  const prompt = (selection.kind === 'area'
    ? 'Describe the problem in the selected area (' + Math.round(selection.rect.width) + ' × ' + Math.round(selection.rect.height) + ' CSS px).'
    : 'Describe the problem with ' + selection.element.tag + ' “' + selection.element.label + '”.') + ' Shared with connected agents.';
  const validateInput = value => !value.trim() ? 'Enter a feedback note.' : value.length > 4000 ? 'Use at most 4000 characters.' : undefined;
  const options = { title: 'CoBrowse feedback', prompt, placeHolder: 'What should happen here?', ignoreFocusOut: true };
  const instructions = {
    win32: 'Press Win+H for Microsoft online dictation. Stop with the Windows microphone button before leaving the field.',
    darwin: 'Press the microphone key or your macOS Dictation shortcut. Press it again to stop before leaving the field.',
  }[platform];
  const inline = vscode.QuickInputButtonLocation?.Inline;
  if (!instructions || inline === undefined || !vscode.env || vscode.env.uiKind !== vscode.UIKind.Desktop || vscode.env.remoteName) {
    return vscode.window.showInputBox({ ...options, validateInput });
  }

  const input = vscode.window.createInputBox();
  Object.assign(input, options);
  const microphone = {
    iconPath: new vscode.ThemeIcon('mic'),
    location: inline,
    tooltip: 'Show dictation instructions',
  };
  input.buttons = [microphone];
  return new Promise(resolve => {
    let note;
    const listeners = [
      input.onDidTriggerButton(button => {
        if (button === microphone) input.prompt = prompt + ' ' + instructions + ' Review the text and press Enter to save.';
      }),
      input.onDidChangeValue(value => { input.validationMessage = validateInput(value); }),
      input.onDidAccept(() => {
        input.validationMessage = validateInput(input.value);
        if (input.validationMessage) return;
        note = input.value;
        input.hide();
      }),
      input.onDidHide(() => {
        for (const listener of listeners) listener.dispose();
        input.dispose();
        resolve(note);
      }),
    ];
    input.show();
  });
}

function createSharingUI(vscode, context, startGrant = startObservation) {
  const lifecycle = [];
  /** Retain only lifecycle codes, never page content, URLs or connection tokens. */
  function record(stage, code) {
    try {
      fs.mkdirSync(context.globalStorageUri.fsPath, { recursive: true });
      const entry = { stage, code, time: new Date().toISOString() };
      lifecycle.push(entry);
      if (lifecycle.length > 20) lifecycle.shift();
      fs.writeFileSync(path.join(context.globalStorageUri.fsPath, 'sharing-status.json'), JSON.stringify({ ...entry, events: lifecycle }));
    } catch (_) { /* Diagnostics must never change consent or grant behavior. */ }
  }
  const grants = new Map();
  const pending = new Map();
  const ended = new Map();
  const inheritedListeners = new Set();
  const inheritance=require('./tab-inheritance').createTabInheritance(vscode.window,tab=>grants.get(tab)?.grant,begin,undefined,(child,parent,evidence)=>{
    for(const listener of inheritedListeners)listener({child,parent,evidence});
  });
  context.subscriptions.push({dispose:()=>inheritance.dispose()});
  let prompting = false;
  let workspaceMenu;
  const accessListeners = new Set();
  const endingListeners = new Set();
  const recording = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 102);
  recording.name = 'CoBrowse activity recording';
  recording.command = 'anvilBrowserState.followActions';
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 101);
  status.name = 'CoBrowse sharing';
  status.command = 'anvilBrowserState.access.choose';
  status.show();
  context.subscriptions.push(recording, status);

  /** Display the active tab's permissions and recording without changing other grants. */
  function showShared() {
    const entry = grants.get(vscode.window.activeBrowserTab);
    const grant = entry?.grant;
    void vscode.commands.executeCommand('setContext', 'cobrowse.accessMode', grant?.mode || 'none');
    void vscode.commands.executeCommand('setContext','cobrowse.inheritChildren',inheritance.enabled(vscode.window.activeBrowserTab));
    status.command = workspaceMenu || 'anvilBrowserState.access.choose';
    status.text = workspaceMenu ? '$(cobrowse-link) Connect to CoBrowse' : '$(cobrowse-link) CoBrowse';
    status.color = undefined;
    status.tooltip = 'Choose CoBrowse permissions for the active browser tab.';
    status.accessibilityInformation = { label: 'CoBrowse: choose permissions for the active browser tab.' };
    recording.hide();
    if (!grant) {
      const reason = ended.get(vscode.window.activeBrowserTab);
      if (reason) {
        status.text = '$(warning) CoBrowse';
        status.tooltip = 'Access ended: ' + reason + '. Select this tab and grant access again.';
        status.accessibilityInformation = { label: status.tooltip };
      }
      return;
    }
    const { label, darkText, lightText } = modes[grant.mode];
    status.text = (entry.markerUnavailable ? '$(warning)' : '$(cobrowse-link)') + ' CoBrowse: ' + label;
    status.color = [1, 4].includes(vscode.window.activeColorTheme?.kind) ? lightText : darkText;
    status.tooltip = 'Sharing ' + (entry.tab.title || grant.origin) + '\n' + grant.origin + '\n' + modes[grant.mode].description + '\nClick to change permissions or End.';
    if(inheritance.enabled(entry.tab))status.tooltip+='\nChild-tab permission inheritance enabled; child recording is automatic.';
    status.accessibilityInformation = { label: 'CoBrowse: ' + label + '. Choose permissions or End.' };
    if ((entry.toolbarState || grant.toolbarState) === 'hidden_layout_conflict') status.tooltip += '\nPage toolbar hidden to avoid a layout conflict (' + (entry.toolbarReason || grant.toolbarReason || 'unknown') + '). Use the native CoBrowse menu and Mark feedback command.';
    if (entry.markerUnavailable) status.tooltip = 'The page marker could not be restored. Sharing is still active. Click to change permissions or End.';
    if (entry.recordingEnabled || entry.recordingError) {
      recording.text = entry.recordingError ? '$(warning) Recording unavailable' : entry.following ? '$(record) Recording' : '$(debug-pause) Paused';
      recording.tooltip = entry.recordingError
        ? 'CoBrowse recording unavailable for this tab. Sharing remains active. Click to retry recording or delete history.'
        : 'CoBrowse records this shared tab automatically. Click to delete retained history. End access to stop recording.';
      recording.show();
    }
  }

  /** Revoke this tab immediately, then clear its marker and retained histories. */
  async function stopTab(tab, reason = 'stopped', invalidatePending = true) {
    if (invalidatePending) pending.delete(tab);
    if(reason==='permissions_changed')inheritance.resetConsent(tab);
    else inheritance.forget(tab);
    if (['stopped', 'tab_closed', 'editor_closed', 'permissions_changed'].includes(reason)) ended.delete(tab);
    const entry = grants.get(tab);
    if (!entry) return;
    for(const listener of endingListeners)try{listener(tab);}catch(_){}
    grants.delete(tab);
    if (!['stopped', 'tab_closed', 'editor_closed', 'permissions_changed'].includes(reason)) ended.set(tab, reason);
    record('stopped', reason);
    showShared();
    for (const listener of accessListeners) listener();
    await entry.grant.dispose(reason);
  }

  /** Preserve stop-all for internal shutdown and developer trial cleanup. */
  async function stop(reason = 'stopped') {
    pending.clear();
    ended.clear();
    await Promise.all([...grants.keys()].map(tab => stopTab(tab, reason)));
  }

  /** Manage automatic recording history or retry a failed recorder for this tab. */
  async function follow() {
    const tab = vscode.window.activeBrowserTab;
    const entry = grants.get(tab);
    if (!entry) { vscode.window.showInformationMessage('Share a browser tab to record its activity automatically.'); return; }
    const action = await vscode.window.showQuickPick(entry.recordingError ? ['Retry recording', 'Delete history'] : ['Delete history'], { title: 'CoBrowse: Recording history' });
    if (!action || grants.get(tab) !== entry || vscode.window.activeBrowserTab !== tab) return;
    try {
      if (action === 'Delete history') await entry.grant.clearRecordingHistory();
      else if (action === 'Retry recording') {
        await entry.grant.setFollowing(true);
        if (grants.get(tab) !== entry) return;
        entry.following = true;
        entry.recordingError = false;
      }
      showShared();
    } catch (_) {
      if (grants.get(tab) !== entry) return;
      if (action === 'Retry recording') { entry.following = false; entry.recordingError = true; }
      showShared();
      record('recording_failed', 'recording_unavailable');
      vscode.window.showWarningMessage('Recording operation failed. Retry after the page finishes loading; End access to stop sharing.');
    }
  }

  /** Start a chosen grant after consent; source/test callers cannot publish before the marker exists. */
  async function begin(tab, mode, approvedOrigin = new URL(tab.url).origin, authorized = () => true) {
    const attempt = {};
    pending.set(tab, attempt);
    await stopTab(tab, 'permissions_changed', false);
    record('attaching');
    const entry = { tab, grant: undefined, following: true, recordingEnabled: true, recordingError: false, markerUnavailable: false, verifications: 0 };
    let revoked = false;
    let created;
    try {
      if (!authorized() || pending.get(tab) !== attempt || !vscode.window.browserTabs.includes(tab)) throw new Error('sharing_stopped');
      if (new URL(tab.url).origin !== approvedOrigin) throw new Error('approved_tab_changed');
      created = await startGrant(context, tab, {
        mode, approvedOrigin,
        onStateChanged: state => {
          if (grants.get(tab) !== entry) return;
          if (state.markerAvailable) entry.markerUnavailable = false;
          if (state.recording === true) { entry.following = true; entry.recordingError = false; }
          if (state.error === 'marker_unavailable') entry.markerUnavailable = true;
          if (state.error && !state.recording && entry.recordingEnabled) {
            entry.following = false;
            entry.recordingError = true;
            record('recording_paused', state.error);
          }
          if(state.evidenceChanged)for(const listener of accessListeners)listener();
          showShared();
          if (state.accessRequested && vscode.window.activeBrowserTab === tab) void choosePermissions(tab);
          if (state.sidebarRequested && vscode.window.activeBrowserTab === tab) void vscode.commands.executeCommand('workbench.view.extension.cobrowse');
          if (state.toolbarState) { entry.toolbarState = state.toolbarState; entry.toolbarReason = state.toolbarReason; showShared(); }
          if (state.feedbackRequested && vscode.window.activeBrowserTab === tab) void api.markFeedback();
        },
        onBeforeDispose:()=>{for(const listener of endingListeners)try{listener(tab);}catch(_){}},
        onRevoked: reason => {
          revoked = true;
          if (grants.get(tab) === entry) void stopTab(tab, reason);
        },
      });
      if (!authorized() || revoked || pending.get(tab) !== attempt || !vscode.window.browserTabs.includes(tab)) {
        await created.dispose('sharing_stopped');
        throw new Error('sharing_stopped');
      }
      entry.grant = created;
      // Track the whole progress-screen lifetime in the host: a loading document
      // cannot reliably answer whether its login verification must be protected.
      if(typeof created.showLoginProgress==='function'){
        const show=created.showLoginProgress.bind(created);
        created.showLoginProgress=async()=>{
          entry.verifications++;
          try{
            const screen=await show();let ended=false;
            return {dispose:async()=>{if(ended)return;ended=true;try{await screen.dispose();}finally{entry.verifications--;}}};
          }catch(error){entry.verifications--;throw error;}
        };
      }
      ended.delete(tab);
      grants.set(tab, entry);
      showShared();
      record('sharing', mode);
      for (const listener of accessListeners) listener();
      return created;
    } finally {
      if (pending.get(tab) === attempt) pending.delete(tab);
    }
  }

  /** Select a browser tab and show the capability prompt before changing any grant. */
  async function share(tab) {
    if (prompting) return;
    prompting = true;
    try {
      if (!tab) {
        const choices = vscode.window.browserTabs.map((item, index) => ({
          label: item.title || 'Untitled browser tab',
          description: item === vscode.window.activeBrowserTab ? 'Active browser tab' : 'Browser tab ' + (index + 1),
          detail: item.url,
          tab: item,
        }));
        if (!choices.length) { vscode.window.showInformationMessage('Open a page in the integrated browser, then choose CoBrowse: Share browser tab.'); return; }
        tab = (await vscode.window.showQuickPick(choices, { title: 'CoBrowse: Choose the browser tab to share', placeHolder: 'This tab stays shared across websites until you stop sharing' }))?.tab;
      }
      if (!tab) return;
      const url = new URL(tab.url);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
        vscode.window.showErrorMessage('CoBrowse supports HTTP/HTTPS browser tabs without credentials in the URL.'); return;
      }
      const approvedOrigin = url.origin;
      const mode = await chooseAccess(vscode, tab, grants.get(tab)?.grant.mode, inheritance.enabled(tab));
      if (!mode) { record('consent_cancelled'); return; }
      if(mode==='inherit_children'){toggleInheritance(tab);return;}
      if (mode === 'none') { await stopTab(tab); return; }
      record('consent_received', mode);
      if (!vscode.window.browserTabs.includes(tab) || new URL(tab.url).origin !== approvedOrigin) {
        vscode.window.showErrorMessage('The selected browser tab changed or closed. Choose it again before sharing.'); return;
      }
      return await begin(tab, mode, approvedOrigin);
    } catch (error) {
      const known = ['api_unavailable', 'method_not_found', 'approved_tab_changed', 'selected_page_ambiguous', 'protocol_timeout', 'marker_unavailable', 'page_operation_refused', 'site_changed', 'sharing_stopped', 'connection_file_unavailable'];
      record('sharing_failed', known.includes(error.message) ? error.message : 'attachment_failed');
      vscode.window.showErrorMessage('CoBrowse could not start sharing. Check browser API support and retry; no new access was granted.');
    } finally { prompting = false; }
  }

  /** Treat an explicit toolbar mode selection as consent for that active tab only. */
  async function selectAccess(mode, requestedTab = vscode.window.activeBrowserTab) {
    if (prompting) return;
    const tab = requestedTab;
    if (!tab || !vscode.window.browserTabs.includes(tab)) {
      vscode.window.showInformationMessage('Open an integrated browser tab to choose CoBrowse access.');
      return;
    }
    let url;
    try { url = new URL(tab.url); } catch (_) {
      vscode.window.showWarningMessage('Wait for the browser page to finish loading before choosing CoBrowse access.');
      return;
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      vscode.window.showWarningMessage('CoBrowse can share HTTP/HTTPS pages without credentials in the URL.');
      return;
    }
    if (!modes[mode]) return;
    if (grants.get(tab)?.grant.mode === mode) return;
    prompting = true;
    try {
      await begin(tab, mode, url.origin);
      vscode.window.showInformationMessage('CoBrowse: permissions changed. Activity recording is on for the new grant.');
    } catch (_) {
      vscode.window.showErrorMessage('CoBrowse could not enable access. Check the browser connection and retry.');
    } finally { prompting = false; showShared(); }
  }

  /** Open the same four permission choices from the status item or page badge. */
  async function choosePermissions(requestedTab = vscode.window.activeBrowserTab) {
    if (prompting) return;
    if (!requestedTab) { vscode.window.showInformationMessage('Open an integrated browser tab to choose CoBrowse permissions.'); return; }
    prompting = true;
    let mode;
    try { mode = await chooseAccess(vscode, requestedTab, grants.get(requestedTab)?.grant.mode, inheritance.enabled(requestedTab)); } finally { prompting = false; }
    if (!mode) return;
    if(mode==='inherit_children'){toggleInheritance(requestedTab);return;}
    if (mode === 'none') {
      await stopTab(requestedTab);
      return;
    }
    // Consent belongs to the exact tab named in the picker, never a newly focused tab.
    return selectAccess(mode, requestedTab);
  }

  /** End access only for the browser tab represented by the toolbar. */
  async function endAccess() {
    const tab = vscode.window.activeBrowserTab;
    inheritance.forget(tab);
    if (!grants.has(tab) && !pending.has(tab)) return;
    await stopTab(tab);
    vscode.window.showInformationMessage('CoBrowse access ended. Recording and captured history were cleared.');
  }

  function toggleInheritance(tab=vscode.window.activeBrowserTab){
    if(!grants.has(tab)){vscode.window.showInformationMessage('Share this tab before enabling child-tab inheritance.');return;}
    const enabled=inheritance.toggle(tab);
    vscode.window.showInformationMessage(enabled?'CoBrowse: child tabs will inherit these permissions. Child activity is recorded automatically.':'CoBrowse: child-tab inheritance disabled. Existing child grants remain independently shared.');
    showShared();
  }
  if(vscode.window.onDidOpenBrowserTab)context.subscriptions.push(vscode.window.onDidOpenBrowserTab(tab=>{void inheritance.opened(tab);}));
  showShared();
  if (vscode.window.onDidChangeActiveBrowserTab) {
    context.subscriptions.push(vscode.window.onDidChangeActiveBrowserTab(showShared));
  }
  if (vscode.window.onDidChangeActiveColorTheme) {
    context.subscriptions.push(vscode.window.onDidChangeActiveColorTheme(showShared));
  }

  context.subscriptions.push(vscode.window.onDidCloseBrowserTab(tab => {
    void stopTab(tab, 'tab_closed');
  }));
  context.subscriptions.push(vscode.window.onDidChangeBrowserTabState(tab => {
    inheritance.changed(tab);
    if (!grants.has(tab)) return;
    try {
      const url = new URL(tab.url);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      showShared();
    } catch (_) { /* Transitional URLs do not grant access or revoke the stored origin. */ }
  }));

  const api = {
    /** Notify the owner workspace only after inherited access has actually attached. */
    onDidInherit(listener) { inheritedListeners.add(listener); return {dispose:()=>inheritedListeners.delete(listener)}; },
    /** Route the existing permission status item through the session menu, without duplicating it. */
    useWorkspaceMenu(command) { workspaceMenu = command; showShared(); },
    /** Do not overwrite a manual choice, inherited grant or in-flight owner permission prompt. */
    hasAccessDecision(tab) { return grants.has(tab) || pending.has(tab) || ended.has(tab); },
    /** Owner-only sidebar consent for an explicitly bound tab; no agent protocol uses this. */
    async grantForOwner(tab, mode, origin, authorized) {
      if (!vscode.window.browserTabs.includes(tab) || !authorized()) throw new Error('approved_tab_unavailable');
      if (mode === 'none') { await stopTab(tab); return; }
      if (!modes[mode]) throw new Error('invalid_sharing_mode');
      return begin(tab, mode, origin, authorized);
    },
    /** Return in-memory diagnostics without changing focus, recording or access. */
    inspect(tab) {
      const entry = grants.get(tab);
      if (!entry) return undefined;
      return { mode: entry.grant.mode, recording: entry.following, inheritance: inheritance.enabled(tab), ...entry.grant.inspect?.() };
    },
    retainedCapture(tab, sequence) { return grants.get(tab)?.grant.retainedCapture?.(sequence); },
    async markFeedback() {
      const tab = vscode.window.activeBrowserTab;
      const current = grants.get(tab)?.grant;
      if (!current) {
        vscode.window.showInformationMessage('Share the active browser tab before adding feedback.'); return;
      }
      try {
        const saved = await current.markFeedback(selection => promptForFeedback(vscode, selection));
        if (saved && current === grants.get(tab)?.grant) vscode.window.showInformationMessage('CoBrowse feedback saved. The agent can read it now.');
      } catch (error) { vscode.window.showWarningMessage(error.message === 'feedback_page_changed'
        ? 'Page changed; feedback was not saved. Select the element again on the current page.'
        : 'Feedback was not saved. Return to the shared page and retry.'); }
    },
    clearFeedback() { grants.get(vscode.window.activeBrowserTab)?.grant.clearFeedback(); },
    share,
    stop,
    stopTab,
    follow,
    selectAccess,
    choosePermissions,
    toggleInheritance,
    captureInheritance:inheritance.capture,
    inheritChild:inheritance.inherit,
    endAccess,
    /** Subscribe to permission changes; never include credentials in events. */
    onDidChangeAccess(listener) { accessListeners.add(listener); return { dispose: () => accessListeners.delete(listener) }; },
    onWillEndAccess(listener) { endingListeners.add(listener); return { dispose: () => endingListeners.delete(listener) }; },
    /** Clear retained data only; preserve this tab's live grant and recording setting. */
    async clearHistory(tab) { await grants.get(tab)?.grant.clearHistory?.(); },
    /** Capture a live interactive grant identity without reading a loading document. */
    interactionGrant(tab) {
      const grant=grants.get(tab)?.grant;
      return ['interact','session_data'].includes(grant?.mode)?grant:undefined;
    },
    /** Protect pending and visible login progress without querying a stale DOM. */
    isVerificationActive(tab) { return (grants.get(tab)?.verifications||0)>0; },
    /** Capture the identity of the live session-data grant for revocation checks. */
    sessionGrant(tab) {
      const grant = grants.get(tab)?.grant;
      return grant?.mode === 'session_data' ? grant : undefined;
    },
    /** Grant generated fixture access for developer checks, never a real-account tab. */
    async shareSynthetic(tab, mode = 'read_only') {
      const hostname = new URL(tab.url).hostname;
      if (!['anvil-probe.localhost', '127.0.0.1'].includes(hostname)) throw new Error('synthetic_site_required');
      return begin(tab, mode);
    },
  };
  context.subscriptions.push({ dispose: () => { void stop('editor_closed'); } });
  return api;
}

module.exports = { chooseAccess, createSharingUI, promptForFeedback };
