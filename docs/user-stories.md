# CoBrowse user stories

CoBrowse is for a developer and an agent working with the same integrated VS Code
browser. The primary story is [first-use setup](setup-experience.md), including
the proposed walkthrough, acceptance criteria, failure paths and current gaps.

| Story | Observable acceptance | Implementation / evidence |
| --- | --- | --- |
| As a developer, connect the browser to my agent without describing my screen | Setup identifies the exact chat/tab, requests scoped access and proves the selected capabilities from that chat | Guided setup proposed; manual connection exists |
| As a developer, let the agent see the page I see | Agent reads visible text and captures the selected viewport while unrelated tabs remain inaccessible | View grant, tab picker and violet marker implemented; generated-page checks pass; native prompt/owner acceptance pending |
| As a developer, delegate browser interactions | Approved navigation/click/type actions affect the selected tab, and the agent observes their result before continuing | View + Interact implemented; official-MCP real-browser typing/click/navigation checks pass on generated pages |
| As a developer, stop sharing whenever I choose | Further requests fail and the shared state visibly changes without logging me out | Stop command/status item implemented; real-browser backend stop removes marker and rejects access; native UI/owner check pending |
| As a developer, keep the agent connected while signing in | The selected tab stays shared across website and identity-provider redirects, with the same mode and marker | Persistent tab grants replace origin revocation at the owner's request; Stop and tab/editor closure still revoke access. |
| As a developer, recover from a restart or dropped connection | Access is visibly disconnected; reconnect preserves login, rechecks tab identity and requests a new grant | Closed-tab and explicit regrant checks pass; unexpected-disconnection owner paths remain unverified |

Cookie export, identity-provider persistence and Docker transfer are a separate
[session-transfer experiment](session-transfer-user-stories.md), not prerequisites
or acceptance criteria for CoBrowse setup.

Implementation, developer evidence and owner acceptance are separate statuses.
No complete CoBrowse setup/interaction workflow is accepted or ready to merge.
