/** Regression checks for local Docker binding, image enrollment and secret scoping. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { workerResult } = require('../src/worker-result');
const { trustedImage, sourceHash, imageKey } = require('../src/verifier-image');

function runtimeFixture(overrides = {}, endpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine') {
  const calls = [];
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/docker-runtime.js'), 'utf8'), {
    module, setTimeout, clearTimeout,
    process: { platform: 'win32', env: { PATH: 'C:\\trusted', DOCKER_CONTEXT: 'desktop-linux', DOCKER_CONFIG: 'C:\\untrusted', DOCKER_TLS_VERIFY: '1', BUILDX_BUILDER: 'remote', BUILDKIT_HOST: 'tcp://remote', ...overrides } },
    require(name) {
      if (name === 'node:path') return path.win32;
      if (name === 'node:os') return { homedir: () => 'C:\\Users\\test' };
      if (name === 'node:fs') return { constants: { X_OK: 1 }, accessSync() {}, statSync: () => ({ isFile: () => true }), realpathSync: x => x };
      if (name === 'node:child_process') return { spawn(binary, args, options) {
        calls.push({ binary, args, options });
        const child = new EventEmitter();
        child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough(); child.kill = () => {};
        process.nextTick(() => { child.stdout.write(JSON.stringify([{ Endpoints: { docker: { Host: endpoint } } }])); child.emit('close', 0); });
        return child;
      } };
      throw new Error('unexpected_dependency');
    },
  });
  return { calls, ...module.exports };
}

test('Docker calls pin an absolute executable and inspected endpoint with overrides removed', async () => {
  const f = runtimeFixture();
  const runtime = await f.createDockerRuntime();
  await runtime.run(['image', 'inspect', 'generated']);
  assert.equal(f.calls[0].binary, 'C:\\trusted\\docker.exe');
  assert.deepEqual(Array.from(f.calls[0].args), ['--config', 'C:\\Users\\test\\.docker', 'context', 'inspect', 'desktop-linux']);
  assert.deepEqual(Array.from(f.calls[1].args.slice(0, 4)), ['--config', 'C:\\Users\\test\\.docker', '--host', runtime.endpoint]);
  assert.equal(Object.keys(f.calls[1].options.env).some(key => /^(DOCKER_|BUILDX_|BUILDKIT_)/.test(key)), false);
});

test('explicit host overrides and remote TCP or SMB endpoints fail before session use', async () => {
  const override = runtimeFixture({ DOCKER_HOST: 'tcp://remote.example:2376' });
  await assert.rejects(override.createDockerRuntime(), /docker_host_override_not_allowed/);
  assert.equal(override.calls.length, 0);
  for (const endpoint of ['tcp://remote.example:2376', 'npipe:////remote/pipe/docker_engine', 'ssh://remote.example']) {
    await assert.rejects(runtimeFixture({}, endpoint).createDockerRuntime(), /local_docker_required/);
  }
});

test('worker refresh excludes other origins and report fields never include arbitrary output', () => {
  const result = workerResult({ authenticated: true, checkpoint: false, browser_version: '156.0.0.1', elapsed_seconds: 2, leaked: 'generated-secret', state: {
    cookies: [{ name: 'session', domain: '.hashnode.com', value: 'generated' }, { domain: 'github.com', value: 'excluded' }, { domain: 'evilhashnode.com', value: 'excluded' }],
    origins: [{ origin: 'https://hashnode.com', localStorage: [] }, { origin: 'https://github.com', localStorage: [] }],
  } }, 'https://hashnode.com');
  assert.deepEqual(result.state.cookies.map(c => c.name), ['session']);
  assert.deepEqual(result.state.origins.map(o => o.origin), ['https://hashnode.com']);
  assert.deepEqual(Object.keys(result.diagnostics), ['authenticated', 'checkpoint', 'browser_version', 'elapsed_seconds']);
  assert.equal(JSON.stringify(result.diagnostics).includes('generated-secret'), false);
});

test('untyped worker diagnostics and partitioned refreshed cookies are refused', () => {
  const result = { authenticated: true, checkpoint: false, browser_version: '156.0.0.1', elapsed_seconds: 2, state: { cookies: [], origins: [] } };
  assert.throws(() => workerResult({ ...result, authenticated: 'true' }, 'https://hashnode.com'), /invalid_worker_result/);
  assert.throws(() => workerResult({ ...result, browser_version: 'generated-secret' }, 'https://hashnode.com'), /invalid_worker_result/);
  result.state.cookies.push({ domain: 'hashnode.com', partitionKey: 'generated' });
  assert.throws(() => workerResult(result, 'https://hashnode.com'), /invalid_worker_state/);
});

test('image trust requires source-bound SecretStorage enrollment and ignores mutable tags', async () => {
  const endpoint = 'npipe:////./pipe/dockerDesktopLinuxEngine';
  const imageId = 'sha256:' + 'a'.repeat(64);
  const calls = [];
  let enrollment;
  const context = { extensionPath: path.join(__dirname, '..'), secrets: { get: async key => { assert.equal(key, imageKey(endpoint)); return enrollment; } } };
  const runtime = { endpoint, run: async args => { calls.push(args); return { code: 0, stdout: JSON.stringify([{ Id: imageId }]) }; } };
  await assert.rejects(trustedImage(context, runtime), /build_validation_image_first/);
  assert.equal(calls.length, 0);
  enrollment = JSON.stringify({ imageId, source: sourceHash(context.extensionPath) });
  assert.equal(await trustedImage(context, runtime), imageId);
  assert.deepEqual(calls, [['image', 'inspect', imageId]]);
  enrollment = JSON.stringify({ imageId, source: 'stale' });
  await assert.rejects(trustedImage(context, runtime), /build_validation_image_first/);
  enrollment = JSON.stringify({ imageId: 'sha256:' + 'b'.repeat(64), source: sourceHash(context.extensionPath) });
  await assert.rejects(trustedImage(context, runtime), /verifier_image_mismatch/);
});

test('builder selection is explicit and a missing local result is never enrolled', async () => {
  const module = { exports: {} }; const calls = []; const stored = [];
  const imageId = 'sha256:' + 'c'.repeat(64);
  let local = false;
  const runtime = { endpoint: 'npipe:////./pipe/generated', run: async args => {
    calls.push(args);
    return args[0] === 'build' ? { code: 0, stdout: imageId } : { code: local ? 0 : 1, stdout: JSON.stringify([{ Id: imageId }]) };
  } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/verifier-image.js'), 'utf8'), {
    module, require(name) { return name === './docker-runtime' ? { createDockerRuntime: async () => runtime } : require(name); },
  });
  const context = { extensionPath: path.join(__dirname, '..'), secrets: { store: async (...args) => stored.push(args) } };
  await assert.rejects(module.exports.buildVerifier(context), /verifier_image_not_local/);
  assert.equal(stored.length, 0);
  assert.deepEqual(Array.from(calls[0].slice(0, 4)), ['build', '--builder', 'default', '--load']);
  local = true;
  assert.equal(await module.exports.buildVerifier(context), imageId);
  assert.equal(stored.length, 1);
});
