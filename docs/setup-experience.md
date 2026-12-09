# CoBrowse setup experience

**PROPOSED, NOT IMPLEMENTED as a complete workflow.** This is the intended product
experience, not installation instructions. Use [source setup](setup-source.md) and
[the connection guide](agent-connection.md) to run today's prototype.

## Story: get my agent working in the browser I can see

As a developer working with an agent in VS Code, I want to connect the integrated
browser through one guided setup, so the agent can inspect and use the same page
without asking me to describe the screen or configure several processes manually.

Setup is successful only when **this agent chat** has demonstrated the capabilities
I approved on the exact tab I selected. A running server, successful installation
or another test client's connection is not sufficient.

## First-use walkthrough

| Step | Developer experience | Observable result |
| --- | --- | --- |
| 1. Add CoBrowse | Follow one supported installation path and choose **Set up CoBrowse**. | Setup opens in the current editor and identifies missing prerequisites or unsupported versions before continuing. No extra editor or browser profile appears silently. |
| 2. Connect this chat | Choose the agent chat that will use the browser. Review any host-required trust prompt. | Setup shows which chat and editor are connected. It configures the supported connection itself; I do not copy tokens, find global-storage paths or edit machine-specific configuration files. |
| 3. Choose a page | Select an integrated-browser tab, or open a disposable setup-check page. Preview its title, site and owning editor window. | Both user and agent see an unambiguous tab identity. My other tabs remain unshared. No website account or Docker installation is needed for the setup check. |
| 4. Choose access | Grant **View** (page text and screenshots), optionally adding **Interact** (navigation, clicks and typing). See the scope and lifetime before confirming. | Cancellation leaves the page unshared. Sharing a tab does not automatically authorize cookie export or access to every signed-in site. |
| 5. Prove the connection | Ask the connected agent to read a displayed check phrase and capture the page. If Interact was selected, have it type into the disposable check field and press its test button. | The same chat reports the phrase and screenshot; its interaction produces the expected visible result. The user never has to report unseen state for the agent. |
| 6. Finish | See **CoBrowse ready: View** or **CoBrowse ready: View + Interact**, with the selected tab and **Stop sharing**. | The ready state lists only capabilities that passed the real check. A partial or failed check remains visibly incomplete and offers a targeted retry. |

The guided installer, automatic chat connection UI and final ready indicator
remain proposed. Version 0.1.0 implements the tab picker, capability prompt,
violet marker and Stop sharing control. A developer self-test provides a generated
check page; it is not the complete guided setup flow. Native prompt/owner validation
is still pending. Actual captures are in [the sharing guide](sharing.md).

## Acceptance criteria

- **SETUP-01:** A fresh user can complete the advertised path from the guide alone,
  without reading implementation code, finding hidden files or assembling commands
  from several conversations. Prerequisites and any necessary restart are explicit.
- **SETUP-02:** The default destination is the current editor's integrated browser.
  A separate window/profile is used only after an explicit choice and remains
  identifiable. Existing browser state is preserved.
- **SETUP-03:** Setup identifies the exact chat, editor and tab receiving access.
  It never guesses among duplicate page titles or silently chooses another window.
- **SETUP-04:** Missing runtime, unsupported browser API, blocked tools, declined
  trust and failed startup each have a distinct explanation and a supported next
  action. None produces a ready state.
- **SETUP-05:** Sharing requires a clear grant with capability, tab/site and lifetime.
  View and Interact are distinguishable. Cross-origin navigation cannot silently
  expand that grant. Cancel creates no access.
- **SETUP-06:** Readiness requires real tool calls from the intended agent chat to
  the chosen browser tab. View checks text and a screenshot. Interact additionally
  checks navigation/click/type behavior on disposable content, with visible results.
- **SETUP-07:** Repeat setup detects the existing connection and resumes or repairs
  it without duplicate servers, new profiles, lost login or broader access.
- **SETUP-08:** Stop sharing immediately rejects subsequent reads/actions, visibly
  changes connection state and preserves tabs, login and unrelated sessions.
- **SETUP-09:** After restart or a closed tab, report disconnected or unshared
  honestly. Retain harmless setup configuration, require a new session grant, and
  guide the user to reconnect without rebuilding the environment.
- **SETUP-10:** Setup diagnostics and configuration exports contain no raw cookies,
  storage secrets or private page content. Private page text/images are available
  to the agent only within the granted observation scope.
- **SETUP-11:** Test the real first-use, cancellation, denied permission, wrong-tab,
  unsupported API, interrupted setup, restart/reconnect and stop-sharing paths.
  Agree responsiveness criteria with the owner and measure the intended environment
  before accepting interactive use. Final acceptance needs owner validation.

## Recovery experience

| Situation | Required response |
| --- | --- |
| Extension/server is installed but this chat has no tools | Say **Agent connection incomplete**, identify the host/tool issue and retry discovery. Do not call setup successful because a developer test client works. |
| Permission was declined | Remain unshared, explain the affected capability and offer an explicit retry. Do not repeatedly prompt or grant access automatically. |
| Page closed, moved or changed origin | Pause access and identify the missing/changed target. Let the owner reselect and regrant; do not adopt a similar tab. |
| Browser command is unsupported | Name the missing capability and affected story. Do not suggest wider permissions as a fix for an absent protocol method. |
| Connection drops or setup is interrupted | Show disconnected, preserve the profile and offer reconnect. Before retrying an action, observe current state to avoid repeating an action whose result is unknown. |
| Owner stops sharing or removes CoBrowse | Stop access and remove owned connection configuration/runtime resources when requested. Do not remove browser profiles, logins or unrelated MCP servers. |

## Current implementation gap

| Intended experience | Current prototype |
| --- | --- |
| One guided install in the current editor | Manual source launch, proposed API flag and a separate development host |
| Automatic connection to the intended chat | Manual SDK install/configuration; the test client works, but this chat has not exposed the custom tools |
| Choose an integrated-browser tab | Picker implemented for the extension's own editor window; owner UI acceptance pending |
| Clear view/interaction choice | View/View + Interact prompt and per-call enforcement implemented; generated-page real-browser checks pass |
| Same-chat setup proof and ready indicator | Six tools work through the official MCP test client; no complete setup UI or same-chat acceptance |
| Visible stop/reconnect workflow | Status item and violet marker implemented; backend stop/site-change/tab-close/regrant checks pass; full native UI/restart owner paths remain unverified |

These gaps define follow-up implementation work. They are not resolved by the
CoBrowse rename. See [validation](validation.md) for evidence and exclusions.
