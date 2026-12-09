# Isolated verification and exported-session cleanup

CoBrowse's Hashnode verifier lets the owner sign in once and checks the session
in two fresh Docker browsers. Issues [#49](https://github.com/amadou-6e/agent-anvil/issues/49),
[#50](https://github.com/amadou-6e/agent-anvil/issues/50),
[#51](https://github.com/amadou-6e/agent-anvil/issues/51) and
[#52](https://github.com/amadou-6e/agent-anvil/issues/52) track network isolation,
crash recovery, builder binding and exported-session deletion respectively.

The owner chose to delete exports after verification. This replaces indefinite
retention; it does not log the integrated browser out of Hashnode or GitHub.

## Run the workflow

Follow the [trial setup](session-transfer-trial.md) with VS Code 1.144+ and local
Linux Docker. In that editor run **CoBrowse: Build trusted Docker verifier** after
upgrading this source. The native command builds through the explicit default
builder and checks the result on the pinned local daemon before enrollment.

Run **CoBrowse: Connect Hashnode and verify Docker**, choose **View & Interact &
Session Data**, and sign in. The existing throbber covers the dashboard. Both fresh
workers have no external network interface; only approved Hashnode HTTPS goes
through the separate gateway. After both authenticate, exact resource and export
cleanup must also pass before the styled **You are all set!** screen appears.

No posts, drafts or account settings are changed. Google/GitHub session exports
are excluded. The gateway receives no exported session input, and TLS remains
end to end. [Container details](../docker/README.md) define the precise boundary.

## Recover or purge

End/downgrade/tab closure cancels an active verifier. Workers have a 100-second
external kill deadline; the shared gateway has 240 seconds. These bounds also
apply if the editor crashes. Startup and once-per-minute recovery inspect durable
run journals and remove only exact labelled resources belonging to a dead owner
or finished run on the recorded daemon. Live/uncertain concurrent owners are
protected within a six-minute run lease. Verification aborts after five minutes;
the extra minute allows cleanup. Expired runs are recoverable even if their PID
has been reused. A daemon outage or changed context leaves retryable resource
journals; exported credentials are erased before Docker cleanup waits.

Every normal success/failure/cancel path deletes its temporary encrypted snapshot
and exact SecretStorage key. Startup/periodic cleanup also removes legacy exports
and orphan keys without reading values. **CoBrowse: Purge retained sessions**
retries explicitly, skips active/uncertain transfers and reports counts. It does
not remove verifier enrollment, other secrets or ordinary browser cookies.

[Actual native purge result on the credential-free completion page (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-session-purge-native.png)

This full native-window capture shows the purge notification and VS Code's
expected notification pause over the generated local completion page. It contains
no account page. Dismiss the notification to resume the integrated browser.

Inspect `maintenance-status.json` in extension global storage for removed/skipped/
pending counts. Invalid journals are also counted; their exact key/snapshot can be
purged after the bounded lease without using malformed data to delete Docker
resources. Transfer reports contain aggregate gateway denials and authentication
results separately. `authentication_unverified` means the dashboard markers were
missing and requests were denied; neither signal establishes the cause, since
optional analytics is denied even on a successful login. `blocked_cleanup` withholds completion
and retries cleanup later. Never resolve either by exporting identity-provider
state, allowing all destinations or disabling the browser sandbox.

## Evidence and boundaries

The [approach record](session-lifecycle-approach.md) compares alternatives and
records Claude's scoped **proceed** verdict after the owner decision and transport
probe. That verdict does not establish implementation acceptance.

The current checks pass 73 JS tests and six actual-image Python policy tests.
Generated-data Docker probes show only loopback in the worker, failed direct
public/host/LAN/metadata/IPv6 connections, denied unapproved proxy authorities and
certificate-validated approved HTTPS. A killed-owner probe removes its exact
container/volume while preserving a concurrent live owner. An ambient nonexistent
buildx builder cannot redirect the native build/enrollment path.

The retained real Hashnode session authenticated in both isolated Playwright
workers. End during another worker removed the browser, gateway, volume, snapshot
and key. The restored success run left no export files or journals; native purge
reported no remaining keys/exports. Account captures and state were excluded.
See [sanitized results and source hashes (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/evidence/2026-10-31-session-lifecycle.json).

The OS account, Docker installation/daemon and gateway remain trusted. CONNECT
policy checks destinations, not decrypted provider/CDN application routing.
Logical deletion does not erase backups, guarantee RAM zeroization or revoke
provider tokens. Malformed resource journals remain diagnostic records; PID or
journal uncertainty cannot protect exported credentials beyond the bounded lease.
Provider expiry/takeover, daemon crashes during deletion, hostile same-user actors,
other host operating systems and transitive supply-chain reproducibility remain
outside this evidence. This does not certify production security.

Independent implementation review at `7018704` found two Medium issues: causal
misclassification of gateway denials and unbounded PID-reuse protection. Both were
fixed and rechecked at `b0dd273`; Claude found no remaining blocking defects in
the four fixes. The dark native purge rendering passed visual review. The reviewer
did not execute tests and did not read every test body, current transport module,
IPv6 constant definition or evidence artifact during the focused recheck; those
checks remain implementer-run evidence rather than independent execution.

Remaining nonblocking observations: cleanup can overlap idempotently after lease
expiry; wall-clock jumps may abort a valid run; and a failed gateway-status read
can discard a diagnostic while failing closed. Non-zero/error notification states
and light theme remain unreviewed. No merge or broader issue #41 acceptance is
implied by these checks.
