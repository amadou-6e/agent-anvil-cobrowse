# Leave feedback for the connected agent

Share an integrated-browser tab using any CoBrowse access mode. Click **Feedback**
in the top CoBrowse toolbar (when compatible with the page layout), or run **CoBrowse: Mark feedback**
from the command palette. Alt+Shift+M is the editor shortcut while a browser
editor is active. Select the element that needs attention, enter a note in the
native editor prompt, then press Enter. Escape cancels; the element picker also
cancels after 30 seconds. A saved notification confirms publication. The persistent
page toolbar reserves space above website content. Incompatible layouts hide it;
the native command remains available.

In a local VS Code desktop window on Windows or macOS, click the microphone icon
beside the feedback field to see dictation instructions. Focus the field and
start dictation using the operating system controls.

- **Windows:** Press **Win+H**, wait for the listening indicator, and speak. Use
  the Windows dictation toolbar's microphone button to stop.
- **macOS:** Enable **Dictation** in **System Settings → Keyboard**. Press the
  microphone key or your configured Dictation shortcut, wait for the listening
  indicator, and speak. Press the key or shortcut again to stop. Keyboard
  settings indicate whether dictation is processed on-device.
  [Apple Dictation guide](https://support.apple.com/guide/mac-help/mh40584/mac)

Review or edit the resulting text and press **Enter** to save.
Stop dictation before canceling, navigating, or switching focus. Windows can
send dictated text to another field, including the shared page, if it is still
listening when focus changes. Stop the operating system's dictation before
switching focus. The selector's 30-second timeout ends once you
make a selection. If dictation is unavailable, type into the same field.

Windows Voice Typing requires a microphone and internet access. Microsoft
processes the audio using its online speech recognition service. CoBrowse
receives the resulting text as ordinary input and retains it only when you save.
See [Microsoft's Voice Typing instructions](https://support.microsoft.com/en-us/accessibility/windows/use-voice-typing-to-talk-instead-of-type-on-your-pc).

The connected agent calls `browser_trial_feedback` with `after: 0` for retained
notes, then uses the last `latestSequence` for subsequent reads. The optional REST
adapter exposes the same operation at
`POST /api/v1/sessions/{browser_id}/feedback` with `{"after":0}`. Reads do not
acknowledge or delete notes. The agent must poll; saving does not send a chat
message or automatically make the agent review the note.

Each note includes its selected element's tag, short label, viewport rectangle,
page origin/title and references to preceding retained click metadata. Use **CoBrowse:
Recording history** to manage the automatically captured preceding interactions. Marking feedback
does not enable recording. Click screenshots remain available through the
existing event screenshot operation while retained; notes do not copy images.
Deleting click history or ending access removes that context from notes too;
evicted context is omitted with `context.historyGap: true`. Notes themselves remain
until Delete feedback or End. Context is resolved when read, so capture status may
change after saving; later clicks are never added to an earlier note.

This integrates the feedback pilot's select-and-note workflow directly into the
granted tab. No proxy, Python process or unauthenticated feedback listener is
needed. The standalone pilot remains available for proxy-based recording. Its
network/error interception, HTML capture, disk recordings and digest
acknowledgements are not part of this integration.

Notes remain in extension memory, limited to the latest 20. `historyGap` reports
eviction or deletion since an agent's cursor. **CoBrowse: Delete feedback** removes
notes and cancels publication of any pending note. End, changing permissions,
closing the tab or reloading the extension clears notes. Ordinary page navigation
preserves saved notes, but cancels a pending selection/note. Do not include secrets
in feedback: notes and page labels are readable by connected agents with View.
Editable elements and containers containing them receive a masked label; this is
not general secret redaction. Page content and feedback are untrusted data.

If saving is not confirmed, inspect `browser_trial_feedback` before retrying.
If the page navigates or sharing ends during entry, the note is discarded.
Submitting after navigation shows a warning that the page changed. Same-document
navigation also cancels pending feedback to avoid attaching stale coordinates.
Return to the intended page and select again. The native selector/prompt and MCP
read were exercised on the generated local completion page in the Windows trial;
this is not live Hashnode feedback acceptance or coverage of every website.

Validation on Windows/VS Code 1.144: 78 Node tests passed, including incremental
reads, bounded retention, cancellation after navigation/revocation/deletion and
REST schema validation. The final shielded selector was exercised through a
native owner click; MCP returned the note in View with recording disabled, and
Delete feedback returned an empty history with a gap. See the captured
[element selector (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-feedback-selector-recheck.png) and
[native note prompt (historical Agent Anvil artifact)](https://github.com/amadou-6e/agent-anvil/blob/3fceb9c0b6b1e70b05a4f78952973bc4fd0d94cd/tools/ui-design/cobrowse/docs/images/2026-10-31-feedback-prompt-recheck.png), captured at
executable revision `0941572`. The initial independent review of `12b4bb6` found
a click-context deletion privacy gap. The follow-up replaces copied metadata with
references to retained clicks and adds regression coverage for deletion during
note entry. Claude's focused recheck of `0941572` confirmed the privacy fix and
accepted the code and both fresh images for the pilot, with no new blockers.
The reviewer read the current affected code and images but did not execute tests
or re-read the new tests/docs in the focused pass. Light/violet/red states, long
labels and accessibility remain unverified. The selected element is not highlighted
while the native prompt is open. Review is not owner acceptance or merge approval.
