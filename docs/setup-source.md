# Launch the current CoBrowse prototype

This is source setup, not the proposed one-flow installation described in the
[setup story](user-stories.md). Observation needs no Docker installation.

Latest tested environment: Windows x64, VS Code 1.144.0 with its proposed browser API,
and Node 24.22.2 for the MCP adapter. Earlier evidence used VS Code 1.143.1 and
Node 24.22.1. Node 22+ is declared supported but other
versions have not been verified. Install prerequisites from
[VS Code](https://code.visualstudio.com/download) and
[Node.js](https://nodejs.org/en/download).

From the cloned CoBrowse repository root in PowerShell:

```powershell
$extensionPath = (Resolve-Path '.').Path
npm ci
npm ci --prefix mcp
$trialPath = Join-Path ([System.IO.Path]::GetTempPath()) ('cobrowse-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path "$trialPath/workspace", "$trialPath/extensions" | Out-Null
code --new-window --user-data-dir "$trialPath/profile" --extensions-dir "$trialPath/extensions" --extensionDevelopmentPath "$extensionPath" --enable-proposed-api=anvil-local.browser-state-probe "$trialPath/workspace"
```

A separate **Extension Development Host** window should open. If prompted, review
trust for only this empty trial workspace. If the installed editor cannot launch
it, the official portable VS Code executable can replace `code`; do not disable
security protections. If no window appears, setup is blocked, not complete.

Keep `$trialPath`: it identifies this editor's profile and configuration. To
resume an existing trial, set it to the exact existing trial directory instead
of generating a new value, then run the same launch command. Do not point it at
your normal editor profile. Closing this trial must not close other editors.

Continue at [the connection guide](agent-connection.md#automatic-discovery-recommended-connection)
to choose a browser tab and grant its access mode. Install the MCP adapter
dependencies as described in that guide before starting its server. The native
sharing prompt and final owner acceptance remain to be validated.
