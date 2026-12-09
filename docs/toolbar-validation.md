# Current pinned-toolbar validation (#511)

The native11-case matrix retains the nine layout/cleanup/conflict cases and adds document/sticky-header scrolling through eight positions (0–2000px), top-row hit testing, unchanged scrollingElement, anchor placement and cleanup. Two real window reloads retain two same-URL pages in different named sessions without grants. See [current evidence](evidence/reload-scroll-511.md). The earlier prototype history below is not the current scroll contract.

## Earlier injected-toolbar validation (issue #226)

## Earlier compact B implementation

### Transient conflict recovery

The main Langflow tab remained shared and recording but reported content_overlap
after normal use. The previous fallback stayed hidden for the document lifetime.
Transient content_overlap, top_layer and controls_do_not_fit conflicts now retry
after two seconds, backing off to 30 seconds for repeated conflicts, and return
only after a fresh fit check succeeds. Thirty seconds of stable display resets
the backoff. Structural
failures remain hidden. End cancels pending retry work. Native generated coverage
now includes a fifth reusable layout case: overlap hides the bar, removing it
restores the bar, and End during another pending retry prevents resurrection.
138 Node24 tests pass. This proves the generated recovery flow; the particular
Langflow element that first triggered the owner's overlap has not been identified.

### Fractional editor zoom correction

The owner's main editor uses zoom level -1. A native generated-page reproduction
measured toolbar height35.99609375 and width1123.75 versus integer scrollWidth1124.
The exact-height and strict-width comparisons incorrectly hid the bar as
controls_do_not_fit. The fit check now allows half a CSS pixel for rounding;
larger height changes and real horizontal overflow still hide it. Earlier CDP
page-scale trials did not exercise this native editor zoom behavior.

At the B refinement, 137 Node24 tests pass, including sidebar request isolation
and agent-click suppression. The native matrix now has 22 layout cases (the
previous 21 plus a dense 1,800-node page), with wide/narrow and mode screenshots
inspected. A trusted sidebar click reached the active-tab native view callback;
permissions and website event sequence stayed unchanged.

The reviewer identified continuous animation-frame layout scanning. It is now
replaced by coalesced mutation/resize/scroll/top-layer/fullscreen checks and a
one-second fallback for CSS-only changes. The dense native page recorded 3,624
computed-style calls over 1,200ms, with about 2.3ms inside those style calls.
This is a stable-page scan-frequency check, not a full CPU/frame-time benchmark.
Animated/throttled pages may still delay detection. Keyboard focus uses an
explicit outline. Older counts below describe historical runs, not this head.

## Selected behavior and scope

The owner selected injection after native address-bar contribution proved unavailable, and explicitly required that the bar not cover website content. That earlier version participated in document flow and scrolled away; issue #511 supersedes it with fixed controls and a separate initial-flow spacer, preserving native document scrolling. Detection removes the injected row on supported geometry conflicts; native permissions/status and the feedback command remain. This is a conservative prototype, not a browser-native viewport boundary or a guarantee for arbitrary websites. The original issue's native-only acceptance wording awaits the owner's explicit issue-edit approval; the selected revised scope is recorded here and in the PR.

## Automated checks

Node 24.22.2: `node --test tools/ui-design/cobrowse/tests/*.test.cjs tools/ui-design/cobrowse/tests/*.test.mjs` passed 135 tests, zero failures or skips. New regressions check isolated-world cleanup with a main-world DOM fallback and exclusion of trusted toolbar clicks from website activity. Existing feedback/revocation/navigation/capture tests remain passing. `git diff --check` and JavaScript parser checks pass. Locked MCP `npm ci --ignore-scripts` succeeded; system npm used Node20 and emitted its existing engine warning and two moderate advisories. Tests use Node24; dependency files are unchanged.

An initial sandboxed run could not bind named pipes, and the new worktree initially lacked its locked dependencies. After authorized local-pipe access and locked installation, the full suite passed. These were recovered environment/setup failures, not passing tests.

## Actual integrated-browser checks

Windows VS Code 1.146, isolated test profile, real SharedBrowser/startObservation/createSharingUI, generated localhost pages only. Eighteen layout cases passed in one complete final run:

| Cases | Actual result |
| --- | --- |
| Normal flow, sticky header, root scrolling | Bar occupies its own row; scrolling moves it out of view |
| 360px emulated viewport, page scale factors 0.5 and 2 | Controls fit, geometry checks pass |
| Body style changed while shared, full navigation | Site style retained on End; new document receives bar |
| View, Interact, Session Data | Mode-colored bar/frame rendered |
| Fixed header, dynamically introduced fixed header | Bar removed |
| Clipped full-height SPA, grid root, more than 2,000 elements | Bar removed |
| Modal dialog, popover, actual element fullscreen | Bar removed |

Every layout case verifies End removes both toolbar and frame and preserves the site's html/body inline styles. A trusted CDP toolbar click is excluded from the event trail; a real site click still performs the site action and records using the unchanged viewport coordinate system. Page snapshots contain no toolbar controls. Feedback selection ignores the toolbar strip and selects the actual website button; its note prompt uses a generated test callback, not a human/native input prompt. Full-view and component screenshots are actual captures, not composites. No real account flow or user-page acceptance is claimed.

The first native run found missing toolbar status binding handling; a later native run caught incomplete cleanup because the old marker removal ran only in the main world. Both were corrected and the full matrix rerun. Earlier captures/results are not final acceptance evidence.

## Limits and pending review

Page scaling is CDP page scaling, not OS DPI or native Ctrl+plus browser zoom validation. Inheritance is covered by existing automatic-grant tests; no new native child-opening trial was run for this toolbar. Other platforms and GPU configurations remain unverified. Dynamic paints, closed shadow roots, frame internals and hostile scripts cannot be fully characterized by bounding rectangles. Animation-frame checks are supplemented by mutation/resize/scroll checks; hidden or throttled pages can still delay execution. A hidden conflict state remains sticky until a new document or ended grant. The bar is advisory; native controls remain authoritative.

Independent code and visual review and owner acceptance remain pending. Generated screenshots, profiles, IPC files and raw review material are kept out of Git. No package is installed and no user editor is restarted as part of these checks.

## Viewport-app correction

User inspection found that the installed build hid its bar on both live Langflow tabs. Both reported hidden_layout_conflict; the old build did not expose which predicate failed. A separate clean-profile copy of the local app reproduced clipping: after a 36px row and body reservation, the app root remained 657px tall inside a 621px body. The root bottom reached693px in a657px viewport. It also contained a zero-top viewport-fixed screen. This is evidence from the clean-profile screen, not a DOM inspection or successful patch of the user's authenticated tab.

The correction uses a removable owned stylesheet to reserve space in clipped full-height bodies and direct viewport-height app roots, and offsets compatible untransformed zero-top fixed elements. It does not reparent site elements or rewrite site inline styles. Originally, changed structural targets triggered cleanup/fallback; the SPA element replacement correction below supersedes that behavior with selector refresh and re-measurement. Scroll offsets adjust as the flow bar leaves view. Unsupported overlaps and increased clipped body overflow still yield to native controls. Fallback reports a whitelisted toolbarReason; arbitrary page strings are not accepted.

A MutationObserver and resize/scroll listeners supplement animation-frame checks so DOM/style changes can be handled in hidden views. Cleanup cancels/disconnects all owned work and removes the stylesheet as well as the bar/frame. Delayed execution, CSS animations in throttled views and hostile page code remain limitations; these checks do not establish native isolation.

The clean-profile app now reports flow: the bar covers y0?36; its fixed screen occupies y36?657 with height621. Generated native app regressions also verify percentage-height roots, fixed full-screen apps, dynamically fixed headers and explicit100vh roots, preserving inner scroll and cleanup. The reusable native regression runner is [toolbar-layout.native.cjs](../tests/toolbar-layout.native.cjs). Invoke `await require('./tests/toolbar-layout.native.cjs').runToolbarLayoutTrials(vscode)` from a CoBrowse development extension running with the browser proposal enabled, with its current working directory/module path adjusted to this tool. It opens only its own generated localhost pages, returns four result records and closes those pages; plain Node cannot provide the VSCode browser API. No private app account state is required.

The user's editor was not restarted and its tabs/permissions were not changed. The running extension continues to use the earlier code; source/package preparation is not live activation. Independent implementation review of this substantive correction remains pending.

Correction checks: all136 Node24 tests passed, with zero failures/skips. The four-case reusable native runner passed, and the broader generated eighteen-plus-three-app layout matrix passed after the correction. A new runner initially read DOM before page readiness; it now waits for the generated root to load. One dynamic-layout attempt exposed animation-frame-only detection in hidden test views, prompting mutation/resize/scroll checks. These recovered attempts are not counted as passes.

## SPA element replacement regression

Live Langflow navigation reproduced `hidden_layout_conflict` with `layout_changed`: an element recorded for viewport reservation was removed or its structural selector changed. The old check treated ordinary route/portal churn as permanent incompatibility. Reservation maps now discard detached elements, refresh connected selectors, remove obsolete CSS before measuring replacement roots, and validate the resulting geometry. Existing overlap/clipping checks remain active.

The native runner adds three repeated viewport-root replacements with portal insertion/removal, and three fixed-header replacements with sibling reindexing. Each transition must keep `toolbar: flow`; existing content-bounds, inner scrolling and End cleanup assertions apply. Live View Connection acceptance remains pending until this exact build is loaded in the owner window.

## Clipped scrolling content regression

The installed owner page again reported content_overlap. A native regression then reproduced it after scrolling a main overflow container: an unpainted static child extended above its scrollport and its raw rectangle crossed the bar. Overlap detection now intersects candidate rectangles with applicable ancestor overflow/paint clipping, while positioned elements still escape clips before their containing block. Real uncontained overlays must still hide the row.

Native checks assert the bar remains flow after inner scrolling, and four captures of alternating page colors return different PNG payloads while retaining the bar. This verifies image freshness on generated pages, not the reported intermittent live capture freeze. All seven native layout cases and 138 Node tests pass before the final screenshot-only/early-rejection refinement; final rerun follows.

Status now includes bounded toolbarLayout geometry: viewport, document scroll, current bar rectangle and at most ten recent layout failures with obstacle tag/position/rectangle. It excludes text, selectors, URLs and field values, resets with the document/grant, and does not take screenshots or focus the tab.

The focused review identified viewport-overflow propagation: html overflow never clips at the html box, and body overflow propagates to the viewport when root overflow is visible. The corrected detector skips those box clips (body paint containment still clips). Native negative-margin and root-overflow cases require fallback for real content reaching into the toolbar. Diagnostic evaluation failures now omit toolbarLayout while preserving normal status fields; custom tag names are reduced to custom-element. The nine-case native rerun and reviewer recheck are recorded in PR evidence.
