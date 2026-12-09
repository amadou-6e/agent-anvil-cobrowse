# CoBrowse

CoBrowse is now maintained in this standalone repository. The public source was
extracted from Agent Anvil revision `3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd`. Historical screenshots and raw
validation records remain in the original repository.

## Passive diagnostics

Agents can inspect bounded, metadata-only lifecycle and load-stage evidence without sharing a tab using `cobrowse_window_diagnostics`. See [diagnostics](docs/diagnostics.md). No page probes or repair actions are performed.

CoBrowse helps a developer and an agent work with the same integrated VS Code
browser. The goal is that the agent can inspect and interact with the page the
developer sees, without asking the developer to describe the screen.

**Current development implementation:** choose an integrated-browser tab and grant
View (green), View & Interact (violet), or View & Interact & Session Data (red).
Multiple tabs can be shared independently in one window; each requires its own grant.
Shared background tabs support fresh screenshots without bringing them into view.
Agents can [recover a failed existing browser](docs/agent-connection.md#recover-a-failed-existing-tab-309)
with a policy-authorized tab reload before retrying automatic attachment; a failed
load does not require another sharing approval.
Click CoBrowse in the status bar, its browser toolbar icon, or the injected toolbar permission indicator to
choose permissions or End. End removes the border and mode color.
For optional server-address selection and a dedicated terminal, use
**CoBrowse: Connect to server** in the Command Palette; run it again to select
another server. Generated-page real-browser checks pass; native
prompt/owner validation and startup performance remain outstanding. Automatic
discovery is available through MCP and an optional loopback REST service; the guided
installer and final owner acceptance are not implemented.

## Start here

Agents can also open an unshared integrated browser directly using
`cobrowse_windows` and `cobrowse_open_browser`. This requires the updated extension
and MCP server, with an explicitly selected or configured window ID; it does not
infer an agent's window. Opening is unshared by default; the owner can preauthorize session assignment and a fixed access level in the session inspector's **Settings** tab for this local VS Code profile. **Settings / General settings** supplies copied defaults for future sessions. See [window opening](docs/agent-connection.md#open-a-browser-before-sharing-a-tab).

- [Setup experience and acceptance criteria](docs/user-stories.md): the proposed
  first-use journey, normal use, revocation and recovery.
- [Share a tab](docs/sharing.md): implemented permission choices, markers,
  interaction scope, stopping access and actual browser captures.
- [Connect the current prototype](docs/agent-connection.md): actual prerequisites,
  source launch, permission grant, MCP configuration and connection checks.
- [Implementation boundaries](docs/interface.md), [validation](docs/validation.md)
  and [changelog](docs/changelog.md): supported behavior and evidence limits.

For one-off access, agents can [request a browser for owner approval](docs/agent-connection.md#request-a-browser-for-owner-approval-255).
Requests are highlighted in Browser tabs with a review action; no tab opens or
access starts before approval. For multi-tab work, agents should suggest General
settings if suitable automatic permissions are not already enabled. Local tab
entries show their ports to distinguish same-title development servers.

Read the connection guide to run the prototype. No one-click installer is available
yet. Docker is not required for browser sharing.

## Feedback for the agent

Click **Feedback** in the injected CoBrowse toolbar, select an element and enter a note. The toolbar stays pinned at the top while the website scrolls. A 36-pixel flow spacer reserves its initial space; the permission border begins below the controls. If a layout conflict is detected it is removed; use **CoBrowse: Mark feedback** (Alt+Shift+M) and the native permission menu instead.
The agent can read notes through the existing connection. See
[capture and read feedback](docs/feedback.md) for context, retention and controls.

## Naming and compatibility

The source directory is now `tools/ui-design/cobrowse`, and newly loaded commands
use the **CoBrowse:** prefix. The extension package ID
`anvil-local.browser-state-probe`, command IDs, MCP tool/server IDs and Docker image
name remain unchanged to preserve the existing profile, saved keys and connections.
These are compatibility identifiers, not the product name.

An already-running development host can still show the old display name and retain
the old source launch path. At its next normal relaunch, use the new source path
and the same user-data directory. Do not delete the profile to apply the rename.

## Separate session-transfer experiment

Cookie export and Docker session transfer are independent of CoBrowse setup.
Their [experimental guide](docs/session-transfer-trial.md) and
[user stories](docs/session-transfer-user-stories.md) are retained for continuity.
They do not establish general browser control or provider portability.
# Automatic activity recording

See [Follow my actions](docs/follow-actions.md) for automatic shared-tab activity metadata,
screenshots, history deletion, failure recovery and agent retrieval. Agents must fetch the trail; it is not pushed into their conversations.


## Inherit permissions on child tabs

Sharing remains per tab. After granting a tab access, open its CoBrowse permission
picker and choose **Inherit permissions on child tabs**, or run **CoBrowse: Toggle
child-tab permission inheritance**. This is off by default and lasts only in the
current editor session. The picker changes to **Disable child-tab inheritance**
while enabled; the status tooltip also reports it.

A newly opened child receives the source's current View, View & Interact, or
View & Interact & Session Data capability. Session Data includes credentials and
storage on the child's sites, including identity-provider redirects. Enable this
only when you intend those child tabs to be shared. Recording starts automatically, and
recording/feedback histories are never copied. Child grants remain independent;
ending the parent or disabling inheritance stops future inheritance but does
not revoke already shared children. Use End on each child to revoke its grant.
Children do not automatically enable further inheritance.

Website-opened tabs require a verified browser target opener relationship.
Unknown opener relationships and manually created/unrelated tabs stay private.
No active-tab timing or matching website URLs infer a grant.
Unsupported browser target metadata leaves the child private; grant it manually.

## Session workspace (development)

Issue [147](https://github.com/amadou-6e/agent-anvil/issues/147) implements the owner-selected [workspace design](design/workspace-overview/README.md). Open the CoBrowse Activity Bar icon for unconnected browsers and session discovery. Connect to new/existing session in a browser title menu or the status-bar session menu; confirm the exact tab, session and permission in the sidebar. Session inspector editors contain six categories with collapsible records. See [native workspace status and limits](docs/workspace.md). This is an unreviewed development implementation, not an accepted rollout.

See [control branding](docs/branding.md) for SVG sources and rebuilding the status-bar line-art font.

Named sessions, defaults, access policies, recorded activity, retained screenshots and feedback are saved locally across windows and restarts. Live browser tabs and sharing grants are never reconstructed. See [persistent sessions](docs/persistent-sessions.md).

Agents can attach an existing integrated browser tab using the selected session's automatic access policy, or queue that exact tab for owner approval. No duplicate tab or navigation is needed. See [existing-tab attachment](docs/agent-connection.md#attach-an-existing-tab).

## License

CoBrowse source is available under the [MIT License](LICENSE). Codicons assets
retain their [separate license](media/LICENSE-CODICONS).
