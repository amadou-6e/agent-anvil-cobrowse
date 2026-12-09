# Native editor capture regression: issue #41

Historical investigation: the visibility restriction below is superseded by
[background capture, issue #220](background-capture.md). Original failures and
images remain evidence; they do not describe the current capture contract.

The Windows/VS Code 1.144.0 investigation reproduced the reported browser overlap
and changed screenshot behavior to preserve native editor UI. Owner validation
of the final workflow remains required before merging draft PR #33.

## Reproduction and cause

An isolated development host used generated localhost content, a fresh profile,
Node 24.22.2, and the proposed browser API. No account login, old token, transferred
browser profile, installed VS Code patch, sandbox change or GPU workaround was used.

1. Open the generated browser fixture and show a native warning notification.
2. The native browser becomes hidden and VS Code displays its paused placeholder.
3. Send `Page.captureScreenshot` with its default surface-capture behavior through
   that tab's CDP session. The page changes from hidden to visible and paints over
   the notification, even without `Page.bringToFront`.
4. Clear the notification and repeat with `fromSurface: false`. Native composition
   stays intact, but the hidden capture can contain the workbench's paused overlay
   and notification instead of the granted page. This is not a safe hidden-page image.

Before the default capture, the native warning is present:

All four native captures below were recorded on 2026-10-30 in a 1456 by 908 pixel
trial window. The before/default-capture pair used saved source `3dc16c8` and a
generated diagnostic page. The fixed warning and menu at this earlier checkpoint
use the runtime hashes in the 2026-10-30 report. These are full native-window renders, not page-only
screenshots or mockups. No account content appears in them.

[Generated browser paused behind a native warning (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-warning-before.png)

After the default surface capture, the native view covers it:

[Default surface capture reveals the browser over native UI (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-warning-surface-capture.png)

The fix checks page visibility before capturing, uses `fromSurface: false`, and
checks visibility again before returning pixels. Hidden or newly hidden pages
return retryable `page_not_visible`. It neither brings a page to front nor attempts
to control VS Code's native view. The owner can dismiss the overlay or return to
the page and retry without regranting.

## Verified behavior

The 2026-10-31 source passed 23 local tests and 20 real generated-content browser/MCP
mechanism checks. The saved report contains SHA-256 hashes of the runtime files.
The latest successful report is [preserved here (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-native-capture.json).
The [2026-10-30 report (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-30-native-capture.json) retains the earlier
21-test/19-check checkpoint before the recording-path correction.
These checks exercise the official MCP client, not an agent-harness installation.

Native window captures were inspected separately from CDP page images. Welcome,
the CoBrowse access dropdown, information and warning notifications stayed above
the browser during MCP screenshot requests. Requests while hidden returned
`page_not_visible`; dismissing the overlay restored successful page capture.
The View eye, interactive eye/hand, recording dot and stopped marker states were
also inspected on generated content. These are developer observations, not owner acceptance.

The fixed warning remains readable after an MCP request:

[Fixed capture preserves the native warning and paused browser (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-warning-fixed.png)

The earlier dropdown capture also has a notification present:

[Native access dropdown with the selected mode and End control (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-access-menu-fixed.png)

## Recording-path correction after independent review

Claude's review of `37a74fa` found that recorded clicks still used default surface
capture. The corrected source routes explicit screenshots and click recording
through one `captureViewport()` method with the same visibility guards, capture
parameters, origin validation and timeout mapping. Unit tests exercise recording
while hidden, an overlay appearing during capture, unavailable-image retrieval
and recovery without revoking the grant.

The expanded real-browser trial interrupts a pending recorded click with a native
warning. Its event becomes `capture_unavailable`, requesting its image fails with
`event_image_unavailable`, and the native view stays hidden. A later visible click
captures successfully after dismissal. The report now ends with `phase: complete`
and records whether notification occlusion was actually exercised. Menu inspection
is a separate developer check, not an assertion made by the automated trial.

Fresh native captures on 2026-10-31 show the menu alone and recording interruption:

[Native access menu above the browser with no notification present (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-access-menu-alone.png)

[Recording remains active while a pending image is refused behind a native warning (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-recording-warning.png)

[Recording recovers after dismissing the native warning (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/native-recording-recovered.png)

The corresponding [retrieved recorded-page PNG (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/recorded-page-recovered.png)
contains the generated page and marker, with no workbench overlay. The native images
are 1456 by 908 pixels; the page image is 780 by 757. Source hashes for this repeat
are in the latest report. The four 2026-10-30 images above retain their earlier
runtime provenance; they are not presented as captures of the recording correction.

Discovery was checked with zero, one and two actual grants in separate disposable
editor hosts. Multiple grants require explicit selection; closing the second host
leaves the first accessible. Revocation removes access, and explicit regrant
restores it. An ephemeral authenticated loopback REST service checked the same
zero/one/two states, per-ID status, OpenAPI access and View interaction denial.
Its fresh token stayed in process memory and was not saved in evidence.

## Remaining acceptance

A 30-read/30-screenshot native IPC baseline on the generated page measured
read p50/p95 of 62/66 ms and screenshot p50/p95 of 291/314 ms (maximum 328 ms).
This excludes MCP process startup. Over that 10.81-second workload, the ten
trial-owned VS Code processes used 1.64 CPU seconds (15.2% of one core) and had
1,303 MiB aggregate working set at the final sample. These are whole-editor
process totals, not CoBrowse-only usage or a memory-growth test. The machine
reported an NVIDIA GeForce RTX 3060 Ti, driver 32.0.15.6094. No FPS or broader
GPU compatibility claim follows from this baseline, and thresholds are not agreed.

- Explicit owner validation of the final native browser stories and badge design.
- Agreed performance thresholds, measured FPS and GPU compatibility beyond this machine.
- Unexpected process-crash recovery, not just normal editor closure/restart.
- Real Hashnode authentication/completion and Docker session portability, after
  the sharing workflow is accepted. No session-transfer result is inferred here.

The native reproduction is specific to the tested environment. Fixtures, source
review and native screenshots do not certify account flows or every VS Code build.
