# Click target investigation (#269)

The owner reported requesting Connection while a recorded event reached Reasoning Effort. Inspection confirmed a retained agent-suspected event on the latter control and a device-pixel ratio around 0.8. The record does not identify the intended referenced DOM node, so it cannot establish whether the cause was scaling, layout movement or choosing an ambiguous reference. No live configuration was clicked during this investigation.

Generated native VS Code/browser tests used an isolated profile, browser zoom 80%, translated/scaled controls and no account data. Normal graph scales 0.5, 0.75, 1 and 1.25 reached Connection. The CDP protocol specifies CSS viewport pixels; multiplying coordinates by devicePixelRatio is unsupported by this evidence.

Smooth-scroll experiments initially received no pointer delivery in a hidden test window. Focus emulation in the fixture restored event delivery; this distinguishes a fixture/rendering limitation from proven coordinate arithmetic. An experimental instant-scroll change did not establish a fix and is absent from the final change. No claim is made that smooth scrolling caused the owner's failure.

Historical guard experiment (before the later down-only revision at a362e18): a controlled layout shift moved Reasoning Effort under the measured Connection point before dispatch. At native 80% browser zoom:

| Generated case | Actual result |
| --- | --- |
| Stable target, guard enabled | Connection received the click; target verification matched |
| Shifted target, guard deliberately removed in fixture | Reasoning Effort received the click; target verification unavailable |
| Same shifted target, guard enabled | click_target_mismatch; downstream click handler did not run |

That historical guard watched the whole sequence. Its result did not validate the later down-only version; CT-1 below corrects that regression. The historical result proves only a bounded safeguard against a specific layout race, not the original flow's root cause or universal input suppression. Fixture-only focus emulation and the guard-disabled control are not production code. No scale conversion, graph implementation, sharing policy or page application behavior is changed. Native screenshots, profiles and raw event records remain ignored local artifacts.

See [click target verification](interface.md#click-target-verification-269) for response and cleanup limits. Application state must still be inspected after any attempted action; capture handlers cannot undo effects that already occurred.

## Confirmed pre-hover measurement defect and correction

Further native testing replaced the injected layout-shift hook with ordinary CSS `#graph:hover` geometry, using [the generated fixture](../tests/fixtures/click-hover.html). The click implementation measured before moving the pointer, then pressed immediately. Entering the graph changed its layout during the input sequence. The baseline activated Reasoning Effort even though Connection was referenced; pointer-down verification alone reported matched. This also demonstrates why a down receipt cannot prove the eventual click/application outcome.

The correction moves the pointer first, follows the referenced control's resulting geometry and waits for two consecutive 50 ms measurements to agree within half a CSS pixel before pressing. It permits ten samples and never retries a press. A continuously moving target returns element_unstable. No devicePixelRatio multiplier or synthetic DOM click is used. Target verification observes the first down: later replacement after a valid down no longer causes a false mismatch. A detected mismatched down suppresses the remaining down/up/click sequence at that point.

Final native fixture results used editor zoom 80%, browser zoom matching the editor, and fixture-only focus emulation:

| Case | Actual document click handler |
| --- | --- |
| Pre-hover-measurement baseline at graph scale 1 | Reasoning Effort, despite matched down receipt |
| Corrected, graph scale 0.5, twice | Connection both times |
| Corrected, graph scale 0.75, twice | Connection both times |
| Corrected, graph scale 1, twice | Connection both times |
| Corrected, graph scale 1.25, twice | Connection both times |

Editor zoom and device emulation were separately tested without hover displacement and did not reproduce a coordinate arithmetic fault. This establishes and corrects a real CoBrowse input sequencing defect with the same wrong-control symptom. It does not establish the original authenticated graph's causal chain. The isolated profile required authentication; automatic approval review rejected a live Advanced controls click, and explicit permission was requested. No bypass or credential transfer was attempted. That live comparison remains an acceptance gap owned by #269, not an assertion of full resolution.

## Review corrections CT-1 / CT-2 / CT-3

Claude identified that the down-only guard at a362e18 allowed subsequent click handlers despite detecting a mismatch (CT-1), and preparation errors could leave a guard armed until expiry (CT-2). Historical full-sequence results above were not evidence for the down-only revision (CT-3).

The guard now watches down/up/click and suppresses the rest of a detected mismatched sequence; a valid first down still permits legitimate rerendering. Preparation performs unguarded measurements, arms only after settling and rechecks the arming point, and attempts cleanup on every unsuccessful exit without masking the original error. The remaining brief owner-input ambiguity at the exact armed point is documented; earlier page handlers cannot be rolled back.

Native correction trial on the same isolated editor/browser setup: a forced post-arming shift returned click_target_mismatch and the document click handler remained None. The natural hover baseline still activated Reasoning Effort, while the corrected implementation again activated Connection twice at each of four graph scales (8/8). The post-arming shift is an explicit guard-only test, separate from the natural hover reproduction. Automated regressions cover suppression of all subsequent events, no guard during measurement, initial/movement/sample/arming errors with cleanup-error preservation, and movement during arming without a press. Original authenticated-graph acceptance remains unverified; discovery now reports the original tab at login.
