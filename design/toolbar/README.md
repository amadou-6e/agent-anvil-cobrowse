# Injected toolbar alternatives

Issue [#226](https://github.com/amadou-6e/agent-anvil/issues/226), branch `feat/226`.
Open [toolbar-alternatives.drawio](toolbar-alternatives.drawio). Its three pages
contain editable native shapes and text, with identical synthetic website context.
The owner selected direction B. Its permission control now uses editable vector
eye/hand icons and a chevron, without a redundant visible permission-mode label.
The accessible name/tooltip must still describe the mode. Recording remains a
separate status. The refined B page was exported and visually inspected again.
Direction B is now implemented in this branch, including the native sidebar action.

| Page | Direction | Sidebar access |
| --- | --- | --- |
| A — Quiet native | Recommended: subdued surface, labeled controls, restrained permission tint | CoBrowse label and panel icon |
| B — Compact status | Smaller icon controls; more room for website context | Left panel icon, accessible name “Open CoBrowse sidebar” |
| C — Session strip | Named session is the primary context, with a thin mode accent | Session name and panel icon |

The sidebar action opens or focuses the CoBrowse sidebar in the same VS Code
window. It does not change permissions or start a new session. Mode opens the
permission selector; Mark feedback starts the existing selection action.
Recording is automatic while shared and is a status rather than an on/off control.
Icons are editable schematic glyphs; implementation should use the existing icon
language and provide accessible names/tooltips, particularly for B.

All pages show View & Interact. Other granted modes retain the existing green
(View) and red (Session Data) semantics; words and icons must also identify the
mode. The proposals use a 40px reserved row for comfortable spacing; the current
implementation uses 36px. This size change is proposed, not activated.

Installation alone does **not** show the current injected bar. It appears on
shared tabs when layout checks permit it. Unshared tabs do not have it, and an
unsupported layout hides it in favor of native controls. These proposals retain
that policy. An always-present bar on unshared tabs would require a separate
behavior decision. The upper address row is native browser context, not an
extension contribution; the lower row is injected website UI and can be altered
by the website. Issue #511 pins the compact B controls to the viewport while a 36px spacer reserves their initial document space. The new editable “B — Pinned while scrolling” page records this selected state; native document/nested scrolling remains owned by the website. The permission frame starts below the controls. Unsupported layouts still use the native menu.

Validation: the original three-page Draw.io file was exported with draw.io desktop
and every page visually inspected at full-page and toolbar scale. No clipped
labels or overlaps observed. PNG exports are temporary under the root checkout's
`.local/cobrowse226-design/`, not tracked design sources. The initial proposal
changed no runtime behavior. Subsequent B implementation uses a 36px row and was
checked in native wide/narrow, permission-mode and sidebar callback trials.
