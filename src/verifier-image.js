/** Enroll only an image built from this extension, never an arbitrary mutable tag. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createDockerRuntime } = require('./docker-runtime');

/** Bind image enrollment to the local daemon endpoint. */
function imageKey(endpoint) { return 'docker-verifier-image-' + crypto.createHash('sha256').update(endpoint).digest('hex'); }

/** Detect verifier source changes so a stale image cannot silently be reused. */
function sourceHash(root) {
  const hash = crypto.createHash('sha256');
  for (const file of ['.dockerignore', 'docker/Dockerfile', 'docker/worker.py', 'docker/models.py', 'docker/settings.py', 'docker/gateway.py', 'docker/relay.py']) hash.update(file).update(fs.readFileSync(path.join(root, file)));
  return hash.digest('hex');
}

/** Build locally and enroll the immutable result in this profile's SecretStorage. */
async function buildVerifier(context) {
  const runtime = await createDockerRuntime();
  const source = sourceHash(context.extensionPath);
  const result = await runtime.run(['build', '--builder', 'default', '--load', '--quiet', '-t', 'anvil-browser-state-probe:0.0.3', '-f', path.join(context.extensionPath, 'docker', 'Dockerfile'), context.extensionPath], '', 300000);
  const imageId = result.stdout.trim();
  if (result.code || !/^sha256:[a-f0-9]{64}$/.test(imageId)) throw new Error('verifier_build_failed');
  if (sourceHash(context.extensionPath) !== source) throw new Error('verifier_source_changed');
  const inspection = await runtime.run(['image', 'inspect', imageId]);
  if (inspection.code || JSON.parse(inspection.stdout)?.[0]?.Id !== imageId) throw new Error('verifier_image_not_local');
  await context.secrets.store(imageKey(runtime.endpoint), JSON.stringify({ imageId, source }));
  return imageId;
}

/** Require enrolled source and image identity before any session capture. */
async function trustedImage(context, runtime, signal) {
  let trusted;
  try { trusted = JSON.parse(await context.secrets.get(imageKey(runtime.endpoint))); } catch (_) {}
  if (!trusted || !/^sha256:[a-f0-9]{64}$/.test(trusted.imageId) || trusted.source !== sourceHash(context.extensionPath)) throw new Error('build_validation_image_first');
  const result = await runtime.run(['image', 'inspect', trusted.imageId], '', 30000, signal);
  if (result.code) throw new Error('build_validation_image_first');
  const images = JSON.parse(result.stdout);
  if (images.length !== 1 || images[0].Id !== trusted.imageId) throw new Error('verifier_image_mismatch');
  return trusted.imageId;
}

module.exports = { buildVerifier, trustedImage, sourceHash, imageKey };
