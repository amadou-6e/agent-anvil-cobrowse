/** Per-user discovery records; browser access still requires the live grant token. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

/** Resolve the registry without scanning browser profiles or account data. */
function discoveryDirectory() {
  return process.env.COBROWSE_DISCOVERY_DIR || path.join(os.homedir(), '.cobrowse', 'connections');
}

/** Publish one grant's connection location atomically; never include page data. */
function publishConnection(connectionFile, directory = discoveryDirectory()) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const id = crypto.createHash('sha256').update(path.resolve(connectionFile)).digest('hex').slice(0, 24);
  const destination = path.join(directory, id + '.json');
  const temporary = destination + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify({ version: 1, id, connectionFile }), { mode: 0o600 });
  fs.renameSync(temporary, destination);
  return destination;
}

/** Read bounded discovery records. Crashed or malformed entries confer no access. */
function listConnections(directory = discoveryDirectory()) {
  let files;
  try { files = fs.readdirSync(directory); } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  return files.filter(name => /^[a-f0-9]{24}\.json$/.test(name)).slice(0, 100).flatMap(name => {
    try {
      const file = path.join(directory, name);
      if (fs.statSync(file).size > 16384) return [];
      const record = JSON.parse(fs.readFileSync(file, 'utf8'));
      return record.version === 1 && record.id + '.json' === name &&
        typeof record.connectionFile === 'string' && path.isAbsolute(record.connectionFile) ? [record] : [];
    } catch (_) { return []; }
  });
}

module.exports = { discoveryDirectory, publishConnection, listConnections };
