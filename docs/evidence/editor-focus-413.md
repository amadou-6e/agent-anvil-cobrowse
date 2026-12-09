# Registered browser focus — issue #413

Base `9c17be86f879547a2ee98ddca1793f20036fe2f0`, branch `fix/413`.
Contract: [registered-browser association](../interface.md#registered-browser-editor-association-413).
Exact tested/reviewed revisions and install evidence are recorded in the PR.

## Observed problem and bounded conclusion

The owner's17885 browser remained registered, shared and loaded. Reveal initially
returned false immediately, then succeeded later when an association existed.
Registration is not the native editor identity. The old code required current
title equality, missed tab-group changes, and let concurrent reveal operations
interleave. These are reproduced code defects; the exact event sequence behind
the owner's earlier incident is not retained and is not claimed as established.

Native1.147 source inspection shows that full model reconciliation preserves Tab
objects by ID; ordinary title updates do not necessarily replace them. Group
moves and changed native representations must still be handled. BrowserTab has
no public focus method or native editor ID in this build. No private-ID shortcut,
CDP focus, arbitrary editor search or replacement opening was introduced.

## Regression evidence

Three new scenarios were run against the previous workspace implementation:
**three failed, zero passed**. They cover the same registered browser with a prior
native label and moved editor representation, native group changes without a
browser activation notification, and concurrent Open requests. The fixed suite
passes those cases while retaining ambiguous-title, wrong-browser activation,
failed-focus, duplicate-cleanup and sharing boundary checks.

Node24.22.2 command `node --test tests/*.test.cjs tests/*.test.mjs`:
**321 passed, zero failed/skipped**. Additional cases check five-label bounds,
address sanitization, copy/disposal, overlapping histories, coalesced stale
activation rejection, and refusing false success when no native editor exists.
The initial run exposed the latter undefined-editor shortcut; it was guarded.

## Real native before/after comparison

Official VSCode1.147.0, generated loopback pages, separate profiles, extension
directories and workspaces for baseline and fixed implementations. Three native
BrowserTabs remain open throughout; native activation commands are real.

The adapter deliberately injects a lagging native label and replacement public
Tab wrappers after a page title change. This models the missing-association path;
it is not a claim that VSCode spontaneously produced that exact lag. The fixture
then performs **30** stale-metadata focus checks and **20 actual group moves**,
plus concurrent reveal requests for all three tabs.

| Outcome | Previous code | Fixed code |
| --- | --- | --- |
| Fifty sequential focus checks | One refused/wrong active tab | All50 exact |
| Three concurrent reveals | One false | All3 true |
| Browser count |3|3|

No navigation, replacement opening or sharing change is used during recovery.
The native trial was repeated after the final exact-label safety adjustment.
Only generated pages used CDP to set their title; production Open uses no CDP.
A fixture import error was corrected before the comparison completed. Test hosts
are closed through their own controls; no owner window/tab was changed.

## Limits

Five-label history is memory-only and not a persistent identity. Ambiguous labels
remain refused. Historical matches do not save identity until verified activation;
historical active pairs stay candidates even after coalesced events. Existing exact-title
active binding retains its previous rules. Duplicate-cleanup readiness remains
separate and saves no binding. The fix does not repair an unavailable native
model, guarantee recovery for arbitrary title histories, or establish the precise
cause of every past failed click. Visual review N/A: no rendered geometry changed.

Definitive unresolved blockers for this increment: **None observed**.

The review correction removes passive historical identity claims entirely: known
prior labels remain candidates until an explicit native activation verifies them.
A stable wrong active pair is tested and cannot poison bindings. Overflow, queued
disposal and diagnostic-history privacy are also covered. The corrected native
fixture again passed all50 sequential checks and all3 concurrent reveals.
