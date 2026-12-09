# Session-transfer trial (experimental)

Prototype VS Code extension for validating transfer from the integrated browser to two fresh Docker browsers. It provides a disposable synthetic test and an owner-invoked Hashnode trial. This is not a production credential manager or an accepted session-management service.

2026-10-31 new-machine preflight: the documented image built successfully, two
independent Docker browsers authenticated using generated state, the completion
page rendered, and revoked state produced `needs_login` without opening a success
tab. [Sanitized evidence (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-session-transfer-preflight.json)
records that synthetic run. Real Hashnode login and Docker portability remain
unverified by that synthetic run. The current Hashnode path detects the signed-in
dashboard automatically and uses Session Data permission as export approval. The manual Verify
command remains available for retry. See [login completion](login-completion.md).

For a chat in a different editor window, use the optional
[read-only MCP connection](agent-connection.md) to observe the trial tab.
View and Interact do not enable credential export; Session Data does.

## Prerequisites

Current tested environment: Windows x64, Microsoft VS Code 1.144.0, standalone
Node 24.22.2 for MCP, Docker Engine 27.3.1 with Linux containers. VS Code 1.144+
and SecretStorage key enumeration are required. Grant the proposed browser API to
anvil-local.browser-state-probe. Use a separate Extension Development Host and a
disposable editor profile. The extension needs no npm packages or JS build. The
optional MCP adapter requires Node 22+ and its locked dependencies.

After opening the trial editor below, run **CoBrowse: Build trusted Docker
verifier** from its Command Palette. The command builds the digest-pinned official
Playwright image with exact Playwright/Pydantic versions and enrolls the immutable
result in this profile's SecretStorage. It needs registry/package network access
initially. A shell build or existing image tag alone does not enroll an image.
The command explicitly selects the default local builder, loads and inspects the
result locally before enrollment, and ignores ambient buildx overrides.
Repeat the command after verifier source changes or when changing profiles/daemons.
Verification refuses missing/stale enrollment before session capture.

The verifier requires an inspected local named-pipe/Unix-socket endpoint, pinned
for every operation. Unset an explicit `DOCKER_HOST` override and restart the trial
editor to recover from `docker_host_override_not_allowed`. Select a local Docker
context; remote contexts are refused. Custom `DOCKER_CONFIG` and Docker TLS
environment overrides are not inherited. See the [trust and isolation
limits](../docker/README.md); a local socket can still forward to another daemon.

## Start the extension

From the repository root in PowerShell:

```powershell
$probePath = (Resolve-Path 'tools/ui-design/cobrowse').Path
$trialPath = Join-Path ([System.IO.Path]::GetTempPath()) ('anvil-browser-trial-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path "$trialPath/workspace", "$trialPath/extensions" | Out-Null
code --new-window --user-data-dir "$trialPath/profile" --extensions-dir "$trialPath/extensions" --extensionDevelopmentPath "$probePath" --enable-proposed-api=anvil-local.browser-state-probe "$trialPath/workspace"
```

If prompted, trust only this empty disposable workspace. If the installed editor cannot open a separate instance, use an official portable Code.exe instead of code. Close only the trial editor when finished. Your normal editor and its authenticated tabs are separate.

## Validate with synthetic state first

In the trial editor's Command Palette, choose **CoBrowse: Run synthetic Docker validation**. It opens a disposable integrated browser tab, creates synthetic cookie/localStorage/IndexedDB state and checks access. It then exports through the page-target API, encrypts the state locally and verifies two fresh Linux browsers. The Linux browsers never visit the fixture's seed page.

Only after both browsers authenticate does a new integrated tab display **You are all set! Return to Agent Anvil**. A synthetic pass does not establish Hashnode portability. The synthetic fixture temporarily listens on all host interfaces so Docker Desktop can reach it; it contains no real account state. It stops when the trial editor closes.

## Validate Hashnode

In the trial editor's Command Palette, choose **CoBrowse: Connect Hashnode and
verify Docker**. The app opens login or resumes the active Hashnode home/login
tab. Choose **View & Interact & Session Data** in CoBrowse permissions to approve
session export and local verification. Sign in there. When authenticated dashboard
markers appear, both Docker checks run automatically without another confirmation.
With a lower permission the flow waits; upgrading resumes it. End or downgrade
prevents subsequent session use. The status item and **CoBrowse: Verify Hashnode
session in Docker** remain available for retry. With Session Data already granted,
manual Verify starts export immediately without another confirmation.

The trial reads Hashnode cookies applicable to the current URL and root URL plus that origin's localStorage and JSON-compatible IndexedDB. It excludes Google/GitHub sessions. Refreshed state from the Docker browser is filtered back to the approved origin before temporary encryption and replacement-browser use. Both network-disabled Docker browsers use the provider-only gateway described in the [container guide](../docker/README.md). No posts, drafts or settings are edited. Checkpoints are not bypassed.

After success, the completion page replaces the dashboard document in the same tab, preserving that tab's sharing grant. Hashnode login remains in the profile. This does not prove identity-provider persistence, expiration, takeover, concurrent-process safety or crash recovery. Final browser-story acceptance still requires your inspection and validation.

## Results and retained state

```powershell
$storage = "$trialPath/profile/User/globalStorage/anvil-local.browser-state-probe"
Get-ChildItem $storage -Filter 'transfer-*.json' | ForEach-Object { Get-Content $_.FullName -Raw }
```

Each transfer has a unique identity. Credential-free reports record stage results,
image ID, network restriction/denial counts and cleanup success.
`verified_not_user_accepted` means both checks and cleanup passed, not owner
acceptance. `needs_login`, `blocked_security_checkpoint`, `authentication_unverified`,
`blocked_cleanup` and `blocked` are failures/inconclusive; no success page opens.
Missing dashboard markers plus gateway denials are separate observations, not a
diagnosis: optional analytics is blocked even when login succeeds. Inspect both
signals rather than assuming expiry, exporting more credentials or disabling
isolation. `verification_timeout` aborts verification after five minutes; stale
run protection expires after six minutes even if a PID is reused. Missing/stale enrollment
requires **CoBrowse: Build trusted Docker verifier**.

State is temporarily encrypted in a UUID `.encrypted.json` file with its random
AES-GCM key in SecretStorage for the roundtrip check. Both are deleted before
success, and on failure/cancellation. Normal browser sign-in and verifier
enrollment remain. Startup and periodic recovery remove abandoned owned resources
and legacy export files/keys; active concurrent runs are protected. Use **CoBrowse:
Purge retained sessions** to retry manually. `maintenance-status.json` contains
counts only. See the [container guide](../docker/README.md) for journals, deadlines,
daemon-unavailable recovery and logical-deletion limits. Attached Docker streams
carry state with logging disabled; no account data is committed. Images remain
for reuse. Closing the editor stops its local fixture/completion servers.

Keep the disposable profile if you need diagnosis; deleting that exact profile after closing the editor removes retained trial data and keys together. Do not delete normal editor profiles. See [interface](interface.md), [validation](validation.md), [changelog](changelog.md) and [container details](../docker/README.md).
