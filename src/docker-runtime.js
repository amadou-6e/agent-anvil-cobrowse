/** Bind every Docker operation to one inspected local endpoint and executable. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');

/** Resolve PATH once; the installed Docker executable and OS user remain trusted. */
function resolveDocker(env = process.env) {
  const entry = Object.entries(env).find(([key]) => key.toUpperCase() === 'PATH');
  for (const directory of (entry?.[1] || '').split(path.delimiter)) {
    if (!path.isAbsolute(directory)) continue;
    const candidate = path.join(directory, process.platform === 'win32' ? 'docker.exe' : 'docker');
    try { fs.accessSync(candidate, fs.constants.X_OK); if (fs.statSync(candidate).isFile()) return fs.realpathSync(candidate); } catch (_) {}
  }
  throw new Error('docker_launch_failed');
}

/** Run an absolute executable without logging confidential input, output or errors. */
function execute(binary, args, env, input = '', timeout = 120000, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('capability_denied')); return; }
    const child = spawn(binary, args, { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let settled = false;
    const cancel = () => { child.kill(); finish(new Error('capability_denied')); };
    const timer = setTimeout(() => { child.kill(); finish(new Error('docker_timeout')); }, timeout);
    function finish(error, result) {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel);
      error ? reject(error) : resolve(result);
    }
    signal?.addEventListener('abort', cancel, { once: true });
    child.on('error', () => finish(new Error('docker_launch_failed')));
    child.stdout.on('data', chunk => { stdout += chunk; if (stdout.length > 16000000) { child.kill(); finish(new Error('docker_output_limit')); } });
    child.stderr.resume();
    child.stdin.on('error', () => {});
    child.on('close', code => finish(null, { code, stdout }));
    child.stdin.end(input);
  });
}

/** Inspect sanitized Docker configuration, then pin its local endpoint for all calls. */
async function createDockerRuntime(signal) {
  // Refuse an explicit host override rather than silently inspecting a different daemon.
  const entries = Object.entries(process.env);
  if (entries.some(([key, value]) => key.toUpperCase() === 'DOCKER_HOST' && value)) throw new Error('docker_host_override_not_allowed');
  const context = entries.find(([key]) => key.toUpperCase() === 'DOCKER_CONTEXT')?.[1];
  const env = Object.fromEntries(entries.filter(([key]) => !/^(DOCKER_|BUILDX_|BUILDKIT_)/.test(key.toUpperCase())));
  const binary = resolveDocker(env);
  const config = ['--config', path.join(os.homedir(), '.docker')];
  const result = await execute(binary, [...config, 'context', 'inspect', ...(context ? [context] : [])], env, '', 30000, signal);
  if (result.code) throw new Error('local_docker_required');
  let endpoint;
  try { const inspected = JSON.parse(result.stdout); if (inspected.length === 1) endpoint = inspected[0].Endpoints.docker.Host; } catch (_) {}
  // Named pipes must address this machine, never a remote SMB pipe server.
  if (typeof endpoint !== 'string' || !(process.platform === 'win32'
    ? /^npipe:\/\/\/\/\.\/pipe\/[a-zA-Z0-9_.-]+$/.test(endpoint)
    : /^unix:\/\/\/[^\0\r\n]+$/.test(endpoint))) throw new Error('local_docker_required');
  return {
    endpoint,
    run: (args, input, timeout, signal) => execute(binary, [...config, '--host', endpoint, ...args], env, input, timeout, signal),
  };
}

module.exports = { createDockerRuntime, resolveDocker, execute };
