# Hashnode login completion

Start **CoBrowse: Connect Hashnode and verify Docker** and sign in. The app
recognizes the authenticated dashboard without a manual Verify click. An already
signed-in active Hashnode home tab can resume the same flow.

The detector observes only the selected Hashnode tab and returns a boolean based
on **Your publications**, **Continue writing** and **All drafts** dashboard markers.
Those markers were observed on the actual signed-in dashboard on 2026-10-31. It
does not export cookies, storage, page text or screenshots. Provider redirects are
pending for detection. Changed Hashnode markup may require detector adaptation.

Choose **View & Interact & Session Data** in CoBrowse permissions to approve
session export and local Docker verification. That red mode is the approval;
there is no additional Verify confirmation after login. With View or Interact,
login detection waits and explains which permission is needed. Upgrading resumes
the detected flow automatically. Concurrent actions are serialized; closing,
ending or downgrading the selected grant prevents subsequent session use.

Once verification starts, a full-viewport **Finishing sign-in…** screen with a
throbber covers the dashboard. The Hashnode document stays loaded underneath so
its session can be checked without changing the export origin. The covered body
is inert and hidden from accessibility navigation; CoBrowse page reads report
the waiting screen and expose no dashboard controls. Reduced-motion settings
disable the spin while retaining the waiting text. No progress notification
obscures the browser: the secondary native progress uses the window status area.
Agent navigation also waits with retryable `page_loading` while this screen is
present. Status reports `verificationInProgress`; direct owner navigation remains
available, and the existing completion URL guard prevents replacing a changed page.

Success replaces the waiting screen with completion only after both browser
checks pass. Errors remove the waiting screen and report failure. If verification
passes but completion cannot be displayed, a warning explains that separate
display failure. Choosing End removes both the sharing marker and waiting screen.

[Actual generated-browser verification screen (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-login-progress.png)

[Throbber evidence (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-login-progress.json) records 51 passing
tests and 25 generated-browser mechanism checks. A retained real Hashnode session
also showed the throbber, rejected agent navigation while waiting, authenticated
both fresh browsers and then displayed completion with the original grant active.
That account capture stayed local. The independent full throbber code/visual
review found no blockers; the subsequent navigation-guard recheck was unavailable
because the reviewer's subscription reached its five-hour usage limit. Final
owner acceptance and a fresh OAuth run were pending at that earlier checkpoint.

The owner subsequently retried GitHub sign-in and reported that the new waiting
experience looks good. The completion screen now uses the same centered layout,
light/dark palette, font sizes and violet circle, replacing the spinner with a
static checkmark. The native dark completion capture below is credential-free.

[Matching completion screen (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-login-completion.png)

The follow-up retained-session run at 2026-10-31T12:56:13Z authenticated both fresh
Docker browsers using Playwright Chromium 156.0.8078.4. Each worker navigated to
Hashnode and located the authenticated dashboard headings and All drafts link;
neither worker edited content. Encrypted state roundtrip and completion display
passed. This establishes Playwright navigation and DOM inspection with transferred
authentication, not a persistent browser-control service or arbitrary editing.
See [sanitized report (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-login-completion.json).

The resumed independent review accepted the dark completion screen and navigation
guard. It identified three Medium transfer weaknesses, subsequently fixed and
rechecked at `0b37df3` with no new blockers: local Docker endpoint binding,
source-bound immutable image enrollment and refreshed-state origin filtering.
The hardened live flow authenticated both Docker browsers; End during a running
worker cancelled verification and removed the container. See the [security
review and remaining limits](transfer-security-review.md). This is a prototype
review within the stated local-user/daemon trust boundary, not security certification.

After both Docker browsers authenticate, the same selected tab navigates to
**You are all set! Return to Agent Anvil**. Failure keeps the workflow incomplete;
a dashboard alone does not certify portability. Google/GitHub identity-provider
sessions are not included in the separate Hashnode state exporter.

At the owner's request, View/View & Interact now persists across web navigation
and sign-in redirects in the selected tab. The marker and discovery follow its
current site. Status includes `visibility` and `screenshotAvailable`. Hidden-page
capture remains refused to preserve native overlays. Stop or tab/editor closure
ends the grant.

If click recording was enabled, it continues across sites too, including sign-in
pages. Dismissing permission selection grants nothing; the flow waits for explicit
Session Data approval. Multiple identical page targets are refused rather
than choosing a different tab. Dashboard detection uses the page context and is
only a login signal; the separate Docker checks establish session transfer.

Historical evidence: on 2026-10-31 the owner-approved real Hashnode trial authenticated both fresh
Docker browsers and displayed completion. MCP read and screenshot confirmed the
completion page with the original View grant still active. Expiry, broker crash
recovery and final owner acceptance remain open. If the owner changes or closes
the selected page while verification runs, completion will not replace it, and a
display failure is recorded separately from successful authentication checks.

Generated tests cover detection, permission gating, revocation, transient probes, duplicate
prevention and closure. The synthetic Docker preflight establishes the generated
mechanism; actual Hashnode transfer and owner acceptance are recorded separately.
Account images, cookies and exported state remain local and outside repository
evidence.
