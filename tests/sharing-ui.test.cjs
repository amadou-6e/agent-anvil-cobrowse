/** Supporting prompt-choice checks; native dialog/user acceptance is separately required. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chooseAccess, promptForFeedback } = require('../src/sharing-ui');

test('local desktop dictation help preserves a draft and saves only valid input on acceptance', async () => {
  for (const [platform, expected, save] of [['win32', /Win\+H/, true], ['darwin', /macOS Dictation/, false]]) {
    const handlers = {};
    const input = {
      show() {},
      hide() { handlers.hide(); },
      dispose() { this.disposed = true; },
    };
    for (const event of ['TriggerButton', 'ChangeValue', 'Accept', 'Hide']) {
      input['onDid' + event] = handler => {
        const key = event[0].toLowerCase() + event.slice(1);
        handlers[key] = handler;
        return { dispose() { delete handlers[key]; } };
      };
    }
    const vscode = {
      env: { uiKind: 1 }, UIKind: { Desktop: 1 },
      QuickInputButtonLocation: { Inline: 2 },
      ThemeIcon: class { constructor(id) { this.id = id; } },
      window: { createInputBox: () => input },
    };
    const pending = promptForFeedback(vscode, { kind: 'area', rect: { width: 40, height: 20 } }, platform);
    assert.match(input.prompt, /40 × 20/);
    assert.equal(input.buttons[0].iconPath.id, 'mic');
    assert.equal(input.buttons[0].location, 2);
    input.value = ' ';
    handlers.accept();
    assert.match(input.validationMessage, /Enter a feedback note/);
    input.value = 'Move this button';
    handlers.changeValue(input.value);
    handlers.triggerButton(input.buttons[0]);
    assert.match(input.prompt, expected);
    assert.match(input.prompt, /40 × 20 CSS px\)\. Shared with connected agents\./);
    assert.equal(input.value, 'Move this button');
    if (save) handlers.accept();
    else input.hide();
    assert.equal(await pending, save ? 'Move this button' : undefined);
    assert.equal(input.disposed, true);
    assert.deepEqual(handlers, {});
  }
});

test('unsupported platforms and hosts without inline buttons use the typed prompt', async () => {
  for (const [platform, env, inline] of [
    ['win32', { uiKind: 1, remoteName: 'ssh-remote' }, 2],
    ['darwin', { uiKind: 2 }, 2],
    ['linux', { uiKind: 1 }, 2],
    ['darwin', { uiKind: 1 }, undefined],
  ]) {
    const vscode = {
      env, UIKind: { Desktop: 1 },
      QuickInputButtonLocation: inline === undefined ? undefined : { Inline: inline },
      window: { showInputBox: async options => {
        assert.equal(options.prompt, 'Describe the problem with button “Save”. Shared with connected agents.');
        assert.equal(options.validateInput('x'.repeat(4001)), 'Use at most 4000 characters.');
        return 'Typed feedback';
      } },
    };
    assert.equal(await promptForFeedback(vscode, { element: { tag: 'button', label: 'Save' } }, platform), 'Typed feedback');
  }
});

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
