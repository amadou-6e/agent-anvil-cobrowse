/** Supporting prompt-choice checks; native dialog/user acceptance is separately required. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chooseAccess } = require('../src/sharing-ui');

test('the permission picker offers three capabilities and End; cancellation grants nothing', async () => {
  for (const [choice, expected] of [[0, 'read_only'], [1, 'interact'], [2, 'session_data'], [3, 'none'], [-1, undefined]]) {
    let prompt;
    const vscode = { window: { showQuickPick: async (items, options) => {
      prompt = options.title;
      assert.deepEqual(items.map(item => item.label), ['View', 'View & Interact', 'View & Interact & Session Data', 'End']);
      assert.match(items[2].detail, /credentials and site storage on every site/);
      assert.match(items[2].detail, /including identity providers/);
      assert.match(options.placeHolder, /^https:\/\/example.org/);
      return items[choice];
    } } };
    assert.equal(await chooseAccess(vscode, { title: 'Test page', url: 'https://example.org/' }), expected);
    assert.equal(prompt, 'CoBrowse permissions');
  }
});


test('shared-tab picker explicitly exposes inheritance while keeping End last',async()=>{
 for(const enabled of [false,true]){
  const vscode={window:{showQuickPick:async items=>{assert.equal(items.at(-1).mode,'none');assert.equal(items[3].mode,'inherit_children');assert.match(items[3].label,enabled?/Disable/:/Inherit/);return items[3];}}};
  assert.equal(await chooseAccess(vscode,{url:'https://example.org'},'session_data',enabled),'inherit_children');
 }
});


test('inheritance detail names only the currently granted capability',async()=>{
 for(const [mode,label] of [['read_only','View'],['interact','View & Interact'],['session_data','View & Interact & Session Data']]){
  const vscode={window:{showQuickPick:async items=>{assert.equal(items[3].detail,'Inherit: '+label+'. Child activity is recorded automatically.');return undefined;}}};
  await chooseAccess(vscode,{url:'https://example.org'},mode,false);
 }
});
