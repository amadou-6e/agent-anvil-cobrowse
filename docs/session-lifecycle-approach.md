# Session lifecycle approach, proposal 2

Target: a new PR into `feat/cobrowse`, resolving issues #49 (network isolation),
#50 (crash cleanup), #51 (builder selection), and #52 (retained-session expiry).
The owner requested all four fixes and a solution-approach consultation before
implementation. Preserve persistent selected-tab permissions, ordinary GitHub
login, the throbber/completion experience and the two-browser Hashnode check.
No account edits or identity-provider credential export are required.

## Choices

### Browser egress

Inspected: this machine runs Docker Engine 27.3.1. Docker's newer internal bridge
`isolated` gateway mode requires Engine 28; plain `--internal` leaves the bridge's
host services reachable. A browser proxy setting or Playwright route handler alone
does not contain compromised browser/worker code. Upgrading the owner's daemon or
installing host firewall rules is outside the requested repository change.

Selected proposal: the credential-bearing browser runs with `--network none`.
An ephemeral named volume exposes only a Unix-domain proxy socket, mounted
read-only in the browser. A loopback relay inside the browser forwards opaque
proxy connections to that socket. A separate unprivileged gateway container has
ordinary egress and serves only HTTPS CONNECT requests for an exact first-party
Hashnode domain allowlist. It resolves and rejects every non-global IP, then
connects using the validated IP to prevent DNS rebinding. No TLS interception,
profile mount, Docker socket or additional capabilities. The gateway has no
session stdin and does not log tunnels or URLs.

Why custom: standard Docker networking supplies the strong no-network boundary;
Python's standard socket servers/select supply a small transport shim. An ordinary
TCP proxy on an internal bridge cannot provide the host boundary on Engine 27.
Squid/mitmproxy would add another packaged image and configuration layer while
still needing a Unix-socket transport; TLS interception is unnecessary. This is a
bounded CONNECT policy, not a general HTTP proxy. The installed OS/Docker daemon
and gateway implementation remain trusted. The approved provider itself can
receive session traffic by design.

Demonstrated: a network-disabled pwuser container connected through a read-only
Unix socket volume. Observed dashboard resource hosts were hashnode.com,
cdn.hashnode.com and optional PostHog analytics; only the two first-party hosts
are allowed. Final image directory ownership and live Chromium remain to test. Fail closed on proxy startup/policy failure.
The synthetic fixture uses a separately explicit generated-data-only policy for
its host endpoint; that exception is never enabled for Hashnode runs.

### Crash recovery

Selected: write an atomic credential-free per-run journal before creating any
container/volume. Record exact resource names, profile/owner/run UUID labels,
daemon endpoint and owner PID. Startup and periodic recovery inspect only matching
journals on the same pinned daemon and remove resources only when all ownership
labels match and the recorded process is demonstrably dead. A live/unknown PID
is protected within a six-minute journal lease. A five-minute overall verification
abort deadline prevents further session use before expiry, and expired journals
can be recovered even if the PID is reused. Credentials are erased before Docker waits.
Normal cleanup uses the same ownership checks. Failed cleanup keeps the journal
for retry. Never perform a global container/volume prune.

Docker `--rm` alone handles exit, not abandoned running workers. An external
supervisor is disproportionate to this local extension. A global label-only sweep
could kill another active editor. Journals plus conservative process liveness
reuse the existing exact-label cleanup boundary with concurrency protection.

### Builder selection

Selected: strip `BUILDX_*`/`BUILDKIT_*` as well as Docker environment overrides;
build explicitly with `--builder default --load` against the pinned daemon.
Inspect the resulting immutable image on that daemon before SecretStorage
enrollment. Never change the user's selected builder. Drop fragile text parsing
of buildx metadata as the reviewer suggested; explicit default-driver selection
and local image inspection provide the required fail-closed boundary.

### Retention

Owner decision: **delete exported snapshots and keys when verification finishes**.
The snapshots have no post-verification consumer, so a TTL engine adds no value.
Use finally cleanup for success/failure/cancellation. The per-run journal exists
before key creation and protects active sessions across concurrent editor hosts.
Startup and once-per-minute retry remove finished/legacy snapshots and matching
orphan keys using SecretStorage.keys(), without reading values. A native purge
command provides an explicit recovery path and skips active/uncertain runs.
Verifier enrollment, unrelated secrets and ordinary browser sign-in remain intact.
No TTL, new expiry metadata or first-seen grace state machine is needed.

## Acceptance and evidence plan

- Unit checks: domain/method/port/IP rejection, rebinding-safe connection, exact
  journal labels, live/dead/unknown PID behavior, partial cleanup, immediate/legacy/orphan
  cleanup, exact-key purge, active protection, pinned builder and local image
  enrollment. No credential values in diagnostics.
- Real Docker negative probes: direct host/LAN/public/metadata reachability fails
  in the network-disabled worker; allowed HTTPS passes, denied proxy destinations
  fail; Unix socket works from a read-only mount. Include a killed-owner recovery
  scenario and an active concurrent owner that survives.
- Build on the inspected daemon, then verify the retained real Hashnode session
  with Playwright in both fresh isolated browsers and preserve All set behavior.
- Test purge on generated state rather than deleting the owner's useful
  retained data as a test. Record source/image versions, sanitized results and
  independent implementation review; no account screenshots/state sent to Claude.

## Authoritative references

- [Docker none networking](https://docs.docker.com/engine/network/drivers/none/):
  only loopback is created.
- [Bridge gateway modes](https://docs.docker.com/engine/network/port-publishing/#gateway-modes):
  internal versus isolated gateway behavior.
- [Docker builders](https://docs.docker.com/build/builders/): the default Docker
  builder is bound to the daemon/context; selected builder overrides are separate.
- [Playwright proxy support](https://playwright.dev/python/docs/api/class-browsertype):
  HTTP CONNECT transport without disabling certificate validation.
- [SecretStorage API](https://code.visualstudio.com/api/references/vscode-api#SecretStorage):
  extension-scoped key enumeration and deletion.

Proposal 1 received "revise, then investigate". B1 is resolved by the owner's
explicit deletion choice; B2 has a hostname-only resource observation and awaits
the restrictive live run; B3's read-only Unix transport passed an actual Docker
probe. Retain named volumes because their names/labels can be durably journaled
before creation; anonymous volumes plus volumes-from were considered, but require
another discovery/recovery mechanism to record their allocated IDs. Add in-container
hard deadlines (100 seconds per worker, 240 seconds per gateway) to bound lifetime
independently of editor health. The gateway uses the same enrolled source-built
image, and controller-only policy selection keeps synthetic generated-state runs
separate from credential-bearing Hashnode runs. Gateway aggregate denial counts
preserve authentication and policy observations separately without a causal diagnosis.
The focused proposal-2 consultation returned **proceed**, with no architecture
blockers. It accepted the owner deletion choice and Unix transport feasibility;
the restrictive live integration remained an acceptance check. Implementation uses
external GNU timeout SIGKILL wrappers in addition to Python alarms, preserves the
original temporary encrypted-roundtrip evidence, and returns aggregate gateway
denials through a fixed-schema status file. No production-security claim follows
from approach approval.

Implementation-review refinement: M1 now reports missing authentication and gateway
denials independently as authentication_unverified; expected analytics denial is
not a causal diagnosis. M2 adds the overall deadline and finite run lease, legacy
mtime fallback, and credentials-first bounded cleanup. Malformed journals never
drive Docker deletion, but their exact exports become purgeable after the lease.
These refinements preserve immediate normal deletion and protect legitimate fresh
concurrent runs. The focused implementation/security recheck at b0dd273 resolved
both Medium findings and found no remaining blockers within the prototype trust
boundary. It supports this implementation, not production certification or merge.