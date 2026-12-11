# Voice feedback proposal

[Issue #49](https://github.com/amadou-6e/agent-anvil-cobrowse/issues/49) tracks voice input for the existing [CoBrowse feedback flow](../feedback.md).

## User flow

1. Use **Feedback** to select an element or drag over an area of the shared tab.
2. In the feedback editor, type or explicitly start dictation. Show when dictation is active and how to stop it.
3. Review the draft, correct any transcription errors, and save it using the same confirmation as a typed note. Cancellation discards the draft.
4. The connected agent reads the saved note and its selection through the existing feedback tool.

The first version uses voice as an input method for text. CoBrowse retains the confirmed note under its existing retention rules. Audio playback and voice attachments are outside this proposal.

## Implementation boundary

First test a host or operating-system dictation mechanism with the actual VS Code feedback prompt. Verify input focus, explicit start and stop, and cancellation behavior in a supported host. If integration depends on an unsupported command or cannot target that prompt reliably, report the limitation before proposing a different input surface or a speech provider.

Document where the chosen mechanism processes audio, including any network dependency, before enabling it. The selection, draft, and eventual submission must stay associated with the same eligible tab and sharing grant. A delayed transcript must be ignored after cancellation, navigation, or revocation.

## Verification before implementation can merge

- Dictate and edit a note on a generated page. Confirm it appears through the existing agent feedback tool after saving.
- Exercise both element and area selections. Check that the selected target and existing screenshot behavior are preserved.
- Check microphone denial or unavailable dictation, cancellation, tab navigation, and End access during entry. Verify typing remains available where the original feedback flow allows it.
- Inspect the selected mechanism's audio processing and verify that CoBrowse stores or returns only the confirmed text and existing feedback metadata.

Status: PR #50 adds a microphone help button beside the native feedback field
on local Windows and macOS desktop windows. The operating system supplies
dictation and the listening indicator. Live microphone verification is pending
on both platforms.
