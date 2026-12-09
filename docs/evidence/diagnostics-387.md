# Passive diagnostics acceptance — issue #387

Implementation branch: `feat/387`, base `b7ebdd9da4a81a178b0320bdac68dd16c95fcecf`.
The PR records the tested and independently reviewed implementation revisions.
Contract: [passive diagnostics](../diagnostics.md). The separate
[diagnosis PR #385](https://github.com/amadou-6e/agent-anvil/pull/385) remains a
historical investigation, not an established root cause or prerequisite merge.

## Automated evidence

Node 24.22.2, Windows, complete command:
`node --test tests/*.test.cjs tests/*.test.mjs`: **300 passed, zero failed/skipped**.
The first sandboxed full run could not create required local IPC connections;
the same suite passed with named-pipe access. This was a recovered environment
failure, not a product failure. An existing exact-shape receipt assertion now
separates additive metadata while checking every previous receipt field.

- Injected faults at session, targets, attach, frame, enable, dispatch and
  readiness preserve legacy reasons and report safe stage/code/timing. Zero,
  ambiguous and capped target matches differ; late completion cannot replace
  timeout evidence. Observer exceptions do not alter load results.
- Close acknowledgment without native removal records `not_removed_within`,
  then correlates a late close. Synchronous close events and thrown/rejected
  native calls retain their original behavior; no retries are introduced.
- A thousand ring writes retain 200 events with explicit gaps. Pending close
  observers cap at 50. Snapshots cap tabs and serialized bytes; disposal clears
  observers. Returned objects cannot mutate retained history.
- Privacy tests use generated token-bearing addresses, titles and exceptions,
  including throwing page getters. Fixed projection drops their values; a
  snapshot performs no page access or CDP calls.
- Real window IPC rejects wrong authentication and malformed arguments. A
  diagnostic snapshot remains available while an opening is unsettled and
  another opening remains correctly blocked. No sharing grant is needed.
- A fresh official MCP SDK stdio client discovers the read-only tool and calls
  it through the real adapter/bridge, without page activity or automatic grants.

## Isolated native evidence

VS Code **1.147.0**, dedicated test profile, extension directory, workspace and
registry; actual implementation modules loaded in an extension-development host.
Only a generated loopback page was used. Owner windows and tabs were untouched.

An existing inspection reached `readiness / ok` with one matched target. The
snapshot identified the listed handle, workspace UUID and existing editor group.
Opening a duplicate produced `dup_decision / close_new`, then correlated
`close_intent`, `close_dispatched`, `close_seen`, `close_observed / removed` and
`close_returned / acknowledged`. Existing Reveal results were recorded too.
Running **1,000 passive snapshots made zero additional CDP session calls**.
The test host was closed through its own isolated control after verification.

## Limits

This establishes passive instrumentation and transport behavior, not a fix for
the owner's previously unoperable tab. No repair, owner-tab reload, live probe,
native-ID inference or duplicate-policy change was attempted. Last-known stage
evidence can be stale, and a blocked extension event loop still blocks IPC.
No rendered geometry, styling or UI interaction changed; visual review is not
applicable. No raw profiles, screenshots, credentials or transcripts are tracked.

Definitive unresolved blockers for this increment: **None observed**.
