# Standalone CoBrowse integration

Owning issue: [207](https://github.com/amadou-6e/agent-anvil/issues/207).
Base: main at fdff6fea7948b6a3dc3b939099c607478b95417a.

## Included work

- Independent multi-tab grants and owner-only history inspection from #138.
- Opt-in verified browser-child inheritance from #143.
- Session/workspace design and native tree/sidebar/inspectors from #146/#148.
- Explicit agent window opening from #180.
- Runtime toolbar/status icons and redundant endpoint-button removal from #188/#192.
- Agent sharing handoff and bounded load diagnostics from #200/#205.

The main-based extraction removes the original stack dependencies rather than
merging their unrelated ancestor changes. Source commits and historical review
records remain available on their original branches. This is an extracted
integration, not a claim that each original PR was merged unchanged.

## Explicit exclusions

No changes from the settings app or new saved-profile/settings bridge are included.
Provider-specific changes from #82/#135/#155 and broader lifecycle work #76 are
not imported. The standalone logo study #186 is excluded; selected runtime SVG
and line-art/font assets remain part of the accepted controls.

Provider implementation files (hashnode-login.js, page.js, service.js,
sharing-trial.js, verifier-image.js, egress.js and docker/relay.py) match main.
The extension entry point adds only generic workspace/window/inheritance wiring
and scopes Stop to the active tab. Its already-merged login implementation stays
unchanged. The existing login test fixture stubs the new generic window bridge so
its provider tests neither publish an endpoint nor leak an open server.

New provider profile-backend.js, profile-source.js and settings-bridge.js are
absent. No new pairing command is contributed. Browser/observation generic
navigation/history changes are extracted from the pre-login-screen revision;
no return cover or login-outcome hook is added. Transfer inspectors use a neutral
label and receive no new account adapter. The historical design can show sample
provider records; samples are not production evidence or account integration.

## Current verification

Initial standalone suite: 122 Node tests passed, zero skipped. Test totals differ
from the original stack because excluded account/profile features and their tests
are absent. Node 24.22.2; locked MCP dependencies installed without version changes.
A first fixture run leaked the newly registered bridge in the legacy VM harness;
stubbing that independent startup component restored normal test shutdown.

Native VS Code 1.144 generated-page checks passed for session creation,
View & Interact sharing, recorded click screenshots, verified child-tab grant
inheritance, and history clearing. The actual native confirmation dialog was
inspected; clearing removed retained records while preserving both browser tabs
and grants. The expanded retained image and empty state were visually inspected.
An initially hidden test window produced black screenshots; showing the generated
trial and recording a new click resolved the test setup issue. Black captures
are not counted as valid screenshot evidence.

The owner approved scoped external review. Sharing/authorization and
window-opening packets were reviewed; workspace/visual integration review is in
progress. Review corrections reset inheritance when permissions are replaced,
clear retained history locally without depending on browser readiness, and avoid
reporting a temporary blank document as a loaded destination. The corrected
standalone suite passed 126 tests, zero skipped. A real native replay additionally
found a discarded state-change event during initial child-target lookup; the
policy now queues that state change for rechecking after the lookup settles.
The fresh native replay showed two View & Interact grants in the same named
session, with Browser opener verified parent lineage and child recording off.
Source opt-in reset is separate from child-candidate cancellation. Excluded
Hashnode/settings validation sections were removed from this integration.
Claude approved implementation, documentation, static visuals and overall
integration at 4654d1d. Later non-executable documentation records that verdict;
no additional account, Docker or Marketplace acceptance is implied. No account service, Docker run or private page capture is required or
claimed for the generic sharing/workspace checks. This integration does not turn
VS Code's proposed browser API into a Marketplace-eligible stable API.
