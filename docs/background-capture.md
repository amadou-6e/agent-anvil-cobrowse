# Background screenshots

Issue [220](https://github.com/amadou-6e/agent-anvil/issues/220).

A View grant permits a fresh viewport screenshot of its selected integrated-browser
tab even while another editor, a menu, or a notification hides that page. Visibility
is reported for context; it is not permission or capture capability. A hidden tab
can report `available: true` and `screenshotAvailable: true`.

## Capture boundary

Direct and recorded screenshots share `SharedBrowser.captureViewport`. It requests
`Page.captureScreenshot` with `format: png`, `fromSurface: true` and
`captureBeyondViewport: false` on the existing attached page target. A temporary,
target-scoped screencast keeps that surface producing frames even when the hidden
document is idle. Its 1x1 PNG frames are acknowledged and discarded; the returned
image is still the separate full-resolution viewport capture. Overlapping direct
and recorded captures share the frame source; startup and last-user teardown are
ordered so an older capture cannot stop the next one. The source stops after the
last capture and during grant disposal. This is a fresh
page-surface image, not a cached inspector preview, a duplicate browser session or
a screenshot of the foreground workbench. It sends no activation command, changes
no editor selection, dismisses no native overlay and requires no regrant.

The existing live-grant checks and document-origin probes run before and after
capture. Loading, closure, revoked access, timeout, and missing/oversized images
still fail without returning those pixels. Recording now starts automatically with each sharing grant; this capture path also supplies recorded images. Historical tests below exercised the earlier explicit-start policy.

The #311 sustained investigation reproduced 15-second waits on idle background
surfaces, including five intervals with no overlapping capture. Enabling the
frame source repairs the reproduced path rather than shortening its timeout,
activating the tab or returning cached pixels. Retained events, event images and
feedback can be read while a page operation is pending; authentication, tab
liveness and the existing capability checks still apply. Other CDP operations
remain serialized. History and pending-image budgets remain bounded.

## Why this replaces the earlier visibility guard

The [earlier native capture investigation](native-capture.md) reproduced browser
views painting over VS Code UI during default surface capture. Its mitigation used
`fromSurface: false` and refused hidden pages. That view path can return editor or
notification pixels when the browser is hidden, so merely removing the visibility
guard would expose the wrong surface.

This change deliberately selects the page surface and repeats the native editor,
notification and menu checks. The earlier failure remains historical evidence;
this investigation does not establish which upstream implementation change or
native event ordering accounts for the different observations, and does not claim
all Electron versions or graphics drivers are equivalent.

## Native validation, November 14, 2026

Only generated localhost pages, temporary editor text and isolated VS Code profiles
were used. No user account, saved profile, Docker session or private graph was read.

- VS Code 1.144.0 / extension-host Node24.22.1: raw page-target surface captures
  succeeded with the browser hidden behind a text editor and a native notification.
  The editor remained selected. Foreground native-window samples showed no browser
  paint over the editor or notification during the capture.
- VS Code 1.146.0 / extension-host Node24.22.1: the actual updated sharing controller,
  authenticated pipe and a fresh official MCP client discovered a hidden View tab
  with screenshot capability, returned its page and green permission marker, then
  returned changed pixels after its generated text changed from FRESH STATE1 to
  FRESH STATE3. Both images were visually inspected; this establishes freshness
  beyond a single successful screenshot request.
- Explicitly enabled generated-page recording retained a background navigation
  screenshot. It was retrieved through `browser_trial_event_screenshot` and inspected;
  the recording dot was present. The initial direct screenshot did not start recording.
- Actual production capture through the authenticated pipe preserved a foreground
  text editor, a live notification with the native paused placeholder, and a
  persistent command palette overlapping the browser. The page stayed hidden
  before/after; 30 native-window samples per case retained the foreground state.
  Only the generated trial's verified foreground window was captured.
- A first short-palette run coincided with notification expiry; the browser then
  became legitimately visible below the non-overlapping palette. That run is not
  counted as preserved-overlay evidence. A persistent overlapping palette was
  tested separately and passed.

The samples are bounded observations, not a continuous guarantee against every
transient frame. Native images and raw local experiment records remain ignored;
no generated screenshots, connection tokens or profile contents are committed.

## Automated checks and reproduction

The full standalone suite passes 127 tests using Node24.22.2. Focused regressions
cover hidden status/capture, visibility changes during a surface capture,
background recording, revocation and document changes before returning pixels,
and fresh MCP instructions that do not request a tab reveal for hidden visibility.

To repeat the native check, use an isolated extension-development host with only
a generated localhost page: attach the normal sharing controller with View;
select a temporary text editor; retrieve status and a screenshot through the
normal MCP connection. Change the generated page text while leaving it hidden,
capture again, then inspect both images and the still-selected editor. Repeat
with a native notification and an overlapping command palette. Check native
window composition as well as returned page pixels. Enable recording explicitly
only on that disposable fixture to verify retained navigation images. Never
substitute a user login page or assume HTTP200 or a fixture-only unit test proves
this native behavior.

The existing proposed browser API is still required. Running extension/MCP
processes must load the updated build and descriptions; older loaded builds can
still return the legacy `page_not_visible` error. That is not a request for wider
permissions or for automatically activating the owner's tab.
