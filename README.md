<img src="media/cobrowse-logo.png" alt="" width="90" align="right">

# CoBrowse

CoBrowse is now maintained in this standalone repository. The public source was
extracted from Agent Anvil revision `3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd`. Historical screenshots and raw
validation records remain in the original repository.

CoBrowse lets you and an agent work in the same integrated VS Code browser. Open a tab, choose what to share, and use your MCP client to inspect the page or interact with it.

[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/amadou-6e/agent-anvil-cobrowse)](https://github.com/amadou-6e/agent-anvil-cobrowse/commits/main/)
[![Tests verified December 9, 2026](https://img.shields.io/badge/tests-336%20passed%20%7C%202026--12--09-brightgreen)](docs/validation.md)

## See it in action

1. Open a tab in VS Code’s integrated browser and choose **CoBrowse** to connect it to a session.
2. Choose **View** for read-only access or **View & Interact** to let your agent act on the page. Only choose **Session Data** when you explicitly want to share cookies and site storage.
3. Use **Feedback** to point the agent at an element or area, or choose **End access** to revoke sharing.

![A generated page shared in View mode, with the green permission frame and CoBrowse toolbar](docs/screenshots/shared-tab.png)

The toolbar stays pinned as the page scrolls. Its controls open the sidebar, change permissions, or mark feedback. These screenshots come from a native VS Code test using a generated page.

![CoBrowse controls stay visible above the website’s sticky header while scrolling](docs/screenshots/sticky-header.png)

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

## Repository layout

- `src/` contains the extension entry point and runtime modules.
- `mcp/` contains the MCP server and local client.
- `media/` contains extension icons and assets.
- `tests/` contains the automated tests.

Open the repository root as the extension development path. VS Code loads `src/extension.js` through the root `package.json`, and existing installations retain the extension ID `anvil-local.browser-state-probe`.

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
