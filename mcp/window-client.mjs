/** Explicit window selection, independent of grants and shared-browser discovery. */
import path from 'node:path';
import discovery from '../src/discovery.js';
import { requestFile } from './client.mjs';
import bridge from '../src/window-bridge.js';

/** Bind calls to a configured window or require an explicit window ID per opening. */
export function createWindowClient({ directory, windowId } = {}) {
  const records = () => discovery.listConnections(path.join(directory || discovery.discoveryDirectory(), 'windows'));
  const resolve = selectedId => {
    if (windowId && selectedId && windowId !== selectedId) throw new Error('window_selection_required');
    const id = windowId || selectedId;
    if (!id) throw new Error('window_selection_required');
    const record = records().find(item => item.id === id);
    if (!record) throw new Error('window_unavailable');
    return record;
  };
  return {
    /** Discover metadata for existing live tabs in the explicitly selected window. */
    async tabs(selectedId) {return requestFile(resolve(selectedId).connectionFile,'list_tabs');},
    /** Return saved diagnostic metadata without a page operation or sharing grant. */
    async diagnostics(after,selectedId) {return requestFile(resolve(selectedId).connectionFile,'window_diagnostics',{after});},
    /** Apply the fixed owner session policy to an existing tab; never choose a permission level here. */
    async attach(tabId,sessionId,selectedId) {return requestFile(resolve(selectedId).connectionFile,'attach_browser',{tab_id:tabId,session_id:sessionId});},
    /** Recover a failed unassigned tab using the owner's interactive policy; no grant is applied. */
    async reload(tabId,sessionId,selectedId) {return requestFile(resolve(selectedId).connectionFile,'reload_browser',{tab_id:tabId,session_id:sessionId});},
    /** Withdraw a pending proposal by its opaque ID; completed owner decisions are immutable. */
    async cancelRequest(requestId,selectedId) {return requestFile(resolve(selectedId).connectionFile,'cancel_browser_request',{request_id:requestId});},
    /** Queue an exact existing tab for the same owner review as a new browser proposal. */
    async requestExisting(args,selectedId) {return requestFile(resolve(selectedId).connectionFile,'request_existing_browser',args);},
    /** Queue an untrusted proposal without opening or granting access. */
    async requestBrowser(args, selectedId) { return requestFile(resolve(selectedId).connectionFile, 'request_browser', args); },
    /** Poll owner decisions; approval remains exclusively in the CoBrowse UI. */
    async requestStatus(requestId, selectedId) { return requestFile(resolve(selectedId).connectionFile, 'browser_request_status', { request_id: requestId }); },
    /** Return live window labels and opaque IDs without tab contents or IPC secrets. */
    async discover() {
      const windows = await Promise.all(records().filter(record => !windowId || record.id === windowId).map(async record => {
        try {
          const status = await requestFile(record.connectionFile, 'window_status', {}, 1500);
          return status.id === record.id ? status : null;
        }
        catch (_) { return null; }
      }));
      return { version: 1, windows: windows.filter(Boolean) };
    },
    /** Open only in the explicitly identified window; never fall back after failure. */
    async open(url, selectedId, sessionId) {
      url = bridge.webUrl(url);
      if (windowId && selectedId && windowId !== selectedId) throw new Error('window_selection_required');
      const id = windowId || selectedId;
      if (!id) throw new Error('window_selection_required');
      const record = records().find(record => record.id === id);
      if (!record) throw new Error('window_unavailable');
      try { return await requestFile(record.connectionFile, 'open_browser', { url, ...(sessionId === undefined ? {} : { session_id: sessionId }) }); }
      catch (error) {
        if (['ENOENT', 'ECONNREFUSED', 'EPIPE'].includes(error.code)) throw new Error('window_unavailable');
        throw error;
      }
    },
  };
}
