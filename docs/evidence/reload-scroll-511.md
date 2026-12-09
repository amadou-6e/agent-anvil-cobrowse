# Reload membership and pinned-toolbar evidence (#511)

Base: `0324701155e4b5b7c1f1af5b7c9bc1294496a34e`. Tests use credential-free generated pages and isolated profiles, not owner browser tabs. This report describes the implementation committed with this file; the PR records exact tested/reviewed revisions.

## Automated checks

Node24.22.2, from `tools/ui-design/cobrowse`:

```powershell
node --test tests/*.test.cjs tests/*.test.mjs
git diff --check
```

336 passed, zero failed/skipped. Fifteen membership cases exercise exact identity/custom name across host reconstruction; same-URL replacement and ambiguous/failed targets; detach/close and late results; disposal; encrypted cross-window mutations/schema rejection; startup deadline and later explicit assignment; four-probe concurrency; two-second timeout cleanup; temporarily unavailable reservation without losing the saved mapping. Existing permission, history, activation, click and duplicate tests remain unchanged. The initial sandbox run could not create transport discovery files; the authorized local run passed without weakening assertions.

## Native VS Code 1.147.0

The public BrowserTab exposes URL/title/icon/startCDPSession/close, without a public native ID. An isolated experiment compared metadata around Reload Window: telemetry sessionId changed; the one scoped page target ID did not. The implementation uses only that exact page identity, never URL/title matching or page content.

Two generated tabs with the same exact URL were assigned to separate named sessions (duplicate opt-out only in this fixture). One had a custom label and a live synthetic Interact grant before reload. Across two consecutive real Reload Window operations:

- Both tabs returned to the correct separate sessions; custom label survived.
- Exactly two native tabs remained; no opening, URL navigation or duplicate repair was used for restoration.
- Both restored records had no sharing grant. Membership did not reactivate recording or automatic access.

For the negative comparison, the same saved identity index and retained pages were handed to the prior workspace UI at `7765f88a`: both native tabs remained present but neither recovered session membership. This is a controlled comparison with the new index supplied to the old UI, not a claim that the old version wrote that index.

The native11-case toolbar matrix passes: existing percentage/fixed/dynamic/viewport-root, transient overlap/recovery, app/fixed replacement, negative-margin and root-overflow cases plus document and sticky scrolling. Each document case checks eight scroll positions from0to2000px, bar top0within0.5px, top-row hit testing, unchanged scrollingElement, scrollIntoView anchor placement and complete cleanup. Shared screenshots show the bar and frame below it while document content changes. Existing nested-scroll and changing-capture checks pass.

The new scrolling assertions against the prior browser implementation fail after100px: toolbar top=-100 and the top-row hit is no longer CoBrowse. A concurrent native comparison initially sampled a dynamic header before the background layout frame ran; its assertion was retained and changed to a bounded geometry wait. The isolated final rerun passed the full matrix and both reloads. No runtime workaround or assertion removal was used for that recovered fixture timing failure.

## Design and visual evidence

The editable compact-B Draw.io study has an added pinned-scroll state. It was exported temporarily and inspected at full-page scale; an overlapping annotation was moved before implementation. Generated native captures for document and sticky scrolling, route replacement and conflict recovery are supplied privately to independent visual review. Exports and raw native operational artifacts are ignored, not committed. No new toolbar color/icon redesign is included.

## Limits

This restores membership for a retained native target through workbench reload. A full application/browser restart that replaces page IDs is not guessed from a URL and can remain unconnected. Earlier installations cannot reconstruct an index they never saved. Unavailable/ambiguous targets fail safely with a notice. Probes are metadata-only, bounded to four concurrent calls/two seconds per attempt/two attempts per membership decision; automatic restoration eligibility starts during the first15seconds. Explicit later session assignment can save a new mapping. The encrypted index is capped at1000entries/256KiB, prunes entries older than30days and renews live mappings every12hours. End access and close revoke mappings; clear-history retains membership.

The website retains its scrolling element. Normal scrolling content passes beneath the opaque36px control band; anchors use scroll-padding. Unsupported root transforms, fullscreen/top-layer or genuine geometry conflicts retain the native-control fallback. The page can alter injection; this is not a native browser viewport contribution or a guarantee for every website. No owner window restart or installation is included in these checks.

## Focused review correction

Independent implementation/documentation/visual review approved the initial head741cdad7 with no blockers. Optional C511-1 was corrected: End access revokes the grant first and awaits durable index deletion before moving membership; busy locks receive bounded asynchronous retry, terminal storage failure retains membership with an explicit retry error. Unknown unassigned targets no longer rewrite an unchanged index (C511-3). Recovery and metadata-receipt wording were clarified. Three added tests cover busy/terminal deletion, no-op writes and protocol-response timeout disposal. The last test rejects the C511-2 unhandled-rejection hypothesis: Promise.race already attaches rejection handlers, and Node’s test runner reports no unhandled rejection after connection disposal. Full333tests pass. Original toolbar runtime/layout is unchanged, so the independently inspected native11case/visual evidence is retained. A fresh corrected native End access plus two-reload trial separately exercises the changed membership path.

The corrected native trial observed exactly three index-deletion attempts after two injected ELOCKED failures, an unassigned tab, no grant and no remaining mapping, then two successful reloads after reconnection. Its first fixture attempts selected the wrong editor (and then an incorrect indexed command); the final fixture uses the existing real indexed native command and asserts the exact active browser before invoking End access. These were isolated test setup failures; no product checks were removed.

## Exhausted identity recovery (C511-9)

The first focused recheck required a correction: a detach retry must not remain stuck after automatic identity attempts are exhausted. Explicit End access now performs one fresh bounded lookup; missing entries receive the same safe path. Still-unavailable metadata gives truthful page-recovery/close guidance while access stays revoked and membership stays unchanged. `afterDetach` clears write suppression even if the state move throws (C511-10); historical heading wording was clarified (C511-11). Three new unit cases cover exhaustion followed by failed and successful explicit retries, a missing entry and suppression cleanup. Full336tests pass.

A separate native1.147 trial started a real generated shared tab, then injected three metadata-start failures (initial discovery plus two attempts after session assignment) through the real startup/backoff path. Restoring the native API and invoking End access caused attempt4, removed membership, revoked the grant and left no saved mapping. The metadata failures are fixture injection; the recovery lookup, grant revocation and owner command are real native operations. Existing layout and two-reload evidence remains unchanged.
