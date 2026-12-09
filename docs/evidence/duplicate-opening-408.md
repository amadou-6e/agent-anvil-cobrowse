# Duplicate-opening prevention — issue #408

Branch `fix/408`, base `75c8dad4dd8d8882d7d3e1f25ac4ba022271d82c`.
The PR records exact tested/reviewed revisions and installation evidence.
Contract: [safe duplicate creation and cleanup](../interface.md#safe-duplicate-creation-and-cleanup-408).

## Problem and native ownership

The owner reported many stale port17885 entries. Passive diagnostics showed one
connected tab and six unassigned handles, duplicate-close acknowledgment followed
by `not_removed_within`, and failed reveals. The old native event callback called
`BrowserTab.close()` synchronously before creation necessarily completed.

Installed VSCode1.147 browser API source was inspected: the main-thread opening
awaits `editorService.openEditor`, while browser tracking publishes an open event
separately; `closeBrowserTab` disposes the input directly. The extension host can
call `_getOrCreateTab` both for the event and for the later opening receipt.
Closing during that sequence can therefore invalidate creation and leave a later
receipt referring to a removed model. This explains the risky ordering; the exact
native cause of every existing owner handle remains unconfirmed.

## Implementation and automated evidence

- Open/state callbacks only track metadata and schedule bounded deferred work.
- Native cleanup requires quiet state and known editor identities. A strict
  unique unclaimed browser/editor pair supplies cleanup-only readiness evidence
  for background tabs without storing an unverified binding.
  Uncertain, owned, shared, assigned, decided or approval-target tabs are kept.
- Close acknowledgment does not trigger reveal. Observed removal does; a missing
  removal produces one warning and no retry. Existing stale handles are untouched.
- Owner, MCP and approved-request openings serialize under one queue, with reuse
  checked after entry. Approval prompts do not hold that queue. A failed reveal
  has no replacement-opening fallback. Duplicate opt-out remains effective.

Node24.22.2 complete regression command:
`node --test tests/*.test.cjs tests/*.test.mjs`: **309 passed, zero failed/skipped**.
Coverage includes creation callback timing, binding/quiet gates, acknowledged
close without removal, readiness deadline under repeated events, protected/owned
tabs, disposal/caps, rejected-operation recovery, concurrent owner/MCP preflight
over real IPC, unchanged permissions and approval lock ordering.
The previous immediate-close assertion was replaced by a creation-safety assertion;
the settled close/removal behavior is tested in the coordinator and native trial.

## Isolated native trial

VSCode1.144.0 generated loopback page, dedicated profile/workspace/extension folder;
actual changed workspace and sharing modules loaded. **51 duplicate openings**,
including a 2.5-second server response, each settled back to **one listed tab**.
There were **zero Close calls while the opening promise was pending**. The slow
page exceeded the deliberately shorter1.5-second inspection budget; it was a
reported frame timeout, not a successful load or a native creation failure.

An initial run retained a functional background duplicate because its binding was
unknown. Strict unique unclaimed editor matching corrected that gap; the complete
51-opening run then passed. Unknown identity still intentionally preserves a tab.

The corrected source also passed the exact official **VSCode1.147.0** build:
**51** native duplicates each settled to **one** listed tab; **zero** Close calls
while an opening promise was pending. **100** CoBrowse-owned open requests reused
that one tab. With duplicate opt-out enabled, **20** additional tabs were kept
(**21** total), all with loaded inspections. The controls were closed only after
their opening promises completed. An installed-launcher startup issue was avoided
by using an isolated official archive; the installed application was not changed.
The initial and corrected runs are distinct; final-run timestamps were checked
against the preserved earlier result. Detailed final revisions are in the PR. No owner17885/17886/17888 tab was reloaded, closed or granted access. Test
profiles, raw native logs and generated artifacts are not tracked.

## Limits

This prevents the unsafe creation-time cleanup path; it does not repair old stale
handles or guarantee that VSCode cannot produce a stale handle for another reason.
Missing/ambiguous readiness preserves a functional duplicate rather than risking
creation. An unsettled native owned opening retains the shared queue; later opens
do not bypass it. No rendered geometry or styling changed; visual review N/A.

Definitive unresolved blockers for this increment: **None observed**.
