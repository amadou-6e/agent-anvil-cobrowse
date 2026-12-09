/** Public error codes shared by IPC and MCP; never forward raw protocol messages. */
const retryable = ['observation_busy', 'protocol_timeout', 'observation_timeout', 'connection_reset',
  'screenshot_timeout', 'page_loading', 'page_not_visible', 'marker_unavailable', 'recording_unavailable', 'element_obscured'];
const publicErrors = [...retryable, 'capability_denied', 'site_requires_new_grant',
  'invalid_key', 'invalid_selection', 'single_select_required', 'option_ambiguous', 'option_unavailable', 'keyboard_target_required', 'keyboard_target_unfocused', 'key_target_mismatch', 'key_not_observed', 'element_unstable', 'click_target_mismatch', 'click_not_observed', 'fresh_page_reference_required', 'invalid_text', 'invalid_url', 'operation_not_supported',
  'invalid_event_reference', 'event_image_unavailable', 'sharing_stopped', 'unauthorized',
  'site_changed', 'approved_tab_unavailable', 'browser_disconnected', 'response_too_large',
  'element_unavailable', 'text_field_required', 'new_tab_not_shared', 'text_field_unfocused', 'navigation_failed',
  'browser_selection_required', 'browser_unavailable', 'discovery_unavailable',
  'navigation_connection_refused', 'navigation_name_not_resolved', 'navigation_timed_out', 'navigation_certificate_error',
  'window_selection_required', 'window_unavailable', 'browser_api_unavailable', 'window_open_pending', 'browser_load_diagnostics_unavailable',
  'duplicate_session_address', 'tab_already_connected', 'agent_opening_disabled', 'agent_session_not_allowed', 'invalid_browser_request', 'browser_request_limit', 'browser_request_unavailable', 'browser_request_not_pending', 'browser_recovery_not_allowed'];
publicErrors.push('partitioned_cookies_not_supported', 'state_size_limit', 'origin_storage_export_failed', 'site_changed_during_export', 'selected_page_ambiguous');

/** Redact unknown errors and preserve actionable, explicitly allowed failure codes. */
function safeError(error) {
  if (error.code === 'ECONNRESET') return 'connection_reset';
  return publicErrors.includes(error.message) ? error.message : 'observation_failed';
}

/** Convert only known Chromium network identifiers, never raw error text or URLs. */
function networkFailure(value) {
  const code = String(value || '').replace(/^net::/, '');
  if (['ERR_CONNECTION_REFUSED', 'ERR_NAME_NOT_RESOLVED', 'ERR_CONNECTION_TIMED_OUT', 'ERR_TIMED_OUT'].includes(code)) return code;
  if (/^ERR_CERT_[A-Z_]+$/.test(code)) return 'ERR_CERTIFICATE_ERROR';
  return 'UNKNOWN_NETWORK_ERROR';
}

/** Preserve a safe actionable reason for an explicitly requested navigation. */
function navigationError(value) {
  const code = networkFailure(value);
  return new Error(({ ERR_CONNECTION_REFUSED: 'navigation_connection_refused',
    ERR_NAME_NOT_RESOLVED: 'navigation_name_not_resolved', ERR_CONNECTION_TIMED_OUT: 'navigation_timed_out',
    ERR_TIMED_OUT: 'navigation_timed_out', ERR_CERTIFICATE_ERROR: 'navigation_certificate_error' })[code] || 'navigation_failed');
}

module.exports = { retryable, publicErrors, safeError, networkFailure, navigationError };
