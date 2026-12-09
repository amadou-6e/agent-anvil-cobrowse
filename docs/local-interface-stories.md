# Local agent interface: acceptance and evidence

Scope: discover and operate explicitly shared integrated VS Code browser tabs from
MCP clients or an authenticated local REST service. No login transfer, remote access,
unshared-tab enumeration, automatic permission grants or arbitrary code execution.

| User story | Observable acceptance | Current evidence |
| --- | --- | --- |
| Configure an agent once, independently of browser profiles | MCP starts without a profile path; discovery reports IDs and permitted capabilities | Official MCP client discovers the real generated-content integrated-browser grant; current chat's previously running MCP process still needs restart |
| Find the intended browser | One live grant is selected automatically; several require an explicit ID; no-grant response explains how to share | Zero, one and two real generated-page grants in separate hosts verified through MCP/REST on the new machine; multiple grants require selection. See [evidence](native-capture.md). |
| Use a non-MCP agent | Authenticated loopback REST discovery and operation routes use the same argument contracts and grants | REST discovery, page text and PNG capture pass against the actual generated-content integrated browser |
| Preserve owner's permissions | View rejects interactions; unknown operations and missing API tokens fail; website requests cannot call the API | Generated pipe and HTTP tests pass; owner validation on final revision pending |
| Recover after stop or crash | Revoked grants disappear; unreachable stale records grant nothing; busy/loading sessions remain identifiable | Real generated-page stop, origin-change, tab-close and regrant paths pass through automatic MCP discovery; stale-record test passes; real process crash/restart pending |
| Preserve editor usability | Capturing does not activate the browser over Welcome, menus or notifications | Native overlap reproduced and fixed on VS Code 1.144.0; hidden capture is refused, dismissal/recovery verified; owner validation pending. See [evidence](native-capture.md). |

Tests run with generated content do not establish browser workflow acceptance.
The extension must be reloaded and a tab regranted before it publishes discovery.
No live user-story acceptance or merge readiness is asserted. Existing browser
performance criteria and owner validation requirements remain applicable.

## Trial environment and limits

2026-10-30: VS Code 1.143.1, Windows, dedicated
`cobrowse-discovery-20261030-150535` profile, generated localhost content, standalone
Node 24.22.1 for the official SDK peer. The integrated-browser trial passed 16
mechanism checks, including automatic discovery, read/interaction permissions,
click following, navigation, revocation and regrant. Screenshot operations took
352 ms and 286 ms in that run; these are observations, not agreed performance
acceptance thresholds. Per-file hashes and timings are in the ignored profile's
`sharing-check-results.json`. Local automated contract/lifecycle coverage passed
19 tests. The final error-redaction refinement was separately checked through the
official MCP client; final owner and native UI acceptance remain pending.
