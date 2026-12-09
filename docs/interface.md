# Interfaces and boundaries

## Registered-browser editor association (#413)

Browser registration, page loading and native editor identity are separate. Open
refreshes the active association immediately, listens for tab-group changes as
well as tab/browser activation, and serializes at most20 reveal requests. The
reveal queue is separate from the opening queue to avoid nested lock deadlocks.
A queued request rechecks whether its exact browser remains live.

Each BrowserTab retains at most five distinct sanitized title labels in a WeakMap
for the current runtime. Prior labels help locate a native editor whose title is
lagging or whose object changed after a group move. URL suffixes and sensitive
address components are removed, labels cap at160characters, and the history is
never persisted or exposed in MCP/diagnostics/evidence snapshots.

Current exact-label active binding retains its previous rules. Historical
label matches never save a binding from passive active-state notifications; they
remain candidates until an explicit native activation verifies identity. A
candidate must be unclaimed,
uniquely matched and then activate both the requested BrowserTab and native editor
within the existing bounded waits before its association is saved. Ambiguous
matches are refused; the existing sole-unclaimed-editor fallback is preserved.
No cycling through unknown editors, CDP focus, navigation, reload, replacement tab
or permission change is introduced. Duplicate-cleanup readiness still saves no
identity binding. A missing native identity cannot be reconstructed merely from
a registered record or a successful page read.

## Safe duplicate creation and cleanup (#408)

CoBrowse owner, approved-request and MCP openings share one per-window opening
queue. Reuse is checked inside that queue; two callers cannot both miss the same
not-yet-tracked opening. Owner permission prompts run before queue entry. At most
20 operations can wait/run; later calls receive `window_open_pending`. A stuck
native opening keeps its slot rather than allowing replacement openings.

The native open and state callbacks record/track only; they never close a
browser. New native duplicates are considered later, with a 500 ms quiet period,
known native editor bindings for both handles, and current duplicate policy.
A strict unique unclaimed browser/editor title pair can supply cleanup-only
readiness evidence; it never saves a binding. Ambiguous labels never authorize
cleanup. A ten-second readiness
deadline preserves an uncertain tab. Pending candidates and concurrent closes
are capped at50 each, with timers cleared on close/disposal.

CoBrowse-owned creations, session members, access decisions, active permission
setup and queued existing-tab approvals are protected from automatic cleanup.
The owner duplicate opt-out is unchanged. A native open coinciding with an owned
operation is conservatively protected as well. This may preserve a functional
duplicate when readiness/identity cannot be confirmed; it must not invalidate a
browser during creation just to enforce uniqueness.

Close acknowledgment is insufficient. Cleanup reveals the existing browser only
after a close event or list removal; after two seconds without removal it warns
once, preserves the entry and never retries that cleanup. A failed reveal never
opens a replacement. No grants, membership, native IDs or owner stale entries
are inferred, repaired or removed. Existing stale handles need separate diagnosis.

## Passive lifecycle diagnostics (#387)

`cobrowse_window_diagnostics({window_id, after})` exposes authenticated window-runtime observations independently of sharing and the opening lock. Existing load receipts add safe stage, code, elapsed/deadline and capped target-count fields. See the [complete contract](diagnostics.md) for privacy, bounds, close acknowledgment versus removal, cursor gaps and stale-evidence limits.

## Responsiveness and view delivery (#311)

`cobrowse_windows` can include `responsiveness` for each window when supported by
its loaded extension. This is runtime-only diagnostic metadata: refresh,
persistence and Open counts/last/max durations, event-loop p99/max delay, and at
most 16 slow-operation samples with elapsed times since this probe started.
The current probe uptime lets callers correlate a sample with a reported stall.
It contains no titles, URLs, page content, request
arguments or credentials. Counters accumulate for that window's extension-host
lifetime, not a fixed rolling interval. They are observations, not proof of the
cause of an earlier stall. Old running hosts can omit them.

Inspect these counters after lag and compare the current IPC response time. A
responsive metadata endpoint does not establish capture/CDP or webview health.
Do not reattach a tab that already belongs to the intended session merely to
repair its inspector. Sidebar and inspector snapshots wait for a ready webview,
retry refused delivery on a later refresh, and coalesce pending snapshots. A
delivery receipt is bounded to two seconds; stale render revisions are ignored
by the receiving view so a late send cannot replace a newer snapshot.

Open reuses a native browser editor and verifies both native-editor and browser
activation before reporting success. Each activation wait is bounded at 750 ms.
It accepts an unbound title match only when both browser title and native editor
candidate are unique and unclaimed. Ambiguous restored tabs require selecting
the intended editor once; no replacement is opened and no sharing is changed.

Automatic [shared-tab activity](follow-actions.md) provides two read-only MCP tools:
`browser_trial_events({after: 0})` returns bounded incremental click metadata;
`browser_trial_event_screenshot({sequence: 1})` returns one retained image.
Sharing starts recording automatically; editor-owned controls delete history or retry a failed recorder. End access stops it. Neither retrieval tool grants interaction or starts a new capture. Live history is untrusted; named-session evidence is also retained in encrypted local profile storage.

Retained `events`, `event_screenshot` and `feedback` reads do not take the exclusive
page-operation lock. A pending screenshot therefore does not prevent retrieving
already recorded evidence. Authentication, capability, live-tab and disposal
checks run for these reads too; they do not release another operation's lock.
Status, page reads, direct capture and actions retain the existing contention
contract. Direct and recorded screenshots temporarily share a target-scoped
frame source so an idle background surface can produce a fresh viewport without
selecting the editor; see [background capture](background-capture.md).

MCP tool failures use `isError: true` and a text content block containing JSON:
`{"code":"observation_busy","retryable":true,"guidance":"..."}`. This replaces
the earlier plain-text error body; consumers must parse `code` rather than match
prose. Tool names remain unchanged. Busy/load/protocol/socket timeouts are
retryable; observe current state before retrying any possibly dispatched action.
Status performs a live document probe and includes recording, lastError, readiness
and binding-delivery counters. It cannot certify that a user story completed.
It also reports `visibility` (`visible` or `hidden`) and `screenshotAvailable`.
`verificationInProgress` reports the sign-in throbber. While it is present, page
reads return its text and no controls; agent clicks, typing and navigation wait
with retryable `page_loading`.
`available: true` means the granted session is reachable, not that the owner can
currently see it. `screenshotAvailable` is advisory capture capability, not a visibility gate.
A reachable shared background tab can report `visibility: "hidden"` and
`screenshotAvailable: true`; capture can still fail on loading, closure or timeout.
Discovery and REST expose the same status fields. Confirm the reported title/site
before reading or capturing; a grant for a generated fixture does not cover Hashnode.

Screenshots capture the granted page's compositor surface, including when another
editor, menu or notification hides the browser. They do not activate the tab,
dismiss overlays, or return the workbench's pixels. Grant and document-origin
checks run before and after capture. Viewport bounds and existing image limits
apply; recording uses the same path without changing its separate consent.
MCP and REST share this behavior. See [background capture](background-capture.md).

The primary interface is a VS Code extension: activate(context) registers synthetic,
Hashnode, build, purge and observation commands. Normal startup also recovers
abandoned owned Docker resources and deletes legacy exports, retrying each minute;
it does not capture new account state. ANVIL_PROBE_AUTORUN=1 runs only the synthetic
developer validation, never real-account export.

Version 0.1.0 extends the original observation connection with explicit View,
Interact or Session Data grants. [Sharing](sharing.md) describes the choices,
green/violet/red viewport marker, native permission control and tested limits.
observation.js enforces the selected tab's grant mode on the local pipe; browser.js binds
the approved page target and performs fixed bundled operations. page.js owns
the marker and fresh opaque element references. sharing-ui.js handles consent,
selection and revocation. Arbitrary scripts and CDP methods are not exposed.
Cookies and JSON-compatible site storage require the third permission mode.

The MCP contract retains its browser_trial_* names for compatibility and adds
click, type and navigate tools. Schemas are declared with pinned Zod and the
official SDK. Status reports mode and capabilities; View rejects interactions
regardless of which tools the client lists. A mutating call reports only dispatch,
so the caller must observe its result before proceeding or retrying. The grant
persists across HTTP/HTTPS site changes in that same tab. Current-document origin
checks prevent stale-context races; they do not revoke the grant. Stop, tab closure
and editor closure end access.

state.js captures through the public proposed BrowserTab.startCDPSession. It
requires one matching page target, reads current-origin cookies and exports local
storage. The Hashnode and synthetic Docker trials retain their site restrictions;
the shared-tab exporter supports HTTP(S) sites only under Session Data permission.
It refuses partitioned cookies, non-JSON IndexedDB values and exports over 8 MB.
SessionStorage, service-worker caches and full profiles are unsupported. Cookie
selection covers root and current URL, not every path-specific cookie on a site.

service.js exports verifyTransfer(context, tab, options) for extension-internal use.
options.kind selects synthetic or hashnode; the synthetic verifier also needs its
generated marker. Hashnode passes an assertSessionAccess callback, checked before
capture, after capture and between Docker stages. Downgrading or ending the grant
prevents subsequent export/use. Concurrent runs for the same origin in this host
are refused. Each run temporarily encrypts a snapshot, then deletes it and its key
before completion or on failure/cancel. Durable run journals protect active owners
across editor hosts; this is not a cross-process browser-profile lease or a
production credential store.

The controller pins a local endpoint and requires a source-built immutable image
enrolled via the native build command. The builder is explicitly default/local,
and the result is inspected before enrollment. Two separate network-disabled
Hashnode workers connect through a provider-only Unix-socket gateway. WorkerRequest,
WorkerResult and GatewayStatus are Pydantic contracts in docker/models.py.
Sensitive state uses attached streams with Docker logging disabled. Reports allow
only typed diagnostics; refreshed state is origin-filtered. Exact journal labels
protect container/volume cleanup, including startup recovery. See the
[container boundary](../docker/README.md).

Hashnode verification currently depends on authenticated dashboard headings and a drafts link. Changed UI, challenge pages or an account lacking those sections can produce a false negative; treat that as inconclusive rather than exporting more data or bypassing a checkpoint. Identity-provider sessions are excluded.

If no result appears, check the disposable profile's logs for extension activation. The manifest must be UTF-8 without a BOM and the browser API must be enabled for this extension ID. If the disposable profile has safeStorage errors, preserve diagnostics and try a fresh disposable profile rather than changing security settings. build_validation_image_first means run CoBrowse: Build trusted Docker verifier; browser_worker_failed requires inspecting the verifier setup without printing stdin, state files or private page content. Other failures remain credential-free in transfer reports.

The session-transfer experiment has no REST API or general client SDK; the sharing
interface has the separate loopback REST adapter documented in
[agent connection](agent-connection.md). No production-service acceptance, public
release, concurrent-account isolation or hostile-worker containment is claimed.
The proposed VS Code API may change. Promoting it to a supported tool requires
explicit scope decisions and contribution-standard review.

## Standalone collaboration workspace

Session membership is distinct from browser grants. The sidebar and session
inspectors expose independent tabs, bounded in-memory request/activity/capture
and feedback evidence, verified opener lineage, and owner-controlled history
clearing. No new settings host or provider-specific login integration is included.
See [workspace](workspace.md) and [sharing](sharing.md).

Agents can open an unshared browser in an explicitly selected window through MCP.
Opening returns bounded load diagnostics independently of the sharing receipt.
See [opening and load states](agent-connection.md#browser-loading-is-independent-of-sharing).

## Window-scoped agent opening policy (#253)

Each session inspector's Settings tab controls that session's saved preauthorization. General settings supplies copied defaults for future sessions and never overwrites existing policies. The window IPC accepts an optional eligible `session_id`, never a mode; it returns explicit assignment/access outcomes after loading. See [policy contract and recovery](agent-connection.md#owner-controlled-automatic-assignment-and-access-253). Policy persists within the local VS Code profile and is never sourced from repository settings. Existing live tabs can be attached by exact window/tab ID using that policy, or queued for owner approval; existing permissions and memberships are preserved. See [existing-tab attachment](agent-connection.md#attach-an-existing-tab).

## Owner-reviewed browser proposals (#255)

### Failed-load recovery (#309)

The window endpoint adds `reload_browser` with exactly `{tab_id,session_id}` and
`cancel_browser_request` with exactly `{request_id}`. MCP exposes these as
`cobrowse_reload_browser` and `cobrowse_cancel_browser_request`, with explicit or
bound window selection. Reload is authorized only by an enabled interactive
session policy for an unassigned tab without an existing owner access decision
or pending proposal. It applies no grant or membership. Receipts include
`reloaded`, bounded `load`, `shared:false` and `recovery` (`load_not_ready`,
`retry_automatic_attachment`, or `state_changed`). Unknown/failed loads stay
distinct from loaded/rendered verification. Input URLs and modes are not accepted.

Cancellation is idempotent for `cancelled` requests; only `pending` requests may
transition to `cancelled`. Other owner-review/terminal states return
`browser_request_not_pending`; unknown IDs return `browser_request_unavailable`.
It withdraws a proposal without navigating, sharing or revoking. Window discovery
advertises reload support in capabilities and `browser_requests.cancel_pending`.
There is no per-agent ownership claim: authenticated local clients possessing a
request ID can withdraw its untouched proposal. See the
[recovery workflow and limits](agent-connection.md#recover-a-failed-existing-tab-309).

### Review browser proposals

The window endpoint supports request_browser and browser_request_status. Submission is a bounded proposal, not an opening or grant. Approval is an owner-only UI operation: Review shows the requested session and asks for the access level, then attaches directly to that session. The owner chooses a session only when the request omits one. Terminal status preserves successful openings after later load/grant failures. See [request contract](agent-connection.md#request-a-browser-for-owner-approval-255). Localhost browser names carry effective-port identifiers; remote labels are unchanged.

## Inline session naming

The Sessions header +, New session row and CoBrowse: New session command focus a name field in the sidebar, like Explorer rename. Enter submits a nonblank name of at most 80 characters; Escape cancels. Invalid names stay editable with an inline error. Background list refreshes preserve the draft and focus. Repeated activation focuses the same draft, and pending submissions cannot create duplicates. Creating a session opens its inspector but never opens a browser or grants access. This window supports up to 100 sessions.

## Agent access attribution

Observation requests may include a bounded `agent` display record outside their operation arguments. It is read only after token authentication. The MCP adapter supplies the initializing client name/version and a random bridge-instance UUID. Browser operation tools and `cobrowse_discover` accept optional `agent_session: {id, label?}` per call. `id` is a public conversation identifier (1-100 ASCII letters, digits, underscores or hyphens); labels are at most 80 printable characters. URLs, control/bidi characters and extra attribution fields are discarded by the host.

This is client-reported provenance, never verified agent identity or an access credential. The UI distinguishes conversation ID from MCP connection ID and local per-request socket ID. A missing conversation is explicitly unknown; it is never inferred from the bridge, ambient environment or token. Claims are not cached between calls, so a shared MCP process cannot carry one conversation claim into another call that omits it. Legacy adapters with no attribution retain Unknown agent. Claims never change permissions or approved operations.

Attribution is retained in the live grant audit and encrypted named-session history. Clear session history removes durable evidence across windows; grant disposal/restart stop access but preserve saved history. Existing old audit records cannot be retroactively attributed. Window-opening/proposal requests are outside this access-audit increment and retain their existing unverified identity text. Existing MCP processes must restart/reconnect to load the new schema and handshake forwarding.


## Click target verification (#269)

`browser_trial_click` still returns `action_dispatched`, not application success. It now includes `target_verification: "matched"` when a trusted pointer-down reached the referenced element or its descendant. A replaced/navigated document or expired guard reports `unavailable`; the agent must inspect the resulting page before claiming an outcome or deciding whether to retry.

Before pressing, CoBrowse moves the pointer to the referenced control and remeasures after hover/scroll layout. It follows the new position until two consecutive 50 ms samples agree within half a CSS pixel, with at most ten movement samples and a final arming measurement. If the arming measurement moved, settling resumes without pressing. No mouse press is retried. A continuously moving control reports `element_unstable`.

Only after settling, a short-lived window capture handler watches the first trusted primary-button down at the dispatched viewport point (within one CSS pixel). On a detected mismatch it suppresses that down and subsequent primary-button down/up/click events at the same point before downstream document handlers, and returns `click_target_mismatch`. A valid first down permits subsequent events even if its handler replaces the element. If no qualifying pointer delivery was observed, the tool returns `click_not_observed`. Neither error authorizes a blind retry. Freshly read references and the intended field must be checked first. No guard is armed during ordinary hover measurement. Any failed preparation attempts cleanup without masking its original error. Once armed, owner input at that exact point can also match the guard during the brief pre-press/dispatch window; it is not possible to distinguish owner and CDP trusted events by this listener. The guard is cleaned after dispatch or grant disposal and expires after two seconds; it does not intercept unrelated pointer coordinates or untrusted script-generated events.

This is bounded detection, not rollback: earlier window handlers or a matched pointer-down can already have changed application state. Events outside the guarded point, or after expiry, cannot be blocked by it. No zoom multiplier is inferred from devicePixelRatio; CDP mouse coordinates use CSS viewport pixels. Native hover-induced movement reproduced a wrong-control click and the settling step corrected it. Attribution to the original graph remains pending live verification.

## Area feedback (#291)

Activate **Feedback** (or Alt+Shift+M), then left-click an element or hold the right mouse button and drag a rectangle. Release to enter the feedback note. The button hover help and selection hint explain both gestures; Escape cancels selection. A right click alone or a rectangle smaller than 4 CSS pixels on either side creates no selection. Dragging in either direction works, and rectangles are clipped to the page viewport below the CoBrowse toolbar. Right-click behavior outside feedback selection is unchanged.

Element notes retain their redacted element metadata. Area notes use `kind: "area"` and a normalized `{x,y,width,height}` rectangle in viewport CSS pixels, with no element label/text. Existing notes without `kind` are treated as element notes. Agent feedback reads and retained session history preserve this distinction; the inspector shows Area and its coordinates/dimensions. Existing recording/history context is reused; area screenshots are described below and never collect underlying element text. Permissions and history-clearing rules are unchanged.

### Area screenshots (#293)

Area feedback captures a PNG of the selected viewport CSS rectangle after removing selection UI and before the native note prompt. It captures the rendered pixels at that time, not a historical reconstruction. Browser/device scaling may affect PNG dimensions. Images can contain visible personal information. Element feedback is unchanged.

Area notes report `imageStatus`: `captured`, `unavailable`, or `evicted`. Capture failure does not discard the note. Each crop is bounded to 1 MiB of base64, with an 8 MiB live feedback-image budget; older pixels are evicted before notes. `browser_trial_feedback` returns note metadata followed by sequence-labelled MCP image blocks, so agents can inspect areas directly. Native/REST feedback includes the bounded `image` record. Saved-session crops use the existing encrypted image store and clear with feedback/history. Old notes without images remain readable.

### Session management (#295)

Sessions can be renamed inline by double-clicking the session name or pressing F2 while its heading is focused. Enter saves, Escape cancels; names must contain 1-80 characters. Renaming preserves the session ID, permissions/settings and evidence, and updates saved metadata across profile windows and restarts.

Closed unassigned browsers disappear from Open / not connected. Late browser-state notifications cannot resurrect them; periodic native-tab reconciliation also handles missed close notifications. Closed session browsers also disappear from Browser tabs in the sidebar and inspector; the count includes only open browsers. Their activity, captures and feedback remain available in the corresponding evidence tabs.

CoBrowse openings and attachments allow one live browser per normalized full HTTP(S) address within a session. URL normalization removes default ports and normalizes host case; distinct paths, queries and fragments remain distinct. Checks run before opening or granting access; profile-wide encrypted reservations contain an address hash, not raw URLs. Concurrent reservations are serialized, released on close/deactivation, and abandoned claims are reclaimed when their owning extension-host process is no longer alive. Existing independent sessions remain separate. Browsers opened directly through VS Code remain unassigned until connected. Navigation updates the address reservation. If a participating browser navigates to an address already in that session, it is disconnected and returned to Open / not connected; its previous retained evidence remains in the session. CoBrowse does not prevent the website from navigating.

Duplicate attachments or cross-window reservations produce `duplicate_session_address` and open no additional browser. A matching browser already in the selected window is reused on opening as described below. Select the existing browser and use its explicit **Reload** action in the sidebar or browser inspector. Reload operates on that same native tab without granting new access. Agents may also navigate an already shared browser to its current URL with existing Interact access; rejection does not authorize an extra sharing grant. Saved archival records do not block a new live browser after the old tab closes.

Opening a browser now reuses a matching live browser in the selected window. For local development addresses, standard localhost/127.0.0.1/IPv6 loopback aliases at the same scheme and port match across paths and queries; distinct ports, HTTP versus HTTPS, remote hosts and custom localhost subdomains remain separate. Existing URL, session membership and sharing permissions are preserved; focusing is separate from reload. This applies to owner openings, agent openings and approved new-browser requests. A new native VS Code browser tab is checked at its first web address too; a duplicate is closed and its existing browser is revealed. Existing tabs are not retroactively merged.

Right-click a browser row in CoBrowse Sessions and choose **Close browser** or **Reload browser**. Closing targets that exact native tab and retains session evidence; it does not delete the session. Agent opening receipts distinguish `reused:true`, `opened:false` and `focused`, and report the existing sharing/session state without applying a new grant. A reused browser may belong to another session; it is never silently moved.

Session names must be unique within the shared profile catalog. Creation and renaming compare trimmed names without regard to capitalization; an occupied name is rejected without changing the existing session. Existing saved sessions remain readable.

Inline names: double-click a session heading or a live browser name (or press F2 on the focused row) to rename it. Enter or clicking outside saves a valid name; Escape cancels. Leaving an empty or overlong rename cancels it. Browser names are CoBrowse labels, retained with session history and preserved across navigation and session moves; the website's native browser title and address are unchanged.

Allow duplicate browsers is available in session Settings and General settings. It is off by default. General settings copy the choice into new sessions; existing sessions keep their own choice. Enabling it disables same-address reservation and same-port reuse for that session. Unassigned openings follow General settings; native openings also honor the matching existing session's opt-out. Disabling it again prevents new duplicates but does not close browsers already open. Session-name uniqueness is unchanged.

### Restored browser selection (#317)

If several already-open tabs share a development port, URL-based reuse prefers an exact normalized full address before the same-port fallback. It does not close older tabs, navigate, transfer membership or change sharing. Existing duplicate opt-outs are unchanged.

Sidebar Open targets the row identity. If its native binding is missing and no native title matches, a sole remaining unclaimed unknown-input editor can be tried. Success still requires that exact BrowserTab object and native editor to become active. Ambiguous candidates remain refused; a different browser is never reported as the requested browser. This recovery does not create a replacement tab.

### Connected reload recovery (#321)

`cobrowse_reload_browser` accepts an exact window, live tab and matching session. For connected tabs it requires the tab's current live Interact or Session Data grant, regardless of future-tab automatic-opening defaults. A read-only, revoked, missing or replaced grant cannot authorize recovery. Session mismatch and pending owner review are refused. The grant identity, live tab, membership and unchanged URL are rechecked immediately before dispatch. Same-tab redirects may change the address after dispatch without granting new access; later state changes are reported without reattachment.

Reload sends target-scoped Page.reload through fresh bounded diagnostics, so an old document's page_loading/origin mismatch does not block recovery. It can discard unsaved website state, like owner Reload. No new address argument, tab, membership, permission or history reset is introduced. A completed loaded receipt still requires rendered verification. Agents rediscover the shared browser after connected reload and never request sharing or attach it again. Existing unassigned recovery retains its owner-enabled interactive automatic policy and no-manual-decision requirements.

Login verification is protected by a host-side progress-screen lifetime guard, including asynchronous screen creation and disposal, independent of the document DOM. Active verification prevents connected reload before diagnostics and is checked again before dispatch. Completion, cancellation/failure cleanup or access revocation releases the relevant guard; retained historical transfer entries are not treated as active work.

Recovery uses the authenticated local window bridge plus the existing live interactive grant, rather than the observation connection credential. It does not add a Connections request-audit entry or take the page observation busy lock. It can interrupt an in-flight page action, which must reobserve its result; shared recording and navigation history remain active. This boundary does not authorize a new grant or arbitrary destination.


## Dropdown interaction (#369)

`read_page` includes visible ARIA combobox/listbox/menu and option/menuitem refs,
including popups portalled elsewhere in the document. Open a dropdown, read again,
then click its option's fresh ref through the existing trusted, settled click path.
Disabled ARIA composites, hidden/inert controls and disabled fieldsets are refused.
Up to 60 popup items take priority within the 100-ref budget;
`truncated: {returned, total_candidates}` exposes omitted controls. Scroll the popup
and read again for further visible items. Native selects expose `multiple` and up
to 50 `options` per control (200 options per snapshot), with index, label, value,
selected and disabled state. Long values are omitted with `value_truncated:true`;
`options_truncated` reports missing options. Native popup entries have no fake refs.

Two additive operations share the same MCP/REST schemas, authenticated pipe,
capability checks, audit and exclusive page-operation lock:

- `browser_trial_press({ref, key})`: one of ArrowUp/Down/Left/Right, Home, End,
  Enter, Escape, Space or Tab. Targets supported controls and non-sensitive text
  fields, checks focus again, guards trusted key delivery and attempts key release
  even after dispatch failure. No modifiers, arbitrary text, OS shortcuts,
  password/file/hidden fields or contenteditable. Enter may submit, Space may
  toggle and Tab moves focus; the receipt flags these possible side effects.
- `browser_trial_select({ref, value})`: an exact, uniquely matching enabled value
  in a native single-select. Disabled options/optgroups, multiple selects,
  read-only controls and ambiguous/missing values are refused. It uses the native
  value setter and bubbling synthetic input/change events, not trusted pointer
  input: `method: "dom_value_events", trusted_input: false`. A 150-ms readback
  reports `value_before`, `value_after`, `option_index` and `retained`. A controlled
  component resetting the value reports `retained:false`. Later asynchronous
  application success still needs a fresh read or screenshot. If the post-dispatch
  readback fails (for example the page disables/replaces the control or navigates),
  the receipt remains `action_dispatched`, with `retained:"unknown"` and a redacted
  `readback_error`. Observe current state; do not repeat the change to recover a readback.

Both require Interact or Session Data and the latest snapshot ref. Origin changes,
verification screens, stale refs and grant revocation retain existing guards.
`keyboard_target_unfocused` means no keyDown was sent after preparation;
`key_target_mismatch` means a redirected trusted key was suppressed when observable;
`key_not_observed` means delivery was not verified. Earlier page listeners may
already have run. Never repeat a possibly dispatched action automatically.
Read the page again after opening or rerendering a popup. A dispatch receipt alone
does not prove selection or file access succeeded.

Keyboard/select operations appear by name in the connection request audit, without
key text or option values. The existing automatic screenshot trail follows clicks
and page transitions; it does not add a dedicated event or screenshot for each
key press or synthetic native selection. Use explicit readback/screenshot to
verify these actions. Generated validation is recorded in
[dropdown evidence](evidence/dropdown-369.md); private-repository file acceptance
is separate and is not established by that fixture.

Visibility deliberately excludes transparent controls, including invisible native
overlays used by some styled widgets. Prefer a visible semantic proxy or keyboard
control when available. Popup priority is based on visible option/menuitem roles
in document order; a large permanent list can still consume the budget. The
trusted-key guard briefly observes the first matching key across the page; a
simultaneous owner's matching keystroke can affect its delivery evidence. These
are bounded first-version limits, not a claim of universal dropdown coverage.

## Reload membership and pinned controls (#511)

A native page retained across workbench reload may recover its session membership through an exact page-target identity in profile-local encrypted storage. No URL/title fallback, historical grant, recording or automatic-policy activation occurs during restoration. Explicit detach/close revokes that mapping. A replaced target, unknown session or ambiguous/unavailable metadata remains unconnected. The bounded index expires stale entries and never contains navigation URLs.

On supported shared pages, compact B controls remain viewport-visible at the top36px while a flow spacer reserves initial website space. Native document/nested scrolling remains unchanged; the permission border begins below the bar. Genuine incompatible layouts still report a conflict and retain native CoBrowse controls.
