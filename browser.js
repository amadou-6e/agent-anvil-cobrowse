/** Tab-bound browser access and visual sharing lifecycle over the public tab API. */
const crypto = require('node:crypto');
const { PNG } = require('pngjs');
const { protocol } = require('./cdp');
const { navigationError, safeError } = require('./errors');
const { controlAction, sharingFrame, pulseRecording, loginProgress, pageSnapshot, actionTarget, finishClick, toolbarDiagnostics } = require('./page');
const { ClickHistory, followClicks } = require('./follow');
const { modes } = require('./permissions');
const { capture } = require('./state');
const { FeedbackHistory, selectFeedback } = require('./feedback');

/** Keep one approved tab/target attached; enforce the grant before every operation. */
class SharedBrowser {
  /** Store the approved tab, mode and revocation callback without opening access. */
  constructor(tab, mode, onInvalidated, onStateChanged = () => {}) {
    this.tab = tab;
    this.origin = new URL(tab.url).origin;
    this.mode = mode;
    this.onInvalidated = onInvalidated;
    this.onStateChanged = onStateChanged;
    this.closed = false;
    this.feedback = new FeedbackHistory();
    this.navigation = 0;
    this.lastError = null;
    this.bindingEvents = 0;
    this.rejectedBindingEvents = 0;
    this.worldName = 'cobrowse-' + crypto.randomBytes(12).toString('hex');
    this.marks = new Set();
    this.captureUsers = 0;
    this.captureFrames = Promise.resolve();
    this.binding = '__cobrowse_click_' + crypto.randomBytes(12).toString('hex');
    this.history = new ClickHistory(async event => {
      try {
        return await this.captureViewport();
      } finally { event.navigatedBeforeCapture = event.navigation !== this.navigation; }
    }, {onChanged:()=>this.onStateChanged({evidenceChanged:true})});
  }

  /** Capture the granted page surface even when its editor is in the background.
   *
   * Both direct screenshots and recorded images use this path. View capture can
   * return workbench pixels for hidden tabs, so always request the page surface.
   * Recheck the grant and document before returning; never activate native UI.
   * Returns a PNG image record and never changes the owner's grant or tab focus.
   */
  async captureViewport() {
    this.assertGranted();
    await this.documentState();
    const frames = this.retainCaptureFrames();
    let image;
    try {
      await frames;
      this.assertGranted();
      image = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    } catch (error) {
      if (error.message === 'protocol_timeout') throw new Error('screenshot_timeout');
      throw error;
    } finally {
      await this.releaseCaptureFrames();
    }
    this.assertGranted();
    await this.documentState();
    if (!image.data || image.data.length > 12 * 1024 * 1024) throw new Error('screenshot_unavailable');
    return { mimeType: 'image/png', data: image.data };
  }

  /** Keep the hidden page producing frames without focusing or changing its layout. */
  retainCaptureFrames() {
    if (++this.captureUsers === 1) {
      this.captureFrames = this.captureFrames.catch(() => {}).then(() => {
        this.assertGranted();
        return this.send('Page.startScreencast', { format: 'png', maxWidth: 1, maxHeight: 1, everyNthFrame: 1 });
      });
    }
    return this.captureFrames;
  }

  /** Serialize frame-source teardown with a subsequent capture's startup. */
  releaseCaptureFrames() {
    if (--this.captureUsers === 0) {
      this.captureFrames = this.captureFrames.catch(() => {}).then(() => this.cleanupCommand('Page.stopScreencast', {}));
      return this.captureFrames;
    }
  }

  /** Capture only the selected visible area, without selection UI or the later note prompt. */
  async captureFeedbackArea(rect) {
    this.assertGranted();
    const navigation = this.navigation;
    await this.documentState();
    const viewport = await this.evaluate(function () { return {width:innerWidth,height:innerHeight,scrollX,scrollY}; }, []);
    const image = await this.captureViewport();
    const after = await this.evaluate(function () { return {width:innerWidth,height:innerHeight,scrollX,scrollY}; }, []);
    if (JSON.stringify(viewport) !== JSON.stringify(after) || rect.x + rect.width > viewport.width || rect.y + rect.height > viewport.height) throw new Error('feedback_capture_unavailable');
    // Crop a full surface locally: CDP clip capture can shift the integrated browser surface at non-unit scale.
    const source = PNG.sync.read(Buffer.from(image.data, 'base64'));
    const sx = source.width / viewport.width, sy = source.height / viewport.height;
    const left = Math.ceil(rect.x * sx), top = Math.ceil(rect.y * sy);
    const right = Math.min(source.width, Math.floor((rect.x + rect.width) * sx));
    const bottom = Math.min(source.height, Math.floor((rect.y + rect.height) * sy));
    if (right <= left || bottom <= top) throw new Error('feedback_capture_unavailable');
    const crop = new PNG({width:right-left,height:bottom-top});
    PNG.bitblt(source,crop,left,top,crop.width,crop.height,0,0);
    const data = PNG.sync.write(crop).toString('base64');
    this.assertGranted();
    await this.documentState();
    if (navigation !== this.navigation || data.length > 1024 * 1024) throw new Error('feedback_capture_unavailable');
    return { mimeType: 'image/png', data };
  }

  /** Attach only the selected page and install its marker before publishing a grant. */
  static async open(tab, mode, onInvalidated, onStateChanged) {
    const browser = new SharedBrowser(tab, mode, onInvalidated, onStateChanged);
    try {
      if (typeof tab.startCDPSession !== 'function') throw new Error('api_unavailable');
      browser.session = await tab.startCDPSession();
      browser.connection = protocol(browser.session);
      let pages = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        const { targetInfos } = await browser.connection.send('Target.getTargets');
        pages = targetInfos.filter(target => target.type === 'page' && target.url === tab.url);
        if (pages.length) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (pages.length !== 1) throw new Error('selected_page_ambiguous');
      const attached = await browser.connection.send('Target.attachToTarget', { targetId: pages[0].targetId, flatten: true });
      browser.sessionId = attached.sessionId;
      browser.rootFrame = (await browser.send('Page.getFrameTree')).frameTree.frame.id;
      browser.contexts = new Set();
      browser.events = browser.session.onDidReceiveMessage(raw => {
        const event = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (event.sessionId !== browser.sessionId || browser.closed) return;
        if (event.method === 'Page.screencastFrame') {
          if (Number.isInteger(event.params?.sessionId)) {
            void browser.connection.send('Page.screencastFrameAck', { sessionId: event.params.sessionId }, browser.sessionId).catch(() => {});
          }
          return;
        }
        if (event.method === 'Runtime.executionContextCreated') {
          const context = event.params.context;
          if (context.name === browser.worldName && context.auxData?.frameId === browser.rootFrame) browser.contexts.add(context.id);
        }
        if (event.method === 'Runtime.executionContextDestroyed') {
          browser.contexts.delete(event.params.executionContextId);
          if (browser.contextId === event.params.executionContextId) browser.contextId = undefined;
        }
        if (event.method === 'Runtime.executionContextsCleared') { browser.contexts.clear(); browser.contextId = undefined; }
        if (event.method === 'Runtime.bindingCalled' && event.params.name === browser.binding && !browser.contexts.has(event.params.executionContextId)) browser.rejectedBindingEvents++;
        if (event.method === 'Runtime.bindingCalled' && event.params.name === browser.binding && browser.contexts.has(event.params.executionContextId)) {
          browser.bindingEvents++;
          try {
            const data = JSON.parse(event.params.payload);
            if (data.kind === 'sidebar_requested') {
              if (Date.now() >= (browser.agentClickUntil || 0)) browser.onStateChanged({ sidebarRequested: true });
              return;
            }
            if (data.kind === 'feedback_requested') {
              if (Date.now() >= (browser.agentClickUntil || 0)) browser.onStateChanged({ feedbackRequested: true });
              return;
            }
            if (data.kind === 'feedback_selected' || data.kind === 'feedback_cancelled') {
              if (browser.feedbackSelection && Date.now() >= (browser.agentClickUntil || 0)) {
                browser.feedbackSelection(data.kind === 'feedback_selected' ? data.selection : undefined);
              }
              return;
            }
            if (data.kind === 'toolbar_state' && ['flow', 'hidden_layout_conflict'].includes(data.state)) {
              browser.toolbarState = data.state;
              browser.toolbarReason = data.state === 'hidden_layout_conflict' && ['layout_changed', 'toolbar_removed', 'root_layout', 'top_layer', 'complex_page', 'controls_do_not_fit', 'content_overlap', 'clipped_content'].includes(data.reason) ? data.reason : undefined;
              browser.onStateChanged({ toolbarState: data.state, toolbarReason: browser.toolbarReason });
              return;
            }
            if (data.kind === 'access_menu') {
              if (Date.now() >= (browser.agentClickUntil || 0)) browser.onStateChanged({ accessRequested: true });
              return;
            }
            if (data.origin === browser.origin && typeof data.tag === 'string') {
              browser.recordEvent({ origin: browser.origin, time: String(data.time).slice(0, 40),
                tag: data.tag.slice(0, 30), type: String(data.type).slice(0, 30),
                label: String(data.label).slice(0, 160), x: Number(data.x), y: Number(data.y), button: Number(data.button),
                devicePixelRatio: Number(data.devicePixelRatio), navigation: browser.navigation,
                attribution: Date.now() < (browser.agentClickUntil || 0) ? 'agent_suspected' : 'unattributed_trusted_click' });
            }
          } catch (_) { /* Untrusted page binding payloads never become executable instructions. */ }
        }
        if (event.method === 'Page.frameNavigated' && !event.params.frame.parentId) {
          browser.feedbackSelection?.();
          browser.rootFrame = event.params.frame.id;
          browser.toolbarState = undefined;
          browser.toolbarReason = undefined;
          browser.contextId = undefined;
          browser.snapshot = undefined;
          browser.navigation++;
          try {
            const url = new URL(event.params.frame.url);
            if (['http:', 'https:'].includes(url.protocol)) browser.origin = url.origin;
          } catch (_) { /* No operations succeed until the document origin can be checked. */ }
        }
        if (event.method === 'Page.navigatedWithinDocument' && event.params.frameId === browser.rootFrame) {
          browser.feedbackSelection?.();
          browser.navigation++;
          browser.snapshot = undefined;
          browser.recordNavigation();
        }
        if (event.method === 'Page.domContentEventFired') {
          void browser.restoreMarker();
          browser.recordNavigation();
        }
      });
      browser.closeListener = browser.session.onDidClose(() => browser.invalidate('browser_disconnected'));
      await browser.send('Page.enable');
      await browser.send('Runtime.enable');
      await browser.send('Runtime.addBinding', { name: browser.binding, executionContextName: browser.worldName });
      await browser.setFollowing(true);
      return browser;
    } catch (error) {
      await browser.dispose();
      if (error.protocolCode === -32601 || error.message === 'Method not found') throw new Error('method_not_found');
      throw error;
    }
  }

  /** Keep the selected tab's grant across HTTP(S) navigation; block load gaps. */
  assertGranted() {
    if (this.closed) throw new Error('sharing_stopped');
    let url;
    try { url = new URL(this.tab.url); } catch (_) { throw new Error('page_loading'); }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('page_loading');
    if (url.username || url.password) throw new Error('page_loading');
    // BrowserTab.url notifications may lag root-frame CDP events. Never roll
    // the current document origin back to the previous navigation here.
  }

  /** Record event metadata and acknowledge accepted records with a rate-limited UI pulse. */
  recordEvent(metadata) {
    const before = this.history.sequence;
    this.history.record(metadata);
    if (this.history.sequence > before && Date.now() >= (this.nextRecordingPulse || 0)) {
      this.nextRecordingPulse = Date.now() + 900;
      void this.evaluate(pulseRecording, [this.origin]).catch(() => {});
    }
  }

  /** Debounce redirect chains into a distinct post-navigation capture while recording. */
  recordNavigation() {
    clearTimeout(this.navigationCapture);
    if (!this.history.active || this.closed) return;
    const navigation = this.navigation;
    this.navigationCapture = setTimeout(() => {
      if (this.closed || !this.history.active || this.navigation !== navigation) return;
      this.recordEvent({kind:'navigation',origin:this.origin,time:new Date().toISOString(),
        label:'Page after navigation',navigation,attribution:'navigation_observed'});
    }, 750);
  }

  /** Report invalidation once; the owner of the grant immediately revokes its pipe. */
  invalidate(reason) {
    if (!this.closed) this.onInvalidated(reason);
  }

  /** Send one target-scoped command after checking the grant. */
  send(method, params = {}) {
    this.assertGranted();
    return this.connection.send(method, params, this.sessionId);
  }

  /** Check the actual document origin, even before the tab URL notification arrives. */
  async documentState() {
    const state = await this.send('Runtime.evaluate', {
      expression: '({origin:location.origin,ready:document.readyState,visibility:document.visibilityState,verificationInProgress:!!document.getElementById("__cobrowse_login_progress__")})', returnByValue: true,
    });
    if (state.result?.value?.origin !== this.origin) throw new Error('page_loading');
    return state.result.value;
  }

  /** Evaluate a fixed bundled page helper with serialized, validated arguments. */
  async evaluate(helper, args) {
    const executionContextId = this.contextId ?? (await this.send('Page.createIsolatedWorld', { frameId: this.rootFrame, worldName: this.worldName })).executionContextId;
    this.contextId = executionContextId;
    this.contexts.add(executionContextId);
    let result;
    try { result = await this.send('Runtime.evaluate', {
      expression: '(' + helper.toString() + ')(...' + JSON.stringify(args) + ')',
      returnByValue: true,
      contextId: executionContextId,
    }); } catch (error) {
      if (/Cannot find context|Execution context was destroyed/i.test(error.message)) {
        this.contexts.delete(executionContextId);
        this.contextId = undefined;
        throw new Error('page_loading');
      }
      throw error;
    }
    if (result.exceptionDetails) throw new Error('page_operation_refused');
    this.assertGranted();
    if (result.result.value?.error) throw new Error(result.result.value.error);
    return result.result.value;
  }

  /** Restore the violet marker after navigation within the granted tab. */
  mark() {
    if (this.closed) return Promise.reject(new Error('sharing_stopped'));
    const pending = this.renderMarker();
    this.marks.add(pending);
    pending.then(() => this.marks.delete(pending), () => this.marks.delete(pending));
    return pending;
  }

  /** Render one marker operation, tracked so Stop can remove it after outstanding work. */
  async renderMarker() {
    const label = modes[this.mode].label + (this.history.active ? ' | Recording clicks' : '');
    if (!await this.evaluate(sharingFrame, [this.origin, label, false, modes[this.mode], this.binding])) {
      throw new Error('marker_unavailable');
    }
    await this.evaluate(followClicks, [this.origin, this.binding, this.history.active]);
    this.lastError = null;
    this.onStateChanged({ markerAvailable: true, recording: this.history.active });
  }

  /** Show a disposable verification screen through this grant's existing isolated world. */
  async showLoginProgress() {
    this.assertGranted();
    if (this.mode !== 'session_data') throw new Error('capability_denied');
    const pending = this.evaluate(loginProgress, [false]);
    // Stop drains this write before removing the progress screen and marker.
    this.marks.add(pending);
    try {
      if (!await pending) throw new Error('login_progress_unavailable');
      return { dispose: async () => { try { await this.evaluate(loginProgress, [true]); } catch (_) { /* Navigation or Stop already removed this document's screen. */ } } };
    } finally { this.marks.delete(pending); }
  }

  /** Retry transient context changes without silently revoking the approved site. */
  async restoreMarker() {
    if (this.restoring) return this.restoring;
    this.restoring = (async () => {
      for (let attempt = 0; attempt < 3 && !this.closed; attempt++) {
        try {
          if (!this.history.active) await this.setFollowing(true);
          else await this.mark();
          return;
        } catch (_) { this.lastError = 'marker_unavailable'; }
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      if (!this.closed) {
        this.history.pause();
        this.onStateChanged({ recording: false, error: 'marker_unavailable' });
      }
    })().finally(() => { this.restoring = undefined; });
    return this.restoring;
  }

  /** Start or retry automatic shared-tab recording; ending access is the stop control. */
  async setFollowing(active, clear = false) {
    this.assertGranted();
    if (!active) throw new Error('recording_required');
    if (clear) this.history.clear();
    else this.history.pause();
    this.history.active = active;
    let updatingMarker = false;
    try {
      if (this.followScript) {
        await this.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.followScript });
        this.followScript = undefined;
      }
      if (active) {
        const script = await this.send('Page.addScriptToEvaluateOnNewDocument', {
          worldName: this.worldName,
          source: '(' + followClicks.toString() + ')(...' + JSON.stringify([this.origin, this.binding, true]) + ')',
        });
        this.followScript = script.identifier;
      }
      updatingMarker = true;
      await this.mark();
    } catch (error) {
      this.history.pause();
      this.lastError = updatingMarker ? 'marker_unavailable' : 'recording_unavailable';
      this.onStateChanged({ recording: false, error: this.lastError });
      throw error;
    }
  }

  /** Select an element or viewport area, then prompt outside the website. */
  async markFeedback(prompt) {
    this.assertGranted();
    if (this.feedbackSelection) return;
    const navigation = this.navigation;
    const generation = this.feedback.generation;
    let timer;
    let resolveSelection;
    const pending = new Promise(resolve => { resolveSelection = resolve; });
    this.feedbackSelection = resolveSelection;
    try {
      timer = setTimeout(() => resolveSelection(), 30000);
      await this.evaluate(selectFeedback, [this.binding]);
      const selection = await pending;
      if (!selection || this.closed || navigation !== this.navigation) return;
      if (selection.kind === 'area' && ['x', 'y', 'width', 'height'].some(key => !Number.isFinite(selection.rect?.[key]))) return;
      // Only explicit, bounded fields cross the page-to-owner boundary.
      const safe = { origin: this.origin, title: String(selection.title || '').slice(0, 160),
        kind: selection.kind === 'area' ? 'area' : 'element',
        element: { tag: String(selection.element?.tag || '').slice(0, 30), label: String(selection.element?.label || '').slice(0, 160) },
        rect: Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number.isFinite(selection.rect?.[key]) ? selection.rect[key] : 0])) };
      if (safe.kind === 'area') {
        delete safe.element;
        if (safe.rect.x < 0 || safe.rect.y < 0 || safe.rect.width < 4 || safe.rect.height < 4 ||
          Object.values(safe.rect).some(value => value > 100000)) return;
      }
      if (safe.kind === 'area') {
        await this.evaluate(selectFeedback, [null, true]);
        try { safe.image = await this.captureFeedbackArea(safe.rect); safe.imageStatus = 'captured'; }
        catch (_) { safe.imageStatus = 'unavailable'; }
        this.assertGranted();
        if (navigation !== this.navigation) throw new Error('feedback_page_changed');
        if (generation !== this.feedback.generation) return;
      }
      const context = this.history.list(0);
      const note = await prompt(safe);
      this.assertGranted();
      if (navigation !== this.navigation) throw new Error('feedback_page_changed');
      if (generation !== this.feedback.generation || !note?.trim()) return;
      this.feedback.add(safe, note, context);this.onStateChanged({evidenceChanged:true});
      return true;
    } finally {
      clearTimeout(timer);
      this.feedbackSelection = undefined;
      if (!this.closed) await this.evaluate(selectFeedback, [null, true]).catch(() => {});
    }
  }

  /** Perform only declared read/interaction operations; never evaluate supplied code. */
  async perform(operation, args = {}) {
    this.assertGranted();
    if (operation === 'feedback') return this.feedback.list(args.after ?? 0, this.history.list(0));
    if (operation === 'status') {
      const state = await this.documentState();
      return { available: true, visibility: state.visibility, screenshotAvailable: true,
        verificationInProgress: Boolean(state.verificationInProgress),
        recording: this.history.active, lastError: this.lastError, readyState: state.ready,
        toolbar: this.toolbarState || 'unavailable', toolbarReason: this.toolbarReason,
        toolbarLayout: await this.evaluate(toolbarDiagnostics, [this.origin]).catch(() => undefined),
        bindingEvents: this.bindingEvents, rejectedBindingEvents: this.rejectedBindingEvents,
        warnings: this.rejectedBindingEvents ? ['binding_context_rejected'] : [] };
    }
    if (operation === 'events') {
      if (!Number.isSafeInteger(args.after) || args.after < 0) throw new Error('invalid_event_reference');
      return this.history.list(args.after);
    }
    if (operation === 'event_screenshot') {
      const event = this.history.events.find(item => item.sequence === args.sequence);
      if (!event?.image) throw new Error('event_image_unavailable');
      return event.image;
    }
    if (operation === 'read_page') {
      this.snapshot = crypto.randomUUID();
      return this.evaluate(pageSnapshot, [this.origin, this.snapshot]);
    }
    if (operation === 'screenshot') {
      return this.captureViewport();
    }
    if (operation === 'session_data') {
      if (this.mode !== 'session_data') throw new Error('capability_denied');
      const result = await capture(this.tab, 'shared');
      this.assertGranted();
      return result;
    }
    if (!['click', 'type', 'press', 'select', 'navigate'].includes(operation)) throw new Error('operation_not_supported');
    if (!['interact', 'session_data'].includes(this.mode)) throw new Error('capability_denied');
    if (operation === 'navigate') {
      if ((await this.documentState()).verificationInProgress) throw new Error('page_loading');
      if (typeof args.url !== 'string' || args.url.length > 8192) throw new Error('invalid_url');
      const url = new URL(args.url, this.origin);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('invalid_url');
      this.snapshot = undefined;
      const navigation = await this.send('Page.navigate', { url: url.href });
      if (navigation.errorText) throw navigationError(navigation.errorText);
    } else {
      if (typeof args.ref !== 'string' || !/^[0-9a-f-]{36}:\d+$/.test(args.ref) || !args.ref.startsWith(this.snapshot + ':')) {
        throw new Error('fresh_page_reference_required');
      }
      if (operation === 'type' && (typeof args.text !== 'string' || args.text.length > 10000)) throw new Error('invalid_text');
      if (operation === 'press') return this.pressKey(args.ref, args.key);
      if (operation === 'select') {
        if (typeof args.value !== 'string' || args.value.length > 512) throw new Error('invalid_selection');
        const before = await this.evaluate(controlAction, [this.origin, args.ref, 'select', args.value]);
        // Let controlled components process the change; never retry a selection.
        await new Promise(resolve => setTimeout(resolve, 150));
        const after = await this.evaluate(controlAction, [this.origin, args.ref, 'selected', args.value])
          .catch(error => ({ retained: 'unknown', readback_error: safeError(error) }));
        return { status: 'action_dispatched', method: 'dom_value_events', trusted_input: false,
          ...before, ...after, observeResultBeforeContinuing: true };
      }
      const target = operation === 'click' ? await this.prepareClick(args.ref) : await this.evaluate(actionTarget, [this.origin, args.ref, operation]);
      if (operation === 'type') {
        if (!target.focused) throw new Error('text_field_unfocused');
        await this.send('Input.insertText', { text: args.text });
      } else {
        this.agentClickUntil = Date.now() + 1000;
        let verification;
        try {
        await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
        await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
        } finally {
          verification = await this.evaluate(finishClick, [this.origin, args.ref]).catch(() => ({ state: 'unavailable' }));
          this.agentClickUntil = Date.now() + 250;
        }
        if (verification.state === 'mismatch_blocked') throw new Error('click_target_mismatch');
        if (verification.state === 'not_observed') throw new Error('click_not_observed');
        return { status: 'action_dispatched', target_verification: verification.state, observeResultBeforeContinuing: true };
      }
    }
    return { status: 'action_dispatched', observeResultBeforeContinuing: true };
  }

  /** Send one supported key, verify focused delivery and always attempt release. */
  async pressKey(ref, key) {
    const keys = { ArrowUp: [38, 'ArrowUp'], ArrowDown: [40, 'ArrowDown'], ArrowLeft: [37, 'ArrowLeft'],
      ArrowRight: [39, 'ArrowRight'], Home: [36, 'Home'], End: [35, 'End'], Escape: [27, 'Escape'],
      Tab: [9, 'Tab'], Enter: [13, 'Enter', '\r'], Space: [32, 'Space', ' '] };
    if (!Object.hasOwn(keys, key)) throw new Error('invalid_key');
    const [windowsVirtualKeyCode, code, text] = keys[key];
    const eventKey = key === 'Space' ? ' ' : key;
    let verification;
    try {
      await this.evaluate(controlAction, [this.origin, ref, 'focus', eventKey]);
      await this.evaluate(controlAction, [this.origin, ref, 'keycheck', eventKey]);
      try {
        await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: eventKey, code, windowsVirtualKeyCode, ...(text ? { text } : {}) });
      } finally {
        await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: eventKey, code, windowsVirtualKeyCode });
      }
    } finally {
      verification = await this.evaluate(controlAction, [this.origin, ref, 'keyresult']).catch(() => ({ target_verification: 'unavailable' }));
    }
    if (verification.target_verification === 'mismatch_blocked') throw new Error('key_target_mismatch');
    if (verification.target_verification === 'not_observed') throw new Error('key_not_observed');
    return { status: 'action_dispatched', trusted_input: true, ...verification,
      side_effect_possible: ['Enter', 'Space', 'Tab'].includes(key), observeResultBeforeContinuing: true };
  }

  /** Move the pointer and remeasure after hover/scroll layout, before pressing.
   * No press is retried: settling only moves the pointer and reads the same ref.
   * Bounds preparation to ten samples; a continuously moving target is explicit.
   */
  async prepareClick(ref) {
    let ready = false;
    try {
      let target = await this.evaluate(actionTarget, [this.origin, ref, 'click', false]);
      let stable = 0;
      for (let attempt = 0; attempt < 10; attempt++) {
        await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y, button: 'none' });
        await new Promise(resolve => setTimeout(resolve, 50));
        const next = await this.evaluate(actionTarget, [this.origin, ref, 'click', false]);
        stable = Math.abs(next.x - target.x) < 0.5 && Math.abs(next.y - target.y) < 0.5 ? stable + 1 : 0;
        target = next;
        if (stable >= 2) {
          const armed = await this.evaluate(actionTarget, [this.origin, ref, 'click', true]);
          if (Math.abs(armed.x - target.x) < 0.5 && Math.abs(armed.y - target.y) < 0.5) {
            ready = true;
            return armed;
          }
          await this.evaluate(finishClick, [this.origin, ref]);
          target = armed;
          stable = 0;
        }
      }
      throw new Error('element_unstable');
    } finally {
      if (!ready) await this.evaluate(finishClick, [this.origin, ref]).catch(() => {});
    }
  }

  /** Remove only this tab's marker and detach without closing or logging out the tab. */
  async dispose() {
    clearTimeout(this.navigationCapture);
    if (this.disposing) return this.disposing;
    if (this.closed) return;
    this.history.clear();
    this.feedback.clear();
    this.feedbackSelection?.();
    this.closed = true;
    this.events?.dispose();
    this.closeListener?.dispose();
    this.disposing = this.finishDisposal();
    return this.disposing;
  }

  /** Drain marker writes before final cleanup using the existing scoped connection. */
  async finishDisposal() {
    if (this.captureUsers) await this.cleanupCommand('Page.stopScreencast', {});
    if (this.contextId !== undefined) await this.cleanupCommand('Runtime.evaluate', {
      expression: 'globalThis.__cobrowse_click_guard__?.cleanup();globalThis.__cobrowse_key_guard__?.cleanup()', contextId: this.contextId, returnByValue: true,
    });
    await Promise.allSettled([...this.marks, this.restoring].filter(Boolean));
    if (this.contextId !== undefined) await this.cleanupCommand('Runtime.evaluate', {
      expression: '(' + selectFeedback.toString() + ')(null,true)', contextId: this.contextId, returnByValue: true,
    });
    if (this.followScript) await this.cleanupCommand('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.followScript });
    if (this.contextId !== undefined) await this.cleanupCommand('Runtime.evaluate', {
        expression: '(' + followClicks.toString() + ')(...' + JSON.stringify([this.origin, this.binding, false]) + ')',
        contextId: this.contextId, returnByValue: true,
      });
    if (this.connection && this.sessionId) {
      if (this.contextId !== undefined) await this.cleanupCommand('Runtime.evaluate', {
        expression: '(' + sharingFrame.toString() + ')(...' + JSON.stringify([this.origin, '', true]) + ')',
        contextId: this.contextId, returnByValue: true,
      });
      await this.cleanupCommand('Runtime.evaluate', {
        expression: '(' + loginProgress.toString() + ')(true)', returnByValue: true,
      });
      await this.cleanupCommand('Runtime.evaluate', {
          expression: '(' + sharingFrame.toString() + ')(...' + JSON.stringify([this.origin, '', true]) + ')', returnByValue: true,
      });
      await this.cleanupCommand('Runtime.removeBinding', { name: this.binding });
    }
    this.connection?.dispose();
    await this.session?.close().catch(() => {});
  }

  /** Attempt each cleanup independently so stale scripts cannot prevent marker removal. */
  async cleanupCommand(method, params) {
    try { await this.connection?.send(method, params, this.sessionId); }
    catch (_) { /* A replaced document/session may already have removed this resource. */ }
  }
}

module.exports = { SharedBrowser };
