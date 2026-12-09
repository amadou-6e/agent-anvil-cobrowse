# Session-transfer security review, 2026-10-31

Historical review at `ad73cb3`/`0b37df3`. The subsequent [session lifecycle
follow-up](session-lifecycle.md) addresses the four prototype limits below;
consult its separate evidence and implementation-review status for current claims.

The owner requested independent review of the Hashnode-to-Docker transfer and
visual review of the completion screen. The existing read-only Claude reviewer
session inspected the source at `ad73cb3` and opened both credential-free native
viewport captures. It accepted the dark completion layout and the previous
navigation guard, but did not certify security. It did not access account state.

## Findings and changes

| Finding | Severity | Resolution |
| --- | --- | --- |
| Docker environment/context changes could undermine the local endpoint check. | Medium | Resolve the executable once, sanitize Docker environment overrides, inspect one context and pass its local endpoint explicitly to every subsequent call. Reject explicit host overrides and remote endpoint syntax. |
| A mutable image tag could select a different verifier. | Medium | A native command builds this source and enrolls its immutable image ID/source hash in profile SecretStorage. Verification uses the enrolled ID, never the tag, and rejects missing/stale enrollment before capture. |
| Refreshed state could include unrelated domains. | Medium | Filter every successful worker result back to the approved cookie domain and exact storage origin before encryption or reuse. |
| Arbitrary worker fields could enter unencrypted reports. | Low | Copy only typed authentication/checkpoint flags, a numeric browser-version string and finite nonnegative elapsed time. |
| End/timeout did not stop the running browser promptly. | Low | Abort the CLI on End/downgrade/tab closure, then remove the owned labelled container in cleanup. Add automatic removal and a stop timeout. |
| No process limit; broad network access. | Low | Add a 512-process limit. Egress isolation remains unimplemented and documented. |

The build context already excludes profiles and runtime files through a deny-all
`.dockerignore` with only worker-source exceptions. No account captures or raw
state were supplied to the reviewer or committed as evidence.

## Remaining boundaries

The installed Docker executable, OS account, configuration and daemon are trusted.
A syntactically local socket can forward elsewhere; this is not locality
attestation. A hostile daemon or same-user process can compromise credentials
independently of these checks. Source-built enrollment does not lock transitive
package dependencies or establish supply-chain attestation.

Crash recovery is best effort; there is no startup orphan sweeper. Docker still
has host/LAN and internet reachability. Encrypted state and keys do not expire
automatically. Origin storage export executes in the site's page context and can
be influenced by that site's scripts. Windows relies on profile/OS ACLs rather
than the POSIX file mode. These are prototype limits, not solved security claims.

## Verification

The 56 JS tests pass, including regressions for explicit host overrides, remote
endpoints, pinned invocation arguments, source-bound image trust, unrelated
refreshed state and diagnostic allowlisting. The grant test also checks that a
downgrade aborts the worker signal.

Actual retained-session Playwright runs authenticated two fresh Docker Chromium
browsers after enrollment. A separate actual End-during-worker run returned
`blocked` / `capability_denied`, displayed no completion, and left no labelled
trial containers. The restored flow then ran again. No account content was edited.
See [sanitized evidence (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-transfer-security.json).

Independent recheck at `0b37df3` found no new blocking issues. Claude marked M1,
M2, M3, L1 and best-effort L2 resolved within the documented trust boundary; L3
is partially resolved because egress isolation remains absent. It explicitly did
not certify production security. It read the security modules, lifecycle lines,
regression tests and sanitized evidence, but did not run tests/live checks or
re-read every usage document and changed signal assertion.

Two nonblocking Low concerns remain: buildx builder selection is not explicitly
pinned during image construction, and retention/enrollment records have no
automatic purge. The build context contains no account state. If a selected builder
does not load the resulting image into the inspected daemon, verification refuses
it before capture; the build command can nevertheless report enrollment success
before that later check. No remote-build isolation is claimed.

The earlier dark visual verdict remains valid because these changes do not alter
the rendered screens. Light theme and a full native-window visual review remain
outside that verdict.
