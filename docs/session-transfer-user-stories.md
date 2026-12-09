# User stories and acceptance boundaries

Historical session-transfer experiment record, retained from before the CoBrowse
documentation split. Its observation rows are superseded by the current
[CoBrowse stories](user-stories.md) and [validation record](validation.md).
This table does not define CoBrowse's setup scope or claim current owner acceptance.
The export-lifetime row was explicitly replaced by the owner's later deletion
decision. Current lifecycle implementation and verification are recorded in the
[lifecycle guide](session-lifecycle.md); other historical rows are not current receipts.

| Story | Observable criterion | Original acceptance boundary |
| --- | --- | --- |
| Export only the chosen site | Explicit Session Data permission; Hashnode Docker export retains no other provider origins | Earlier approved real transfer passed; new permission UI acceptance pending |
| Log in once, then use a fresh container | Docker browser reaches authenticated content using exported state, with no seeding/login in worker | Synthetic test only until Hashnode trial |
| Replace the container | A second independent Docker browser authenticates from refreshed exported state | Synthetic test only until Hashnode trial |
| Delete exports after verification | Owner-directed replacement of the old retention story: temporary AES-GCM roundtrip, then exact snapshot/key deletion on success/failure/cancel; ordinary browser sign-in remains | Startup/manual legacy purge and concurrent-owner protection are tested; logical deletion is not secure erasure |
| Finish only after verification | Real integrated completion DOM contains You are all set! Return to Agent Anvil after both worker checks | Owner must inspect final real-provider workflow |
| Handle revoked state | Server rejects restored state, worker reports needs_login, no success tab opens | Synthetic server revocation, not provider expiry acceptance |
| Preserve identity-provider login | Independent provider-origin session restored and authenticated | Unsupported: Google/GitHub sessions deliberately excluded |
| Human takeover, concurrent profile ownership and crash recovery | Full normal and failure/recovery stories on supported environment | Not provided by this prototype; no lifecycle acceptance |
| Observe the same trial page as the owner | Explicit observation grant; MCP returns visible text and viewport from the owned integrated tab, without desktop capture | Synthetic real-browser validation required; Hashnode grant remains separate |
| Revoke observation | Disable command removes the connection file and closes the pipe; stale clients cannot read; login remains unchanged | IPC checks support this; owner workflow still requires validation |
| Refuse unrelated tabs | Navigation to another origin refuses observation; duplicate matching page targets are refused | Not a general-purpose browser control server |

This is a validation increment, not the complete browser-session-management module. Browser-based changes remain unmerged until the requesting user inspects evidence and explicitly validates the final revision's relevant stories. Agent approval, synthetic runs and green checks do not replace that step.
