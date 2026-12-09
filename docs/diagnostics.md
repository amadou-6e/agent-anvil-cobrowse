# Passive browser diagnostics (#387)

Use `cobrowse_windows` to select the intended window, then
`cobrowse_window_diagnostics({window_id, after:0})`. This authenticated read-only
tool works without a shared tab, including while an opening holds the window's
operation lock. It reads saved observations and current native-list membership;
it never starts CDP, reads the page, grants access, focuses, reloads or closes.
It cannot respond while the extension host's event loop itself is blocked.

Match a diagnostic `tab_id` with `cobrowse_tabs` in the same window to locate a
browser. The diagnostic response deliberately excludes titles, addresses, ports,
paths, page text, target IDs, exception strings and credentials. Do not interpret
a listed handle or a missing editor binding as proof that a browser is healthy
or dead. Diagnostic generation numbers identify object lifetimes in this runtime;
they are not native browser IDs and do not persist across reloads or restarts.

## Saved observations

`tabs` contains up to 50 currently listed native handles with their generation,
optional workspace UUID, `in_native_list`, `bound_editor_present`, and optional
editor group column. Bindings come from existing workspace state; the tool does
not search for or create a new binding. `last_load` is the last existing load
inspection or its in-progress stage. `last_stage_failure` retains the last
non-success inspection even after a later success. Neither is a fresh probe.

Existing load receipts retain their previous `state`, `reason`, network and
navigation fields. Additive fields are `stage`, `stage_code`, `elapsed_ms`,
`deadline_ms`, up to eight `stages` with timing, and optional `target_matches`.
The target count is capped at three (three means three or more).

Stages: `cdp_session`, `targets`, `target_match`, `attach`, `frame`, `enable`,
`dispatch`, `readiness`. Codes: `pending`, `ok`, `threw`, `timeout`, `none`,
`ambiguous`, `rejected`, `not_committed`. A code identifies where an inspection
stopped, not why the native implementation failed. Raw protocol errors are never
retained. A successful load is not rendered-UI verification.

`lifecycle` is a 200-entry memory-only ring with `seq`, monotonic `t_ms`, `kind`,
tab generation, and optional operation correlation, candidate generation and
allowlisted stage/code. It records observed open/state/close events, duplicate
decisions, existing Close/Reload/Reveal operations and load stages. Startup
handles are marked `initial`; the ring does not reconstruct earlier events.

Close dispatch and acknowledgment are separate from removal. A single two-second
observation reports `removed` or `not_removed_within`; a subsequent close event
can report `late_removed` with the same correlation. The command does not wait
for this timer, retry, or delete an entry. At most 50 close observers are pending;
eviction is explicitly recorded as `dropped`. Duplicate policy is unchanged.
Reveal results describe the existing activation check; reload results describe
the existing load inspection. Neither adds another page operation.

## Bounds, cursors and compatibility

Pass the returned `latest_sequence` as `after` to request subsequent events.
`after` must be a nonnegative safe integer. `history_gap` and
`truncated.lifecycle_dropped` report overwritten history; `tabs_omitted` reports
tab truncation. The snapshot payload is limited to 60,000 UTF-8 bytes, trimming
old events before tabs, with `truncated.byte_limit` set when needed. Transport
envelopes fit below 64 KiB. There is no polling, persistence, telemetry or
automatic repair. Extension disposal clears the ring and pending timers.

`responsiveness` includes only the existing fixed timing counters. A quick
metadata response does not establish CDP, capture, server or sidebar health.
Older running extensions omit the `window_diagnostics` capability and reject the
operation. The updated extension and MCP process must be loaded to use it;
installation alone does not replace code in an already running extension host.
Do not reload a user's window or browser just to obtain diagnostics.

Active probes, persistent logs, native-ID joins, duplicate-creation race fixes
and stale-entry repair are outside this increment. See the
[bounded diagnosis PR #385](https://github.com/amadou-6e/agent-anvil/pull/385) and
[implementation evidence](evidence/diagnostics-387.md).
