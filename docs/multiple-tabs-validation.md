# Multiple shared tabs: validation evidence

Issue: [#137](https://github.com/amadou-6e/agent-anvil/issues/137).
Implementation branch: `feat/137`, stacked on `fix/81` at `ad5bf6c` (PR #135).

## Automated regression checks

From repository/worktree root, with the locked MCP dependencies installed:

```powershell
$env:COBROWSE_DISCOVERY_DIR = Join-Path $env:TEMP ('cobrowse-tests-' + [guid]::NewGuid())
node --test tools/ui-design/cobrowse/tests
```

The temporary discovery registry keeps test records separate from real grants.
All 89 checks passed on 2026-11-07. `multiple-tabs.test.cjs` covers independent
permissions, active-tab menu/color/recording state, per-tab feedback clearing,
mode replacement, stale revocation callbacks, End on an unshared tab, tab closure,
closure during attachment, per-tab revocation and recording warnings, distinct connection files, discovery ambiguity and
continued IPC access after another grant is revoked. Existing visibility,
capability, recording, feedback, settings bridge and Hashnode tests also pass.

## Real integrated-browser check

An isolated VS Code 1.144.0 development profile on Windows opened two disposable
loopback HTML pages, A and B. The actual `createSharingUI` and `startObservation`
implementations granted View to A and Session Data to B. Authenticated status
requests reached both grants concurrently. End on active B removed only B's
connection; A's status remained reachable. Closing A removed its connection.
The local trial report recorded all three checks as passed. The implementer
visually inspected B's actual screenshot: red border, matching eye/hand/data badge
and feedback control. No account pages, cookies or exported sessions were involved.
Generated reports/screenshots/profile data stay untracked.

## Limits

This is implementer validation, not independent review or human acceptance of the
native permission prompts across tabs. The live check used different page URLs;
the existing exact-URL CDP target ambiguity guard is unchanged. Hidden tabs remain
connected but cannot be screenshotted. Memory/history limits apply per tab.
No claim is made about provider login success or changes to session-transfer policy.

## Full-review native evidence

An isolated VS Code 1.144.0 Windows trial captured actual 1440x900 native client
areas for green View, red Session Data, violet Interact, injected recording
failure, unexpected revocation, the other tab remaining shared, and End.
Recording failure was injected at the generated fixture grant boundary: evidence
of native indicator rendering, not a real transport failure. The current manifest's
menu contributions were copied into the disposable trial extension, with the real
sharing controller and fixture-only command wiring. Human consent and provider
acceptance remain separate. Captures exclude desktop outside that test window.

With two fixture tabs open, a live CDP probe reported one page target for the
selected tab, included its URL and excluded the other tab URL. This settles the
reviewer's target-scope uncertainty for this runtime, not future proposal versions.

Caller review bound the Hashnode permission notice to its exact login tab and
adapted the developer sharing trial to pin its own connection after discovery,
reconnect on mode replacement, inspect the current grant file and stop only its
fixture tab. That trial's stale tool-count assertion (10 versus the current 11)
now includes feedback. The broad native developer trial is distinct from the
seven-state capture and its outcome must be reported separately.
