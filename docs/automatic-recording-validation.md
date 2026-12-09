# Automatic recording validation

Issue #224 changes the earlier separate opt-in policy. Current behavior is described in [Automatic shared-tab activity](follow-actions.md). Historical opt-in reports remain historical evidence.

## Checked behavior

The complete Node24.22.2 suite passed 133 tests with zero failures or skips. Regressions cover recording before grant initialization returns, all permission modes, rejected recording startup, inherited grants, replacement modes, unshared tabs, exact native-menu choices, deletion without pausing, stale callbacks, capture bounds, marker failure reporting and later recovery.

Actual Windows VS Code1.146 tests used generated localhost content and the product's real SharedBrowser, startObservation, sharing UI, workspace UI and a fresh official MCP SDK client. Discovery was scoped to an isolated test directory; no account, profile transfer or private website was used. No recording-start call was made in these native flows.

Two fresh editor processes passed the same seven cases: immediate recording and current agent guidance; a trusted click and retrieved image; deletion leaving recording active; navigation without a click; a replacement View grant recording a new click; a real opener-verified inherited child reporting recording on; and an unshared direct opening excluded from discovery. The second run additionally retrieved the child's own click image and verified End access prevents subsequent image retrieval.

Native rendered evidence includes the recording-dot page marker and status item, the Recording history menu with only Delete history, and the permission form's automatic-recording disclosure. The actual returned click, navigation and child images were opened. These are generated integration checks, not human acceptance of an installed build or a real sign-in flow.

## Limits and excluded experiment

An intermediate trial that reloaded the workbench renderer produced duplicate click events and two child openings for a test expecting one. It was excluded from passing evidence. A fully fresh isolated editor process passed afterward. The cause (fixture lifetime versus native API behavior) is unresolved; this does not establish reload-path correctness or that duplicate delivery is impossible. Review must consider that observation separately from automatic recording being enabled.

The full historical sharing-trial harness was updated for automatic recording but was not rerun. Native behavior on other operating systems, VS Code versions and GPUs is unverified. Capture is bounded and best-effort; it does not provide continuous video, keyboard metadata, every intermediate state or pushed agent notifications. Existing grants in an already running extension do not change until that extension is restarted and tabs are shared again. Restarting currently clears in-memory session metadata.

## Review correction

Review finding A-1 identified that the recording menu called the session-wide history deletion path. The menu now clears only recorded activity and screenshots, preserving feedback notes and connection/request records. The session-wide Clear session history action still clears all categories. Regression coverage checks both deletion scopes and that recording remains active; this correction changes no rendered menu or disclosure layout.
