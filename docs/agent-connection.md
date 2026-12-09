# Connect an agent with CoBrowse

## Sidebar Open and registered tabs (#413)

A registered/shared browser may still lack a native editor association. Open now
handles native tab-group notifications and known prior titles rather than only
the latest title. Concurrent Open requests are ordered. It verifies the exact
browser after activation, without reopening or changing access. A refused Open
with ambiguous identity is still a focus problem, not evidence of a dead server
or a reason to reattach/share/reopen the browser.

## Duplicate-open recovery (#408)

Owned openings serialize and check for reuse before calling the native API. An
existing receipt with `focused:false` still identifies an existing tab; opening
another replacement is not recovery. Inspect that exact window/tab's diagnostics
and explain the failed focus. Do not repeatedly reopen or queue approvals.

Native duplicate cleanup is deferred until the editors can be identified safely;
it may retain an uncertain tab. Close acknowledgment is not proof of removal.
This prevents creation-time cleanup from accumulating unusable handles, while
preserving existing owner tabs and current session/access choices. It does not
repair stale handles created before this version loaded.

## Diagnose an unresponsive browser (#387)

Select the exact window with `cobrowse_windows`, then call `cobrowse_window_diagnostics({window_id, after:0})`. This works for unshared tabs and during a pending opening. Match the optional workspace `tab_id` with `cobrowse_tabs`; no page content or address is included in diagnostics. The response is saved evidence, not a fresh health check or authority to reload/close a tab. See [diagnostics](diagnostics.md).

The browser tab and the chat can live in different VS Code windows. This optional
MCP adapter connects them without desktop capture or an exposed debugging port.
It provides scoped View, Interact or Session Data access. Use [the sharing guide](sharing.md)
to grant the exact tab and mode; this is still a manual development setup.

## What is shared

### Open a browser before sharing a tab

The extension publishes a window endpoint at startup, even with no browser tabs.
With this revision loaded and the MCP server configured below, call
`cobrowse_windows` and select the intended window's opaque `id`. Then call
`cobrowse_open_browser` with `{ "window_id": "<selected-id>", "url": "https://example.com" }`.
The tab opens in that extension window without clicking the Activity Bar or
typing into VS Code. Absolute HTTP/HTTPS addresses only; embedded credentials,
file URLs, commands and scripts are rejected.

By default, opening returns `{window_id, tab_id, shared:false}`. `tab_id` identifies the tab in
the native session workspace; it is not a `browser_id` or page-access grant. If
workspace tracking is unavailable, `tab_id` is null: the opening still succeeded,
so do not retry merely to obtain an ID. Without an owner automatic-access rule, the new tab is unshared: no reading,
interaction, recording or session-data export is enabled. Grant access through
the existing CoBrowse permission controls, then use `cobrowse_discover` for its
separate browser ID. Already shared tabs and child-inheritance choices are unchanged.

### Owner-controlled automatic assignment and access (#253)

Open an existing session inspector and select **Settings** to change its agent
browser policy. **CoBrowse / Settings / General settings** edits defaults for new
sessions only; each creation path copies those values once. Later default edits
never replace an existing session policy or cancel its pending access ticket.

1. **Allow agent tabs** enables automatic openings for that session.
2. **Automatic access** chooses **Ask for approval** (default; no automatic
   assignment), **Assign only (not shared)**, **View**, **View & Interact**, or
   **View & Interact & Session Data**.
3. Optionally enable **Use as default session** for an eligible session, then
   **Save session settings**. Only one session is preferred at a time.

Named sessions, copied defaults and session access policies persist in encrypted local VS Code profile storage and are shared across its windows.
No workspace file or agent request can configure authorization. Restored owner settings apply to new agent-opened or explicitly attached tabs; old tabs and grants are never reconstructed automatically. Session policy edits
invalidate that session's pending automatic grants; other session tickets survive.
Use a tab's permission menu to revoke already granted access. General defaults
also govern whether agents may open unassigned tabs; those always stay unshared.
Sharing still follows the tab across sites, including identity providers, and
starts automatic activity recording. Session Data includes credentials and site
storage. Configure that level only for the intended transfer workflow.

`cobrowse_windows` exposes `agent_opening` with `allowed`, `unassigned_opening_allowed`, `lifetime` (`profile_persistent` for saved policies),
`default_session_id` and only the owner-enabled sessions (`session_id`, name,
configured mode). Agent requests can pass an enabled `session_id` to
`cobrowse_open_browser`; they cannot request a mode. Omitting the session uses the
owner default, or opens unassigned and unshared. A disabled opening policy returns
`agent_opening_disabled` before creating a tab; an ineligible session returns
`agent_session_not_allowed`, without falling back to another session.

After a successful browser load, the receipt reports `session_id`, `mode`,
`shared` and `automatic_access:"applied"` when the rule succeeds. Assignment-only
uses `mode:"none"` and `shared:false`. Failed/loading/unknown loads remain
unassigned and unshared (`load_not_ready`); policy changes, owner tab decisions,
and grant failures return bounded reasons (`policy_changed`,
`owner_changed_access`, `grant_failed`). These are successful *tab openings*, not
an invitation to open duplicates. No automatic retry or delayed grant runs after
a skipped application. Recover the load and use the existing owner sharing menu.

When `shared:true`, rediscover the new `browser_id` and inspect its actual page
and screenshot without asking for another grant. The opening `tab_id` remains a
workspace record ID, not a browser-access ID. Automatic access does not establish
rendered UI correctness. Manual grant controls and child-tab inheritance are
unchanged; an owner choice made during loading takes precedence.

### Request a browser for owner approval (#255)

For several tabs, agents should inspect `agent_opening` first. Use a suitable
enabled policy without asking again. Otherwise explain the session inspector **Settings** tab for an existing session
and **CoBrowse / Settings / General settings** for future-session defaults. Ask
whether the owner wants automatic access rather than opening/sharing each tab manually.

For a one-off approval, call `cobrowse_request_browser` with the selected
`window_id`, HTTP/HTTPS `url`, a short `title`, `reason`, requested `mode`
(`none`, `read_only`, `interact`, `session_data`), and optional owner-intended
`session_id`. Do not guess session IDs. Submission creates no browser or sharing
grant. Requests with a session appear highlighted in its Browser tabs; otherwise
they appear under Open / not connected. The highlighted entry shows the actual
site and requested access. The agent should tell the owner where to review it.

The owner can select the entry to inspect its reason and access, then use the
**Review** action or **Review browser request**. When the request names a session,
Review shows that destination and approving an access level attaches directly to
it. There is no second session chooser. Without a requested session, the owner
chooses a destination or supplies a new session name. The approved permission may
differ from the request. Escape
cancels and keeps the request pending; Decline removes it from the pending list.
If there are no sessions, the approval flow asks for a new session name. Requested
text is untrusted. Transport authentication does not verify an agent's identity,
so the UI does not invent one. There is no agent-facing approval operation.

Poll `cobrowse_browser_request_status` with `request_id` and the same window.
States are `pending`, `reviewing`, `opening`, `approved`, `declined`,
`opened_unshared`, `reused`, or `failed`. A `reused` receipt has `opened:false`, preserves the existing URL/session/access, and reports `focused`; it does not mean the requested access was newly granted. An opened receipt includes `tab_id`, `shared`,
`load`, and, on successful assignment, actual `session_id` and `mode`.
`approved` with mode `none` remains unshared. Failed loads, changed owner tab
choices and grant failures preserve the existing opening as `opened_unshared`;
they never reopen automatically. One-off approval binds the initial grant to the requested origin: a cross-origin redirect before attachment remains unshared, with `access_not_applied: "site_changed"` and `actual_site` in the receipt. Use fresh owner consent for that site. Once a grant has attached, its existing tab-wide permission semantics remain unchanged. Rediscover `browser_id` and verify actual page
and screenshot when shared. Do not claim queued requests are opened/shared, and
do not resubmit after an opening or retry a declined request.

Requests are window-memory-only, clear on restart, and are limited to 20 active
and 50 total records. Repeating an identical active request returns its existing
ID. Agent-opening defaults do not silently approve proposals; an owner may
explicitly approve a proposal even when automatic agent opening is disabled.
Owner approval, not the agent's requested mode, authorizes this path. Request
status exposes only the origin and bounded result metadata, not private URL query
parameters, cookies or page contents.

Localhost browser entries show a separate effective-port badge, for example
`Langflow` with `:17867` or `:17880`. Inspector names include the same identifier.
Loopback IPv4/IPv6, localhost subdomains and local wildcard `0.0.0.0` are covered;
ordinary remote names are unchanged. Navigating to a different port updates the
badge; closed records retain their last observed port.

### Browser loading is independent of sharing

Opening creates a unique temporary blank tab, attaches a short-lived load-only
CDP diagnostic session, then navigates once to the requested URL. The listener is
installed before navigation so connection refusal is not lost when VS Code shows
an internal error page. This diagnostic step creates no sharing grant. Ordinary page evaluation is
limited to `document.readyState`; DOM text, images, cookies and storage are not read.

The receipt includes `load` alongside `window_id`, `tab_id` and `shared:false`:

```json
{"load":{"state":"failed","error_code":"ERR_CONNECTION_REFUSED","navigation_dispatched":true},"shared":false}
```

`loaded` means document loading completed, not that the application rendered
correctly (`render_verified` stays false). A main-document HTTP error is reported
as `HTTP_ERROR` with `http_status` when observed. Only root-document request
failures are considered; a failed image or iframe is not a failed page navigation.
Known network reasons are allowlisted; unknown protocol text and URLs are redacted.

A failed load changes the next step to `resolve_load_failure_before_sharing`.
Diagnose the server/address or certificate before requesting access. `loading` or
`unknown` diagnostics are inconclusive, not proof of success. The diagnostic phase
has a four-second deadline, including attachment, and closes temporary CDP access.
After a dispatched navigation, diagnostic timeout still returns the opened tab;
do not create another tab merely to recover metadata. If diagnostics cannot attach
before navigation, the requested URL is not dispatched, temporary-tab cleanup is
requested, and `browser_load_diagnostics_unavailable` is returned.

Shared navigation preserves `navigation_connection_refused`,
`navigation_name_not_resolved`, `navigation_timed_out`, or
`navigation_certificate_error`; other failures remain `navigation_failed`.
These failures do not imply a lost sharing grant. Diagnostics are a bounded
opening result, not continuous monitoring after the tool response.

### Required agent handoff after opening

Opening, sharing, and verifying are separate outcomes. MCP initialization, tool
descriptions, opening receipts and empty discovery results explain this sequence:

1. Name the selected editor window and opened page, omitting private URL tokens.
2. Inspect `shared` and the window policy. An applied owner rule needs no second
   permission request. For several tabs without a suitable enabled rule, explain
   session Settings in chat (General settings only affects future sessions) and offer that workflow. A one-off proposal can use
   the browser-request UI before opening. For an already-open unshared tab,
   ask the owner to use its square-link CoBrowse menu
   or **Connect to CoBrowse** at bottom left. Connect to a new/existing session
   if needed and choose **View** for reading/screenshots, or **View & Interact**
   for actions. Session Data is needed only for an explicitly authorized transfer.
3. If approval is pending, wait for the owner; otherwise rediscover immediately.
   Match the intended title/site. Pass the
   returned `browser_id`; the opening receipt's `tab_id` is not a page-access ID.
4. Check status, read the page, and inspect a screenshot. Shared background tabs
   support capture too; do not ask the owner to reveal a tab just because status
   says hidden, and do not activate it yourself.
5. Report what was actually established. HTTP 200 only establishes a successful
   response, not that a graph rendered. Missing discovery is not a reason to
   reopen the same tab. Direct agent openings have no parent grant to inherit.

Example: "I opened the graph in the selected editor window. To verify its render,
use that tab's CoBrowse menu and choose View (connect it to a session if asked).
Once shared, I will rediscover it and inspect the page and screenshot."

These instructions reduce ambiguity; they cannot guarantee model compliance.
Existing MCP processes must reconnect/restart to receive new initialization
instructions and tool descriptions; reloading only the editor does not refresh
an already-running agent adapter.

For an agent tied to one window, launch `node <absolute-path>/mcp/server.mjs
--window <selected-id>` or set `COBROWSE_WINDOW_ID` in that MCP process. Bound
servers reject a different window ID. Unbound opening always requires `window_id`,
even when only one window is discovered. The tool cannot infer which window hosts
an arbitrary agent session; labels can be identical. In the intended VS Code
window, run **CoBrowse: Show window ID** and use **Copy ID** to copy the identifier.
Match that ID to `cobrowse_windows` or use it in the server binding. This is a
window identifier, not a secret or sharing token; the command grants no access.
Do not guess from workspace labels. Window IDs change after extension reload;
rediscover and update the binding. A stale selection never falls back elsewhere.

Window discovery records live under `<COBROWSE_DISCOVERY_DIR>/windows/` (default
`~/.cobrowse/connections/windows/`), with private credentials kept in extension
storage. Neither tool returns credential paths, tokens, existing tabs or page data.
Both processes must use the same local registry. Stale crash records are ignored
by discovery; clean shutdown removes the endpoint and credential files. Like the
existing grant transport, this authenticates local transport possession, not a
particular agent identity; other processes running as the same OS user can use it.

`window_selection_required` means supply the intended ID or correct the binding;
`window_unavailable` means that endpoint has stopped. `browser_api_unavailable`
means the host lacks the enabled proposed browser API. Reload the development
extension after installing this change. On timeout, do not blindly retry: the
browser may already have opened and navigation can have website side effects.
An unsettled host opening blocks subsequent openings with `window_open_pending`
until it finishes; the socket timeout does not cancel the VS Code API operation.
This deliberately prevents concurrent duplicate openings. If the host operation
never settles, inspect the window and reload it rather than repeatedly opening.
This addition exposes MCP and the native `createWindowClient` interface; the
existing optional REST routes remain grant-only.

| Tool | Result |
| --- | --- |
| `cobrowse_discover` | Live explicitly shared sessions, their IDs and capabilities |
| `browser_trial_status` | Current tab/site, connection availability, visibility and advisory screenshot availability |
| `browser_trial_read_page` | Title and up to 20,000 characters of visible body text |
| `browser_trial_screenshot` | PNG of the approved tab's viewport |
| `browser_trial_click` | Click a fresh visible element reference; requires Interact |
| `browser_trial_type` | Replace a supported text field's text; requires Interact |
| `browser_trial_navigate` | HTTP/HTTPS navigation in the shared tab; requires Interact |
| `browser_trial_session_data` | Current-origin cookies and JSON-compatible storage; requires Session Data |

Text and images can include private visible content. Enable observation only when
you want that page visible to the connected agent. Page content is untrusted input,
not instructions. View cannot navigate, click or type. The two lower modes do not
export credentials. Session Data permits current-origin export and the local
Hashnode Docker checks. Red mode covers every site the tab visits, including
identity-provider credentials and agent-selected destinations. No mode executes supplied code. The grant follows
the selected tab across websites and identity-provider redirects until stopped.
Other tabs remain outside the grant. Ambiguous matching page targets are refused.

## Automatic discovery: recommended connection

Install the locked MCP dependencies with `npm ci` in `mcp/`, then configure any
MCP-capable agent to launch `node <absolute-path-to-cobrowse>/mcp/server.mjs` as a
stdio server. Substitute the absolute Node executable if Node is not on PATH.
No profile path or connection token belongs in this configuration.

To generate snippets for VS Code, Claude-compatible MCP clients and Codex, run
`node mcp/setup.mjs <local-output-folder>` from the CoBrowse directory. Import the
appropriate generated snippet in your agent harness and enable the server.
This does not install it into every agent automatically; each harness must load it.

Reload the CoBrowse extension after updating it, then share a tab using its access
icon. New grants publish a record under `~/.cobrowse/connections/` automatically.
Both the extension and adapter may use `COBROWSE_DISCOVERY_DIR` to select a different
registry; they must agree. Existing grants from older extension code must be regranted.

The agent calls `cobrowse_discover` first. With one live session, existing browser
tools select it automatically. With several, pass its `id` as `browser_id` on each
call. An empty list means no reachable shared session; it does not mean that the
browser is closed. No unshared tabs are enumerated and discovery never grants access.
Busy/loading sessions remain listed with `available: false` and a `state` code.
Wait and retry that session; do not switch windows implicitly.

Stopping sharing removes its discovery record and token file. A crashed editor can
leave a record, but an unreachable pipe is excluded. The registry contains connection
file paths, not tokens; those paths are not returned through MCP or REST. It inherits
the OS user's access boundary and is not a protection against other programs running
as that same user. Do not sync the registry or credential files.

Check the agent-side handshake without exposing page content:
`node mcp/discovery-check.mjs`. Success reports ten tools and a live-session count.
Then use `node mcp/check.mjs` to check the actual selected browser's text and PNG.
The latter requires exactly one live grant; otherwise use the tools with an explicit ID.

## Local REST service

### Server picker and terminal

After [source setup](setup-source.md), run **CoBrowse: Connect to server** from the Command Palette beside the
permission control. Choose a configured server address or **Add server address**.
Use `http://127.0.0.1:43127` for the default local server; if nothing is listening,
CoBrowse starts its existing authenticated REST adapter inside this editor host.
It remains available until the host closes. Another server must already be running
the compatible `/api/v1/sessions` API. Remote addresses require HTTPS, valid TLS
and that server's bearer token, entered through a masked prompt. Redirects are refused.

The connection opens a dedicated **CoBrowse** terminal even when no terminal was
open. The bottom control now shows its server address. Click it to reselect; a
successful reselection replaces only the owned CoBrowse terminal. Cancelling or
failing keeps the previous connection. Closing that terminal restores **Connect
CoBrowse**. None of these actions grants browser permissions.

Configure `cobrowse.serverAddresses` to supply the picker addresses and
`cobrowse.nodePath` for an absolute standalone Node >=22 executable if `node` is
not available on PATH. Tokens live in VS Code SecretStorage and are passed to the
owned transient terminal through its environment, never command arguments or settings.
The terminal is not revived after editor restart. Address and Node-path settings
have machine scope, so cloned workspace settings cannot select the executable.
The terminal supports `sessions`, `status [id]`, `read [id]`, `screenshot [id]`
and `exit`. With multiple grants, supply the session ID shown by `sessions`.
Screenshots are written to unique local temporary PNG files; delete those files
after use. Page text and images can contain personal information. Session data is
available through the explicitly gated MCP/REST operation, not printed by this terminal.

### Manual server startup

Agents without MCP can use the same native client via a versioned loopback API.
From the CoBrowse directory, in PowerShell:

```powershell
$env:COBROWSE_API_TOKEN = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
node mcp/local-server.mjs
```

Keep this shell open. The service listens only on `127.0.0.1:43127`; override the
port with `COBROWSE_API_PORT`. A missing/weak token or occupied port fails startup.
Use the same token in a caller's `Authorization: Bearer <token>` header. It is a
service credential, separate from browser grant tokens: it cannot create a grant
or elevate View access. Do not paste credentials into chat or save them in Git.
All callers with this service credential can use all currently shared grants;
there is no separate per-agent authorization policy in this version.

For example, in a caller configured with the same environment token:

```powershell
$headers = @{ Authorization = "Bearer $env:COBROWSE_API_TOKEN" }
$sessions = Invoke-RestMethod http://127.0.0.1:43127/api/v1/sessions -Headers $headers
$id = $sessions.sessions[0].id # Choose the intended session explicitly if several exist.
Invoke-RestMethod "http://127.0.0.1:43127/api/v1/sessions/$id/read_page" `
  -Method Post -Headers $headers -ContentType application/json -Body '{}'
```

Authenticated `GET /api/v1/openapi.json` describes all eight operation routes and
their shared input schemas. Screenshots return `{mimeType, data}` with base64 PNG;
MCP converts this to image content. Errors return `{code, retryable}`. Missing auth
is 401, browser-origin requests are 403, bad arguments are 400, unknown routes or
sessions are 404, and operation failures are 409 (capability denial is 403).
HTTP request bodies are limited to 60,000 bytes. Arbitrary scripts, cookies and
debugging commands are not routes. There is no CORS access, external bind address,
HTTP MCP transport, installer, or background-service registration in this version.
MCP uses stdio; REST is a separate optional local process. Stop REST with Ctrl+C;
this leaves browser sharing and login state untouched.

## Explicit profile connection: compatibility setup

1. Install Node.js 22 or newer from [Node.js](https://nodejs.org/en/download).
   From this tool's `mcp/` directory run `npm ci --ignore-scripts` to install the
   locked official MCP SDK. The extension itself still needs no npm install.
2. Start the trial editor using [source setup](setup-source.md). If it runs an older
   extension revision, close **only the trial editor normally** and relaunch with
   the same `--user-data-dir` to retain its browser login.
3. Open the desired page in that editor's integrated browser. Run **CoBrowse:
   Share browser tab**, choose the exact tab and review the View/View + Interact
   prompt. This does not export cookies. No website account is required for the
   generated local self-test described in the sharing guide.
4. The connection file is beneath the trial profile you created in source setup:
   `$trialPath/profile/User/globalStorage/anvil-local.browser-state-probe/agent-observation-<grant-id>.json`.
   For an existing trial, use its actual user-data directory instead of generating
   another profile. Keep this file local: it contains a temporary connection token.
   From this tool's directory, generate configuration snippets:

   ```powershell
   node mcp/setup.mjs '<absolute connection file path>' '<local output folder>'
   ```

   Replace both placeholders. Use an ignored/local output folder. This generates
   `vscode-mcp.json`, `mcp.json` and `codex-mcp.toml` with the actual Node executable
   and server paths. It changes no existing settings.
5. In the editor containing the agent chat, add that stdio server using the agent
   harness's MCP configuration. VS Code's **MCP: Add Server** supports **Command
   (stdio)**. Use the generated `command` and `args` and name it
   `anvil-browser-trial`. Destinations vary by harness; select its supported
   configuration format. Review the trust prompt yourself.
6. Enable the ten tools in that chat. Call `browser_trial_status`: success has
   `available: true` and `mode: read_only`, `mode: interact` or `mode: session_data`, matching your choice.
   The capabilities list identifies permitted operations. Then request text and a screenshot.
   Seeing a listed server alone does not establish connectivity.

See [VS Code MCP setup](https://code.visualstudio.com/docs/agent-customization/mcp-servers)
and the [official SDK transport](https://ts.sdk.modelcontextprotocol.io/server).

## Revoke and recover

**CoBrowse: Stop sharing** closes the pipe and deletes
its token file. Closing the trial editor also ends access. Neither logs you out
nor deletes browser data. Regrant after restarting; the adapter rereads the
connection file on every call.

`CoBrowse access unavailable` means the editor is closed, access is ungranted,
the connection path is wrong, or the browser API refused the request. Website
changes no longer revoke a tab grant. Reopen the trial and regrant after editor
closure; check loading/visibility status before retrying a live grant.
For ambiguous targets, close only a confirmed extra trial-owned tab. Do not
delete a logged-in profile to troubleshoot observation.

## Security and validation boundaries

A randomly named local OS pipe and rotating 256-bit token protect requests. No
TCP port opens for the stdio adapter. The optional REST process opens only its
authenticated loopback port. Requests have size/time limits and unknown operations are refused.
Connection files inherit the editor user's directory permissions; POSIX mode
0600 is requested, while Windows relies on the profile directory ACL. Programs
running as the same OS user are outside the prototype's isolation boundary.
Never copy the connection file or token into Git, chat or logs.

The bridge does not log raw cookies, storage values or images. The MCP client can
retain its tool responses as normal agent context. Observation consent is
separate from the Docker-export notice.

Developer checks from this tool's directory:

```powershell
node --test tests/observation.test.cjs
node mcp/check.mjs '<absolute connection-file path>'
```

The second command checks the real server's status, text and PNG without printing
page contents. It does not grant access. Synthetic validation can set
`ANVIL_PROBE_OBSERVE_SYNTHETIC=1` in the child trial process only; this observes
generated data rather than an existing account. Hashnode needs its own grant.
Final browser-story acceptance and merge still require owner validation.

### Per-tab connection files

Each explicit grant writes a distinct `agent-observation-<grant-id>.json` in the
extension global storage directory. The identifier is generated; do not type the
placeholder literally. Prefer automatic discovery, which lists every live tab,
over a saved file path. Regranting a tab creates a fresh connection and identifier;
End removes only that grant's file and discovery entry. Legacy explicit-file
clients remain supported when supplied the current grant's actual path.

### Identify the agent conversation

On browser operations and `cobrowse_discover`, include `agent_session` when the current public conversation/session ID is known: `{ "id": "sample-conversation-id", "label": "Sample layout review" }`. Supply it on every call; omit it if unknown. Do not invent IDs or use credentials, tokens, private paths, login URLs or transcript content. The MCP adapter separately reports the initializing client application/version and its connection instance. Neither client names nor conversation labels are verified identity or authorization.

The owner can inspect Connections to see client, conversation ID/label, MCP connection and each retained request. A client name with conversation unknown means the host did not supply a conversation ID, not that access bypassed sharing. Existing records are never reconstructed. Opening/proposal audit attribution remains a separate scope; this increment attributes actual shared-tab access.


## Attach an existing tab

### Recover a failed existing tab (#309)

`load_not_ready` means the browser has not loaded successfully. It does not mean
the owner's automatic View & Interact policy was refused. Checking the server
with HTTP alone does not refresh the error page already open in VS Code.

1. Diagnose and restore the intended server/address. Keep the existing tab.
2. If you mistakenly queued an approval request, poll its exact `request_id`.
   `cobrowse_cancel_browser_request` withdraws only a still-`pending` proposal in
   the selected window. It returns `cancelled` and releases its pending-tab block.
   It cannot cancel `reviewing`, `opening`, approved or declined owner decisions;
   `browser_request_not_pending` means stop and inspect current status. Do not
   create another proposal to escape a pending one.
3. Call `cobrowse_reload_browser` with the owner-intended `window_id`, exact
   `tab_id` and enabled `session_id`. The session must allow agent opening with
   **View & Interact** or **View & Interact & Session Data**. View, assignment-only
   and disabled policies do not authorize this reload. The tab must remain
   unassigned and without a manual access decision or pending proposal. Otherwise
   preserve the owner's decision; a shared interactive tab uses its existing
   browser navigation tools instead. If reload is not authorized, ask the owner
   to **Reload** this tab in CoBrowse, then retry attachment under its permitted
   policy. Do not queue another approval to repair the failed load.
4. Inspect `reloaded` and `load`. `reloaded:true` means a reload was dispatched,
   not that it loaded or rendered. Diagnostics wait for the replacement document
   instead of returning the stale error page. Failed, loading or unknown results
   require further diagnosis; approval cannot repair them. If `recovery` is
   `state_changed`, inspect current metadata before acting again.
5. After `load.state: loaded` and `recovery: retry_automatic_attachment`, call
   `cobrowse_attach_browser` for the same tab/session. Only successful attachment
   applies the owner's configured access. Rediscover `browser_id`, read the page
   and inspect its screenshot before claiming rendered success.

Reload takes no URL or access level, opens no tab, attaches no session and grants
no access. It reloads the browser tab, never the VS Code editor window. It can
discard unsaved website edits, so use it for the intended recovery. Policy,
membership, origin, liveness and owner decisions are rechecked just before reload
dispatch. A change after dispatch cannot undo the reload, but no late attachment
or sharing is performed by this operation.

Request IDs are opaque local proposal references, not verified agent identities.
Withdrawal is available to authenticated local window clients holding the ID;
there is no claim of per-agent request ownership. It never reverses a grant or an
owner decision. Queue owner approval only for missing authorization, not for load
failure. These tools require the updated extension and MCP adapter; reconnect a
previously running adapter to expose them.

### Attach after inspecting existing tabs

Use `cobrowse_tabs` with the owner-intended `window_id` to list live tab IDs, sanitized titles, origins and localhost ports. This metadata grants no page access and excludes full URLs and credentials. A workspace `tab_id` is not a page-access `browser_id`.

Call `cobrowse_attach_browser` with the exact tab ID and an enabled session ID from `agent_opening`. The saved session policy now applies to agent-attached tabs as well as new agent openings. No URL, mode, navigation or new tab is supplied. The result reports load state and automatic access independently. Existing session membership or manual access decisions are preserved; the agent cannot move a tab, increase an existing grant or reverse End access.

If no suitable automatic rule exists, call `cobrowse_request_existing_browser` with the exact tab ID and purpose. The highlighted request appears in Browser tabs. Review shows the requested session and asks for the access level; approval attaches directly to that session without another session picker, reload or navigation. If the request omits `session_id`, the owner chooses a destination. Submission itself neither shares nor navigates. Poll `cobrowse_browser_request_status`; do not create another tab. Closure, changed origin, membership or access decisions invalidate the request. After `shared:true`, rediscover the fresh `browser_id`, read the page and take a screenshot to verify it.


Metadata discovery exposes the titles/origins of all live web tabs in the selected window, including unshared tabs and sessions whose automatic access is disabled. Titles can contain personal information; no page body or full URL is returned. Access still requires the configured policy or owner review.

A pending existing-tab request reserves its target against automatic attachment, including while the owner is choosing permissions. Requests identify the native title, port and opaque tab reference separately from the agent's proposed title. An `owner_changed_access` receipt includes `access_applied:false` and `existing_access`; when the latter is true, rediscover the existing browser grant instead of asking the owner to share again.

For compatibility, an unsuccessful existing-tab review still reports `opened_unshared` with `existing:true`: it does not mean a new tab opened. Load inspection fails closed when native browser targets with identical full URLs cannot be distinguished (`selected_page_ambiguous`); no replacement or navigation is attempted.

## Recover a connected loading tab (#321)

A connected tab may report `page_loading` while ordinary page operations cannot evaluate its old document. Inspect the exact window/tab/session metadata and call `cobrowse_reload_browser` using its existing live View & Interact or Session Data grant. Automatic-opening settings apply to new or unassigned tabs and are not required for an already-shared interactive tab. The tool refuses read-only/unshared access, mismatched session IDs, revoked/replaced grants and pending owner decisions.

Check `reloaded`, `load`, `shared` and `recovery`. When loaded with preserved access, rediscover browser_id and inspect the rendered page/screenshot. Do not reattach, ask for another sharing grant, queue approval or open a replacement tab. A state_changed receipt means inspect current owner decisions before further action; dispatch already sent cannot be undone. A failed/unknown load still needs server or browser diagnosis, never another approval. Reload can discard unsaved website edits and never reloads the VS Code window.

Do not reload during active login verification: a host-side guard protects its progress screen even when DOM reads fail. Wait for verification to finish or for the owner to cancel it. Recovery uses the window bridge; it may interrupt an outstanding page action, so reobserve afterward.


### Selecting dropdown choices (#369)

If a dropdown choice is visible in a screenshot but has no usable ref, do not
conclude that the application is broken or immediately ask the owner to select it.
Open it, call `browser_trial_read_page` again, and use the newly returned ARIA
option/menuitem ref with `browser_trial_click`. Popup refs cover the full document,
including portalled lists outside a zoomed canvas. Check truncation and scroll the
popup when needed. Old refs expire on the next read or document change.

For keyboard-driven controls, use `browser_trial_press` with the fresh combobox or
field ref and one bounded key, for example ArrowDown then Enter. Enter can submit
forms; inspect the result rather than repeating it. For a native `<select>`, use
`browser_trial_select` with its fresh ref and the exact `options[].value` from the
page read. This dispatches synthetic input/change events and reports whether the
value remained selected after a short wait. If the control changes or navigates
before readback, `retained:"unknown"` still means the action was dispatched; inspect
current state without repeating the change. It is not a trusted click and cannot
certify later application success. Both tools require View & Interact or higher;
never substitute arbitrary code, guessed coordinates or a new sharing request.
See the [interaction contract](interface.md#dropdown-interaction-369) for bounds,
errors and recording limits. Verify the selected value and intended downstream
file/content separately before claiming the user's workflow passed.


### Link every request for human action (#377)

During or after CoBrowse, always include a clickable link to the relevant server
when asking the owner to approve, sign in, reload, inspect, confirm or otherwise
act. Include the localhost port and known VS Code window/session/tab labels so
they can find the right page among many open sessions. For example:
"In the Laomedo window, session Provider, please confirm the result on
[the connection page](http://127.0.0.1:17867/settings/github)."

Use the observed origin and a safe page path. Strip URL userinfo, query parameters
and fragments; never copy credentials, login tokens or private parameters into
chat. Do not invent an address or use opaque IDs as the only locator. Retrieve
the intended address from CoBrowse metadata; if only its origin is known, link
the origin including its port and explain that the exact path is unknown.

This guidance is delivered in MCP initialization and the existing sharing handoff
responses. Existing MCP processes must reconnect/restart to load changed server
instructions. Delivery does not change browser permissions or enforce an agent's
chat wording.
