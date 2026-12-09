# CoBrowse workspace: information architecture and design study

**Draft for owner review.** Issue [145](https://github.com/amadou-6e/agent-anvil/issues/145),
branch `docs/145`, inspected implementation `feat/142` at `8ddf414`.
Research date: 9 November 2026. Synthetic examples only; no production extension,
permissions, history, identity or retention behavior is changed.

Start with [the interactive VS Code mock catalog](mockups.html), then
[the editable data diagram](data-model.drawio). The [catalog](catalog.json)
contains the same 16 numbered types as the diagram legend. This is a conceptual
model, not a decision to create 16 databases or tables.

The proposed [visual information hierarchy](ui-hierarchy.md) maps records to sidebar entries, session editor tabs, inspector tabs, lists and details. It is a separate UI-containment view; the HTML mock now demonstrates its session/category/list/detail navigation.

## Recommendation

One **CoBrowse Activity Bar entry** opens the sidebar. Current and past sessions expand into six categories: Browser tabs, Connections, Activity, Captures, Feedback and Login transfers. Category counts describe records in that session. Categories expand independently of selection; selecting a category opens its corresponding inspector tab, and selecting a record additionally selects its list entry and details. Past sessions start collapsed. The searchable tree filters sample session/record names; it does not search private payloads.

Each session opens a separate **CoBrowse Inspector editor tab**, preserving that session's selected category and record. The inspector retains six stable tabs and displays a collapsible record entries with details expanded in place. Navigation and permission history are nested in browser-tab details; agent attribution and requests are nested in connection details. Related-record links switch to the destination tab and record. Sidebar highlighting follows inspector selection without automatically expanding or scrolling branches.

Workspace context, recent addresses, server endpoints and privacy/retention information remain outside the session tree. The mock provides separate workspace detail views; native Settings owns preferences in a product implementation. Closing a session editor does not end sharing. Past-session inspection is read-only and visibly separate from live permissions.

The sidebar answers **what is open/shared and what needs attention**. The inspector
answers **what happened, what evidence exists and which connection received it**.
VS Code Settings owns ordinary preferences; the inspector explains effective
policy and offers scoped actions rather than inventing a second settings system.

## How to design this professionally

1. **Inventory tasks and facts before drawing.** Owner tasks: orient, share/revoke,
   connect an agent, inspect a click/capture, identify disclosure, trace a child,
   revisit history, manage deletion and recover a login operation. Inspect actual
   code, not only old documentation: some older follow-actions docs still describe
   origin-change revocation, superseded by the current tab-lifetime grant behavior.
2. **Model the nouns and boundaries.** Define identity, ownership, lifetime,
   multiplicity, provenance and sensitivity. Separate a tab from a visit, an agent
   run from a connection, and a permission interval from a collaboration episode.
3. **Choose the navigation hierarchy from those tasks.** Keep live control close
   to the browser; put wide evidence and investigation in an inspector. Avoid one
   giant sidebar containing settings forms, screenshot filmstrips and every event.
4. **Specify state and interaction contracts.** Cover offline, ended, denied,
   missing/evicted evidence, unknown identity, broken lineage and recovery before
   styling the happy path. Opening a historical item must not navigate a live tab.
5. **Prototype and run task walkthroughs.** Test finding a shared child, revoking
   one tab, locating a missing image and determining what an unknown agent received.
   Record completion, wrong turns, confusion and unintended state changes; no
   fabricated user-study results are provided here.
6. **Agree consequential policy, then implement an increment.** Persistence,
   agent identity and historical disclosure are separate capability work. Review
   the model and mocked surfaces before committing to schema or extension code.

This combines native VS Code design guidance with trace-inspection patterns;
it is a design recommendation, not a claim that a trace viewer alone satisfies
CoBrowse authorization or audit requirements.

## Semantic model and nomenclature

Use concrete role names. **Session** alone is ambiguous: use *CoBrowse session*
for collaboration, *agent run* for one agent execution, *login transfer run* for
session-data verification, and *saved login profile* for reusable website auth.
The last remains outside this activity-history model except for safe operation
metadata. Browser tab IDs, sequence numbers and request IDs are scoped, not
interchangeable. Mock IDs such as `T-08` are illustrative.

| No. | Type / characteristic category | Identity and lifetime | What its inspector emphasizes |
| --- | --- | --- | --- |
| 01 | Window context / runtime | Window incarnation + workspace reference; not workspace path alone | This window's tabs and local-only unshared items |
| 02 | CoBrowse session / collaboration | New episode ID; proposed grouping | Live/ended status, scope, tabs and evidence policy |
| 03 | Browser tab / runtime | New tab-incarnation ID on reopening | Site, visibility, access, recording and parent/children |
| 04 | Page visit / navigation | One navigation occurrence, even at a repeated address | Time, redirect provenance, redacted location |
| 05 | Sharing grant / authorization | One tab + one immutable mode interval; changing mode starts another | Who granted it, mode, start/end, inheritance source |
| 06 | Agent run / actor | Issued run ID only when a harness can bind it; otherwise unknown | Claimed vs authenticated identity and evidence |
| 07 | Agent connection / transport | Adapter/connection incarnation; reconnect creates another | Endpoint, run binding, state and last response |
| 08 | Access request / operation | Unique request ID, including rejected attempts | Requester, target, authorization decision, return state |
| 09 | Activity event / observation | Sequence within a stream + stable event ID | Time, attribution confidence, ordering, missing context |
| 10 | Screen capture / artifact | Separate artifact ID; metadata and image lifetime differ | Source, capture delay, availability, access references |
| 11 | Feedback note / annotation | Note ID + page/element anchor at selection time | Owner intent, selected element, available preceding context |
| 12 | Tab spawn / relationship | Parent and child IDs + creation observation | Verified opener, unknown initiator, separate child grant |
| 13 | Recent address / derived view | Deduplicated normalized address + source visits | Last use, redaction and safe reopen without a grant |
| 14 | Server endpoint / configuration | Configured endpoint ID, not an agent or tab | Availability and connection instances; never tokens |
| 15 | Login transfer run / operation | Correlated bounded operation + exact recovery intent | Stage, verification and cleanup; no auth payload |
| 16 | Retention policy / governance | Versioned policy reference; proposal not selected | Metadata vs images vs login-profile lifetime, deletion scope |

**Characteristic types:** opaque references; timestamps with source/timezone;
stream-local sequences; enum states; booleans; counts/sizes/durations with units;
redacted addresses; evidence references; confidence/provenance descriptors.
Secret strings and browser-state blobs are not inspector characteristic types.

**Relationship types:** containment/context, participation, navigation occurrence,
authorization, connection binding, request/response correlation, evidence reference,
verified spawn lineage and derived projection. Solid diagram arrows express the
named relationship, not a network transfer. Diagram group colors identify concern
areas, not permission modes. Permission colors keep their existing green/violet/red
meaning in the UI, always accompanied by text.

### Multiplicities and integrity rules

- A window hosts many tabs and CoBrowse sessions. A session is window-scoped in
  this first proposal; cross-window aggregation remains an explicit future decision.
- Sessions and physical tab incarnations have **many-to-many participation over
  time**. Model the relation with joined/left timestamps and role; do not clone or
  redefine a physical tab as a session. Its participation is displayed within 02/03.
- Each visit belongs to one tab; a tab has many visits and sequential grants. One
  active grant per tab; an ended historical grant never reauthorizes access.
- A spawn record references exactly one child and one observed parent; at most
  one verified parent per child. Roots and unknown opener relationships are valid.
  A child grant records the source grant at creation, independently of lineage.
- A run can have many connections; a connection may initially have **no known
  run**. A connection uses one endpoint; reconnecting must not silently adopt a
  previous run's identity. Display claimed/authenticated/unknown explicitly.
- A request references an optional connection/run, a typed target, and zero or
  one authorizing grant. Discovery and denied requests may have no tab/grant.
  Its scope and decision reason are required even when authorization is refused.
- Requests may return several artifact references; one artifact can be returned
  through many requests. Never equate screenshot creation with screenshot access.
  Referenced resource IDs are constrained by the request's scope and current rights.
- Events carry origin kind (owner action, agent request, browser, extension/service
  or unknown). Correlation links establish causality only when actually observed.
  A clicked element is not necessarily attributable to a human.
- Captures have an optional trigger event/request and a source tab/visit. Notes
  reference available evidence; deletion or eviction must not leave a UI implying
  the bytes still exist. Operation 15 references a source grant and session, with
  stage observations represented in Activity 09. It is not an agent request by default.
- Recent addresses are a projection of visits, not a fourth kind of browser session.
  The data diagram intentionally omits some cross-page links; this list supplies
  their roles without routing every relationship through one crowded graph.

## Visual hierarchy and surface allocation

| Level | Surface | Primary content | Why it belongs there |
| --- | --- | --- | --- |
| 1 | Activity Bar: one CoBrowse icon | Stable entry; attention badge only for actionable issues | Persistent discoverability without repeating every command |
| 2 | Sidebar: Now / History / Connections | Short labels, clear live/ended grouping, collapsed child hierarchy | Recognition and fast switching; limit view count and tree depth |
| 3 | Selected item inspector header | Human name, state, current scope; strong live/history distinction | Establish context before showing evidence or actions |
| 4 | Inspector sections | Timeline/capture pair, access table, lineage, focused details | Wide, task-oriented investigation; progressive disclosure |
| 5 | Expanded record details | Opaque IDs, exact timings, provenance, policy version and error codes | Technical precision without forcing every user to read logs |
| Persistent context | Existing status bar and browser marker | Active tab's permissions and recording; endpoint separate | Preserve immediate control and authoritative per-tab cues |

Use a standard-style custom line icon with a clear CoBrowse label; the mock's
concentric-circle symbol is a placeholder, not a finalized icon asset. Text size
and weight separate heading, primary label, secondary site/time and tertiary IDs.
Permission color is never the only signal: mode text and an eye/hand indicator
remain. Red denotes Session Data, not necessarily an error; errors also require
an explicit label/icon so those meanings cannot be confused.

Use native TreeViews for navigation, Quick Picks for transient choices, native
Settings for preferences, and a narrowly justified editor webview for synchronized
timeline/capture inspection. Do not replace the actual browser with a mini-browser
inside the settings or history view. Do not place a second settings app in the sidebar.

## Existing controls: where they go

| Current concern | Proposed home | Shortcut preserved |
| --- | --- | --- |
| View / Interact / Session Data / End | Tab row context action and inspector consent section | Existing page badge, native permission menu and status control |
| Child inheritance | Selected source tab's consent settings; child row shows provenance | Existing inheritance picker/command |
| Endpoint selection / local terminal server | Connections view; Settings stores addresses | Connect CoBrowse/status endpoint control |
| Follow clicks, pause, delete history | Tab recording controls plus visible timeline state | Existing recording status control |
| Mark feedback / selected element | Browser selection action; note inspector and context links | Existing page action and keyboard shortcut |
| Read page, screenshots, agent click/type/navigation | Agent-access inspector for disclosure; timeline for observed actions | MCP/REST capabilities stay grant-scoped |
| Login verification / builder / cleanup / recovery | Operation details under the relevant tab/session | Setup commands remain discoverable; not top-level history items |
| Purge exports / keys / old temporary resources | Scoped maintenance action with explicit effect | Existing purge/recovery commands |
| Recent addresses / past CoBrowse episodes | History view; open a new tab with no restored rights | New, policy-dependent behavior; not claimed available today |

## Current implementation versus proposed capability

| Capability | Evidence in inspected source | Proposal gap |
| --- | --- | --- |
| Independent tab grants and explicit agent selection | `sharing-ui.js`, `discovery.js`, `mcp/client.mjs` | Sidebar projection and grouping |
| Permissions across sites, independent recording | `permissions.js`, `browser.js`, `sharing-ui.js` | Durable immutable grant intervals and historical presentation |
| Child capability inheritance | `tab-inheritance.js`, `extension.js`, PR143 | Persistent lineage and causal actor record |
| Click/screenshot trail | `follow.js`: memory, 20 events, 24 MiB base64 budget, three queued captures, ~250 ms settle delay | Session-wide timeline and opt-in historical archive |
| Selected-element feedback | `feedback.js`, `docs/feedback.md`: 20 retained notes; polling, no acknowledgements | Note inspector and per-agent read receipts |
| Shared tab discovery | `observation.js`, `discovery.js` | Owner-local complete tab list; no wider agent enumeration |
| Named agent/run access audit | IPC checks a grant token; requests contain operation/args, no authenticated run identity | Trusted adapter handshake, unique request IDs and bounded audit ledger |
| Historic addresses/sessions | No persistent collaboration archive established by inspected modules | Consent, storage, identity binding, deletion and safe reopen design |
| Saved login and transfer recovery | Settings worker/store and CoBrowse lifecycle track separate operation metadata | Overview integration; never reinterpret a login profile as collaboration history |

This inventory uses code at `8ddf414`, not the dirty root checkout or stale docs
as authority. It does not assert that uninspected branches contain no other work.

### Access accounting that remains honest

The desired question is “what information did which agent session access?”
The current token proves a grant was presented, not an authenticated named agent.
A future handshake must bind a connection to a harness-issued run identity and
show its verification source. A client-provided display name stays **claimed**.

Record requested operation, target reference, grant/version checked, allow/deny
reason, response category/size, returned resource references and delivery boundary.
Separate **attempted**, **authorized**, **generated**, **written to transport** and
**acknowledged by adapter**. The mock's “response delivered” means a proposed
bound-adapter acknowledgement, not model comprehension. Never label it “agent
read/understood” without a separate, accurately bounded receipt. Even an adapter
acknowledgement does not prove a model or person consumed the content.

Do not log raw input values, session data, tokens or full response text merely
to prove disclosure. Audit a screenshot by reference; keep its image under a
separate sensitive-artifact policy. Audit reads of history as well as live pages
if historical agent access is eventually approved. Local deletion cannot recall
information already returned to a client.

## State coverage and completeness checklist

The current HTML implements the agreed six-category session hierarchy. The live sample has two browser tabs, one connection, two activity records, one capture, one note and one transfer. Nested details cover visits, grants, agent runs, requests and child lineage. Separate workspace views cover context, recent address, endpoint and retention. The ended sample contains only browser-tab metadata; its other categories are explicitly empty. No live records are reused as historical evidence. The original global type/state selectors and repeated generic investigative panels are superseded. Disconnected/expired and full failure walkthroughs remain open design coverage.

| Check | Design coverage | Implementation / validation |
| --- | --- | --- |
| Window, integrated tabs, current and past collaboration context | 01–04; Now and History | Proposed; no sidebar extension implemented |
| Permission choices, inheritance and grant lifetime | 05/12; consent and lineage | Existing capability; proposed history |
| Agent identity vs run vs connection vs endpoint | 06/07/14 | Identity contract unresolved |
| Attempted/denied/successful access, returned information and attribution confidence | 08; Connections ? Requests | New audit instrumentation required |
| Click trail with timestamps, actor uncertainty and sequence gaps | 09; Activity tab | Current observation limits explicitly preserved |
| Screenshot timing, provenance, failed/evicted/deleted availability | 10; capture preview, provenance and past-session empty state | Full failure-specific interaction walkthrough still needed |
| Selected elements, feedback and stale context | 11; note detail | Current notes + proposed inspector |
| Parent/child relationships and unknown opener | 12; Browser tabs ? Parent / child links | Known lineage fixture; unknown state defined, not fully mocked |
| Recent addresses and safe reopen without restored rights | 13 | New metadata/normalization policy required |
| Login transfer, verification and exact recovery | 15 | Overview proposal only; does not solve issue81 |
| Retention, deletion effects, local vs agent archive access | 16; ended state | Product decisions open; no persistence activated |
| No secrets in list labels, recent URLs, logs or screenshots used for research | All fixture data synthetic; queries/fragments excluded | Real redaction effectiveness not validated |
| Keyboard focus, screen readers, high contrast and reduced motion | Native-control strategy, visible labels, HTML focus styling | Native accessibility/user testing still open |
| Empty, ended, disconnected, expired and incomplete evidence | Live/ended sessions, recording-gap record and empty lists | Disconnected/expired walkthroughs remain open |
| Scale: many tabs, long names, thousands of events, multiple windows | Filter/search/lazy tree/paged ledger proposed | Not implemented or benchmarked |
| Versioned diagram legend, mock-to-type mapping and reproducible artifact build | catalog + build + editable diagrams | Deterministic artifact checks; visual inspection recorded separately |

### Decisions needed before requirements can be accepted

1. What is the start/end boundary of a CoBrowse session, and may a session span windows?
2. Retain metadata after End, captures only by separate consent, or no history at all?
   Specify duration, storage budget, encryption/key custody, crash recovery and
   whether deleting evidence also removes minimal access receipts. Do not reuse
   the saved-login profile's seven-day lifetime as an activity-history default.
3. Which harness can authenticate agent run/conversation identity? What can be
   bound locally versus merely asserted by a remote client?
4. May an agent inspect retained history, or is it owner-only until separately
   granted? Which archive objects are in scope, and how are those reads recorded?
5. Recent-address granularity: origin only, sanitized path or explicit bookmarks?
   Decide forgotten-address versus underlying-visit deletion semantics.
6. Define guaranteed versus best-effort observations, failed audit writes and
   sampling. The current click recorder is not a complete interaction log.

## Resources and skills

### Primary product/platform guidance

| Resource | Design implication used here |
| --- | --- |
| [VS Code Activity Bar](https://code.visualstudio.com/api/ux-guidelines/activity-bar) | One clearly named, standard-style entry; it opens a view container rather than directly launching an editor panel |
| [VS Code Views](https://code.visualstudio.com/api/ux-guidelines/views) | Minimal views, native data trees, contextual actions and no action-only tree nodes |
| [Tree View API](https://code.visualstudio.com/api/extension-guides/tree-view) | Native sidebar structure, expandable data and view/context actions |
| [VS Code Webviews](https://code.visualstudio.com/api/ux-guidelines/webviews) | Custom UI only where native APIs are insufficient; theme/accessibility integration; no duplicate Settings app |
| [VS Code Quick Picks](https://code.visualstudio.com/api/ux-guidelines/quick-picks) | Short-lived selection and configuration, not persistent investigation |
| [VS Code Status Bar](https://code.visualstudio.com/api/ux-guidelines/status-bar) | Concise contextual status instead of a permanent dashboard |
| [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer) | Coordinated action list, timeline and evidence inspection; inspiration, not a claim of exact CoBrowse replay |
| [OpenTelemetry tracing API](https://opentelemetry.io/docs/specs/otel/trace/api/) | Stable correlation and causal relationships; correlation IDs alone do not authenticate actors |
| [W3C: Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) | Always pair permission/state colors with text and other visible cues |
| [NN/g: Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | Keep frequent tasks visible; reveal investigative detail on demand |

These sources support patterns, not product-specific retention policy or completed
usability validation. Professional next steps are task walkthroughs and owner
decisions, not choosing a frontend framework first.

### Local skills assessed

Links below pin the synced owning skill repository at the time of research, revision
`9523b6d64543f473503e93e3b1947c4c63e8a6f3`; sync immediately before future use.

- [Requirements development](https://github.com/amadou-6e/my-skills/blob/9523b6d64543f473503e93e3b1947c4c63e8a6f3/05-software_engineering/skill-requirements-development/SKILL.md): separate owner decisions, proposals, evidence and unresolved acceptance.
- [Requirements analysis](https://github.com/amadou-6e/my-skills/blob/9523b6d64543f473503e93e3b1947c4c63e8a6f3/05-software_engineering/skill-requirements-development/skill-analysis/SKILL.md): model the smallest useful scope and keep policy choices provisional.
- [Draw.io creation](https://github.com/amadou-6e/my-skills/blob/9523b6d64543f473503e93e3b1947c4c63e8a6f3/02-graphics/skill-drawio-creation/SKILL.md): editable diagrams, separate conceptual views, exact rendered inspection; no auto-layout quality claim.
- [UI-design workshop](https://github.com/amadou-6e/my-skills/blob/9523b6d64543f473503e93e3b1947c4c63e8a6f3/05-software_engineering/skill-ui-design/SKILL.md): assessed for screenshot/geometry comparison; its reconstruction workflow is not a substitute for this new information architecture. Existing user diagrams are untouched.
- The IDE-referenced `skill-code/skill-naming/SKILL.md` was not present anywhere
  in the synced `my-skills` checkout. No claim it was applied; the glossary above
  is the proposed nomenclature, awaiting owner agreement.
- Product Design's installed index was assessed. Its image-ideation/three-option
  workflow was not invoked: this deliverable uses code-native VS Code mocks and
  a semantic model of the existing code target, not a bitmap design exploration.

## Reproduce and review

Run `python build.py` here to generate the HTML and editable diagram from the
adjacent catalog, `mock-template.html`, `mock.css` and `mock.js`. Open `mockups.html` locally; it uses no remote scripts/fonts,
calls no API and stores nothing. Product actions are deliberately disabled;
sidebar discovery, session editors, six category tabs, record selection and related-record navigation work on fixtures.
Mockup screenshots and Draw.io exports are generated temporarily, not committed.

No prototype click changes a real permission, session or setting. This study is
ready for design inspection, not implementation approval, live fidelity acceptance
or a claim that session/access history already exists.


### Artifact verification performed

- `python build.py` succeeded; rebuilding produced byte-identical HTML and Draw.io.
- Python parser check passed. The editable XML has two conceptual views plus one
  numbered legend page; all16 catalog types appear and edge endpoints resolve.
- Local document links were checked; external research links were opened during
  research. The unavailable settings-guideline URL was not used as evidence.
- Current Chromium checks: sidebar category/item routing, six inspector categories, event ? capture links, sidebar highlighting, two-session selection isolation, past-session empty evidence, search/no-results, editor close/reopen and widths1440/960/720 passed without script errors or page overflow. Earlier global type/state and fixed-section checks apply only to superseded mock revisions.
- Implementer opened the rendered diagrams and type/composition captures. Long
  edge labels and an ambiguous shared connector were corrected and re-exported;
  odd field counts now span the final row instead of leaving a gray hole.
- Exact Draw.io exports and HTML captures are temporary under the root's ignored
  `.vscode-test/design145` directory. They are previews, not canonical user edits.
- No user task study, independent design verdict, native extension accessibility
  validation, production retention change or implemented agent audit is claimed.

The selected task is a research/design deliverable. Owner agreement on the
information architecture and policy questions is the next gate before specifying
or implementing the product increment.

### Naming sample content

Keep navigation labels (Now, History, Connections, inspector sections and Settings/help) distinct from example records. Name example records with `Sample <kind>: <concrete task or title>`: sessions, browser tabs, workspaces, servers, connections, agents and transfer runs. Use the same name in the sidebar, breadcrumb, catalog fields, activity evidence and child-tab lineage. Technical IDs remain references, never implied navigation categories. The mock explains this convention beside the sidebar and labels inspector values as sample data. Avoid ambiguous fixture names such as "Draft settings", "Provider login" or "Draft review".

### Sidebar discovery and inspector synchronization

Expand a session to discover its categories and counts; expand a category to discover individual records. Expansion controls do not change the inspector. Session labels open/focus their editor, category labels select its inspector tab, and record labels select both category and record. The tree previews up to three records per category with a Show all shortcut for larger lists; the present fixtures do not exercise large-list scale. Search temporarily reveals matches without replacing saved expansion state. Inspector navigation highlights its category and any visible selected tree record without forcing branches open. Session tabs preserve independent selections and avoid duplicate editors. This is an interactive design proposal, not implemented native extension behavior.

Inspector record presentation: collapsible entries expand their details in place. The sidebar is the sole navigation column. Selecting a sidebar record or related-record link opens its matching entry. The mock opens one record at a time; nested navigation/permission/request disclosures remain independently expandable.

### Browser editor and session stories

1. **Open or focus a browser from diagnostics.** A current session's browser record has an Open browser icon in the sidebar and an Open browser button inside its expanded diagnostic entry. Both target the same browser editor; repeat activation focuses it rather than duplicating it. Labels still select diagnostic entries. The mock renders an explicitly simulated browser page, never an iframe, live website or actual browser launch.
2. **Attach an open, unconnected browser.** Open the sample Research notes browser from Open / Not connected or its existing editor tab. Use its browser-toolbar CoBrowse icon, choose Connect to existing session, then select the session and exact sharing permission in the sidebar. Confirm there. It moves into that session's browser records. This changes fixture participation and the explicitly selected sample permission only; recording, inheritance, activity backfill and an agent connection are not created. Choosing Not shared creates no grant. The ended session is unavailable as a destination. Connect to new session uses the same sidebar flow with a session-name field. Multi-session membership is not demonstrated.
3. **Inspect a connected browser.** The browser-toolbar CoBrowse icon opens a menu offering Inspect CoBrowse. It opens/focuses that browser's session inspector, selects Browser tabs and expands the exact diagnostic entry. From there, Activity/Captures and existing related-record links expose the session's logging data. Open browser returns to the same browser editor.

The sample Research notes editor starts open but unconnected. Browser-editor open state is independent of session-inspector open state and session membership. All changes are in-memory mock state reset on reload; no native extension integration or browser sharing is claimed.

Validation for these stories: Chromium exercised sidebar icon and diagnostic-button opening, duplicate prevention/refocusing, connected browser-to-inspector round trip, disabled Connect before a session choice, attach-without-grant, exact diagnostic targeting after attach, browser close/reopen and widths1440/960/720 without script errors or page overflow. Connected/unconnected browser screenshots were visually inspected. JS syntax and artifact rebuild checks passed.

### Annotated browser-chrome refinement

The owner's annotated reference places the CoBrowse icon at the right of the standard integrated-browser address/navigation toolbar. The mock now follows that placement. An unconnected browser's icon opens Connect to new session / Connect to existing session. Either choice opens session and exact-permission negotiation in the sidebar, leaving browser page content untouched. The sidebar requires a session destination (or new name) and an explicit permission choice before confirmation; Cancel leaves the browser unconnected. Recording and child inheritance remain off. A connected browser's same icon offers Inspect CoBrowse. Existing Open browser icons/buttons still open or focus without duplication.

The page is synthetic content only. Permission choices modify fixture metadata, not real grants. Native toolbar integration, real permission enforcement and actual websites remain unimplemented. Browser navigation buttons are disabled placeholders. Sidebar and editor scroll independently in the desktop mock rather than letting negotiation stretch browser content.

Status-bar entry point: Connect to CoBrowse opens the same upward-opening menu as the active browser toolbar icon. Both use one shared menu definition and route to the same sidebar negotiation. Connected browsers show their sample mode and offer Inspect CoBrowse. With no active browser editor, the status menu first asks which open browser to target; it does not silently choose one. Escape dismisses either menu. This is mock navigation only, not a native status-bar implementation.


## Native sidebar refinement (issue #251)

The selected Foundry-style hierarchy uses the CoBrowse container title with two native collapsible view headers: Sessions and Settings. Sessions contains unassigned browsers, named session roots and a New session row. Each session uses a layers icon and an open-tab count; browser tabs keep the browser icon. Category/record navigation and explicit per-tab sharing are unchanged.

The Sessions header + and New session row open the same name prompt. Confirming creates an empty session and its inspector; it opens no browser and grants no access. Cancellation creates nothing. Empty sessions remain selectable for later browser attachment. Settings contains Extension settings (the existing extension-scoped VS Code settings) and Server connection (the existing connection chooser). It does not invent new configuration or change recording policy.

Owner refinement: individual session headings have no disclosure arrow and stay visible. Their category rows follow directly underneath and remain expandable; record selection reveals the matching category and browser/event row. The top-level Sessions and Settings section headers still collapse independently.

Flush-spacing correction: the Sessions section uses a CSP-bound webview list so headings have no native twistie gutter. Neutral headings start at the section padding and dividers separate sessions. Categories retain disclosure controls, browser entries retain an Open action, and inspector selection expands/highlights the corresponding row. Settings and the top-level section headers remain native. Expanded categories and scroll position survive updates. Standard buttons/details and arrow/Home/End handlers support keyboard navigation; full assistive-technology acceptance remains untested.

## General settings for agent browser opening (#253)

The native Settings section adds **General settings**, opening one owner editor with browser-opening permission, one access selector per current session, an optional default session and an explicit Save for this window action. Automatic sharing starts disabled; only owner-enabled session IDs/names are discoverable to agents. The session list retains inset dividers; its full-width lower boundary separates it from Settings. Runtime scope and cross-site access are explained adjacent to the form. This extends the selected sidebar design with the owner decisions from #253; no terminal functionality or persisted authorization is introduced.

## Requested browsers and localhost identities (#255)

Browser tabs can include a pending agent proposal, highlighted with a subtle warning tint and left rule. Its second line identifies it as requested by an agent and states the requested mode/site; its Review action opens owner review. Selecting the entry opens the same pending item in the inspector, including reason, requested access and explicit identity limits. Pending entries are not actual browser tabs and do not count as open tabs. Unassigned requests live under Open / not connected. Review chooses permission and destination session, or declines/cancels; it creates a tab only after approval. Existing browser entries use a separate right-aligned localhost port badge to distinguish same-title servers. Inspector names contain the same port. No navigation bar, toolbar or provider-login redesign is included.

Pending request counts are distinct from actual browser records (for example, **2 + 1 requested**). One-off initial consent is tied to the displayed origin; cross-origin redirects stay unshared pending fresh owner consent.
