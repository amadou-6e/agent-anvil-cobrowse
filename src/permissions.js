/** Shared permission labels, colors and capabilities for native controls and IPC. */
const modes = Object.freeze(Object.assign(Object.create(null), {
  read_only: { label: 'View', color: '#22c55e', darkText: '#22c55e', lightText: '#166534', background: '#166534', description: 'Read page text and screenshots across websites in this tab. Activity and screenshots are recorded automatically.' },
  interact: { label: 'View & Interact', color: '#8b5cf6', darkText: '#a78bfa', lightText: '#6d28d9', background: '#5b21b6', description: 'View, navigate, click and type across websites in this tab. Activity and screenshots are recorded automatically.' },
  session_data: { label: 'View & Interact & Session Data', color: '#ef4444', darkText: '#f87171', lightText: '#b91c1c', background: '#991b1b', description: 'Read credentials and site storage on every site this tab visits, including identity providers. Allow local Docker session checks. Activity and screenshots are recorded automatically.' },
}));

/** Return only operations authorized by the selected native permission mode. */
function capabilities(mode) {
  const reads = ['status', 'read_page', 'screenshot', 'events', 'event_screenshot', 'feedback'];
  if (!modes[mode]) return [];
  if (mode === 'read_only') return reads;
  return [...reads, 'click', 'type', 'press', 'select', 'navigate', ...(mode === 'session_data' ? ['session_data'] : [])];
}

module.exports = { modes, capabilities };
