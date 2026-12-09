/** Native inspector reads retained evidence without creating new page operations. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { startObservation } = require('../src/observation');

test('owner inspection excludes request arguments/secrets, preserves unknown identity and dies with the grant', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cobrowse-owner-evidence-'));
  let operations = 0;
  const controller = { perform: async () => { operations++; return {}; }, dispose: async () => {},
    history: { clear(){this.events=[];this.active=false;}, events: [{ sequence: 1, image: { mimeType: 'image/png', data: 'YQ==' } }], list: () => ({ events: [{ sequence: 1, status: 'captured' }] }) },
    setFollowing: async()=>{throw new Error('page_loading');},
    feedback: { notes: [{ sequence: 1, text: 'Keep this note' }], list() { return { feedback: this.notes }; }, clear() { this.notes = []; } } };
  let grant;
  try {
    grant = await startObservation({ globalStorageUri: { fsPath: root }, subscriptions: [] }, { url: 'https://example.org' }, { controllerFactory: async () => controller });
    const config = JSON.parse(fs.readFileSync(grant.connectionFile, 'utf8'));
    const send = token => new Promise((resolve, reject) => {
      let input = ''; const socket = net.createConnection(config.pipe);
      socket.on('connect', () => socket.write(JSON.stringify({ token, operation: 'type', args: { text: 'PRIVATE-ARGUMENT' } }) + '\n'));
      socket.on('data', chunk => { input += chunk; }); socket.on('error', reject); socket.on('end', () => resolve(JSON.parse(input)));
    });
    await send('wrong'); assert.equal(grant.inspect().requests.length, 0);
    assert.equal((await send(config.token)).error, 'capability_denied');
    const snapshot = grant.inspect();
    assert.equal(snapshot.requests[0].outcome, 'Denied'); assert.match(snapshot.connections[0].identity, /Unknown agent/);
    assert.equal(operations, 0); assert.ok(!JSON.stringify(snapshot).includes('PRIVATE-ARGUMENT')); assert.ok(!JSON.stringify(snapshot).includes(config.token));
    assert.equal(grant.retainedCapture(1).data, 'YQ==');
    controller.history.active=true;
    grant.clearRecordingHistory();
    assert.equal(grant.retainedCapture(1), undefined);
    assert.equal(controller.history.active, true);
    assert.deepEqual(grant.inspect().feedback.feedback, snapshot.feedback.feedback);
    assert.deepEqual(grant.inspect().requests, snapshot.requests);
    assert.deepEqual(grant.inspect().connections, snapshot.connections);
    await grant.clearHistory();assert.equal(grant.inspect().requests.length,0);assert.equal(grant.inspect().connections.length,0);assert.equal(grant.retainedCapture(1),undefined);assert.equal(controller.history.active,true);assert.equal(grant.mode,'read_only');assert.ok(fs.existsSync(grant.connectionFile));
    assert.deepEqual(grant.inspect().feedback.feedback, []);
    await grant.dispose(); assert.equal(grant.inspect(), undefined); assert.equal(grant.retainedCapture(1), undefined);
  } finally { await grant?.dispose(); fs.rmSync(root, { recursive: true, force: true }); }
});
