# Validation record

## Standalone source layout check (2026-12-09)

The CoBrowse source layout change passed **336 tests** with zero failures and
zero skips on Node 24.22.2. Run `node --test tests/*.test.cjs tests/*.test.mjs`
from the repository root after installing both locked dependency sets. The VSIX
included the relocated extension entry point and MCP dependencies, and activated
in an isolated VS Code 1.147.0 profile. See [the source layout PR](https://github.com/amadou-6e/agent-anvil-cobrowse/pull/2)
for the tested revision and package checks.


## Stale inspector and intermittent lag investigation (#311)

The owner confirmed that the empty inspector and the attached port17884 tab were
in the same window. Read-only live tab metadata confirmed membership; five calls
took approximately 66-68 ms during investigation. This rules out a current stall,
not an earlier intermittent one. No user tab, grant or editor window was restarted.

A generated reproduction confirmed a lost-update path: two sidebar render
attempts occurred before webview readiness and no current snapshot was replayed
on ready. After correction, no pre-ready message was sent and the latest snapshot
was delivered on ready. Unit cases also cover refused/rejected posts, delayed
posts, disposal, repeated ready notifications and membership added while an
inspector starts.

An isolated VS Code1.147.0 native trial reproduced Open returning success while
the browser API still reported the previous tab active. The native editor had
changed and its browser event caught up later; this is not evidence that the
window never visually switched. Corrected native checks returned success only
with the requested browser active, across ordinary tabs, same-title tabs, and a
tab moved into a second editor group. Existing group-index commands are zero
based; no index offset was introduced. Unknown/ambiguous bindings remain safe
failures rather than opening replacements.

A synthetic encrypted history of 30 records (about10.65 MB metadata) required
roughly28-54 ms per synchronous refresh. That demonstrates main-thread work but
does not establish the cause of a multi-second stall. Encryption, persistence,
policy checks and clear epochs were not changed. New runtime timing counters
separate refresh, persistence, Open and event-loop delay for subsequent episodes.
The historical long-stall cause remains an investigation gap in #311. No normal
editor restart, installation, private profile export or real-site mutation was
performed. Generated native fixtures used no sharing grants; they verify owner
navigation and rendered membership, not live recording/capture performance.

## Agent load recovery (#309)

Two isolated VS Code 1.147.0 generated-page cycles reproduced a failed native
navigation with `UNKNOWN_NETWORK_ERROR`. A fresh MCP client observed automatic
attachment refused as `load_not_ready`, queued a deliberately mistaken proposal,
observed `owner_approval_pending`, and withdrew that pending proposal. After the
local server returned HTTP 200, the client reloaded the same tab with an enabled
interactive session policy. Fresh diagnostics reported loaded; reload alone had
no session membership or sharing. A subsequent automatic attachment applied
View & Interact. Reading and screenshots verified the generated page marker in
both cycles; one native tab and its unchanged URL/ID were preserved.

The refusal and recovery were real browser/server behavior, not a simulated
grant. Unit/IPC/fresh-MCP checks separately cover denied policies, owner decisions,
in-flight authorization changes, cancellation limits and stale-document reload
diagnostics. Generated screenshots and private trial state are not committed.
No ordinary editor restart, installation or real-account site test was performed.

## Named-session request approval (#307)

An isolated native VS Code trial used a generated local page and the real sharing
implementation. An existing-tab request targeted `Laomedo Chat` while another
session was available. Clicking Review displayed that destination in the access
picker. Selecting View & Interact produced `approved`, `shared:true` and the
requested session ID. The same tab ID appeared beneath that session; there was
one browser, one picker and no navigation or reload. Full-window captures
inspected both the picker and attached sidebar state.

Regression tests exercise direct named-session approval, destination selection
when omitted, cancellation, missing destinations, removal during approval and
visible grant-failure warnings. Existing load, origin, owner-decision and race
checks remain in `browser-requests.test.cjs`. Run from the tool directory with
Node 24 and the locked root/MCP dependencies installed:

```powershell
node --test tests/*.test.cjs
```

The user's original missing-tab outcome was not reproduced in the isolated
trial. This evidence establishes the corrected direct approval path, not the
cause of that historical failure or behavior in an already-running installed
extension. No ordinary editor restart or installation was performed for this fix.

## Issue #41: native capture regression, 2026-10-30

The new-machine investigation reproduced default CDP surface capture revealing a
hidden native browser over VS Code UI. The fix uses capture-from-view with visibility
guards and retryable hidden-page refusal. See [native capture](native-capture.md)
for the inspected screenshots, current evidence and acceptance limits. The entries
below retain earlier observations and are not final owner acceptance.

## Native access-menu revision

Fifteen focused Node tests passed, including active-tab mode selection, checked
state context, no-op reselection, mode replacement and scoped End behavior. The
new extension activated, and the actual disposable editor accessibility tree
showed a **CoBrowse access** button in the integrated browser's title toolbar.
Opening that button through native automation failed with
`coordinate input geometry is unavailable`; dropdown/checkmark/notification
appearance and owner interaction are therefore unverified.

The new revision's disposable full-browser repeat failed waiting for its first
click image: delivery occurred, but the image status was `capture_unavailable`.
Earlier passing runs do not establish final-revision integration acceptance.
The live Hashnode trial was not restarted for this menu change. The draft PR
must remain unmerged pending native workflow testing and owner validation.

Version 0.0.1 established target-scoped synthetic cookie access in the real integrated browser. Version 0.0.2 adds encrypted retention, two Docker verifiers and an owner-operated Hashnode command. Read [user stories](user-stories.md) for acceptance boundaries.

Environment: Windows x64, isolated official Microsoft VS Code 1.143.1, bundled Node 24.21.0, Docker Desktop Linux/WSL2, Python Playwright 1.64.1 and Chromium 156.0.8078.4. Tests use fresh disposable profiles, real integrated browser tabs and real sandboxed Docker browsers.

Initial full synthetic run: first and replacement containers both authenticated with imported cookie/localStorage/IndexedDB state, without visiting the seed page. Encrypted files were retained and owned containers cleaned up. A subsequent real synthetic server-revocation check returned needs_login. These are actual mechanism tests, not mocked worker responses. Exact final-revision assertions, source hashes and report are retained in the local experiment evidence; final completion DOM and no-success-on-rejection checks require their recorded results.

The source passes waited Node syntax checks and VS Code diagnostics. The Docker image built from the pinned base digest. Transitive pip dependencies are not yet fully locked. No real Hashnode session transfer or identity-provider restoration has been validated yet. There is no final owner acceptance or merge authorization.

Final-revision synthetic run: both containers authenticated (2.19 s and 2.34 s), encryptedStateRoundTrip=true, completionDisplayed=true, revoked state returned needs_login, rejectedTrialOpenedNoTab=true and revocationPassed=true. These are descriptive durations, not performance acceptance thresholds. Source hashes and full credential-free results are retained in the ignored experiment's transfer-final-evidence.json.

## 0.0.3 observation tooling — 2026-10-30

Installed and reinstalled the locked official MCP SDK 1.32.2 with standalone Node
24.22.1. A real isolated VS Code integrated-browser tab was read through the
official MCP stdio client. All three tools were discovered; status and visible
text returned successfully; viewport capture returned a valid 35,775-byte PNG.
The saved synthetic screenshot was visually inspected and showed the expected
disposable probe heading and no-personal-credentials notice.

Focused IPC checks passed invalid-token rejection, cross-origin refusal,
unknown/raw-protocol operation refusal and revocation. The final operation
whitelist and connection-file failure cleanup changes received focused IPC
checks; the earlier live browser check covered the unchanged text/screenshot
operations. Source hashes and scoped evidence are retained locally in the
ignored trial's observation-evidence.json.

The synthetic Docker trial also passed both fresh-browser checks and revocation
with the observation server running. This does not validate Hashnode portability.

A machine-specific workspace MCP configuration is installed locally and excluded
from Git. The current chat has not discovered its tools. The older logged-in
Hashnode trial has not loaded the new commands or granted observation. Desktop
inspection timed out waiting for app approval. The owner's grant/revocation UI,
real Hashnode observations, agent-harness connection and final owner acceptance
remain unverified. No real account credentials were exported in this increment.

## CoBrowse naming and documentation revision

After the owner enabled observation in the restarted Hashnode trial, the official
MCP client successfully discovered three tools, read visible page text and received
a valid 138,846-byte PNG from https://hashnode.com. This is a real observation
check, not proof of interaction, credential export or same-chat tool discovery.

Version 0.0.4 adopts the CoBrowse product name and source directory. Its proposed
setup story is not an implemented installer. Existing extension/profile and
protocol identifiers are preserved. The active development host may keep the old
display name/source path until normally relaunched with the new extension path;
this rename does not itself restart it or revoke its observation grant.

Post-move check: the official MCP client using the new cobrowse source path
discovered all three tools, read Hashnode and received a valid 138,853-byte PNG.
Focused IPC tests, relative Markdown link checks and editor diagnostics passed.
Only historical changelog text retains the old source-directory path. This checks
connection continuity and documentation consistency, not the proposed setup UI.

## 0.1.0 sharing checks: 2026-10-30

The official MCP client exercised six real tools against an actual integrated
browser using only generated local HTTP pages. The recorded status is
`mechanism_verified_not_owner_accepted`. Exact module hashes, per-call durations
and checks are in the isolated profile's `sharing-check-results.json`.

| Check | Observed result |
| --- | --- |
| View reads text and captures a viewport | Passed; violet View border/caption visually inspected |
| View rejects click/type/navigation | Passed through real MCP calls |
| Stop sharing | Token file removed, old requests rejected and page marker absent |
| View + Interact | Native text insertion and click produced the expected visible result |
| Same-origin navigation | Destination loaded; violet marker restored |
| Stale references | Rejected after a new page read |
| Different-origin agent navigation | Refused |
| Owner/site origin change | Grant revoked; subsequent requests rejected |
| Explicit regrant | Access recovered on the generated page |
| Closing the selected tab | Grant revoked |
| Unrelated browser tabs | Preserved |

Actual View and View + Interact screenshots are embedded in [sharing](sharing.md).
Supporting IPC and prompt-choice tests also passed; editor diagnostics were clean.
The native tab-picker and consent/cancel UI, owner-operated Stop sharing,
unexpected-connection loss, full restart recovery and final owner validation
remain unverified. These supporting checks do not certify those paths.

### Startup remains a blocker

The first isolated host took about 77 seconds from renderer spawn to extension-host
startup and repeatedly became unresponsive before CoBrowse activation. A memory
sample showed 0.48 GB available of 15.84 GB. Low memory is a possible contributor,
not an isolated root-cause finding.

The self-test originally loaded the MCP SDK inside the extension host and hit a
Node navigator compatibility warning. It now runs the SDK client in a separate
Node process. Its subprocess launch was also corrected to preserve Node mode;
the passing run used the existing standalone Node 24.22.1 runtime.

Diagnostic trial restarts disabled unrelated Git/Copilot extensions only in that
trial, not the normal editor. Startup improved to about 15 seconds in the final
run, but VS Code still emitted its ten-second extension-host warning before
CoBrowse activated. This is not a resolved startup issue or evidence of acceptable
default-configuration performance. No owner-agreed FPS/CPU/memory/GPU or interaction
latency criteria were established. One screenshot call took about 2.9 seconds;
later one took about 0.38 seconds. These are observations, not performance acceptance.

No browser merge or complete setup acceptance is claimed. The marked disposable
page remains open for owner inspection; real account pages were not used or exported.

### Final revision and failed retests

A later run after consent-origin hardening failed when screenshot capture reached
the existing 15-second protocol deadline. A capture-from-view parameter variant
also failed and was reverted. These failures are not represented as successful
verification or fixed by extending deadlines.

That historical controller activated the approved page with Page.bringToFront before
using the standard screenshot command, and reported screenshot_timeout explicitly.
The current controller removes this activation after a report of the browser
covering other editor content and notifications. Ten focused regression tests pass;
live stacking and capture behavior on this revision remain unverified because the
configured trial has no live sharing connection.
Visible-page metadata was added for diagnosis. The subsequent full real-browser
run passed all ten recorded checks on source hashes including the final consent
guard and capture changes. The page reported visible before capture; screenshot
calls took 234 ms and 189 ms. Both actual final screenshots were visually inspected.
This observation does not isolate the earlier stall's root cause or prove that
all background/occlusion conditions are reliable.

In that same final isolated run, renderer spawn was 09:38:35.573 and extension-host
startup was 09:38:43.158, a 7.585-second interval, with no ten-second warning.
Unrelated extensions were still disabled for this diagnostic run. Earlier failures
and default-configuration/performance acceptance remain relevant; one successful
startup does not establish general reliability. Native grant/cancel/tab-selection
UI and final owner acceptance are still pending.
# Click following: 2026-10-30

The isolated integrated VS Code browser trial passed 12 mechanism checks,
including click capture/image retrieval, pause/resume, same-origin listener
restoration, deleted-image refusal and the existing sharing/revocation checks.
The generated click screenshot was visually inspected: the violet frame and
`View | Recording clicks` caption were visible. Four focused Node tests passed;
editor diagnostics and whitespace checks were clean.

Evidence is in the disposable profile's `sharing-check-results.json` and
`follow-click.png`. The report includes core source hashes. The separately tested
`follow.js` SHA-256 was
`88432ce45e3a29118cb2645ebb82d8db77b9a2381c6fa9a5ecb5f61544ff4b57`.
Clicks were dispatched through the actual browser input protocol on generated
content, not supplied by the owner. This verifies the capture mechanism, not
human attribution or the native confirmation/status-bar paths. The first launch
after the manifest edit produced no fresh report; removing its accidental BOM
and restarting produced current successful evidence.

Still unverified: owner clicks and native opt-in/cancel/pause controls, live
Hashnode capture, same-chat MCP discovery, performance against agreed thresholds,
and real user validation. Nothing is merged or claimed accepted. Cross-origin
revocation and unrelated-tab preservation passed existing tests; recording-specific
cross-origin races and browser-crash cleanup still need end-to-end validation.

# Reliability revision after Claude review

Eight focused Node tests pass, including transient URL blocking without consent
revocation, marker recovery, redaction, IPC contention and page timeouts. The final
generated-content integrated-browser trial passed all 13 mechanism checks, including
isolated binding invisibility, capture across pause/resume and navigation, deletion,
read-only enforcement and revocation. All nine runtime source hashes in that report
matched the files on disk. Viewport screenshots took 287 ms and 256 ms in that run;
these observations do not establish owner-agreed performance acceptance.

The raw-session page-evaluation probe returned false in this environment. Explicit
page-target attachment remains; exact URL matching fails closed rather than guessing
between similar tabs. Short retries accommodate tab/target synchronization, but
redirect/SPA and duplicate-target coverage still require further real-path testing.
An obsolete plain-text error assertion was corrected for structured errors; the
earlier failed runs remain failures, not evidence for final acceptance.

Live Hashnode was deliberately left on its earlier loaded revision to preserve
the draft. Its MCP grant and recording indicator were observed, but no owner-click
event was delivered during these checks. Final-revision Hashnode testing, native
permission/control paths, crash recovery and owner validation remain pending.

# Current pilot checkpoint

The subsequent owner-click check passed on the loaded Hashnode revision: the
owner clicked Published and Archived, and the agent retrieved both corresponding
screenshots showing the selected tabs and their content. An additional earlier
Drafts-heading click was also recorded. Sequences were ordered, each image arrived
roughly half a second after its click, and no history gap or binding rejection
was reported. These were real owner actions, distinct from the earlier agent click.
The final cleanup/status patches still require loading and owner validation;
this observation does not accept every user story or authorize merging.

The source review verdict for `reliability-final-2` was PROCEED, with two medium
cleanup/status fixes requested before owner validation. Those fixes were applied:
cleanup steps are independent, and an intentional pause is not labelled a page
error. Transient lost contexts also clear the context cache and return retryable
`page_loading`; recording-script failures are distinct from marker failures.
Fourteen focused tests pass. Visual review remains incomplete.

After the owner saved and closed the Hashnode trial, it was relaunched on the
updated isolated-world build with the same profile. Live status and page reads
confirmed authenticated Hashnode, sharing, recording and zero rejected bindings.
An agent click on **All drafts** produced exactly one event, labelled
`agent_suspected`, with `devicePixelRatio: 2` and `navigatedBeforeCapture: true`.
Its retrieved image showed a loading screen; a subsequent read confirmed the
Drafts page loaded. This validates that agent-driven path, not owner-click capture.
The last two small cleanup/status fixes were applied after that live launch and
have not yet been loaded into Hashnode. No owner validation or merge is claimed.

The fresh credential-free profile `cobrowse-final-recovery-profile-001` passed 15
checks before those last small fixes, including exactly one event per click,
SPA navigation flags and Stop during navigation. The final repeat also passed all
15 checks, with all nine runtime source hashes matching current files. The test
helper was corrected to keep mouse-down and mouse-up in one debugging session;
earlier zero-delivery failures used separate sessions and remain failed runs.
Earlier reports under `cobrowse-sharing-profile-001` are historical evidence.

## Browser proposals and port identifiers (#255)

An isolated native host loaded the production workspace/sharing/window-bridge modules with generated localhost pages, two servers named Langflow, and sample sessions. An IPC browser proposal appeared highlighted, without a new tab/grant. Selecting it expanded its inspector fields and Review action. The actual native QuickPick then selected Interact and the destination session; polling returned approved/shared:true with exact mode/session, followed by successful read_page and screenshot. A fresh host repeated this on final implementation source. Final pending-list, inspector and granted browser screenshots were visually inspected; exports remain temporary and untracked. The current editor was not installed/restarted and no accounts were used.

Automated checks cover no-open submission/cancel/decline, owner override of requested mode/session, one-opening failure receipts, concurrent review/disposal, validation/limits, loopback port labels and a fresh MCP SDK client discovering guidance and queuing/polling requests. These fixtures do not establish real-account acceptance or full assistive-technology support. Independent review remains pending scoped disclosure approval.

### Review correction: redirect consent and request selection

At e5575fb, the complete Node24 suite passed 163 tests. The native owner-approved cross-port redirect returned opened_unshared/shared:false with access_not_applied=site_changed and the actual destination origin; only the earlier same-origin grant remained discoverable. Same-origin approval/read/screenshot still passed. Claude independently inspected the result and native image and verified S-1 fixed, with implementation/specification/visual APPROVE across the complete review packets. Pending counts and the Review text action were also verified. A later focused change makes active unassigned browsers reveal their own Open / not connected row, with a regression test; the empty-host test now checks the actual webview welcome renderer rather than unused native viewsWelcome metadata. Final tested/reviewed revision is recorded in the PR.

## Pilot native capture load test (#311, November 20)

Tested runtime: fix/311 at `9b303cc5016e538de0d9034475f414090df949b4`,
VS Code 1.147.0, Node 24.22.2 MCP adapter. An isolated generated localhost page
used production sharing, automatic recording, encrypted persistence and window
bridge modules, with the inspector open and the browser in the background.
No working editor was restarted or reloaded; no private history or grants changed.

| Phase | Duration | IPC samples | IPC p95 / max | Clicks succeeded | Screenshots succeeded / attempted |
| --- | --- | --- | --- | --- | --- |
| Idle | 9.7 s | 56 | 65.6 / 66.2 ms | 0 | 0 / 0 |
| Overlapping clicks/screenshots | 65.3 s | 379 | 65.7 / 79.4 ms | 1 | 6 / 12 |
| Same, with 30 synthetic retained records (~10.65 MB metadata) | 65.1 s | 372 | 86.0 / 169.4 ms | 2 | 5 / 12 |
| Sequential click, 700 ms wait, screenshot; retained history | 48.9 s | 277 | 95.7 / 211.6 ms | 10 | 8 / 10 |

Concurrent phases each returned four `screenshot_timeout` failures. The other
screenshot failures and one click failure per concurrent phase were explicit
`observation_busy` responses, consistent with the single-operation guard. Click
loops stopped at their first error: these are not completed 20-click burst tests.
The sequential control had no parallel direct-screenshot loop and still returned
two screenshot timeouts. Automatic click-image recording remained active and can
overlap direct screenshots. All 13 recorded clicks across the test ended with
`captured` status and no reported history gap.

Window IPC remained responsive during the capture failures. Across all phases,
maximum measured refresh was 178.1 ms, persistence 163.7 ms, and event-loop delay
195 ms (cumulative counters). These measurements establish synchronous overhead,
but do not explain the much longer capture waits. The screenshot error maps to
the 15-second CDP request timeout; failed-request durations were not individually
logged. Successful captures in the first overlapping phase took 131?1130 ms.

Conclusion: capture-path timeouts reproduced while window discovery stayed
responsive; a global extension-host freeze was not reproduced. This does not
identify the original user's historical stall or the underlying native/CDP cause.
No protocol request/response timeline, per-stage storage tracing, continuous
notification observation or live DOM assertion of inspector freshness was taken.
The next diagnostic should correlate each capture's CDP send/reply/timeout with
automatic recording and native browser visibility/notification state. Generated
scripts, raw timings and screenshots remain ignored under `.local/cobrowse311-load`.

## Sustained capture and recording load test (#311, November 20)

The owner rejected the ten-click pilot as insufficient. The subsequent sustained
study used the same production runtime revision `9b303cc`, VS Code 1.147.0 and
Node 24.22.2, with real sharing, recording and encrypted persistence in an isolated
native host. Thirty synthetic retained records added approximately 10.65 MB of
metadata. A metadata-only protocol wrapper recorded capture start/end, caller,
visibility and concurrent capture count without changing timeouts or serialization.
The helper also attached a separate input/debugging session to the generated page.

[Sanitized structured evidence (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-11-20-sustained-load.json) records
all phase totals, latency distributions, timeout intervals and incremental gaps.
The six measurement phases lasted 597.2 seconds in total, with 3,129 window IPC
samples. They produced **1,330 actual page increments and 1,330 recording sequence
increments**, excluding three pilot clicks.

| Workload | Actual clicks / recorded events | Direct screenshots | Window IPC p95 / max |
| --- | --- | --- | --- |
| Mixed native/agent, visible block 1 | 285 / 285 | 11 success, 9 busy | 190.4 / 294.5 ms |
| Mixed native/agent, background block 2 | 279 / 279 | 11 success, 9 busy | 187.8 / 258.4 ms |
| Mixed native/agent, background block 3 | 275 / 275 | 13 success, 7 busy | 195.0 / 348.0 ms |
| Mixed native/agent, visible block 4 | 291 / 291 | 13 success, 7 busy | 175.6 / 355.1 ms |
| Agent-only, visible | 100 / 100 | 20 success, no errors | 113.0 / 193.1 ms |
| Agent-only, background | 100 / 100 | 13 success, 7 timeouts | 110.4 / 209.7 ms |

Mixed blocks sent 1,000 native mouse-command pairs and attempted 200 MCP clicks
(fresh page read before each), with 163 successful MCP responses. Those are input
acknowledgements, not 1,163 proven delivered clicks: simultaneous pointer streams
can interfere. Only the observed page/sequence delta of 1,130 is counted. This
limitation motivated the additional 200 agent-only attempts. Each agent-only
phase completed all 100 clicks with exact page/event agreement, no other pointer
input, 700 ms pacing, and one serial direct screenshot after every fifth click.
Recoverable failures were retained and did not stop subsequent attempts.

Seven direct background captures timed out after 14,999?15,015 ms. Five had no
other capture overlapping anywhere in their complete wait interval, not merely
none at dispatch. The other two overlapped a recording capture. No visible or
mixed-block capture timed out. All 620 automatic recording capture calls returned
success; the bounded queue explicitly skipped another 713 images under the mixed
burst (these counts include the three pilot clicks). This does not mean all
1,333 event screenshots were retained; live history and pending captures are bounded.

Five incremental event polls in mixed blocks reported gaps after busy responses
delayed retrieval beyond the 20-event history window: 51 events were evicted
before that consumer read them. Metadata sequence/page counts still agreed.
Agent-only control reads deliberately reused their initial sequence and their
later historyGap flags are ordinary retention evictions, not additional missed
incremental polls. No event-retrieval reliability pass is claimed for the bursts.

Across the study, maximum measured refresh was 205.2 ms, persistence 204.5 ms and
event-loop delay 213 ms. These costs and the 355.1 ms maximum window IPC response
do not explain the 15-second capture waits. The observation busy guard can reject
other page operations, including metadata-only event reads, while a screenshot
waits. Thus this reproduces a capture-path stall with a responsive window bridge,
not a global extension-host freeze.

Claude inspected the complete helper and both drivers, the analysis and summary,
prepared timeout evidence, capture code and selected scheduling/busy source. It
agreed the failure is associated with background capture and overlap is not
necessary. Its consultation did not inspect the complete raw timelines or images
and does not approve a product fix. Full interval-overlap checks were also derived
locally from the raw trace. A possible lack of compositor frames on an idle hidden
page remains a hypothesis; the mixed background workload kept changing the page
and did not time out. A controlled idle-versus-changing background comparison is
the next diagnostic, rather than assuming serialization fixes this.

Limits: one generated page, fixed phase order, a helper CDP session and timing
wrappers, synthetic history, and notifications sampled only at phase boundaries
(zero toasts/dialogs). The visible/background conditions concern editor selection,
not a minimized window. No private reported episode, heavy application DOM,
long-term production use or repeated native Open-button stress is certified.
Runtime is unchanged; no working-window restart/reload, install, user grant change
or issue edit was performed. Issue #311 remains incomplete for the underlying
capture cause and full backend-stall acceptance.

## Background capture repair: repeated acceptance (#311, November 20)

Runtime `f1e4b1cd5b1830d868ea0c7c0f251cf5ae0e27fc` repairs the reproduced
idle-background wait using a temporary, target-scoped frame source. The actual
production controller uses 1x1 discarded PNG screencast frames; returned images
remain full-resolution page-surface viewport PNGs. Retained events, images and
feedback bypass only the exclusive CDP-operation lock, after normal authorization
and liveness checks. Other page operations still return busy under contention.

[Structured before/after evidence (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-11-20-capture-repair.json) records
phase metrics and source hashes. A fresh isolated VS Code 1.147.0 host loaded the
real production modules with the same 30-record synthetic encrypted history.
There were no capture overrides in this acceptance host. Initial baseline,
`captureBeyondViewport:true` and explicit-clip alternatives each reproduced two
timeouts and were rejected. A full-size temporary-frame candidate passed 20 idle
background requests; the production small-frame implementation also passed 20/20.

The repeated six-phase workload lasted 469.3 seconds and produced **1,326 actual
page increments and matching recording increments**, excluding three pilot clicks.
Mixed pointer streams received 1,000 native command acknowledgements and 168
successful MCP click responses, but only the observed 1,126 delivered clicks are
counted. The independent agent-only controls each delivered exactly 100 clicks.

| Acceptance observation | Baseline | Repaired runtime |
| --- | --- | --- |
| Agent-only background screenshots | 13 success, 7 timeouts / 20 | 20 success, no errors / 20 |
| Agent-only visible screenshots | 20 success / 20 | 20 success / 20 |
| Mixed direct screenshots | 48 success, 32 busy / 80 | 50 success, 30 busy / 80 |
| Mixed incremental events missed before polling | 51, across 5 explicit gaps | 0; all 1,126 events retrieved |
| Maximum window IPC response | 355.1 ms | 281.7 ms |
| Maximum refresh / event-loop delay | 205.2 / 213 ms | 126.7 / 164 ms |

No measured direct or recorded capture timed out. All 714 automatic capture calls
returned successfully; the bounded queue explicitly skipped another 615 images
(counts include the pilot). This is not a promise to retain every burst image:
existing history and pending-image budgets remain unchanged. The runtime trace
contains 846 frame-source starts and 846 successful stops, including the separate
smoke/composition checks, with no recorded protocol failure or ring truncation.
Agent-only control rereads from their initial sequence still show normal retention
evictions; they are not incremental consumer misses.

Changed hidden-page headings produced fresh `FRAME 1` and `FRAME 2` viewport PNGs,
not inspector pixels. Thirty verified foreground OS-window samples during repeated
captures preserved the selected inspector, with no sampled page-background pixels
painting over it. Another 30 samples preserved a native command palette over that
inspector while 21 captures returned fresh page images. The palette was then closed
in the isolated host. These are bounded samples, not continuous compositor proof.

Final standalone checks: Node 24.22.2, `node --test tests/*.test.cjs tests/*.test.mjs`,
264 passed, zero failed. Regressions cover shared frame startup/teardown under
overlap, waiting for an old stop before a new start, startup/capture failure and
retry, target-scoped ACKs, revocation during capture/teardown, origin changes,
and authenticated retained reads while a screenshot holds the page lock. Existing
negative privacy/permission assertions remain. Unsupported frame generation fails
capture without an unprepared-image fallback; only VS Code 1.147.0 is newly tested.
The 15-second protocol deadline itself is unchanged, including for an unresponsive
stop command, which was not observed here.

Recovered harness errors: an initial non-elevated pipe-test run could not publish
its connection; the authorized native-pipe invocation passed. The fixed stress
fixture was already shared by its smoke check, so the first duplicate attachment
was refused before dispatch. The repeat discovered that same prepared grant.
Runtime source hashes match the pinned commit after Git CRLF normalization.

This establishes repair of the generated background-capture failure and polling
gaps, not attribution of the original private episode or reliability on every
site, graphics driver, native overlay or long-running workload. No ordinary editor
was installed, reloaded or restarted, and no user grant or existing issue changed.
Raw native images, timelines and prepared profiles remain ignored under
`.local/cobrowse311-fixed`; only sanitized numeric evidence is published.

## Unbound lower browser recovery (#317)

Observed after the merged b75f1d4 install: two real owner tabs shared port17884 at different paths, and the lower sidebar Open displayed the bind-once notification. Direct selection of the existing native tab worked, but a later independent lower-row Open still failed. An exact-URL agent opening reused the first same-port tab. No owner tabs were closed, reloaded, moved or reauthorized. The precise cause of the missing binding and origin of the existing pair remain unproven; this is not evidence that the browser port was unreachable.

A fresh isolated VS Code1.147 generated-page trial initialized production WorkspaceUI after two browser objects existed, modeling restore. A metadata adapter changed only the second native editor label to a stale value; all actual native commands, editor identities and activeBrowserTab checks remained real. Baseline b75f1d4 opened the first browser, refused the second and left actualSecond false. Fixed code opened first/second twice, then both again after moving the second to a split editor group: six successful exact opens, no extra browser. An earlier baseline with already-learned bindings succeeded and did not reproduce this path; the corrected fixture deliberately started unbound. This fault injection supports the recovery mechanism, not attribution of the private instance.

Node24 full CJS/MJS suite:267 passed, zero failed. New tests protect exact normalized address preference, same-port fallback, closed/ineligible filtering and duplicate opt-out; sole stale-title native candidate acceptance requires the exact active browser, with wrong-browser rejection. Existing ambiguous-title, failed activation and one-to-one binding cases remain. No dependency, geometry or access-policy changes; existing duplicate tabs are not retroactively merged. The running owner window has not loaded this fix; no claim of installed live acceptance.

## Connected loading-tab reload (#321)

Node24.22.2 full CJS/MJS suite:272 passed, zero failed. New cases use exact current grant identity with disabled automatic-opening policy; Interact and Session Data succeed, read-only/missing grant/wrong session/pending review fail before CDP. Revocation, replacement, downgrade, membership/URL change, closure and disposal during diagnostic attachment prevent dispatch. After-dispatch revocation reports state_changed without claiming access; post-dispatch same-grant redirects remain allowed. Existing unassigned policy, permission and history checks remain. Fresh MCP stdio integration reloads after attachment without another grant call and checks the destination/mode-free schema and updated instructions.

Real isolated VS Code1.147 trial used production sharing/observation/recording, WorkspaceUI and window bridge, generated HTTP content and a fresh MCP client. Both cycles: connected Interact tab; server stopped and native Page.reload produced an error document; discovery returned page_loading; server restored; cobrowse_reload_browser returned reloaded:true/shared:true/load.loaded/verify_shared_browser; page read and fresh screenshot verified the generated marker. Original BrowserTab record, membership, live grant object and historyId were unchanged, with one native tab throughout. Session automatic policy stayed mode:disabled, so existing access alone authorized recovery. No new grant, attachment or history reset occurred.

The first harness attempt completed one recovery and screenshot, then stalled while closing its own HTTP server's remaining connections before cycle2. Only the generated harness was changed to close those HTTP connections explicitly; its test window was closed gracefully and a fresh two-cycle repeat passed. Product load deadlines were not changed to hide the harness failure. Private native receipts/images remain ignored; no real token-refresh/login/account flow was run, no working owner window was reloaded, and current installed agent connections have not adopted this source. Native evidence verifies the error-document page_loading case, not every possible stale CDP/host failure.

### Verification-screen correction and final repeat

Independent review C321-1 identified that fresh reload skipped navigation's verification-screen guard. Sharing now tracks each progress-screen lifetime in host state before asynchronous creation until disposal, including overlapping screens and failed starts; connected recovery checks that state both initially and immediately before dispatch. Historical transfer metadata is not used as a live lock. Unit coverage includes pending/visible screens, overlapping disposal, failed creation, active verification before CDP and starting during diagnostic attachment.

Final suite:273 passed, zero failed. A fresh real generated native Session Data grant showed its actual login progress screen; MCP reload was refused with browser_recovery_not_allowed. After disposing the screen, two server-failure/page_loading/reload/read/screenshot cycles passed with the same grant/history/tab/session and disabled automatic-opening policy. This final guarded Session Data repeat complements the initial two Interact cycles. No account data was used. C321-2 is documented: recovery uses window-bridge authorization, has no observation Connections request-audit row or page-action busy lock, and may interrupt a concurrent page action.
