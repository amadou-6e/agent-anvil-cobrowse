# Automatic shared-tab activity

Every shared tab records activity automatically, including View-only tabs, inherited child tabs and replacement grants after permission changes. There is no second recording prompt or pause/stop-recording choice. Unshared tabs are not recorded. End access or close the tab to stop recording and delete its retained evidence.

The native status bar shows Recording and the permission-colored page marker includes a recording dot. **CoBrowse: Recording history** offers Delete history, which deletes recorded activity and screenshots while recording continues. Feedback notes and connection/request records remain; use Delete feedback or Clear session history for those categories. If recording fails, the status says Recording unavailable, MCP reports recording false and a diagnostic error, and the history menu offers Retry recording. A later successful document/marker restoration retries automatically. Startup failure rejects the grant rather than publishing a silently unrecorded tab.

Trusted main-document clicks and navigation transitions are recorded best-effort with ordered metadata and a viewport screenshot after settling. Input values and keyboard events are excluded from metadata; screenshots can show visible text, entered values and personal information. URLs are reduced to origins. Embedded frames and browser chrome are not tracked. This is an event trail, not continuous video, exact replay or proof of every screen transition.

The live recorder keeps at most 20 events and 24 MiB of base64 image data per tab. Named sessions also save bounded encrypted local history across windows and restarts. Three captures can be queued; overload, failures and eviction gaps are reported explicitly. Clearing history cancels pending old captures but leaves future recording active. Ending or replacing a grant closes its live recorder; its saved named-session evidence remains available. A replacement grant starts a new recorder automatically.

Agents must poll `browser_trial_events` after the last reviewed sequence and retrieve relevant images with `browser_trial_event_screenshot`. Recording does not push notifications into an agent conversation, so an agent must fetch the trail to follow owner activity. Same- and cross-origin HTTP(S) navigation retain the tab's existing permission boundary and reinstall the recorder. Background screenshots use the granted page surface without changing editor focus.

## Acceptance

- Sharing starts recording without an additional recording confirmation.
- New inherited and replacement grants record automatically; unshared tabs remain untouched.
- Clicks and navigation produce retrievable images or explicit capture failures.
- Deleting history keeps recording active and prevents old pending captures from repopulating it.
- End access prevents further recording and retrieval; errors remain visible.

Historical validation documents describe the older opt-in policy; they are not the current recording contract. See the changelog for the owner-selected policy change in issue #224.
