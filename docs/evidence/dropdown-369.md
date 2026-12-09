# Dropdown interaction validation - issue #369

## Scope and inspected contracts

Issue [#369](https://github.com/amadou-6e/agent-anvil/issues/369) owns this
additive interaction change. Base: `1743f6c0` (`origin/main` at branch creation).
The governing local contract is [Interfaces / Dropdown interaction](../interface.md#dropdown-interaction-369)
and the [agent workflow](../agent-connection.md#selecting-dropdown-choices-369).
No CoBrowse project specification or UI geometry artifact is changed. The shared
spec-linked PR procedure was inspected at specs revision
`309cbd95cc00b5ae8067c7d4dce2c501bd3156a3`; it supplies contributor procedure,
not Laomedo product requirements for this tool.

Claude's read-only design consultation recommended popup-priority refs, bounded
keys with focused-delivery checks, and native setter/events with explicit
synthetic semantics and retained-value readback. Implementation review is recorded
on the PR against its exact head; design consultation alone is not code approval.

## Repeatable checks

From `tools/ui-design/cobrowse`, using Node 24.22.2 and the locked dependencies:

```powershell
node --test tests/dropdown.test.cjs tests/dropdown-contract.test.mjs tests/click-target.test.cjs
node --test tests/*.test.cjs tests/*.test.mjs
git diff --check
```

Full suite: **287 passed, zero failed/skipped**. Existing click guard, target
settling, permission, navigation and capture tests were retained. New tests cover
strict schemas shared by MCP/REST, real authenticated IPC mode denial/admission
and metadata-only audit, bounded CDP key mapping/release, wrong focus/delivery,
stale refs, sensitive controls, controlled reset receipts and guard cleanup.
Assertions remain in the scenario tests; every case owns fresh state. No paid
model calls or personal browser operations are part of these tests.

## Native integrated-browser evidence

An isolated VS Code **1.147.0** profile loaded the branch implementation and
[generated fixture](../../tests/fixtures/dropdown.html). A fresh MCP stdio client
used only this trial's private discovery directory. Existing owner windows and
the live private-repository flow on port 17867 were not modified.

Observed outcomes:

- Two complete custom-dropdown click cycles selected **Generated skill two**
  through fresh refs, trusted CDP clicks and matching-target receipts. The canvas
  uses `transform: scale(.72)`; its listbox is portalled outside the canvas.
- Open options were prioritized despite 150 decoy buttons, with explicit
  truncation. Hidden ARIA, inert and transparent controls were absent from refs.
  A disabled custom option was exposed as disabled and refused on click.
- ArrowDown, Tab and Enter operated the combobox with verified trusted key delivery.
  Enter on a text field submitted the generated form and flagged possible side effects.
- Native selection reached the main-world change listener once, selected the
  expected value and returned `trusted_input:false, retained:true`.
- Disabled optgroup, duplicate value, multiple select and disabled fieldset
  selection were refused. A controlled reset returned `retained:false`.
- A control stealing focus into a password input was refused without keyDown.
  Stale refs and active login-progress overlays were refused for the new tools.

Credential-free page screenshots of the popup and selected states were inspected
locally and supplied to the independent reviewer. Generated screenshots and raw
runtime data remain private, outside tracked files. This is functional fixture
evidence, not approval of a new product layout.

## Limits and unresolved blockers

**None observed** in the scoped generated workflow. No iframe/shadow-root traversal,
multi-select, arbitrary key chords or trusted native-select click simulation is
added. Synthetic selection readback is bounded to 150 ms and cannot certify later
application effects. Keyboard/select calls have request-audit entries but no
new dedicated per-action event screenshot. Real private Skill selection/file-viewer
acceptance remains separate and **was not claimed or tested here**.


## Focused correction C369-1

The first independent review at `41c46508` approved docs/visuals but blocked code:
a native select could already have changed before its readback failed. The fix
preserves `action_dispatched` with `retained:"unknown"` and allowlisted
`readback_error`; it never repeats the change or exposes raw protocol details.
Regression cases cover unavailable controls, navigation/loading, revocation,
timeout and unknown/raw errors. Native generated controls that disable or replace
themselves on change both return unknown retention after exactly one change.
Optional C369-2/3/4 remain documented limits (transparent overlays, permanent-list
budget and concurrent owner key input); they are not claimed as fixed.
