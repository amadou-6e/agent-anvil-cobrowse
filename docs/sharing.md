# Share a browser tab with CoBrowse

## Multiple tabs in one window

Share each tab explicitly. Sharing a second tab keeps the first tab's grant alive;
permissions, click recording and feedback history are independent. The status bar,
injected toolbar and native toolbar controls apply to the active tab. **End**, closing that tab,
or changing its permissions affects only that tab. Closing the editor ends all grants.
Grants do not automatically extend to newly opened tabs.

Agent discovery lists each shared tab with its own `id`, title, origin and mode.
When several tabs are shared, MCP requests must provide the selected `browser_id` (native client: `browserId`);
REST includes that ID in its session path.
CoBrowse never guesses from the active tab. Hidden tabs remain connected and support fresh screenshots without being
activated.

## Browser toolbar

Click **CoBrowse** in the bottom bar to open permissions for the active browser
tab. This control never opens endpoint selection. The browser toolbar square-link
icon and injected toolbar permission indicator offer the same permission choices.

| Permission | Status text and viewport border | Access |
| --- | --- | --- |
| View | Green | Visible page text and screenshots |
| View & Interact | Violet | View, navigation, clicks and typing |
| View & Interact & Session Data | Red | Interact plus current-site cookies and storage, including local session verification |
| End | No mode color or border | Revoke live access; retain saved named-session history |

Red mode covers credentials on **every site this tab visits**, including identity
providers and destinations reached by agent navigation. The lower modes do not
expose those credentials. Status text uses lighter/darker tones for the editor
theme while preserving the requested green/violet/red meanings.

Optional server-address selection is available through **CoBrowse: Connect to
server** in the Command Palette. It opens a dedicated terminal; run the command
again to select another address. The status bar contains only the session and
permission control, not an additional endpoint button.

The integrated browser editor's top-right **CoBrowse access** square-link icon opens
a native dropdown. Choose any of the three access modes to grant that access to
the active browser tab; the active entry has a checkmark. **End** revokes access
for that tab and clears recording history. Selecting
an already checked mode leaves its grant and recording unchanged. Switching modes
creates a new grant with automatic recording; old grant history is cleared.

Mode selection itself is the explicit access grant. Status and error messages use
native bottom-right VS Code notifications; no centered modal is used. Recording starts automatically for every shared tab. This is an editor-title toolbar contribution,
alongside an injected viewport-pinned toolbar that opens the native permission picker. Other tabs have no
checkmark and End on another tab does not revoke an unrelated grant.

Native menu appearance, tab switching and notification flows require real editor
inspection and owner validation for this revision before merge.

The development implementation supports the three scoped permissions above.
Real generated-page browser checks passed; native permission-dialog,
tab-picker and final owner acceptance remain pending. See [validation](validation.md).
This is not the complete guided installer described in [setup experience](setup-experience.md).

## Share and stop

1. Load CoBrowse in the editor containing the integrated-browser tab. For the
   current development build, use [source setup](setup-source.md). The existing
   Hashnode trial can still run the previous revision until normally relaunched.
2. Select the browser tab and click **CoBrowse** in the bottom bar or the browser
   toolbar broadcast icon. Other editor windows are not implicitly included.
3. Choose a permission. Dismissing the menu changes nothing. Session Data is an
   explicit approval to read credentials and site storage; the lower modes refuse
   that operation. The Hashnode flow uses this approval without an extra Verify prompt.
4. The selected page receives the matching colored inset border and compact icon badge:
   an eye for View, eye and hand for Interact, and an additional database icon for
   Session Data, separated by `&`.
   A small dot indicates click recording. Native status text retains the mode name. The
   editor status bar shows **CoBrowse:** and the permission name. Its tooltip names the chosen tab
   and origin. This indicates an active grant, not completed agent setup.
5. Connect the agent using [the MCP guide](agent-connection.md). Read status to
   confirm the mode. For interaction, read the page first and use its fresh
   element references. After an action, observe its result before proceeding.
6. Choose **End**, or run **CoBrowse: Stop sharing**, to revoke
   access. The token/pipe is revoked immediately; marker cleanup follows. The tab
   and login remain. To change access mode, share again and make a new choice.

Screenshot capture uses the shared page's compositor surface even when another
editor, menu or overlapping notification hides it. The foreground UI stays in
place; no reveal or regrant is needed. The workbench is not the capture source.
The live grant and document origin are checked before and after capture. Direct
screenshots and automatically recorded images use the same bounded viewport path.
See [background capture](background-capture.md) for native evidence and limits.
`screenshot_timeout` means the browser
did not return pixels within the existing 15-second deadline; it is not a request
for wider permissions. Keep setup incomplete and retry only after the view is
responsive. The deadline has not been increased to hide stalls.

The colored marker is drawn **inside the browser viewport**, not around a terminal
or the native editor frame. It uses no global theme changes. The native status-bar
control is the authoritative indicator; a page can interfere with its own DOM
overlay. The border is visual feedback, not the access-control mechanism.

## Scope and recovery

The chosen tab remains shared across HTTP/HTTPS websites, ports and sign-in
redirects, including identity-provider pages. The owner requested persistent tab
grants on 2026-10-31; this supersedes earlier origin revocation. The chosen mode
stays in effect until Stop sharing, tab closure or editor closure. Other tabs are
not adopted automatically. Loading/non-web documents temporarily refuse operations.

View rejects interaction calls even if those MCP tools are listed. Interaction
supports HTTP/HTTPS navigation in the selected tab, visible control clicks, and text replacement in
supported text inputs/textarea. Password/file inputs, select widgets, arbitrary
scripts, keyboard shortcuts, dragging and new-tab control are unsupported. Other
tabs are never adopted. Cookies and browser storage require Session Data permission. Browser
permission does not override confirmation requirements for consequential actions.

`capability_denied` means the current permission does not allow that operation. `fresh_page_reference_required`
means read the page again before acting. `invalid_url` rejects non-web navigation
or credentials embedded in a URL. MCP errors contain `code`, `retryable`
and `guidance`. `observation_busy`, `protocol_timeout` and `page_loading` mean wait
briefly and observe again; they do not imply revoked consent. Check the native
sharing status before regranting. Do not blindly repeat an interaction whose
result is unknown. Status probes the actual page and reports recording and the
last marker error. Lifecycle diagnostics retain the most recent 20 entries.

After a closed connection, a stale page overlay may need a reload of that owned
tab if cleanup could not reach the browser. Never delete a profile or clear login
to fix a marker. Editor restart requires a new grant; stored connection settings
alone do not restore permission.

## Actual browser captures

The [2026-10-31 permission checks (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-permission-controls.json)
record the current source hashes, 44 passing tests and actual generated-page native
UI checks. These captures show implemented controls; they do not constitute owner
acceptance or a real-account test of the new permission flow.

[Current green View permission and separate server control (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/view-green.png)

[Current red Session Data permission and connected terminal (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/session-red.png)

[End removes the marker and mode color while keeping the connection (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/ended.png)

The same capture set includes the [permission picker (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/permission-picker.png),
[page-badge picker (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/badge-picker.png),
[toolbar dropdown (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/toolbar-picker.png) and
[server reselection (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-permissions/reselected-server.png).

Historical captures from 2026-10-30 predate the green/violet/red permission colors.
They were captured from the generated local self-test on the source hashes in
`sharing-check-results.json`. These show the page marker and action result, not
the native permission prompt or editor status-bar controls.

[Actual generated page shared in View mode, with violet border and mode caption (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/sharing-view.png)

[Actual View + Interact page after the agent typed and clicked Show phrase (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/sharing-interact.png)

## Developer check

After installing the locked dependencies in `mcp/`, run **CoBrowse: Run sharing
self-test**. It opens generated local pages, tests both modes, stop/regrant,
same-origin navigation, stale references, changed origins and tab closure through
the official MCP client and real integrated browser. It does not use account tabs.
One disposable marked page is left active for owner inspection. Stop sharing and
close only that page when finished; closing the test editor stops its fixture servers.

Reports and generated screenshots are in this profile's extension global storage:
`User/globalStorage/anvil-local.browser-state-probe/`. The official test client runs
in a child Node process, not inside VS Code's extension host. A developer launcher
can specify `ANVIL_COBROWSE_TEST_NODE` as an absolute standalone Node path. The
`ANVIL_COBROWSE_SELFTEST=1` switch is for a disposable child editor only and never
auto-shares an account page.

Changing a tab's permissions resets its child-inheritance opt-in, so consent for
a narrower grant does not silently authorize broader child access. Existing
independent child grants remain unchanged; re-enable inheritance explicitly for
the parent's new mode when wanted.

## Injected page toolbar

The compact B design uses vector eye/hand/session-data icons and a chevron for
permissions, without repeating the permission name as visible text. Its accessible
name and tooltip retain the full mode. A separate recording status remains visible.
The left panel button opens/focuses the CoBrowse sidebar in this window without
changing the grant. Feedback is a quiet flag-and-label action at the right.
The reserved height remains 36px, retaining the validated layout accommodation.
The permission border starts below the visible row, framing website content
instead of the controls. As the row scrolls out of view, the border returns to
the top of the viewport. If a layout conflict hides the row, the full-viewport
border remains visible.
Temporary content overlaps, top-layer dialogs/popovers and controls that no
longer fit are retried after two seconds, backing off through 4, 8 and 16 seconds
to a 30-second maximum if conflicts repeat. Thirty seconds of stable display
resets the delay. The row returns only after a fresh
layout check passes. Ending access cancels recovery. Structural incompatibilities
remain hidden until the document or grant changes.
An accepted recorded event briefly pulses the recording dot (450ms). Events
within 900ms are grouped into one pulse. This acknowledges the event record, not
successful screenshot capture or agent access. Reduced-motion preferences keep
the dot steady. Toolbar actions and rejected/unrecorded events do not pulse it.

On compatible pages, CoBrowse places permissions/recording and Mark feedback in a 36-CSS-pixel row before the website body. A separate 36px flow spacer reserves initial space; the controls stay fixed at the top during native document scrolling. The opaque row is the upper boundary of the website viewport; scrolling content passes beneath it. Scroll-padding keeps scrollIntoView/anchor targets below it. The permission frame starts below the bar. The permission-colored frame remains. Site elements are not reparented, and site inline styles are not rewritten. A removable CoBrowse stylesheet reserves viewport height for clipped, full-height bodies and direct viewport-height app roots. Compatible zero-top, untransformed fixed or sticky headers/screens receive a matching top offset and maximum height. Structural selectors are refreshed before reuse. Removed app roots and fixed elements lose their reservation rules; replacement viewport roots and fixed elements are measured again. SPA navigation and portal insertion/removal therefore do not permanently disable the bar. Removing the stylesheet restores current site rules. End removes the toolbar, frame and its animation-frame checks; site changes made while sharing remain intact.

The isolated-world layout check removes the bar when an unsupported overlap remains after reservation, the root uses an unsupported layout/transform/writing direction, a clipped root would lose content, a modal/popover/fullscreen is active, controls cannot fit, or the page has more than 2,000 elements. Transient overlap, top-layer and control-fit failures use the bounded recovery described above. Unsupported structural layouts remain hidden for that document/grant; a new document can be checked again. Native status text explains the fallback; **CoBrowse: Mark feedback** / Alt+Shift+M and the native permission menu remain available. MCP status reports `toolbar: flow`, `hidden_layout_conflict` or `unavailable`, plus a bounded `toolbarReason` code for fallback. This is independent of recording, which stays automatic.

The injected bar is page content, not trusted browser chrome; websites can spoof or remove it. Its controls live in a closed shadow root outside body, are omitted from page snapshots, and toolbar clicks are excluded from the website event trail. Screenshots include the bar when present; input coordinates remain viewport coordinates.

Compatibility checks are conservative geometry checks, not a universal proof for arbitrary websites: painted effects, closed page shadow roots, frame contents, delayed animation frames and hostile scripts can escape rectangle inspection. The bar is therefore best-effort and yields to detected conflicts rather than claiming native viewport isolation. Native controls remain authoritative. See [toolbar validation](toolbar-validation.md) for actual coverage and limitations.

Toolbar diagnostics in MCP status include `toolbarLayout`: viewport/scroll/bar geometry and up to ten recent fallback reasons and obstacle tag/position/rectangle records. They contain no page text, selectors, URLs or input values. Scrolled descendants are compared after applicable ancestor clipping, so offscreen content inside a scrollport does not itself count as an overlap. These checks remain advisory, not a proof of arbitrary painted effects.

Viewport overflow propagation is handled separately from ancestor box clipping: root overflow clips at the viewport; body overflow may propagate there too. Layout diagnostics are best-effort: status omits them if their isolated-world read fails, without discarding readiness/recording fields. Custom element names are reported as custom-element.

## Select an area for feedback

Choose **Feedback**, then click an element or **right-drag an area** and release to write your note. Escape cancels. The hover help lists these gestures. A right click without a drag does not create feedback. Area bounds use viewport CSS pixels and exclude the CoBrowse toolbar; agent reads and retained history identify them as area feedback rather than an element.

Area feedback includes a cropped screenshot for connected agents. Capture happens before the note prompt; unavailable or evicted images are indicated without removing your note.

Rename a session by double-clicking its name, or focus its heading and press F2. Use Reload beside an existing browser instead of opening the same address twice in that session. All closed browsers are removed from browser lists; participating session history stays available in the evidence tabs.

Opening a browser now reuses a matching live browser in the selected window. For local development addresses, standard localhost/127.0.0.1/IPv6 loopback aliases at the same scheme and port match across paths and queries; distinct ports, HTTP versus HTTPS, remote hosts and custom localhost subdomains remain separate. Existing URL, session membership and sharing permissions are preserved; focusing is separate from reload. This applies to owner openings, agent openings and approved new-browser requests. A new native VS Code browser tab is checked at its first web address too; a duplicate is closed and its existing browser is revealed. Existing tabs are not retroactively merged.

Right-click a browser row in CoBrowse Sessions and choose **Close browser** or **Reload browser**. Closing targets that exact native tab and retains session evidence; it does not delete the session. Agent opening receipts distinguish `reused:true`, `opened:false` and `focused`, and report the existing sharing/session state without applying a new grant. A reused browser may belong to another session; it is never silently moved.

### Moving browsers between sessions

**End access** revokes sharing and moves the still-open browser to **Open / not connected**. Saved activity, screenshots and feedback remain with the former session.

Drag a live browser row onto another session to move it, or onto **Open / not connected** to disconnect it. The destination is highlighted while dragging. Moving revokes the old grant; the destination permission chooser opens for fresh consent. No access level is carried across sessions automatically. Cancelling that chooser leaves the browser grouped with its destination but unshared. Duplicate-address destinations are rejected before access or membership changes.

The **Allow duplicate browsers** checkbox disables browser uniqueness for its scope. General settings supply the default for future sessions; each session can override it in its Settings tab. This changes tab reuse and duplicate-address checks, never sharing permissions.

The toolbar status value `flow` is a compatibility name for visible controls with reserved initial-flow space; after #511 the controls themselves are pinned during scrolling.
