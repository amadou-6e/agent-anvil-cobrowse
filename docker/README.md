# Docker verifier

Use the trial editor's **CoBrowse: Build trusted Docker verifier** command before
verifying Hashnode. It builds this extension's source with `--builder default
--load`, inspects the immutable result on the pinned daemon, then enrolls its ID
and source hash in profile SecretStorage. Verification refuses missing/stale
enrollment before capture. A shell build or familiar image tag alone is insufficient.
The current build tag is `anvil-browser-state-probe:0.0.3`; execution uses its
enrolled immutable ID. Rebuild after source changes or changing profiles/daemons.

## Endpoint and build binding

Each operation resolves the installed Docker executable once to an absolute path,
inspects one context, and passes its local endpoint explicitly using `--host` for
every later call. Explicit `DOCKER_HOST` overrides are refused. Child processes
exclude `DOCKER_*`, `BUILDX_*` and `BUILDKIT_*` environment overrides and use the
current user's default `.docker` configuration. `DOCKER_CONTEXT` only selects the
context inspected. TCP/SSH and remote SMB pipe endpoints are refused. The default
builder is explicit; the user's selected builder/configuration is not changed.

The installed executable, OS account, configuration and daemon remain trusted.
A local socket can forward elsewhere; URL validation is not locality attestation.
The base image digest and direct package versions are pinned. Transitive pip
dependencies remain unlocked; source enrollment is not supply-chain attestation.

## Hashnode network boundary

The credential-bearing browser runs with `--network none`, leaving only loopback.
A loopback relay forwards Chromium's proxy traffic through a private Unix socket
on a read-only ephemeral volume. A separate gateway from the same enrolled image
has ordinary bridge egress and receives no session input. It accepts only CONNECT
to `hashnode.com:443` or `cdn.hashnode.com:443`, rejects DNS answers containing any
non-global/multicast/unspecified address (including mapped-private IPv6), and connects
to the checked numeric address without another DNS lookup. TLS remains end to end
and certificate validation stays enabled. No host ports are published.

This enforces destination addresses and CONNECT authorities, not decrypted HTTP
content: it cannot police application routing/domain fronting within an approved
provider/CDN. The gateway itself remains trusted and has host/LAN/internet reach.
Unapproved analytics is blocked. If dashboard detection fails with gateway denials,
the report says `authentication_unverified` and preserves both the missing-login
and denial signals without assigning a cause. Optional analytics denials alone
cannot establish that network policy caused an authentication failure.
Only aggregate denial counts are recorded, never request destinations or tunnel data.

The browser runs as `pwuser` with Chromium sandbox enabled, all capabilities
dropped, no-new-privileges, a read-only root, 256 MiB `/tmp`, 256 MiB shared memory,
1 GiB memory, two CPUs and 512 processes. The gateway is unprivileged with a read-only
root, 128 MiB memory, half a CPU, 128 processes and at most 64 tunnels. Both use
disabled Docker logging; no host profiles or Docker socket are mounted.

GNU `timeout --signal=KILL` bounds each worker to 100 seconds and the shared gateway
to 240 seconds, independently of editor health. The budget covers two workers
plus ordinary startup; exceptionally slow runs fail closed and can be retried.
Python alarms add a secondary bound. Tunnel idle/total limits are 20/100 seconds.

`seccomp.json` derives from Playwright v1.64.1's upstream profile, with the narrow
chroot allowance required by this Windows/WSL2 environment. Source:
https://raw.githubusercontent.com/microsoft/playwright/v1.64.1/utils/docker/seccomp_profile.json.
Do not substitute no-sandbox or seccomp=unconfined.

The synthetic fixture remains a separate generated-data-only bridge path with
`anvil-probe.localhost` mapped to `host.docker.internal`. Its capture rejects real
provider origins. That compatibility path does not carry real account credentials
and does not enable a private-host exception in the Hashnode gateway.

## Cleanup and recovery

A credential-free `runs/<UUID>.json` journal records exact resource names and
profile/owner/run labels before any resource or session key is created. End,
downgrade, tab closure and normal completion remove owned workers, gateway and
named volume. Startup and once-per-minute recovery clean abandoned resources on
the same pinned daemon only when their exact ownership labels match. There is no
global Docker prune. A demonstrably dead PID, finished journal or expired six-minute
run lease is recoverable. Verification has a five-minute abort deadline; live/unknown
owners are protected only within the lease, so PID reuse cannot retain exports
forever. Malformed journals never drive Docker deletion; their exact UUID exports
become purgeable after the same bound, with invalid-journal counts exposed for diagnosis.

Automatic removal and hard deadlines bound abandoned process lifetime. Named
volumes/journals can remain until Docker becomes available and the recorded local
daemon is selected again. Failed deletions stay journaled for retry.

## Exported session lifetime

The encrypted snapshot and exact `session-key-UUID` key exist only during
verification. They support the original AES-GCM roundtrip check; no post-run
consumer is implemented. Success, failure and cancellation delete them. Completion
is not shown if resource/key cleanup fails (`blocked_cleanup`). Refreshed state is
filtered back to Hashnode before encryption or reuse, and reports include only
validated diagnostic fields.

Credentials are erased before Docker cleanup waits, and each cleanup CLI call has
a five-second bound. Startup/periodic cleanup also finds legacy snapshots and orphan keys through
SecretStorage key enumeration, without reading values. **CoBrowse: Purge retained
sessions** retries manually and skips active/uncertain runs in other editor hosts.
Verifier enrollment and other secrets remain. Ordinary integrated-browser cookies
and Hashnode/GitHub sign-in are never cleared. Cleanup is logical deletion, not
secure disk erasure, backup deletion, guaranteed RAM zeroization or provider-side
token revocation. Windows relies on profile/OS ACLs rather than POSIX file modes.

Inspect `maintenance-status.json` for credential-free removed/skipped/pending
counts. Pending cleanup is retried each minute; restore the recorded local Docker
context when necessary. Do not publish profiles, SecretStorage material, encrypted
snapshots or account captures.
