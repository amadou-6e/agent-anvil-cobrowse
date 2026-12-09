/** Give a network-disabled Hashnode worker only a private allowlisted CONNECT transport. */
async function startEgress(runtime, run, identity, imageId, signal) {
  const volume = 'anvil-state-' + identity + '-egress';
  const gateway = 'anvil-state-' + identity + '-gateway';
  run.add('volume', volume);
  const created = await runtime.run(['volume', 'create', ...run.labels, volume], '', 30000, signal);
  if (created.code) throw new Error('egress_volume_failed');
  run.add('container', gateway);
  const started = await runtime.run(['run', '--detach', '--rm', '--name', gateway, ...run.labels, '--label', 'anvil.state.trial=' + identity,
    '--init', '--user', 'pwuser', '--network', 'bridge', '--log-driver', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--pids-limit', '128', '--memory', '128m', '--cpus', '0.5', '--stop-timeout', '2', '--tmpfs', '/tmp:rw,nosuid,nodev,size=16m',
    '--mount', 'type=volume,source=' + volume + ',target=/egress', '--entrypoint', 'timeout', imageId, '--signal=KILL', '240', 'python', '/worker/gateway.py'], '', 30000, signal);
  if (started.code) throw new Error('egress_gateway_failed');
  const expression = 'import os,json; print(json.dumps({"ready":os.path.exists("/egress/proxy.sock"),"denied":json.load(open("/egress/status.json"))["denied"]}))';
  async function status() {
    const result = await runtime.run(['exec', gateway, 'python', '-c', expression], '', 10000, signal);
    if (result.code) return undefined;
    const value = JSON.parse(result.stdout);
    if (typeof value.ready !== 'boolean' || !Number.isSafeInteger(value.denied) || value.denied < 0) throw new Error('invalid_gateway_status');
    return value;
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    if ((await status())?.ready) return {
      workerArgs: ['--network', 'none', '--mount', 'type=volume,source=' + volume + ',target=/egress,readonly'],
      async denials() { const current = await status(); if (!current?.ready) throw new Error('egress_gateway_failed'); return current.denied; },
    };
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('egress_gateway_failed');
}

module.exports = { startEgress };
