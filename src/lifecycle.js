/** Durable exact-resource recovery and prompt deletion of exported session material. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createDockerRuntime } = require('./docker-runtime');
const { RUN_LEASE_MS, CLEANUP_TIMEOUT_MS } = require('./lifecycle-policy');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const owners = new WeakMap();

/** Treat unknown/permission-denied processes as live; PID reuse postpones cleanup. */
function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
}

/** Derive a profile label without publishing its private filesystem path. */
function profileId(context) { return crypto.createHash('sha256').update(path.resolve(context.globalStorageUri.fsPath)).digest('hex'); }

/** Restrict journals to direct UUID files and validate every deletion-driving field. */
function records(context) {
  const directory = path.join(context.globalStorageUri.fsPath, 'runs');
  let files;
  try { files = fs.readdirSync(directory); } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  return files.filter(file => uuid.test(file.replace(/\.json$/, '')) && file.endsWith('.json')).map(file => {
    const id = file.slice(0, -5);
    const target = path.join(directory, file);
    let startedAt = 0;
    try {
      const stat = fs.lstatSync(target); startedAt = stat.mtimeMs > Date.now() + 30000 ? 0 : stat.mtimeMs;
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('invalid_journal');
      const value = JSON.parse(fs.readFileSync(target, 'utf8'));
      if (value.version !== 1 || value.id !== id || !uuid.test(value.owner) || value.profile !== profileId(context)
        || !Number.isSafeInteger(value.pid) || value.pid < 1 || !['running', 'finished'].includes(value.phase)
        || typeof value.endpoint !== 'string' || !Array.isArray(value.resources) || value.resources.length > 8
        || value.resources.some(item => !['container', 'volume'].includes(item.type) || typeof item.name !== 'string'
          || !item.name.startsWith('anvil-state-' + id + '-') || !/^[a-z0-9-]+$/.test(item.name))) throw new Error('invalid_journal');
      if (value.startedAt !== undefined && (!Number.isFinite(value.startedAt) || value.startedAt <= 0 || value.startedAt > stat.mtimeMs + 30000 || value.startedAt > Date.now() + 30000)) throw new Error('invalid_journal');
      return { ...value, startedAt: value.startedAt ?? startedAt, file: target };
    } catch (_) { return { id, invalid: true, startedAt }; }
  });
}

/** Atomically publish a credential-free journal before resource/key creation. */
function save(record) {
  const { file, ...value } = record;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(temporary, file);
}

/** Bound process/uncertainty protection even when an abandoned PID has been reused. */
function activeRecord(record, alive = processAlive, now = Date.now()) {
  return now < record.startedAt + RUN_LEASE_MS && (record.invalid || (record.phase === 'running' && alive(record.pid)));
}

/** Protect live/uncertain owners only within the bounded run lease. */
function protectedIds(context, alive = processAlive) {
  return new Set(records(context).filter(record => activeRecord(record, alive)).map(record => record.id));
}

/** Delete only this run's exact key and encrypted snapshot; failures remain retryable. */
async function eraseSession(context, id) {
  if (!uuid.test(id)) throw new Error('invalid_session_id');
  try {
    await context.secrets.delete('session-key-' + id);
    try { fs.unlinkSync(path.join(context.globalStorageUri.fsPath, id + '.encrypted.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    return true;
  } catch (_) { return false; }
}

/** Distinguish an absent resource from a daemon failure before forgetting its journal. */
async function absent(runtime, resource) {
  const args = resource.type === 'container'
    ? ['ps', '-a', '--filter', 'name=^/' + resource.name + '$', '--format', '{{.Names}}']
    : ['volume', 'ls', '--filter', 'name=^' + resource.name + '$', '--format', '{{.Name}}'];
  const result = await runtime.run(args, '', CLEANUP_TIMEOUT_MS);
  return result.code === 0 && result.stdout.trim() === '';
}

/** Remove only exact resources with all profile/owner/run labels, then erase the run key. */
async function cleanup(context, runtime, record) {
  // Erase credentials first, even if Docker is unresponsive during later cleanup.
  let complete = await eraseSession(context, record.id);
  if (runtime?.endpoint !== record.endpoint) complete = false;
  else for (const resource of [...record.resources].reverse()) {
    try {
      const result = await runtime.run([resource.type, 'inspect', resource.name], '', CLEANUP_TIMEOUT_MS);
      if (result.code) { if (!await absent(runtime, resource)) complete = false; continue; }
      const inspected = JSON.parse(result.stdout);
      const labels = resource.type === 'container' ? inspected[0]?.Config?.Labels : inspected[0]?.Labels;
      if (labels?.['anvil.cobrowse.profile'] !== record.profile || labels?.['anvil.cobrowse.owner'] !== record.owner || labels?.['anvil.cobrowse.run'] !== record.id) { complete = false; continue; }
      const removed = await runtime.run(resource.type === 'container' ? ['rm', '-f', resource.name] : ['volume', 'rm', resource.name], '', CLEANUP_TIMEOUT_MS);
      if (removed.code && !await absent(runtime, resource)) complete = false;
    } catch (_) { complete = false; }
  }
  if (complete) { try { fs.unlinkSync(record.file); } catch (error) { if (error.code !== 'ENOENT') complete = false; } }
  return complete;
}

/** Begin one owned run before capture; resource intents are durable before Docker calls. */
function beginRun(context, runtime, id) {
  if (!uuid.test(id)) throw new Error('invalid_session_id');
  if (!owners.has(context)) owners.set(context, crypto.randomUUID());
  const record = { version: 1, id, owner: owners.get(context), profile: profileId(context), pid: process.pid, startedAt: Date.now(), phase: 'running', endpoint: runtime.endpoint, resources: [], file: path.join(context.globalStorageUri.fsPath, 'runs', id + '.json') };
  save(record);
  return {
    labels: ['--label', 'anvil.cobrowse.profile=' + record.profile, '--label', 'anvil.cobrowse.owner=' + record.owner, '--label', 'anvil.cobrowse.run=' + id],
    add(type, name) {
      if (!['container', 'volume'].includes(type) || !name.startsWith('anvil-state-' + id + '-') || !/^[a-z0-9-]+$/.test(name)) throw new Error('invalid_resource');
      record.resources.push({ type, name }); save(record);
    },
    async finish() { record.phase = 'finished'; save(record); return cleanup(context, runtime, record); },
  };
}

/** Recover dead owners/finished runs only; live or uncertain owners remain untouched. */
async function recover(context, runtime, alive = processAlive) {
  let recovered = 0; let pending = 0;
  for (const record of records(context)) {
    if (record.invalid) { pending++; continue; }
    if (activeRecord(record, alive)) continue;
    if (await cleanup(context, runtime, record)) recovered++; else pending++;
  }
  return { recovered, pending };
}

/** Purge finished/legacy snapshots and orphan keys without reading their secret values. */
async function purgeSessions(context, alive = processAlive) {
  const ids = new Set();
  const root = context.globalStorageUri.fsPath;
  fs.mkdirSync(root, { recursive: true });
  for (const file of fs.readdirSync(root)) if (file.endsWith('.encrypted.json') && uuid.test(file.slice(0, -15))) ids.add(file.slice(0, -15));
  const invalidJournals = records(context).filter(record => record.invalid).length;
  if (typeof context.secrets?.keys !== 'function') return { removed: 0, skipped: 0, pending: ids.size, invalidJournals, unsupported: true };
  for (const key of await context.secrets.keys()) if (key.startsWith('session-key-') && uuid.test(key.slice(12))) ids.add(key.slice(12));
  let removed = 0; let skipped = 0; let pending = 0;
  for (const id of ids) {
    if (protectedIds(context, alive).has(id)) { skipped++; continue; }
    if (await eraseSession(context, id)) removed++; else pending++;
  }
  return { removed, skipped, pending, ...(invalidJournals ? { invalidJournals } : {}) };
}

/** Retry recovery and purge on startup and each minute, without blocking ordinary browser use. */
function initialize(context) {
  let busy = false;
  async function sweep() {
    if (busy) return;
    busy = true;
    try {
      let recovery = { recovered: 0, pending: 0 };
      if (records(context).length) {
        const runtime = await createDockerRuntime().catch(() => undefined);
        recovery = await recover(context, runtime);
      }
      const purge = await purgeSessions(context);
      fs.writeFileSync(path.join(context.globalStorageUri.fsPath, 'maintenance-status.json'), JSON.stringify({ ...recovery, ...purge, pendingResources: recovery.pending, time: new Date().toISOString() }));
    } catch (_) { /* Exact journals and snapshots remain available for the next retry. */ }
    finally { busy = false; }
  }
  void sweep();
  const timer = setInterval(sweep, 60000); timer.unref();
  return { dispose: () => clearInterval(timer) };
}

module.exports = { beginRun, recover, purgeSessions, eraseSession, protectedIds, records, processAlive, initialize };
