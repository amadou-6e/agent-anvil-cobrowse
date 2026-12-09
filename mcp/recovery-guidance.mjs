/** Keep load recovery separate from owner authorization in every agent-facing receipt. */
export const recoveryInstructions = 'A failed/loading/unknown browser load is not a sharing-policy failure. Diagnose the intended server/address first; HTTP 200 does not refresh an existing error page. For a connected tab with a live View & Interact or Session Data grant, use cobrowse_reload_browser with its exact window/tab/session, even when page_loading blocks page operations. Active login verification blocks reload; wait for completion or owner cancellation rather than overriding its progress screen. It preserves access and membership: rediscover and verify afterward, never reattach or request sharing again. For an unassigned tab, when the owner has enabled interactive automatic access, use cobrowse_reload_browser, then retry cobrowse_attach_browser only after load.state is loaded. Reload does not attach or share. If reload is not authorized, explain the missing live grant or automatic policy and ask the owner to Reload this tab in CoBrowse. Retry attachment only for an unconnected tab; rediscover a connected tab. Do not queue owner approval to fix load_not_ready. If you mistakenly queued a still-pending proposal, withdraw that request with cobrowse_cancel_browser_request before retrying; never cancel an owner review or decision. Do not repeatedly queue requests or reopen duplicates.';

export function recoveryGuidance(result) {
  if (result.automatic_access === 'owner_approval_pending') return {
    next_step:'resolve_pending_request',
    guidance:'A pending owner request blocks automatic attachment. Poll the request you queued; if it is still pending and was queued by mistake, withdraw its exact request_id with cobrowse_cancel_browser_request. Never create another request or override an in-progress owner review.'
  };
  if (result.automatic_access === 'load_not_ready' || result.load && result.load.state !== 'loaded') return {
    next_step:result.load?.state === 'failed' ? 'resolve_load_failure_before_sharing' : 'recover_existing_tab_load',guidance:recoveryInstructions
  };
  if (result.shared) return {
    next_step:'discover_and_verify',guidance:'Automatic access succeeded. Rediscover browser_id and verify the rendered page and screenshot without asking for another grant.'
  };
  return {};
}
