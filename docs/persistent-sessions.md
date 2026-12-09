# Persistent sessions

Named CoBrowse sessions are shared by windows using the same local VS Code profile and extension installation. Names, stable IDs, general defaults, per-session access policies and the preferred session survive restarts. General defaults are copied into new sessions; changing defaults does not overwrite existing policies.

Activity, retained screenshots, feedback, connection/request summaries and origin-only browser history are saved with the session. A restored record is historical: its connections are closed and it has no live browser handle, recording permission or sharing grant. Rediscover live tabs in the current window. Saved automatic-access policies authorize newly requested or explicitly agent-attached tabs according to the owner's selected level; they never reconnect historical browser records.

## Storage and recovery

The extension stores authenticated AES-256-GCM files under its profile-local global storage directory (`sessions-v1`). The encryption key lives in VS Code SecretStorage. Cookies, browser profiles, session-export data, request arguments and full navigation URLs are excluded. Screenshots and feedback can still contain private page content: encryption does not remove that content.

This is local persistence, not cloud sync or a portable export. Copying the files without the profile's SecretStorage key cannot restore them. Missing keys, invalid ciphertext and missing catalogs with existing evidence fail rather than silently replace history. An unavailable store prevents activation; a later write failure appears in the inspector. Keep the originating window open while resolving a write failure; unsaved changes cannot be recovered after exit.

Atomic file replacement preserves the previous complete file if a write is interrupted. Profile-wide locking serializes writers; busy saves retry on the next refresh. A crashed writer's lock becomes stale after 30 seconds; an activation attempted before then may need retrying. Different windows write independently identified browser records and mutate only explicit catalog fields.

Retention is bounded to 100 sessions and 100 browser records per session. Each browser record retains up to 20 activity events, 20 feedback notes, 100 connections and 100 request summaries, with a 24 MiB image budget and 1 MiB metadata limit. Existing recorder limits can retain fewer events. New records beyond the session limit fail visibly; existing history is not silently evicted to admit them. There is no separate profile-wide disk quota.

## Clear history

**Clear session history** removes retained history across the profile while keeping the session, access policy, current tabs and permissions. A new history epoch rejects stale writes from other windows; those windows clear their live histories on refresh before saving new events. This prevents old evidence from reappearing after a clear.

Data from versions that kept history only in memory cannot be recovered retroactively. Persistence begins when this implementation runs. Native pages retained through Reload Window return to their session by an exact encrypted page-target identity. Membership restoration grants no sharing or recording. Fresh sharing still requires owner consent or an explicit agent attachment under the configured policy. A full application/browser restart can replace page-target identities; those tabs remain unconnected rather than being guessed from their URL or title.

## Window reload membership (#511)

CoBrowse retains a bounded encrypted mapping from native page-target ID to session and optional custom tab name. It stores no URL, credentials or grants in this index. Startup restoration lasts at most 15 seconds; later tabs can save membership when explicitly connected. Metadata-only target discovery is bounded (four concurrent probes, two seconds per attempt and at most two attempts per membership decision) and closes its CDP connection; it never reads page content. Multiple or unavailable page targets are not guessed. End access and tab close remove the mapping; clearing recorded history keeps membership, like it keeps current tabs. Older installations cannot recover mappings they never saved. A successful restoration appears in the original session with sharing off.

End access first revokes the live grant, then removes saved membership before moving the tab to Open/not connected. A busy index is retried briefly. If removal still fails, the tab stays in its current session without access and the error asks you to retry End access before reloading; CoBrowse does not report a durable detach that did not succeed. Metadata target discovery receives URL/title fields from CDP, but never uses them for identity or stores them in this index.

If only the membership index is corrupt, close every VS Code window using this profile before moving `sessions-v1/memberships.bin` out of the extension global storage directory as a local backup. Keep the catalog, encryption key and evidence files. Reopening starts an empty membership index: tabs need manual reconnection, while named sessions/history remain. This is a manual recovery step, not an automatic reset of unreadable state.

Each explicit End access retry can perform one fresh, bounded identity lookup even after automatic startup attempts are exhausted. If the page identity is still unavailable, access remains revoked, membership remains unchanged, and the message asks you to wait for page recovery or close the tab. It does not claim that a blind retry succeeded.
