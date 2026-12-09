/** Bounded display attribution. Local transport authentication never proves an agent identity. */
const crypto = require('node:crypto');

/** Keep printable human labels only; reject control characters, URLs and oversized values. */
function text(value, limit) {
  return typeof value === 'string' && value.length <= limit && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|https?:\/\//i.test(value) ? value.trim() : '';
}

/** Accept a small allowlist from authenticated requests; discard all other fields. */
function attribution(value) {
  if (!value || typeof value !== 'object') return undefined;
  const client = text(value.client, 80), version = text(value.version, 40);
  const bridge = typeof value.bridge === 'string' && /^[a-f0-9-]{36}$/.test(value.bridge) ? value.bridge : '';
  const session = typeof value.session === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value.session) ? value.session : '';
  const label = session ? text(value.label, 80) : '';
  if (!client && !bridge && !session) return undefined;
  return { client: client || 'Unknown client', ...(version ? { version } : {}), ...(bridge ? { bridge } : {}),
    ...(session ? { session } : {}), ...(label ? { label } : {}), verification: 'Client-reported; not verified' };
}

/** Distinguish the agent conversation from the MCP process/connection identifier. */
function agentLabel(value) {
  const agent = attribution(value);
  if (!agent) return 'Unknown agent';
  return agent.client + (agent.session ? ' / ' + (agent.label ? agent.label + ' / ' : '') + 'session ' + agent.session.slice(0, 12) : ' / conversation unknown');
}

/** Bind MCP client info to one bridge; conversation identity is provided separately on every call. */
function createAttribution(clientInfo, bridge = crypto.randomUUID()) {
  return conversation => {
    const client = clientInfo() || {};
    return attribution({ client: client.name, version: client.version, bridge,
      session: conversation?.id, label: conversation?.label });
  };
}
module.exports = { attribution, agentLabel, createAttribution };
