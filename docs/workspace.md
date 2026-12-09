# Native CoBrowse session workspace

Standalone integration: [207](https://github.com/amadou-6e/agent-anvil/issues/207).
The design/native workspace originated in #145/#147. This integration targets main
and deliberately excludes the newer settings-host and provider-specific login work.
See [integration scope and evidence](standalone-integration.md).

## Owner workflow

1. Open the CoBrowse Activity Bar icon. Open / not connected lists the integrated
   browser tabs available in this VS Code window, without granting agent access.
2. In the browser editor's CoBrowse title menu, choose Connect to new session or
   Connect to existing session. The existing sharing status control also opens
   the session menu; when no browser is active, choose its explicit target first.
3. In the sidebar, choose an existing session or enter a new name, then explicitly
   choose Not shared, View, View & Interact or View & Interact & Session Data.
   Confirmation binds the exact live tab and its approved origin. Cancel, a
   closed tab or an origin change prevents publication of session membership.
   Cancel during an in-flight grant invalidates that attachment's authorization.
4. The session opens in its own inspector editor. Six categories contain
   collapsible records; there is no second navigation column. Expanding a tree
   category discovers records; choosing its label opens that inspector category.
   Choosing a record expands its diagnostic entry. Evidence refresh preserves
   disclosures and scroll when the selected context stays unchanged.
5. Open browser in diagnostics, or the tree's inline icon, focuses the same native
   editor. Its title menu offers Inspect CoBrowse to return to its exact record.
   Closing an inspector does not revoke sharing. End access does.

Optional endpoint/terminal selection is in the Command Palette under
**CoBrowse: Connect to server**; there is no separate endpoint status item.
Collaboration sessions are not network endpoints or saved login profiles.
Recording starts automatically for every shared tab. Changing permissions starts a fresh live recorder under the new grant; the named session retains saved history. Child inheritance still requires its own explicit choice. The Recording history control clears evidence without pausing recording.

## Data and boundaries

- `workspace-state.js` owns window-local browser identity and loads the profile-local session catalog.
  Reopening a closed tab creates a new object/record and restores no grant.
  The named session remains available when its last live browser closes; closed-tab metadata remains available.
- `workspace-ui.js` owns native tree/sidebar/editor navigation. Views expose actual
  live or archived evidence, never the design's sample sessions. Session metadata and
  origin visits are encrypted in local profile storage. Origin history excludes paths, query
  strings, fragments and credentials, and is explicitly not a full navigation log.
- The owner-only inspection API reads existing click/capture/feedback stores.
  It performs no CDP operation and never starts recording or takes a screenshot.
  Capture presentation reads only already-retained PNG bytes. End, permission
  change and tab closure revoke live access while retaining saved named-session history.
- Per-grant request metadata is bounded to 100 requests and 100 connection
  occurrences. It includes known operation names and outcomes, not arguments,
  tokens, page text, cookies, profile paths or transfer payloads. A connection is
  a transport occurrence; an authenticated token is not a verified agent/run.
  “Response handed to transport” does not establish delivery or consumption.
- Inheritance records distinguish a verified browser opener from an explicit
  source token. Only successful inheritance emits lineage; unknown sources are
  not inferred from URLs or timing. A child of a session participant joins that
  session after the existing inheritance policy actually grants access.
- The transfers category accepts only allowlisted stage metadata, bounded to 20
  operations per browser. No new provider adapter is wired in this integration,
  so the category stays empty. Stage metadata cannot establish cleanup success
  or a reusable profile, and never starts a login/export.
- Webview content uses escaped text, a nonce-based CSP and local record IDs for
  commands. URLs from page content do not become executable links. No raw HTML,
  arbitrary scripts or arbitrary CDP operations are exposed.

## Historical validation and remaining limits

The revision-specific evidence below belongs to the source workstream. Current
standalone integration evidence is recorded separately in standalone-integration.md.

Node24 regression suite: **130 Node tests passed** (128 CJS + 2 ESM discovery tests), including consent cancellation,
origin races, in-flight cancellation, same-URL tab separation, webview injection,
owner evidence exclusion and revocation. Parser and whitespace checks passed.
Initial test failures were missing locked MCP dependencies in the new worktree;
`npm ci --ignore-scripts` recovered them. npm used system Node20 for installation
and warned about the >=22 engine; tests ran under the installed VS Code Node24.

A clean native VS Code profile with generated loopback HTML exercised sidebar View
consent, six categories, inspector/editor navigation, focus without duplication,
an authenticated local status request displayed with unknown agent identity, and
End clearing access. Native screenshots were inspected. No private account,
Hashnode login, publishing, cookie export or Docker transfer was exercised.
Screenshots and test profiles remain ignored local evidence, not committed files.

Outstanding acceptance/verification, owned by issue147:

- The public browser API has no reveal operation. Native focus binds an exact
  workbench tab identity while that browser is active; an unbound/background tab
  asks the owner to select it once, rather than opening an ambiguous duplicate.
  Focus was verified in a single group; group-move/race and duplicate-title
  acceptance still need broader validation.
- The available extension contribution puts CoBrowse in the browser editor title
  menu. Exact placement inside the address toolbar from the annotated mock is not
  exposed by the inspected public proposal and needs runtime/menu support.
- Persistent archives, cross-window coordination, authenticated agent/run identity,
  full navigation/permission intervals, workspace search/recent-address projection
  and long-list paging are not implemented. Sessions disappear on host restart.
- Native recording/capture/feedback, inherited-child membership, transfer-stage
  views, multiple independent session editors and accessible keyboard/high-contrast
  workflows need focused live acceptance; unit/structural checks are insufficient.
- Independent review, final CI and human acceptance are pending. Those parent dependencies applied only to the historical source PR; this
  standalone integration has no such stack dependencies.

Recovered native validation findings: the first launch lacked a debug endpoint and was retried with the known test executable; editor/API title differences initially prevented focus and were corrected; a successful consent was initially followed by a misleading failure notification when native tree reveal lacked parent resolution. Parent resolution and nonfatal navigation handling now isolate that recovered failure, with a regression test. Final tree expansion still requires owner acceptance alongside the broader live checks above.

## First-use and handoff correction

A new window with zero browsers originally showed an empty Open / not connected
category and no next step. It now shows a native welcome message, Open integrated
browser button and the session-connection instructions. The same action is in the
view toolbar and Command Palette. Its URL prompt validates HTTP/HTTPS addresses
without embedded credentials; opening a browser grants no sharing access.

The exact zero-browser native state and the button's URL prompt were checked in
an isolated profile. The first-use regression test verifies that the tree truly
returns empty (so welcome content can render), the command is linked, and opening
a browser creates no session or grant. The review walkthrough uses two actual
generated local browser tabs and an explicitly unshared example session; these
are test-only state, not fake production history. A handoff must identify and
inspect the actual visible window, dismiss first-run onboarding without signing
in, and show the owner a concrete starting action. A populated hidden test profile
does not establish that a separately launched visible profile is usable.

Independent code and visual review remains pending. The requesting owner's
negative first-use acceptance is not superseded by automated tests or a new
screenshot; a later owner check is still required.

## Approved visual treatment

The native inspector follows the owner's approved mock at design commit
`5db967a`: compact name/status/reference summaries, expandable records, underlined
category navigation and aligned label/value details. Colors use VS Code theme
tokens; the Open browser action is primary and End access is separate. The
nonce-bound stylesheet is packaged as `workspace.css`; no external styles load.
No permission, session retention or evidence collection behavior changes.

Validation: 130 tests passed under the bundled Node 24 runtime with local
named-pipe access. The direct sandboxed Node run could not create a connection
file; the supported-runtime run resolved that tooling failure. The exact native
walkthrough window was reloaded, its generated session attached with Not shared,
and its rendered inspector inspected against the approved mock. Recording and
inheritance stayed off. This verifies presentation with local fixtures, not live
account flows or full accessibility. Independent review remains pending.

## Selection, history controls and non-click outcomes

Active browser/editor selection now reveals its matching sidebar record without
stealing editor focus. Expanding a top-level inspector entry reveals and selects
that entry in the sidebar. Each category has a Collapse all icon. Retained image
previews have a minimize/expand control rather than an Inspect source event button.
The connection inspector groups short-lived transport sockets into one local
bridge per browser tab; this is not a verified agent identity. Request receipts
remain nested under that bridge and reference labels are shortened.

Clear session history requires confirmation and deletes retained activity, images,
feedback, transport/request records and displayed transfer history. It keeps tabs,
grants and the recording setting. It does not delete account profiles or cancel
login/transfer operations. Existing browser origin metadata remains separate.

Recording also captures a settled top-level/document navigation without requiring
a click. Redirects coalesce for 750ms; the existing capture queue and byte/count
budgets still apply. Navigation captures require recording already on, use the same granted-page capture checks, and retain explicit capture failures.
Hidden pages are not activated to capture them.

Validation: 134 tests passed, including redirect coalescing, pause/close safety,
exact sidebar reveal, bridge grouping and history clearing without grant removal.
In an isolated generated-page native window, two URL navigations produced two
retained navigation captures; sidebar selection, collapse-all and image minimize
were exercised and rendered captures inspected. Current real-login recordings
were preserved by leaving their extension host running. Full real-login outcome
acceptance and independent review of this increment remain pending.

## Reusable sessions

Closing the last browser tab leaves its named session available in Connect to existing session. Closed-tab records remain historical in the inspector. Sessions, access policies and retained evidence now survive windows and restarts within the same local VS Code profile. Connecting a new tab never restores an old grant: it uses an explicit permission choice or the owner's saved automatic-opening policy. Clear session history retains the session, tabs and permissions and invalidates saved evidence across windows. See [persistent sessions](persistent-sessions.md) for storage, retention and recovery boundaries.

## Sidebar actions

Use the Sessions header buttons to create a session or open an integrated browser. The session list contains session and browser records; duplicate Open integrated browser and New session action rows are removed. The header + still opens the inline session-name field.

Before the first session is created, the sidebar says ?Create a session, then connect browser tabs whenever you need them.? The hint also appears when only unconnected browser tabs are present and disappears once a session exists.
