/** Owner settings forms: future defaults and one session share a calm, scoped layout. */
const crypto = require('node:crypto');
const style = require('node:fs').readFileSync(require('node:path').join(__dirname, 'settings.css'), 'utf8');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const levels = { disabled: 'Ask for approval', none: 'Assign only (not shared)', read_only: 'View', interact: 'View & Interact', session_data: 'View & Interact & Session Data' };

/** Bind only owner-form events; cancel propagation before the inspector's other forms. */
function settingsClient(api) {
  document.addEventListener('change', event => {
    const form = event.target.closest('form[data-settings]'); if (!form) return;
    const enabled = form.elements.allow.checked;
    form.elements.mode.disabled = !enabled;
    if (form.elements.preferred) {
      form.elements.preferred.disabled = !enabled || form.elements.mode.value === 'disabled';
      if (form.elements.preferred.disabled) form.elements.preferred.checked = false;
    }
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest('form[data-settings]'); if (!form) return;
    event.preventDefault(); event.stopImmediatePropagation();
    api.postMessage({command: form.dataset.settings, value: {allowOpening: form.elements.allow.checked,
      mode: form.elements.mode.value, allowDuplicates: form.elements.duplicates.checked, ...(form.elements.preferred ? {preferred: form.elements.preferred.checked} : {})}});
  });
}

/** Render controls for an explicit scope, with concise labels and contextual help. */
function settingsForm(value, sessionName, notice = '') {
  const local = sessionName !== undefined;
  const options = Object.entries(levels).map(([id, label]) => '<option value="' + id + '"' + (value.mode === id ? ' selected' : '') + '>' + escape(label) + '</option>').join('');
  return '<section class="settings-page"><header>' + (local ? '<h2>Session settings</h2><p class="description">Changes apply only to ' + escape(sessionName) + '.</p>' : '<p class="eyebrow">CoBrowse</p><h1>General settings</h1><p class="description">Defaults for sessions you create next.</p>') + '</header><form data-settings="' + (local ? 'save-session-settings' : 'save-defaults') + '"><fieldset><legend>' + (local ? 'Agent browser access' : 'New session defaults') + '</legend><div class="setting"><label class="check-label" for="allow"><input id="allow" name="allow" type="checkbox"' + (value.allowOpening ? ' checked' : '') + '>Allow agent tabs</label><p class="caption check-caption">' + (local ? 'Agents can open or attach integrated browser tabs for this session.' : 'Start new sessions with agent browser opening enabled.') + '</p></div><div class="setting"><label for="mode">Automatic access</label><p class="caption">Applies to agent-opened or attached tabs. Existing access decisions are preserved.</p><select id="mode" name="mode"' + (!value.allowOpening ? ' disabled' : '') + '>' + options + '</select><div class="access-help"><p class="help-title">Access levels</p><ul><li><strong>Ask for approval</strong><span>Review each requested tab.</span></li><li><strong>Assign only</strong><span>Add the tab without sharing it.</span></li><li><strong>View</strong><span>Read pages and screenshots.</span></li><li><strong>View &amp; Interact</strong><span>Also navigate, click and type.</span></li><li><strong>Session Data</strong><span>Also access credentials and site storage.</span></li></ul><p>Shared tabs record activity automatically.</p></div></div>' + (local ? '<div class="setting"><label class="check-label" for="preferred"><input id="preferred" name="preferred" type="checkbox"' + (value.preferred ? ' checked' : '') + (!value.allowOpening || value.mode === 'disabled' ? ' disabled' : '') + '>Use as default session</label><p class="caption check-caption">Use this session when an agent opens a tab without choosing a session. Only one session can be the default.</p></div>' : '') + '<div class="setting"><label class="check-label" for="duplicates"><input id="duplicates" name="duplicates" type="checkbox"' + (value.allowDuplicates ? ' checked' : '') + '>Allow duplicate browsers</label><p class="caption check-caption">Open multiple browsers for the same address or local port instead of reusing the existing tab.</p></div></fieldset>' + (local ? '' : '<p class="scope-note">Saving changes future sessions only. Existing sessions keep their own settings. Unassigned agent openings also follow Allow agent tabs and always open unshared.</p>') + '<div class="form-actions"><button type="submit">' + (local ? 'Save session settings' : 'Save defaults') + '</button><p role="status">' + escape(notice) + '</p></div></form></section>';
}

/** Render one independent defaults editor with a strict content security policy. */
function settingsHtml(_state, opening, notice = '') {
  const nonce = crypto.randomBytes(18).toString('hex');
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'nonce-' + nonce + '\'; script-src \'nonce-' + nonce + '\'"><style nonce="' + nonce + '">body{padding:24px 32px;font:var(--vscode-font-size)/1.5 var(--vscode-font-family);color:var(--vscode-foreground);background:var(--vscode-editor-background)}*{box-sizing:border-box}@media(max-width:520px){body{padding:16px}}' + style + '</style></head><body>' + settingsForm(opening.ownerDefaults(), undefined, notice) + '<script nonce="' + nonce + '">(' + settingsClient.toString() + ')(acquireVsCodeApi());</script></body></html>';
}

/** Reuse one owner defaults editor; session policies cannot be changed through its messages. */
function createGeneralSettings(vscode, context, state, opening) {
  let panel;
  return {
    open() {
      if (panel) { panel.webview.html = settingsHtml(state, opening); panel.reveal(); return; }
      panel = vscode.window.createWebviewPanel('cobrowse.generalSettings', 'CoBrowse settings', vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: [] });
      panel.webview.html = settingsHtml(state, opening);
      context.subscriptions.push(panel.onDidDispose(() => { panel = undefined; }));
      context.subscriptions.push(panel.webview.onDidReceiveMessage(message => {
        if (!panel || message?.command !== 'save-defaults') return;
        try { opening.configureDefaults(message.value); panel.webview.html = settingsHtml(state, opening, 'Defaults saved. Existing sessions unchanged.'); }
        catch (_) { panel.webview.html = settingsHtml(state, opening, 'Not saved. Check local session storage and the access level, then try again.'); }
      }));
    },
    dispose() { panel?.dispose(); panel = undefined; },
  };
}
module.exports = { createGeneralSettings, settingsHtml, settingsForm, settingsClient, style };
