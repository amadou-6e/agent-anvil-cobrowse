/** Fixed page functions used by CoBrowse; no agent-supplied code is evaluated. */

/** Keep a permission frame and viewport-pinned controls with a flow spacer; yield to incompatible page layouts. */
function sharingFrame(origin, label, remove = false, appearance = { color: '#8b5cf6', background: '#5b21b6' }, accessBinding) {
  if (!remove && location.origin !== origin) return false;
  const id = '__cobrowse_sharing_frame__';
  const cleanupKey = '__cobrowse_toolbar_cleanup__';
  const previousConflict = globalThis[cleanupKey]?.conflict;
  const previousRetryAttempt = globalThis[cleanupKey]?.retryAttempt || 0;
  const previousLayoutFailures = globalThis[cleanupKey]?.layoutFailures || [];
  globalThis[cleanupKey]?.();
  document.getElementById(id)?.remove();
  document.getElementById('__cobrowse_toolbar__')?.remove();
  document.getElementById('__cobrowse_toolbar_layout__')?.remove();
  document.getElementById('__cobrowse_toolbar_space__')?.remove();
  if (remove) return true;
  const initialBodyStyle = document.body && getComputedStyle(document.body);
  const reserveBody = initialBodyStyle && ['hidden', 'clip'].includes(initialBodyStyle.overflowY) &&
    Math.abs(document.body.getBoundingClientRect().height - innerHeight) < 2;
  const initialBodyOverflow = document.body ? Math.max(0, document.body.scrollHeight - document.body.clientHeight) : 0;
  const host = document.createElement('div');
  host.id = id;
  for (const [name, value] of Object.entries({
    position: 'fixed', inset: '0', 'z-index': '2147483647',
    'pointer-events': 'none', display: 'block', visibility: 'visible',
  })) host.style.setProperty(name, value, 'important');
  const shadow = host.attachShadow({ mode: 'closed' });
  const frame = document.createElement('div');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:absolute;inset:0;box-shadow:inset 0 0 0 4px ' + appearance.color + ';pointer-events:none';
  const caption = document.createElement('button');
  caption.type = 'button';
  caption.style.cssText = 'all:initial;display:flex;align-items:center;gap:6px;flex:none;padding:4px 8px;background:color-mix(in srgb,' + appearance.color + ' 15%,#202329);color:' + appearance.color + ';border:0;border-radius:4px;font:12px system-ui;cursor:pointer';
  caption.title = 'CoBrowse: ' + label + (appearance.description ? '\n' + appearance.description : '');
  caption.setAttribute('aria-label', 'CoBrowse permissions: ' + label);
  caption.onclick = event => {
    if (!event.isTrusted || typeof globalThis[accessBinding] !== 'function') return;
    event.stopPropagation();
    globalThis[accessBinding](JSON.stringify({ kind: 'access_menu' }));
  };
  // Inline vector shapes avoid platform-dependent emoji and missing font glyphs.
  const icon = paths => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [name, value] of Object.entries({ width: '18', height: '18', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(name, value);
    for (const d of paths) {
      const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      shape.setAttribute('d', d);
      svg.append(shape);
    }
    return svg;
  };
  caption.append(icon(['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z', 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z']));
  if (label.includes('Interact')) {
    caption.append(icon(['M9 12V4a2 2 0 0 1 4 0v6', 'M13 10V8a2 2 0 0 1 4 0v3', 'M17 11V10a2 2 0 0 1 4 0v5c0 4-3 7-7 7h-1c-2 0-3-1-4-3l-4-6a2 2 0 0 1 3-2l1 1']));
  }
  if (label.includes('Session Data')) {
    const separator = document.createElement('span'); separator.textContent = '&';
    caption.append(separator, icon(['M4 6c0-4 16-4 16 0s-16 4-16 0Z', 'M4 6v6c0 4 16 4 16 0V6', 'M4 12v6c0 4 16 4 16 0v-6']));
  }
  caption.append(icon(['M7 10l5 5 5-5']));
  const sidebar = document.createElement('button');
  sidebar.type = 'button';
  sidebar.title = 'Open CoBrowse sidebar';
  sidebar.setAttribute('aria-label', sidebar.title);
  sidebar.style.cssText = 'all:initial;display:flex;align-items:center;padding:4px 10px;color:#e4e8ed;border:0;border-right:1px solid #3a3f46;margin-right:6px;cursor:pointer';
  sidebar.append(icon(['M3 4h18v16H3Z', 'M9 4v16']));
  sidebar.onclick = event => {
    if (!event.isTrusted || typeof globalThis[accessBinding] !== 'function') return;
    event.stopPropagation();
    globalThis[accessBinding](JSON.stringify({ kind: 'sidebar_requested' }));
  };
  const recording = document.createElement('span');
  const recordingDot = document.createElement('span');
  recordingDot.textContent = '●';
  recordingDot.style.cssText = 'display:inline-block;margin-right:5px;transform-origin:center';
  if (label.includes('Recording')) recording.append(recordingDot, document.createTextNode('Recording'));
  else recording.textContent = 'Recording unavailable';
  recording.style.cssText = 'color:#bac2ce;margin-left:4px;font:12px system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0';
  recording.title = appearance.description || label;
  const feedback = document.createElement('button');
  feedback.type = 'button';
  feedback.append(icon(['M5 21V3', 'M5 4h13l-2 4 2 4H5']));
  feedback.append(document.createTextNode('Feedback'));
  feedback.title = 'Leave feedback for the agent: click an element, or right-drag to select an area. Esc cancels selection. (Alt+Shift+M)';
  feedback.style.cssText = 'all:initial;display:flex;align-items:center;gap:4px;flex:none;margin-left:auto;padding:4px 8px;color:#e0e5eb;border:0;border-radius:4px;font:12px system-ui;cursor:pointer';
  feedback.onclick = event => {
    if (!event.isTrusted || typeof globalThis[accessBinding] !== 'function') return;
    event.stopPropagation();
    globalThis[accessBinding](JSON.stringify({ kind: 'feedback_requested' }));
  };
  shadow.append(frame);
  document.documentElement.append(host);
  // Keep native document scrolling. The spacer reserves initial flow space;
  // the opaque pinned row defines the top of the website viewport while scrolling.
  const toolbar = document.createElement('div');
  toolbar.id = '__cobrowse_toolbar__';
  toolbar.style.cssText = 'all:initial!important;display:block!important;position:fixed!important;top:0!important;left:0!important;z-index:2147483647!important;box-sizing:border-box!important;height:36px!important;width:100%!important;flex:none!important;visibility:hidden!important';
  const toolbarRoot = toolbar.attachShadow({ mode: 'closed' });
  const focusStyle = document.createElement('style');
  focusStyle.textContent = 'button:focus{outline:2px solid white!important;outline-offset:1px!important}';
  toolbarRoot.append(focusStyle);
  const row = document.createElement('div');
  row.setAttribute('role', 'toolbar');
  row.setAttribute('aria-label', 'CoBrowse sharing controls');
  row.style.cssText = 'box-sizing:border-box;display:flex;align-items:center;gap:8px;height:36px;padding:4px 8px;background:#202329;color:#d7dce2;font:12px system-ui';
  row.append(sidebar, caption, recording, feedback);
  toolbarRoot.append(row);
  const spacer = document.createElement('div');
  spacer.id = '__cobrowse_toolbar_space__';
  spacer.style.cssText = 'all:initial!important;display:block!important;box-sizing:border-box!important;height:36px!important;width:100%!important;flex:none!important;pointer-events:none!important';
  if (document.body) { document.documentElement.insertBefore(spacer, document.body); document.documentElement.append(toolbar); }
  const layoutStyle = document.createElement('style');
  layoutStyle.id = '__cobrowse_toolbar_layout__';
  document.documentElement.append(layoutStyle);
  const fixedRules = new Map();
  const viewportRoots = new Map();
  let lastRules = '';
  const scrollPadding = Math.max(36, parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
  const selectorFor = element => {
    const parts = [];
    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
      const peers = [...node.parentElement.children].filter(peer => peer.localName === node.localName);
      parts.unshift(CSS.escape(node.localName) + ':nth-of-type(' + (peers.indexOf(node) + 1) + ')');
    }
    return 'html > ' + parts.join(' > ');
  };
  const updateRules = space => {
    let rules = 'html{scroll-padding-top:' + scrollPadding + 'px!important}';
    rules += reserveBody ? 'html > body{height:calc(100dvh - 36px)!important;max-height:calc(100dvh - 36px)!important;min-height:0!important}' : '';
    for (const { selector, extra } of viewportRoots.values()) {
      rules += selector + '{height:calc(100dvh - 36px - ' + extra + 'px)!important;max-height:calc(100dvh - 36px - ' + extra + 'px)!important;min-height:0!important}';
    }
    for (const { selector, maxHeight } of fixedRules.values()) {
      rules += selector + '{top:' + space + 'px!important;min-height:0!important;max-height:' +
        (maxHeight === 'none' ? 'calc(100dvh - ' + space + 'px)' : 'min(' + maxHeight + ',calc(100dvh - ' + space + 'px))') + '!important}';
    }
    if (lastRules !== rules) { layoutStyle.textContent = rules; lastRules = rules; }
  };
  if (reserveBody) for (const element of document.body.children) {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    if (element instanceof HTMLElement && !['fixed', 'absolute'].includes(style.position) && Math.abs(rect.height - innerHeight) < 2) {
      viewportRoots.set(element, { selector: selectorFor(element), extra: Math.max(0, rect.height - parseFloat(style.height)) });
    }
  }
  updateRules(36);
  let stopped = false;
  let observer;
  let frameRequest;
  let retryRequest;
  let conflict = previousConflict;
  let reported;
  let obstacle;
  // State is advisory; the native status/menu remains authoritative on every site.
  const report = state => {
    if (reported === state) return;
    reported = state;
    if (typeof globalThis[accessBinding] === 'function') globalThis[accessBinding](JSON.stringify({ kind: 'toolbar_state', state, reason: state === 'hidden_layout_conflict' ? conflict : undefined }));
  };
  const cleanup = () => {
    stopped = true;
    recordingDot.getAnimations().forEach(animation => animation.cancel());
    cancelAnimationFrame(frameRequest);
    clearTimeout(retryRequest);
    clearInterval(layoutTimer);
    observer?.disconnect();
    window.removeEventListener('resize', runCheck);
    document.removeEventListener('scroll', runCheck, true);
    document.removeEventListener('toggle', runCheck, true);
    document.removeEventListener('fullscreenchange', runCheck);
    toolbar.remove();
    spacer.remove();
    layoutStyle.remove();
    host.remove();
    delete globalThis[cleanupKey];
  };
  globalThis[cleanupKey] = cleanup;
  cleanup.retryAttempt = previousRetryAttempt;
  cleanup.layoutFailures = previousLayoutFailures;
  const startedAt = performance.now();
  let lastPulse = -Infinity;
  cleanup.pulse = () => {
    if (stopped || conflict || !label.includes('Recording') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const now = performance.now();
    if (now - lastPulse < 900) return;
    lastPulse = now;
    recordingDot.animate([
      { transform: 'scale(1)', opacity: 0.7 },
      { transform: 'scale(1.8)', opacity: 1, offset: 0.4 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 450, easing: 'ease-out' });
  };
  const check = () => {
    if (stopped) return;
    if (conflict) {
      cleanup.layoutFailures.push({ reason: conflict, time: Date.now(), scrollY,
        bar: toolbar.getBoundingClientRect().toJSON(), obstacle });
      if (cleanup.layoutFailures.length > 10) cleanup.layoutFailures.shift();
      clearInterval(layoutTimer);
      cleanup.conflict = conflict;
      observer?.disconnect();
      window.removeEventListener('resize', runCheck);
      document.removeEventListener('scroll', runCheck, true);
      document.removeEventListener('toggle', runCheck, true);
      document.removeEventListener('fullscreenchange', runCheck);
      toolbar.remove();
      spacer.remove();
      layoutStyle.remove();
      frame.style.top = '0';
      report('hidden_layout_conflict');
      // Popovers, responsive controls and transient overlays can clear in this document.
      // Rebuild with bounded backoff, checking before paint; never keep controls over content.
      if (['content_overlap', 'top_layer', 'controls_do_not_fit'].includes(conflict)) {
        const delay = Math.min(2000 * 2 ** cleanup.retryAttempt, 30000);
        cleanup.retryAttempt = Math.min(cleanup.retryAttempt + 1, 4);
        retryRequest = setTimeout(() => {
          if (stopped || globalThis[cleanupKey] !== cleanup) return;
          cleanup.conflict = undefined;
          sharingFrame(origin, label, false, appearance, accessBinding);
        }, delay);
      }
      return;
    }
    let rect = toolbar.getBoundingClientRect();
    const space = Math.max(0, Math.min(36, rect.bottom));
    // SPA routes and portals replace nodes or change their sibling indices.
    // Drop obsolete rules before they can affect a different element, then bind
    // surviving rules to their current positions. No page attributes are added.
    for (const rules of [fixedRules, viewportRoots]) {
      for (const [element, rule] of rules) {
        if (!document.body?.contains(element)) rules.delete(element);
        else rule.selector = selectorFor(element);
      }
    }
    updateRules(space);
    if (reserveBody && document.body) for (const element of document.body.children) {
      if (viewportRoots.has(element)) continue;
      const style = getComputedStyle(element);
      const r = element.getBoundingClientRect();
      if (element instanceof HTMLElement && !['fixed', 'absolute'].includes(style.position) && Math.abs(r.height - innerHeight) < 2) {
        viewportRoots.set(element, { selector: selectorFor(element), extra: Math.max(0, r.height - parseFloat(style.height)) });
      }
    }
    updateRules(space);
    const rootStyle = getComputedStyle(document.documentElement);
    const elements = document.body?.querySelectorAll('*');
    conflict ||= !toolbar.isConnected || !spacer.isConnected || !layoutStyle.isConnected || !document.body ? 'toolbar_removed' :
      !['block', 'flow-root'].includes(rootStyle.display) || rootStyle.transform !== 'none' || rootStyle.writingMode !== 'horizontal-tb' ? 'root_layout' :
      document.fullscreenElement || document.querySelector(':modal, :popover-open') ? 'top_layer' :
      !elements || elements.length > 2000 ? 'complex_page' :
      // Zoom can produce fractional rectangles while scrollWidth rounds to integers.
      Math.abs(rect.height - 36) > 0.5 || rect.width + 0.5 < row.scrollWidth ? 'controls_do_not_fit' : undefined;
    if (!conflict && rect.bottom > 0 && rect.top < innerHeight) {
      // A viewport-fixed header/root can share the reserved content region. Only
      // zero-top, untransformed HTML elements are adjusted; other overlaps yield.
      let added = false;
      for (const element of elements) {
        const style = getComputedStyle(element);
        const r = element.getBoundingClientRect();
        if (element instanceof HTMLElement && ['fixed','sticky'].includes(style.position) && style.transform === 'none' &&
          Math.abs(parseFloat(style.top)) < 0.5 && r.width > 0 && r.height > 0 && r.top < rect.bottom && r.bottom > Math.max(0, rect.top) && !fixedRules.has(element)) {
          fixedRules.set(element, { selector: selectorFor(element), maxHeight: style.maxHeight });
          added = true;
        }
      }
      if (added) updateRules(space);
      rect = toolbar.getBoundingClientRect();
      const clips = new Map();
      // A scrolled descendant's raw box can cross the bar while its painted
      // portion stays inside the scrollport. Absolute/fixed descendants escape
      // overflow ancestors until their containing block, so do not clip those
      // against intervening containers.
      const visibleOverlap = (element, style, box) => {
        let left = box.left, right = box.right, top = box.top, bottom = box.bottom;
        const positioned = ['absolute', 'fixed'].includes(style.position);
        let containingBlock = positioned ? element.offsetParent : undefined;
        if (containingBlock) {
          const bodyStyle = getComputedStyle(containingBlock);
          // offsetParent reports a static body for the initial containing block.
          if (bodyStyle.position === 'static' && bodyStyle.transform === 'none' &&
            bodyStyle.filter === 'none' && bodyStyle.perspective === 'none' &&
            !/\b(layout|paint|strict|content)\b/.test(bodyStyle.contain)) containingBlock = null;
        }
        let clipsApply = !positioned;
        for (let parent = element.parentElement; parent; parent = parent.parentElement) {
          // Root overflow clips at the viewport, not at the root element's box.
          if (parent === document.documentElement) continue;
          if (parent === containingBlock) clipsApply = true;
          if (!clipsApply) continue;
          let clip = clips.get(parent);
          if (!clip) {
            const parentStyle = getComputedStyle(parent);
            const bounds = parent.getBoundingClientRect();
            const paint = /\b(paint|strict|content)\b/.test(parentStyle.contain);
            const viewportOverflow = parent === document.body && rootStyle.overflowX === 'visible' && rootStyle.overflowY === 'visible';
            clip = { bounds, x: paint || !viewportOverflow && ['auto', 'scroll', 'hidden', 'clip'].includes(parentStyle.overflowX),
              y: paint || !viewportOverflow && ['auto', 'scroll', 'hidden', 'clip'].includes(parentStyle.overflowY) };
            clips.set(parent, clip);
          }
          if (clip.x) { left = Math.max(left, clip.bounds.left); right = Math.min(right, clip.bounds.right); }
          if (clip.y) { top = Math.max(top, clip.bounds.top); bottom = Math.min(bottom, clip.bounds.bottom); }
        }
        // Normal document content leaves the website viewport under the pinned row.
        // Fixed/sticky overlays still require adjustment or a genuine conflict.
        if (scrollY > 0 && !['fixed','sticky'].includes(style.position)) top = Math.max(top, rect.bottom);
        return right > left && bottom > top && top < rect.bottom - 0.5 &&
          bottom > Math.max(0, rect.top) + 0.5 && left < rect.right && right > rect.left;
      };
      for (const element of [document.body, ...elements]) {
        const style = getComputedStyle(element);
        if (style.visibility !== 'visible' || style.display === 'none') continue;
        if ([...element.getClientRects()].some(r => r.width > 0 && r.height > 0 &&
          r.top < rect.bottom - 0.5 && r.bottom > Math.max(0, rect.top) + 0.5 &&
          r.left < rect.right && r.right > rect.left && visibleOverlap(element, style, r))) {
          obstacle = { tag: element.localName.includes('-') ? 'custom-element' : element.localName, position: style.position,
            rect: element.getBoundingClientRect().toJSON() };
          conflict = 'content_overlap';
          break;
        }
      }
    }
    if (!conflict && reserveBody && document.body.scrollHeight - document.body.clientHeight > initialBodyOverflow + 1) conflict = 'clipped_content';
    if (!conflict && ['hidden', 'clip'].includes(rootStyle.overflowY) && document.body.getBoundingClientRect().bottom > innerHeight + 0.5) conflict = 'clipped_content';
    if (conflict) { check(); return; }
    toolbar.style.setProperty('visibility', 'visible', 'important');
    if (performance.now() - startedAt > 30000) cleanup.retryAttempt = 0;
    // Frame only the site, leaving the sharing controls outside the permission border.
    frame.style.top = Math.max(0, Math.min(36, rect.bottom)) + 'px';
    report('flow');
  };
  const runCheck = () => {
    if (stopped || conflict || frameRequest) return;
    frameRequest = requestAnimationFrame(() => { frameRequest = undefined; check(); });
  };
  // CSS-only changes may emit no DOM event. Avoid scanning stable pages every frame.
  const layoutTimer = setInterval(() => { if (!stopped && !conflict) check(); }, 1000);
  const owned = node => node instanceof Element && ['__cobrowse_toolbar__', '__cobrowse_toolbar_layout__', '__cobrowse_toolbar_space__', '__cobrowse_sharing_frame__'].includes(node.id);
  observer = new MutationObserver(records => {
    if (records.some(record => !owned(record.target) && (record.type !== 'childList' ||
      [...record.addedNodes, ...record.removedNodes].some(node => !owned(node))))) runCheck();
  });
  observer.observe(document.documentElement, { attributes: true, childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', runCheck);
  document.addEventListener('scroll', runCheck, true);
  document.addEventListener('toggle', runCheck, true);
  document.addEventListener('fullscreenchange', runCheck);
  check();
  return true;
}

/** Cover the signed-in page during verification without navigating away from its session. */
function loginProgress(remove = false) {
  const id = '__cobrowse_login_progress__';
  const current = document.getElementById(id);
  if (remove) {
    if (current) {
      if (document.title === 'Finishing sign-in | Agent Anvil') document.title = current.getAttribute('data-original-title');
      document.body.inert = current.getAttribute('data-original-inert') === 'true';
      const originalAria = current.getAttribute('data-original-aria');
      if (originalAria === null) document.body.removeAttribute('aria-hidden');
      else document.body.setAttribute('aria-hidden', originalAria);
      current.remove();
    }
    return true;
  }
  if (current) return true;
  if (!document.body) return false;
  const host = document.createElement('div');
  host.id = id;
  host.setAttribute('role', 'status');
  host.setAttribute('aria-live', 'polite');
  host.setAttribute('aria-busy', 'true');
  host.setAttribute('aria-label', 'Finishing sign-in. Checking your connection.');
  host.setAttribute('data-original-title', document.title);
  host.setAttribute('data-original-inert', String(document.body.inert));
  const previousAria = document.body.getAttribute('aria-hidden');
  if (previousAria !== null) host.setAttribute('data-original-aria', previousAria);
  host.style.cssText = 'position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;visibility:visible!important;pointer-events:auto!important';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = ':host{color-scheme:light dark}main{position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:32px;background:#f8fafc;color:#0f172a;font:16px/1.6 system-ui}h1{font-size:28px;line-height:1.3;font-weight:600;margin:24px 0 8px}p{margin:0;color:#475569}.throbber{box-sizing:border-box;width:48px;height:48px;margin:0 auto;border:3px solid #cbd5e1;border-top-color:#8b5cf6;border-radius:50%;animation:cobrowse-spin .85s linear infinite}@keyframes cobrowse-spin{to{transform:rotate(360deg)}}@media(prefers-color-scheme:dark){main{background:#101217;color:#f8fafc}p{color:#cbd5e1}.throbber{border-color:#334155;border-top-color:#a78bfa}}@media(prefers-reduced-motion:reduce){.throbber{animation:none}}';
  const main = document.createElement('main');
  const spinner = document.createElement('div');
  spinner.className = 'throbber'; spinner.setAttribute('aria-hidden', 'true');
  const heading = document.createElement('h1'); heading.textContent = 'Finishing sign-in…';
  const description = document.createElement('p'); description.textContent = 'Checking your connection. Please keep this tab open.';
  main.append(spinner, heading, description);
  shadow.append(style, main);
  document.documentElement.append(host);
  document.body.inert = true;
  document.body.setAttribute('aria-hidden', 'true');
  document.title = 'Finishing sign-in | Agent Anvil';
  return true;
}

/** Return visible text and fresh opaque element references without input values. */
function pageSnapshot(origin, snapshot) {
  if (location.origin !== origin) return { error: 'page_loading' };
  const elements = [];
  const references = new Map();
  globalThis.__cobrowse_references__ = references;
  const progress = document.getElementById('__cobrowse_login_progress__');
  if (progress) return { origin: location.origin, title: document.title, visibility: document.visibilityState, text: progress.getAttribute('aria-label'), elements };
  const visible = node => !node.closest('[aria-hidden="true"],[inert]') && node.getClientRects().length &&
    node.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true });
  const disabled = node => node.matches(':disabled') || node.getAttribute('aria-disabled') === 'true' ||
    Boolean(node.closest('[role="listbox"][aria-disabled="true"],[role="menu"][aria-disabled="true"],[role="combobox"][aria-disabled="true"]'));
  const candidates = [...document.querySelectorAll('button,a[href],input,textarea,select,[role="button"],[role="combobox"],[role="listbox"],[role="menu"],[role="option"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')]
    .filter(node => visible(node) && !node.closest('[id^="__cobrowse_"]') &&
      !(node.tagName === 'INPUT' && ['hidden', 'password', 'file'].includes(node.type)));
  // Portalled open popup items must not disappear behind a canvas's many controls.
  const popup = candidates.filter(node => ['option', 'menuitem', 'menuitemradio', 'menuitemcheckbox'].includes(node.getAttribute('role'))).slice(0, 60);
  const ordered = [...popup, ...candidates.filter(node => !popup.includes(node))];
  let optionBudget = 200;
  for (const node of ordered.slice(0, 100)) {
    const ref = snapshot + ':' + elements.length;
    references.set(ref, node);
    const item = {
      ref, tag: node.tagName.toLowerCase(), type: node.type || undefined,
      role: node.getAttribute('role') || undefined,
      label: (node.getAttribute('aria-label') || node.labels?.[0]?.innerText || node.innerText || node.getAttribute('placeholder') || '').trim().slice(0, 200),
      disabled: disabled(node),
    };
    for (const name of ['selected', 'expanded', 'checked']) {
      const value = node.getAttribute('aria-' + name);
      if (value !== null) item[name] = value;
    }
    if (node.tagName === 'SELECT') {
      item.multiple = node.multiple;
      item.options = [...node.options].slice(0, Math.min(50, optionBudget)).map((option, index) => ({
        index, label: option.label.slice(0, 80), value: option.value.length <= 512 ? option.value : undefined,
        value_truncated: option.value.length > 512, selected: option.selected,
        disabled: disabled(node) || disabled(option) || Boolean(option.closest('optgroup[disabled]')),
      }));
      optionBudget -= item.options.length;
      item.options_truncated = item.options.length < node.options.length;
    }
    elements.push(item);
  }
  return { origin: location.origin, title: document.title, visibility: document.visibilityState,
    text: (document.body?.innerText || '').slice(0, 20000), elements,
    truncated: { returned: elements.length, total_candidates: candidates.length } };
}

/** Locate one fresh visible control and prepare a click or text insertion. */
function actionTarget(origin, ref, operation, guardInput = true) {
  if (location.origin !== origin) return { error: 'page_loading' };
  if (document.getElementById('__cobrowse_login_progress__')) return { error: 'page_loading' };
  const element = globalThis.__cobrowse_references__?.get(ref);
  if (!element?.isConnected) return { error: 'element_unavailable' };
  if (element.disabled || element.readOnly || element.matches?.(':disabled') || element.getAttribute?.('aria-disabled') === 'true' ||
    element.closest('[aria-hidden="true"],[inert],[role="listbox"][aria-disabled="true"],[role="menu"][aria-disabled="true"],[role="combobox"][aria-disabled="true"]') ||
    (element.checkVisibility && !element.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) || !element.getClientRects().length) return { error: 'element_unavailable' };
  if (operation === 'type') {
    if (element.tagName !== 'TEXTAREA' && !(element.tagName === 'INPUT' && ['text', 'search', 'email', 'url', 'tel', 'number'].includes(element.type))) {
      return { error: 'text_field_required' };
    }
    element.scrollIntoView({ block: 'center' });
    element.focus();
    if (typeof element.select === 'function') element.select();
    return { focused: document.activeElement === element };
  }
  const link = element.closest('a[href]');
  if (link && !['http:', 'https:'].includes(new URL(link.href, location.href).protocol)) return { error: 'invalid_url' };
  if (link && link.target && link.target !== '_self') return { error: 'new_tab_not_shared' };
  element.scrollIntoView({ block: 'center' });
  const rect = element.getBoundingClientRect();
  const x = Math.max(0, Math.min(innerWidth - 1, rect.x + rect.width / 2));
  const y = Math.max(0, Math.min(innerHeight - 1, rect.y + rect.height / 2));
  const top = document.elementFromPoint(x, y);
  if (top !== element && !element.contains(top)) return { error: 'element_obscured' };
  globalThis.__cobrowse_click_guard__?.cleanup();
  if (!guardInput) return { x, y };
  const guard = { ref, observed: false, mismatch: false };
  const listener = event => {
    if (!event.isTrusted || event.button !== 0 || Math.abs(event.clientX - x) > 1 || Math.abs(event.clientY - y) > 1) return;
    if (!guard.observed && ['pointerdown', 'mousedown'].includes(event.type)) {
      if (event.target !== element && !element.contains(event.target)) guard.mismatch = true;
      else if (!guard.mismatch) guard.observed = true;
    }
    if (guard.mismatch) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  // A mismatched down suppresses its remaining sequence; a valid down may rerender.
  const kinds = ['pointerdown','mousedown','pointerup','mouseup','click'];
  for (const kind of kinds) globalThis.addEventListener(kind, listener, true);
  const timer = setTimeout(() => guard.cleanup(), 2000);
  guard.cleanup = () => { clearTimeout(timer); for (const kind of kinds) globalThis.removeEventListener(kind, listener, true); if (globalThis.__cobrowse_click_guard__ === guard) delete globalThis.__cobrowse_click_guard__; };
  globalThis.__cobrowse_click_guard__ = guard;
  return { x, y };
}

/** Remove a short-lived input guard and report target delivery, never application success. */
function finishClick(origin, ref) {
  if (location.origin !== origin) return { state: 'unavailable' };
  const guard = globalThis.__cobrowse_click_guard__;
  if (!guard || guard.ref !== ref) return { state: 'unavailable' };
  const state = guard.mismatch ? 'mismatch_blocked' : guard.observed ? 'matched' : 'not_observed';
  guard.cleanup();
  return { state };
}

/** Bounded keyboard/native-select operations on a fresh control in this document.
 * Serialized into the isolated world: no caller code or selectors are accepted.
 */
function controlAction(origin, ref, phase, value) {
  if (phase === 'keyresult') {
    const guard = globalThis.__cobrowse_key_guard__;
    const sameDocument = location.origin === origin && !document.getElementById('__cobrowse_login_progress__');
    const active = sameDocument ? document.activeElement : undefined;
    const element = sameDocument ? globalThis.__cobrowse_references__?.get(ref) : undefined;
    const result = { target_verification: !sameDocument ? 'unavailable' : guard?.mismatch ? 'mismatch_blocked' : guard?.observed ? 'matched' : 'not_observed',
      focus_after: { tag: active?.tagName?.toLowerCase(), role: active?.getAttribute('role') || undefined },
      active_descendant: element?.getAttribute('aria-activedescendant') || undefined };
    guard?.cleanup();
    return result;
  }

  if (location.origin !== origin || document.getElementById('__cobrowse_login_progress__')) return { error: 'page_loading' };
  const element = globalThis.__cobrowse_references__?.get(ref);
  if (!element?.isConnected) return { error: 'element_unavailable' };
  const disabled = node => node.matches(':disabled') || node.getAttribute('aria-disabled') === 'true' ||
    Boolean(node.closest('[role="listbox"][aria-disabled="true"],[role="menu"][aria-disabled="true"],[role="combobox"][aria-disabled="true"]'));
  if (disabled(element) || element.readOnly || element.getAttribute('aria-readonly') === 'true' ||
    element.closest('[aria-hidden="true"],[inert]') || !element.getClientRects().length ||
    !element.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) return { error: 'element_unavailable' };
  if (phase === 'select' || phase === 'selected') {
    if (element.tagName !== 'SELECT' || element.multiple) return { error: 'single_select_required' };
    if (phase === 'selected') return { value_after: element.value, retained: element.value === value };
    const matches = [...element.options].filter(option => option.value === value);
    if (matches.length > 1) return { error: 'option_ambiguous' };
    const option = matches[0];
    if (!option || disabled(option) || option.closest('optgroup[disabled]') || option.hidden) return { error: 'option_unavailable' };
    const before = element.value, index = option.index;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return { value_before: before, option_index: index };
  }
  const supported = node => node && !node.isContentEditable &&
    (['BUTTON', 'SELECT', 'TEXTAREA'].includes(node.tagName) ||
      (node.tagName === 'INPUT' && ['text', 'search', 'email', 'url', 'tel', 'number', 'checkbox', 'radio'].includes(node.type)) ||
      (!['INPUT', 'TEXTAREA'].includes(node.tagName) && ['button', 'combobox', 'listbox', 'menu', 'option', 'menuitem', 'menuitemradio', 'menuitemcheckbox'].includes(node.getAttribute('role'))));
  if (!supported(element)) return { error: 'keyboard_target_required' };
  const owner = element.closest('[role="listbox"],[role="menu"]');
  if (phase === 'focus') {
    element.focus({ preventScroll: true });
    if (document.activeElement !== element && owner && supported(owner)) owner.focus({ preventScroll: true });
  }
  const active = document.activeElement;
  const focused = supported(active) && !disabled(active) &&
    (active === element || (active === owner && owner.contains(element)));
  if (phase === 'focus' || phase === 'keycheck') {
    if (!focused) return { error: 'keyboard_target_unfocused' };
    if (phase === 'focus') {
      globalThis.__cobrowse_key_guard__?.cleanup();
      const guard = { observed: false, mismatch: false };
      const listener = event => {
        if (!event.isTrusted || event.key !== value || guard.observed) return;
        if (!supported(event.target) || disabled(event.target) || event.target.readOnly || event.target.getAttribute('aria-readonly') === 'true' ||
          event.target.closest('[aria-hidden="true"],[inert]') || (event.target !== element && event.target !== owner)) {
          guard.mismatch = true; event.preventDefault(); event.stopImmediatePropagation();
        } else if (event.type === 'keydown') guard.observed = true;
      };
      for (const kind of ['keydown']) globalThis.addEventListener(kind, listener, true);
      const timer = setTimeout(() => guard.cleanup(), 2000);
      guard.cleanup = () => { clearTimeout(timer); for (const kind of ['keydown']) globalThis.removeEventListener(kind, listener, true); if (globalThis.__cobrowse_key_guard__ === guard) delete globalThis.__cobrowse_key_guard__; };
      globalThis.__cobrowse_key_guard__ = guard;
    }
    return { focused: true };
  }
}

/** Acknowledge an accepted event in the current shared document, without page data. */
function pulseRecording(origin) {
  if (location.origin === origin) globalThis.__cobrowse_toolbar_cleanup__?.pulse?.();
}

/** Bounded layout-only evidence; excludes page text, URLs, selectors and inputs. */
function toolbarDiagnostics(origin) {
  if (location.origin !== origin) return undefined;
  const toolbar = document.getElementById('__cobrowse_toolbar__');
  return { scrollY, viewport: { width: innerWidth, height: innerHeight },
    bar: toolbar?.getBoundingClientRect().toJSON(),
    failures: globalThis.__cobrowse_toolbar_cleanup__?.layoutFailures || [] };
}

module.exports = { controlAction, finishClick, sharingFrame, pulseRecording, loginProgress, pageSnapshot, actionTarget, toolbarDiagnostics };
