# Hangar presence and first admission

Presence, membership, and flight are separate. Creating a room in the hangar
registers its permanent link and makes a local starter checkpoint. It does not
obtain a simulation lease or load Phaser.

```mermaid
sequenceDiagram
    participant A as Founder browser
    participant L as Private lobby
    participant B as Guest browser
    A->>L: Create standby room, no lease
    A-->>B: Share permanent room link
    B->>L: Inspect after creating a local pilot
    Note over B,L: Inspection does not request entry
    B->>L: Explicitly request admission
    L-->>A: Show pending request, even while world is idle
    A->>L: Approve known request
    L-->>B: Device is enrolled
    A->>L: Play, obtain one simulation lease
    B->>L: Play, negotiate connection without another approval
    A-->>B: WebRTC snapshots and subsequent local replica
```

- The hangar can show a second pilot online while the room remains idle. Known
  devices refresh short-lived presence while their hangar or flight is open;
  browsers that sleep or close may take up to about 35 seconds from the last
  pulse to appear offline. A held simulation lease is reported separately.
- A newcomer opens a room preview, creates a local pilot if needed, and
  explicitly requests entry. The chosen callsign is sent with that request.
  The creator can respond from the hangar before any flight, or while flying
  before the second pilot joins. First pending requests expire after ten minutes.
- Approval enrolls a browser key, not the creator-console role, and does not
  stream the map to the hangar. A newly enrolled device with no checkpoint must
  first join a live flight. After it has a local replica, it can be first to
  start the same room on a later visit. A later reconnection does not require
  another admission.
- The same private Site account boundary, two-pilot limit, and lobby-based
  authority remain in force. This does not add libp2p, a second WebRTC channel,
  a public room directory, or cross-account sharing.

_This describes the private Phaser deployment; the public game snapshot may be older._

## Connected-node roster

The private roster is per server and visible only to enrolled browsers. Each
currently present browser is counted once by its enrolled room key, even across
tabs. The display reports the callsign, own-device marker, presence in the
hangar or in flight, and the current coordinator when the simulation is active.
A paired second browser receives the same count. A visitor sees availability
but not the list or names before approval.

Flight and hangar presence have separate deadlines so opening the hangar in
another tab does not hide an active flight. A controlled flight exit clears the
flight signal without clearing hangar presence. Abrupt departures expire on
the regular short presence window. The roster is not a global user directory.
