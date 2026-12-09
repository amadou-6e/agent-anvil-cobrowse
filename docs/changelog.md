# Changelog

## Keep session membership and controls through reload/scroll (#511)

Native page identities retained through Reload Window recover their named session
and custom label without restoring sharing grants. A bounded encrypted metadata
index tracks membership; End access and close revoke it. The compact toolbar
stays pinned above the permission frame during native scrolling, with a separate
initial-flow spacer and anchor padding. Full browser restarts that replace page
identities still need a new connection.

## Keep registered browsers reachable from the sidebar (#413)

Open refreshes native associations on demand, handles tab-group changes, uses
bounded runtime title history for lagging native labels and serializes reveal
requests. Candidate matches still require exact activation verification. No
replacement tab, navigation or permission change is used to recover focus.

## Prevent creation-time duplicate cleanup races (#408)

Native open/state callbacks no longer close a browser during creation. Deferred,
bounded cleanup requires editor identity and quiet state, protects owner access
and approvals, and waits for actual removal before revealing the existing tab.
Owner, approved-request and MCP opens share a queue and recheck reuse inside it.
Uncertain tabs are preserved; duplicate opt-out and sharing policy are unchanged.

## Locate human-action requests by server link (#377)

MCP instructions and sharing handoffs tell agents to include a safe clickable
server link, localhost port and known window/session/tab labels whenever asking
the owner to act during or after CoBrowse. Sensitive URL components are omitted.
Fresh MCP initialization and handoff delivery are covered by protocol checks.

## Passive lifecycle and load-stage diagnostics (#387)

Added a bounded memory-only lifecycle trace, observed Close/Reload/Reveal outcomes, and safe stage/timing metadata on existing load inspections. The authenticated read-only `cobrowse_window_diagnostics` tool works without sharing and during a pending opening. It performs no page operations or automatic repair. [Contract and limits](diagnostics.md).

## Reload connected loading tabs under their live grant (#321)

Agents can use cobrowse_reload_browser on an already-connected tab with current Interact or Session Data access, even when page_loading blocks normal operations. Exact session/tab/grant checks guard dispatch. Existing sharing, membership, recording and retained history are preserved; automatic-opening policy is still required only for unassigned recovery. Agent guidance distinguishes reload from reattachment.


## Recover unbound browser rows and prefer exact URL reuse (#317)

Open can verify a sole unclaimed native editor when its restored label differs from the browser title. Multiple ambiguous editors are still refused. When existing pages share a development port, URL reuse prefers the exact address before another page on that port. Older tabs, grants and session membership are preserved.


## Repair idle background capture and keep the event trail readable (#311)

Viewport capture now keeps a temporary, target-scoped frame source active while
direct or recorded screenshots are pending. It avoids the reproduced idle-hidden
15-second capture wait without focusing the tab, changing page layout, shortening
the timeout or returning an old image. Overlapping captures share ordered frame
startup/teardown; revocation and origin checks still run before returning pixels.
Retained events, images and feedback no longer wait behind the page-operation
lock, so polling can continue during capture. Existing authorization and bounded
history/image budgets are unchanged. Native stress evidence and limits are
recorded in validation; running hosts must load the changed extension to use it.

## Repair stale views and verify Open activation (#311)

Sidebar and inspector snapshots now wait for webview readiness and retry refused
delivery instead of remembering a dropped update as delivered. Pending updates
coalesce to the newest snapshot. Open waits for actual browser activation,
protects existing same-title bindings, and can resolve a unique restored editor
without creating a duplicate. Failed focus reports a warning.

Window discovery includes bounded runtime responsiveness timings for subsequent
lag diagnosis. The reported intermittent multi-second backend stall has not been
reproduced or proven fixed by these UI corrections.

## Recover failed browser loads without repeated approval (#309)

Agents can reload the same unassigned browser under an owner-enabled interactive
session policy, then retry automatic attachment after fresh load diagnostics.
Reload waits for a replacement document; it neither grants access nor restarts
VS Code. A mistaken still-pending proposal can be withdrawn without reversing
owner review or sharing decisions. MCP instructions and receipts distinguish
failed loads from missing authorization and direct agents away from repeated
approval requests. Existing adapters must reconnect to discover the new tools.

## Approve directly into the requested session (#307)

Review shows an agent browser request's named destination. Approving the access
level assigns the tab directly to that session, without asking for the session
again. Requests without a destination still prompt for one. Successful approval
reveals the attached browser in the sidebar; an unsuccessful attachment shows a
warning rather than disappearing silently. Existing-tab review does not reload,
navigate or create another browser.

## Right-drag area feedback (#291)

Feedback selection now supports right-button dragging to mark a viewport rectangle, alongside existing left-click element selection. Hover help and selection hints describe both. Area geometry is retained and exposed to agents/inspectors without collecting underlying element text; Escape, cancellation and native right-click outside selection remain supported.

## Verify the referenced click target (#269)

Agent clicks now move the pointer first and follow hover/scroll layout changes before pressing, rather than dispatching immediately to the pre-hover point. Two matching geometry samples are required within a bounded preparation phase; presses are never retried. Native hover-induced displacement reached the wrong control before this correction and the intended control afterwards. Agent clicks report pointer-target verification separately from application outcome. The backup guard arms only after settling and rechecking; failed preparation cleans up. A detected mismatch suppresses its remaining down/up/click sequence at the dispatched point and reports click_target_mismatch; absent pointer delivery is click_not_observed. Neither is automatically retried. This hardens graph/layout movement races without guessing a browser-zoom correction. The original reported graph failure remains causally unconfirmed.

## Owner-approved browser requests and local port identifiers (#255)

Agents can queue bounded browser proposals, shown as highlighted Browser tabs
entries, and poll owner decisions. Review in CoBrowse chooses the actual access
and session before any opening. Cancellation/decline grant nothing; failed loads
retain one unshared opening. MCP guidance suggests window-only General settings
for multi-tab work and uses enabled rules without asking again. Local browser
names now include effective-port identifiers in the sidebar and inspector.

## Window-only agent browser settings (#253)

General settings let the owner allow/block agent openings, opt selected sessions into assignment and a fixed access level, and choose a default session. Automatic sharing is off by default. Rules clear on window/extension-host restart. Failed loads and changed policy do not grant access; agent inputs cannot select their own permission level. Window discovery and receipts expose the effective policy and outcome.


## Automatic shared-tab recording (#224)

Every shared grant now starts click/navigation recording, including inherited tabs and permission changes. Sharing permission includes recorded viewport images. Recording history offers deletion and failure recovery; End access stops recording. Clear history keeps recording active. Existing memory limits and agent polling remain. This supersedes the opt-in recording descriptions in historical validation evidence.


## Background viewport capture (issue #220)

Shared tabs can return fresh screenshots and opt-in recorded images while in the
background. Capture uses the page surface, keeps foreground editor/overlays in
place, and retains before/after grant checks. Status and MCP guidance no longer
treat hidden visibility as a screenshot blocker. See [native evidence](background-capture.md).

## Standalone workspace integration

- Integrate independent multi-tab grants, opt-in verified child inheritance, native session discovery and collapsible evidence inspectors.
- Add explicit agent window opening, square-link toolbar/status branding, one session status control, and actionable agent sharing guidance.
- Report bounded browser load failures independently of sharing; preserve safe network reasons.
- Exclude new settings-host/profile integration and provider-specific login changes. Previously merged provider behavior is retained.


## Unreleased: feedback in the shared tab

- Add element selection and native feedback notes in every sharing mode, with
  optional preceding click context and bounded in-memory retention.
- Add `browser_trial_feedback` and its REST operation. The standalone proxy pilot
  remains available; see [feedback usage and limits](feedback.md).

## Unreleased: isolated session lifecycle (#49, #50, #51, #52)

- Run Hashnode browser workers without external networking, using a read-only
  Unix socket to an exact-provider HTTPS gateway from the enrolled image.
- Journal exact resource ownership before creation; recover dead/finished owners
  at startup and each minute, protecting concurrent active/uncertain owners.
- Pin the default local builder and inspect its loaded result before enrollment;
  ignore ambient Docker/buildx/buildkit overrides without changing user settings.
- Delete temporary exported snapshots/keys on success, failure and cancellation,
  per owner choice. Add native legacy/orphan purge and block completion on failed
  cleanup. Ordinary browser sign-in and verifier enrollment remain intact.
- Add independent process deadlines, bounded tunnel concurrency/timeouts and
  aggregate policy-denial diagnostics. Require VS Code 1.144+ for key enumeration.
- Record [approach, usage and verification](session-lifecycle.md); the new verifier
  build tag is 0.0.3 and must be enrolled again after upgrading.
- Resolve the independent review's authentication-causality and PID-reuse findings
  with separate observations, a five-minute verification deadline and a six-minute
  run lease. Recheck at `b0dd273` found no remaining blockers in the four fixes.

## 2026-10-31: Session-transfer security review fixes

- Pin the inspected local Docker endpoint and absolute executable for each transfer;
  reject explicit host overrides and remove Docker environment overrides.
- Build and enroll a source-bound immutable verifier image in profile SecretStorage;
  refuse tag-only trust and stale enrollment before capturing session state.
- Filter refreshed state back to the approved origin and allow only typed worker
  diagnostic fields into unencrypted reports.
- Cancel verification on End/downgrade/tab closure; add automatic container removal,
  a stop timeout and a process limit. Crash cleanup and egress isolation remain gaps.
- Independent recheck at `0b37df3` found no new blockers within the documented trust
  boundary. The hardened live flow and End-during-worker cleanup passed.

## 2026-10-31: Matching sign-in completion screen

- Match the completion screen to the progress screen's centered layout, light/dark
  palette, typography and violet circle; use a static checkmark on success.
- Keep completion credential-free and apply a restrictive content security policy.
- Revalidated real Hashnode authentication using Playwright in both fresh Docker
  browsers. The resumed independent review accepted the dark completion layout;
  see the security-review entry above for transfer findings and their resolution.

## 2026-10-31: Sign-in verification throbber

- Cover the dashboard with a full-viewport Finishing sign-in screen while session
  verification runs. Keep the original document available for origin-scoped export.
- Report the waiting state to agent page reads and refuse covered dashboard actions.
  Restore the original title, inert state and accessibility attributes on cleanup.
- Use window progress rather than a browser-obscuring notification. Remove the
  throbber on failure or End; explain a completion-display failure separately.

## 2026-10-31: Permissions and server connection controls

- Offer View (green), View & Interact (violet), View & Interact & Session Data
  (red), and End (no border or mode color) from the native controls and page badge.
- Make the bottom CoBrowse control open permissions rather than stop immediately
  or select an endpoint. Add a separate Connect CoBrowse/server-address control.
- Connect to a selected server through a dedicated CoBrowse terminal. Reselecting
  replaces only that owned terminal; cancellation preserves the existing connection.
- Gate current-origin cookies and storage behind Session Data on MCP and REST.
  Use that explicit grant for Hashnode verification without a second export prompt;
  check revocation before capture and between Docker stages.

## Unreleased: Persistent tab grants and automatic Hashnode completion

- Keep the chosen tab's View/View & Interact grant across websites and sign-in
  redirects at the owner's request. Stop and tab/editor closure still revoke it.
- Expose live `visibility` and advisory `screenshotAvailable` in status/discovery.
- Detect the signed-in Hashnode dashboard, present export confirmation once, and
  continue to two Docker checks automatically. Cancel exports nothing; manual
  verification remains available for retry.
- After verified Hashnode transfer, navigate the same shared tab to the completion
  page so the user and agent see the same result. Account state stays local.

## Unreleased: Preserve native editor overlays during capture

- Apply the same guarded capture method to recorded-click images after independent
  review identified the remaining default surface-capture path. Add recording
  refusal/recovery tests and a real pending-click/native-warning check.

- Use capture-from-view instead of surface capture, which was reproduced revealing
  a hidden native browser over VS Code UI on Windows/VS Code 1.144.0.
- Refuse hidden-page screenshots with retryable `page_not_visible`, and discard
  results when the page becomes hidden during capture. No automatic activation or
  workbench pixels are returned as a shared-page image.
- Check hidden capture refusal, information and warning notifications, and recovery
  in the real generated-content MCP trial. See [native capture evidence](native-capture.md)
  for the reproduction, inspected native screenshots and remaining acceptance gates.

## Unreleased: Compact sharing badge and native stacking checks

- Replace the viewport's text label with vector eye and pointing-hand icons,
  separated by `&` for interactive access; retain a recording dot.
- Exercise native Welcome and notification occlusion during agent capture in
  the real integrated-browser trial. These checks are distinct from page CSS.

## Unreleased: Local discovery and agent interface

- Publish per-user discovery records for explicitly shared tabs and remove them on revoke.
- Add `cobrowse_discover`; existing tools accept `browser_id` and retain legacy names.
- Start stdio MCP without a profile-specific path; preserve optional `--connection`.
- Add an optional bearer-authenticated loopback REST API under `/api/v1`, with a
  generated OpenAPI contract and shared input validation.
- Keep stale grants inaccessible, require selection for multiple sessions and
  preserve browser consent/capability enforcement. Live browser acceptance is pending.

## Unreleased: Capture without browser activation

- Remove `Page.bringToFront` from agent screenshots so capture does not override
  VS Code's editor and notification stacking.
- Regression coverage checks that screenshots only request capture. Real editor
  switching, notification visibility and recovery after dismissal remain unverified
  until tested in a connected, reloaded trial window.

## Unreleased: Theme styling and informational consent

- Fix corrupted checked-menu labels and escape the checkmark in the JSON manifest.
- Use VS Code theme colors instead of hard-coded purple status-bar text.
- Shorten status items to CoBrowse access mode and Recording/Paused; move details to tooltips.
- Show access and recording permission requests as native information notifications.
- Keep warnings for actual failures. Updated appearance still requires a reload and visual validation.

## Unreleased: Native access menu

- Add a broadcast icon in the integrated browser editor's top-right title toolbar.
- Offer View / View & Interact with a checkmark on the selected mode, plus End while active.
- Scope menu state and End to the active browser tab; selecting a checked mode is a no-op.
- Use native non-modal notifications for access choices and recording confirmation.
- Keep native appearance and complete owner menu-path validation pending.

## Unreleased: Recovery and capture integrity

- Preserve retryable busy/load/timeout errors instead of requesting re-consent.
- Probe the live document in status and guard viewport capture by actual origin.
- Retry transient marker failures; keep sharing and pause recording on recovery failure.
- Retain 20 lifecycle diagnostic entries and distinguish missing API/method failures.
- Move click listeners, bindings and opaque element references into an isolated world.
- Install recording before scripts in future documents; tag uncertain attribution.
- Include device pixel ratio and intervening-navigation metadata in click evidence.

## Unreleased: Optional click following

- Add owner-confirmed recording with visible status and viewport caption.
- Add bounded ephemeral click metadata/images and explicit gaps/capture failures.
- Add pause/resume, delete and stop controls; sharing revocation clears history.
- Add incremental MCP retrieval and individual click screenshot retrieval.
- Keep real owner-click, consent UI and performance acceptance pending.

## 0.1.0: Scoped sharing and violet marker

- Add tab selection and explicit View / View + Interact / Cancel choices.
- Enforce mode and approved origin in the extension, not only the MCP schemas.
- Add same-origin navigation, native input clicks and text insertion using fresh page references.
- Add a violet inset viewport frame, mode caption and editor-owned Stop sharing status item.
- Revoke on stop, changed origin, closed tab or browser disconnection; retain login and unrelated tabs.
- Add real integrated-browser checks through the official MCP client on generated local pages.
- Keep the SDK test client outside the extension host and explicitly select its Node runtime.
- Record unresolved extension-host startup warnings and remaining native UI/owner acceptance checks.

## 0.0.4: CoBrowse name and setup experience

- Rename the source directory to tools/ui-design/cobrowse and the visible product/commands to CoBrowse.
- Define the proposed setup story, including same-chat verification, scoped access, revocation and recovery.
- Separate CoBrowse browser collaboration from the retained Docker/session-transfer experiment.
- Preserve extension, command and MCP IDs, stored profile data and Docker image identity for compatibility.
- Guided installation, arbitrary tab selection and interaction remain proposed, not shipped.

## 0.0.3 — explicit agent observation

- Add owner-granted, revocable read-only observation of the integrated trial tab.
- Use the official MCP SDK over local named-pipe IPC, with no TCP debugging port.
- Expose status, visible text and viewport screenshots, without cookie export or arbitrary script/CDP operations.
- Lock MCP dependencies; add configuration generation and live connection checks.
- Keep Docker verifier image version 0.0.2; its implementation is unchanged.

## 0.0.2 — transfer-validation prototype

- Add owner-invoked synthetic and Hashnode commands; no automatic real-account export.
- Capture site-scoped cookies and JSON-compatible IndexedDB/localStorage through the proposed page-target API.
- Save state encrypted with a key in VS Code SecretStorage.
- Verify authentication in a fresh and replacement sandboxed Docker browser; open completion only after both succeed.
- Refuse unsupported partitioned cookies and storage types. Identity-provider export remains unsupported.

## 0.0.1 — capability prototype

Demonstrate page-scoped HttpOnly-cookie access and synthetic browser storage markers. Relocate into tools/ui-design/browser-state-probe with generated results in VS Code extension storage.

- Keep named sessions selectable after all browser tabs close, retaining closed-tab metadata and requiring fresh consent for new tabs.

## Injected toolbar (issue #226)

- Combine page permissions/recording and Mark feedback into one document-flow top row.
- Remove the row on detected layout conflicts; retain the native menu/status and feedback command.
- Exclude toolbar clicks from recorded website activity and clean up isolated-world layout checks on End.

### Inline session creation

The Sessions header + and New session action now focus an inline name field. Enter creates the empty session; Escape cancels. Names require 1-80 characters, and list refreshes preserve an unfinished name. No browser is opened or access granted.

### Session settings and copied defaults

- Add Settings to each session inspector for its agent-tab access and preferred-session routing.
- Redesign General settings as a compact, themed defaults form with grouped controls and inline scope guidance, informed by GitHub Primer forms/layout patterns.
- Copy defaults on session creation; later default edits never supersede existing sessions or cancel their pending grants.
- Invalidate only the edited session's pending automatic access. Existing browser grants remain controlled by their tab permission menus.
- Keep settings runtime-only; no disk persistence or automatic restart restoration.

### Agent attribution on shared-tab access

- Forward MCP client name/version and stable bridge instance into the authenticated local access audit.
- Support optional per-call public conversation/session ID and task label, with explicit client-reported/not-verified provenance.
- Display those fields in Connections and request details without conflating socket IDs or MCP instance IDs with agent conversations.
- Keep missing conversation IDs unknown, sanitize/bound display metadata, and never use claims to grant access.

- #293: Attach selected-area PNGs to feedback, return direct MCP image content, and retain crops in encrypted session evidence.

- #295: Inline session rename, closed-unassigned-tab cleanup, one live address per session on opening/attachment, and explicit Reload actions.

- #295: Reuse/focus existing localhost-port browsers on opening and add native sidebar Close/Reload context actions.


## Dropdown interaction (#369)

- Read visible ARIA dropdown options through fresh refs, prioritized within the
  bounded snapshot; include native select values and explicit truncation.
- Add Interact-only bounded `browser_trial_press` and single-native-select
  `browser_trial_select`, with focus/disabled/stale guards and honest delivery or
  retained-value receipts. Existing trusted click targeting remains in place.
- Document recovery, synthetic event semantics and the separate private-file
  acceptance boundary.
