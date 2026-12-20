# Creator console

Creator permissions are separate from the local pilot profile and from the temporary simulation lease. Being the first player to create a server, having a room link, or using the same signed-in app account in another browser does not unlock the console.

```mermaid
flowchart LR
  A["Private site sign-in"] --> B["Creator access key"]
  B --> C["Server-verified, browser-scoped session"]
  C --> D["Read-only room diagnostics"]
  C --> E["Pause or resume new admission"]
  C --> F["Isolated flight lab"]
  E --> G["Audit trail"]
  F --> H["Transient synthetic credits and state"]
```

## Scoping

- The site secret stores a one-way verifier of the random creator key. It is not in the Git repository or browser assets. Use the key only in this game's creator login, not in a player profile. Treat the key as a credential and rotate it if shared.
- The Worker requires same-origin JSON, the already authenticated site account, and a dedicated secure, HTTP-only, host-only session cookie. The session expires after eight hours; sign-out can revoke this session or all console sessions for the account. Rotating the verifier also invalidates existing sessions.
- Room diagnostics show status, remaining simulation lease, enrollment and request state. They omit device keys, session identifiers, WebRTC signaling data and gameplay saves. The download contains the same account-scoped diagnostic view and recent audit records.
- Pausing admissions blocks new join requests; it does not disconnect active pilots, reset a room, or transfer simulation authority. An already submitted request can finish. The console has no production credit grants, inventory edits, player bans, or gameplay-state reset.
- The flight lab uses the normal simulation code but has no lobby, room join, disk checkpoint, real economy, or access to another player's progress. Resetting a scenario clears test credits.

_This describes the private Phaser deployment; the public game snapshot may be older._

## Server removal

- Remove one server or review all servers for the signed-in account. The confirmation shows the total and how many active matches will stop. The creator must type the requested word.
- The plan is tied to the creator browser session and expires after five minutes. If the reviewed set changes, or a reviewed inactive room starts running, the creator has to review again. Confirmation is atomically consumed with the change.
- Removal invalidates the permanent room link and all pending entry requests and clears its active lease. A small tombstone prevents stale browsers from reopening it. A still-connected game detects invalidation at its next lobby renewal.
- Removal never touches the pilot profile, creator key, audit history, or copies held in browser storage. Those copies cannot reopen the retired server. No remotely triggered data wipe is performed on player devices.
