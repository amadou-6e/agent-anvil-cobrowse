# Child-tab inheritance validation

Issue [142](https://github.com/amadou-6e/agent-anvil/issues/142), branch `feat/142`,
stacked on `fix/81` at `8fa0ca3`. User-selected scope is an explicit per-source
permission-inheritance option; no global automatic sharing.

## Acceptance evidence

At executable `a1c584d`, the full CoBrowse suite passed **113 tests** using the
installed Node 24.22.1 runtime with in-process test isolation. JS parser checks
and `git diff --check` passed. Locked MCP installation passed; the initial npm
invocation used Node20 and warned that the MCP package requires22+, so final
full-suite evidence uses Node24. An earlier supporting Node20 run passed110
before three additional scenarios were added.

Tests cover default-off consent, browser-owned opener identity, unknown/manual
children, independent grants/history, source replacement/End during lookup,
candidate End during lookup, no retroactive grant after later opt-in, duplicate
opening events, unique versus ambiguous settings source, and cancellation while
inherited attachment is pending. Existing permission/bridge/login checks remain.
These fixtures do not establish every native event ordering or account flow.

A real VS Code generated-loopback trial confirmed:

- Parent View & Interact was explicitly enabled for inheritance.
- A page-generated child opened as a new integrated browser tab.
- The browser exposed its opener ID and two independent grants were published.
- The child screenshot showed the violet frame and eye/hand badge.
- A manually opened unrelated tab remained unshared.

Only generated pages were used; no account state was exported. Temporary images
and raw native diagnostics remain ignored locally. The implementer inspected the
child capture. The attempted full native picker capture showed the generated
popup overlay instead of the picker; **native picker visual acceptance remains
incomplete**. No claim that a screenshot filename establishes its contents.

## Review and remaining gates

One scoped Claude review was approved by the owner and submitted read-only in
the existing reviewer conversation, low effort, 300-second bound. The launcher
returned native_error. Exact post-request transcript-offset inspection found only
a five-hour quota refusal: reset **16:30 Europe/Berlin on 2026-11-09**. There was
no review verdict. Pending request metadata is preserved privately; no blind
retry, replacement session or effort increase.

Independent authorization/code/doc review, native picker visual acceptance and
real settings-to-Hashnode inheritance acceptance remain open. The feature is not
merged or deployed over the existing account trial. Child Session Data inheritance
must be deliberately opted into and still merits security review. These gates
are owned by issue142; a follow-up does not waive them.

Separately under issue81, the immediate recovery state came from a failed worker
receipt with no saved profile, no sessions and no pending mutation in its exact
journal. Explicit Recover completed and settings returned to Not connected. The
underlying Uncertain cause is not yet established; this recovery is not proof of
successful real-account save/restart/reuse.


## Resumed review, 2026-11-09

The inspected quota-only request was explicitly resolved in the same reviewer
session after the owner reported availability. Claude opus-5-5, requested low
effort/300 seconds, returned **implementation APPROVE, docs APPROVE, visual
INCOMPLETE** at executable `a1c584d` plus documentation `3265b4f`. No blocking
implementation defect was found. Both supplied images were opened; the child
frame was confirmed and the picker capture was correctly rejected as evidence.

| ID | Reviewer observation | Disposition |
| --- | --- | --- |
| Q-A | Inherited Session Data permits the existing automatic Hashnode export after sign-in. | Intended exact-capability behavior under explicit source Session Data plus inheritance opt-in; real account flow remains untested. View/Interact alone cannot export. |
| Q-B | End before an inherited candidate reaches attachment can miss its pending intent. | End now forgets inheritance candidate intent even if no grant/attachment exists yet. |
| Q-C | A cancelled settings request can finish attaching its child grant. | Settings binding eligibility is passed into inheritance and rechecked before/after attachment, alongside source consent. |
| S-1 | Loaded unrelated tabs without an opener can be inspected repeatedly on state changes. | Drop a loaded HTTP(S) candidate when browser metadata has no opener; transient blank/error cases still fail closed. |
| S-2 | Toggle menu does not expose on/off; a stale picker label can flip a changed state. | Nonblocking polish retained: picker text/status tooltip show state when opened, menu explicitly says Toggle. No default or capability escalation is introduced. |
| S-3 | Page-target mapping follows the existing unique page selection. | Ambiguous targets fail closed; generated opener mapping is proven, universal native/account mapping is not. |

Corrections are batched for one focused recheck. Full supported Node24 suite now
passes **115 tests**; diff check passed. This does not imply final-head review
or lift the native picker/account acceptance gates. A separate generated-profile
probe found first-run VS Code onboarding/repository dialogs covering the picker;
no account sign-in is performed to clear that test obstruction.


## Native picker evidence recovered

A generated-only editor profile with loopback debugging exposed first-run
onboarding and parent-repository prompts. These were dismissed through normal
controls without sign-in; only that generated profile was changed. Direct
workbench inspection then showed the actual five-item native picker. The
implementer opened and inspected fresh full-workbench captures with inheritance
off and on, and exercised the real picker toggle: **Inherit permissions on child
tabs** changed to **Disable child-tab inheritance**; End stayed last. The concise
Session Data warning was fully visible. Both captures contain only generated
loopback content and remain ignored locally. Native account flow is still open.

The earlier PrintWindow images were not promoted to picker evidence. A guarded
screen capture refused to run because the generated window was not foreground;
direct isolated-workbench capture resolved the observation without capturing
other desktop windows. Fresh captures and the cancellation/metadata delta are
submitted together for one focused reviewer recheck.


## Focused recheck verdict

At `45d1cb6`, Claude returned **implementation APPROVE, native-picker visual
APPROVE, docs APPROVE**. It read the complete correction diff and opened both
actual picker captures. Q-B, Q-C and S-1 were confirmed fixed. No blocking finding
remains in this packet. Q-A is intended under explicit source Session Data plus
inheritance opt-in; actual account/human flow acceptance remains outstanding.

Nonblocking V-1 noted that the concise warning could imply Session Data for a
View-only source. The final wording names the actual currently granted mode,
with a test covering all three capabilities. This is a wording-only correction;
parser/targeted tests and deterministic checks apply without another reviewer
turn. Optional visual separator V-2 and earlier S-2 polish are deferred, with no
authorization behavior change. The reviewer did not run tests or open the native
boolean evidence file; supplied runtime evidence remains the implementer's.
