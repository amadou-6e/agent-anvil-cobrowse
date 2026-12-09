/** Owner-only feedback creation, retention and cancellation regressions. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { FeedbackHistory } = require('../src/feedback');
const { SharedBrowser } = require('../src/browser');
const { capabilities } = require('../src/permissions');

test('feedback reads are incremental, bounded, non-acknowledging and available in View', () => {
  const history = new FeedbackHistory();
  assert.throws(() => history.add({}, ' ', {}), /invalid_text/);
  for (let i = 0; i < 22; i++) history.add({ element: { tag: 'button' } }, 'Problem ' + i, { recording: false, events: [] });
  assert.equal(history.list().feedback.length, 20);
  assert.equal(history.list().historyGap, true);
  assert.equal(history.list(21).feedback[0].note, 'Problem 21');
  assert.equal(history.list(21).feedback.length, 1);
  assert.throws(() => history.list(-1), /invalid_event_reference/);
  assert.ok(capabilities('read_only').includes('feedback'));
  assert.ok(!capabilities('read_only').includes('mark_feedback'));
  history.clear();
  assert.equal(history.list().feedback.length, 0);
});

test('native feedback saves sanitized selection and preceding context without enabling recording', async () => {
  const browser = new SharedBrowser({ url: 'https://example.com' }, 'read_only', () => {});
  browser.evaluate = async () => {};
  const pending = browser.markFeedback(async () => 'Fix this button');
  browser.feedbackSelection({ title: 'Example', element: { tag: 'button', label: 'Save' }, rect: { x: 10 }, html: 'secret' });
  assert.equal(await pending, true);
  const result = await browser.perform('feedback', { after: 0 });
  assert.equal(result.feedback[0].note, 'Fix this button');
  assert.equal(result.feedback[0].html, undefined);
  assert.deepEqual(result.feedback[0].context.events, []);
  assert.equal(browser.history.active, false);
});

test('cancel, navigation and revocation cannot publish late feedback', async () => {
  for (const reason of ['cancel', 'navigate', 'revoke', 'delete']) {
    const browser = new SharedBrowser({ url: 'https://example.com' }, 'read_only', () => {});
    browser.evaluate = async () => {};
    let finishPrompt;
    const pending = browser.markFeedback(() => new Promise(resolve => { finishPrompt = resolve; }));
    browser.feedbackSelection(reason === 'cancel' ? undefined : { element: { tag: 'a' } });
    await new Promise(resolve => setImmediate(resolve));
    if (reason === 'navigate') browser.navigation++;
    if (reason === 'revoke') browser.closed = true;
    if (reason === 'delete') browser.feedback.clear();
    finishPrompt?.('Late note');
    if (reason === 'navigate') await assert.rejects(pending, /feedback_page_changed/);
    else if (reason === 'revoke') await assert.rejects(pending, /sharing_stopped/);
    else assert.equal(await pending, undefined);
    assert.deepEqual(browser.feedback.items, []);
  }
});

test('deleting click history removes note context including a note submitted after deletion', async () => {
  const browser = new SharedBrowser({ url: 'https://example.com' }, 'read_only', () => {});
  browser.evaluate = async () => {};
  browser.history.events = [{ sequence: 1, label: 'PRIVATE_CLICK_LABEL', status: 'captured', image: { data: 'pixels' } }];
  browser.history.sequence = 1;
  let finish;
  const pending = browser.markFeedback(() => new Promise(resolve => { finish = resolve; }));
  browser.feedbackSelection({ element: { tag: 'button' } });
  await new Promise(resolve => setImmediate(resolve));
  browser.history.clear();
  finish('Owner note');
  await pending;
  assert.ok(!JSON.stringify(browser.feedback.items).includes('PRIVATE_CLICK_LABEL'));
  const result = await browser.perform('feedback');
  assert.deepEqual(result.feedback[0].context.events, []);
  assert.equal(result.feedback[0].context.historyGap, true);
  assert.equal(result.feedback[0].note, 'Owner note');
});

test('notes resolve only preceding retained clicks and never copy screenshots', async () => {
  const browser = new SharedBrowser({ url: 'https://example.com' }, 'read_only', () => {});
  browser.evaluate = async () => {};
  browser.history.events = [{ sequence: 1, label: 'Before', image: { data: 'pixels' } }];
  browser.history.sequence = 1;
  const pending = browser.markFeedback(async () => 'Note');
  browser.feedbackSelection({ element: { tag: 'button' } });
  await pending;
  browser.history.events.push({ sequence: 2, label: 'After' });
  let result = await browser.perform('feedback');
  assert.equal(result.feedback[0].context.events.length, 1);
  assert.equal(result.feedback[0].context.events[0].label, 'Before');
  assert.equal(result.feedback[0].context.events[0].image, undefined);
  browser.history.clear();
  result = await browser.perform('feedback');
  assert.deepEqual(result.feedback[0].context.events, []);
});

test('area feedback retains geometry but drops supplied element text and HTML', async () => {
  const browser = new SharedBrowser({ url: 'https://example.com' }, 'read_only', () => {});
  browser.evaluate = async () => {};
  const pending = browser.markFeedback(async selection => {
    assert.equal(selection.kind, 'area');assert.equal(selection.element, undefined);return 'Align this area';
  });
  browser.feedbackSelection({ kind: 'area', rect: { x: 12, y: 40, width: 200, height: 90 }, element: { label: 'PRIVATE' }, html: 'PRIVATE' });
  assert.equal(await pending, true);
  const item = (await browser.perform('feedback')).feedback[0];
  assert.equal(item.kind, 'area');assert.deepEqual(item.rect, { x: 12, y: 40, width: 200, height: 90 });
  assert.equal(JSON.stringify(item).includes('PRIVATE'), false);
});

test('invalid area geometry never opens the note prompt or saves feedback', async () => {
  for (const rect of [{ x: NaN, y: 0, width: 10, height: 10 }, { x: -1, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: 3, height: 10 }, { x: 0, y: 0, width: 1e9, height: 10 }]) {
    const browser = new SharedBrowser({ url: 'https://example.com' }, 'read_only', () => {});
    browser.evaluate = async () => {};
    const pending = browser.markFeedback(async () => { assert.fail('invalid area reached note prompt'); });
    browser.feedbackSelection({ kind: 'area', rect });
    assert.equal(await pending, undefined);assert.equal(browser.feedback.items.length, 0);
  }
});

 test('area capture excludes selection UI, precedes prompt, and reports failures without losing notes', async () => {
  for (const fail of [false, true]) {
    const browser = new SharedBrowser({url:'https://example.com'},'read_only',()=>{}),order=[];
    browser.evaluate=async (_fn,args)=>{if(args[1])order.push('remove');};
    browser.captureFeedbackArea=async rect=>{order.push('capture');assert.equal(rect.width,200);if(fail)throw Error('no image');return {mimeType:'image/png',data:'YQ=='};};
    const pending=browser.markFeedback(async ()=>{order.push('prompt');return 'Area';});
    browser.feedbackSelection({kind:'area',rect:{x:10,y:40,width:200,height:80}});await pending;
    const note=(await browser.perform('feedback')).feedback[0];
    assert.deepEqual(order.slice(0,3),['remove','capture','prompt']);
    assert.equal(note.imageStatus,fail?'unavailable':'captured');assert.equal(note.image?.data,fail?undefined:'YQ==');
  }
 });
 test('area crop maps viewport coordinates to scaled PNG pixels without CDP clip and rejects layout changes', async () => {
  const {PNG}=require('pngjs');
  for(const scale of [1,2]){
    const browser=new SharedBrowser({url:'https://example.com'},'read_only',()=>{});browser.documentState=async()=>({});
    browser.evaluate=async()=>({width:400,height:300,scrollX:0,scrollY:100});
    const source=new PNG({width:400*scale,height:300*scale});
    for(let y=40*scale;y<120*scale;y++)for(let x=10*scale;x<210*scale;x++){const i=(y*source.width+x)*4;source.data[i]=240;source.data[i+3]=255;}
    browser.captureViewport=async()=>({mimeType:'image/png',data:PNG.sync.write(source).toString('base64')});
    const image=await browser.captureFeedbackArea({x:10,y:40,width:200,height:80}),crop=PNG.sync.read(Buffer.from(image.data,'base64'));
    assert.equal(crop.width,200*scale);assert.equal(crop.height,80*scale);assert.equal(crop.data[0],240);assert.equal(crop.data.at(-4),240);
    await assert.rejects(browser.captureFeedbackArea({x:390,y:40,width:200,height:80}),/feedback_capture_unavailable/);
    let n=0;browser.evaluate=async()=>({width:++n===1?400:399,height:300});
    await assert.rejects(browser.captureFeedbackArea({x:10,y:40,width:200,height:80}),/feedback_capture_unavailable/);
  }
 });
 test('feedback image budget evicts pixels without discarding notes and clear removes all images',()=>{
  const history=new FeedbackHistory();for(let n=0;n<10;n++)history.add({kind:'area',imageStatus:'captured',image:{mimeType:'image/png',data:'a'.repeat(1024*1024)}},'Note '+n,{events:[]});
  assert.equal(history.items.length,10);assert.equal(history.items[0].imageStatus,'evicted');assert.equal(history.items[0].image,undefined);
  assert.ok(JSON.stringify(history.list()).length<9*1024*1024);history.clear();assert.deepEqual(history.list().feedback,[]);
 });
