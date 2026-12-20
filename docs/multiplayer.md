# Multiplayer and reconnection

## Same-browser tabs

[room.js](../dist/room.js) uses a shared channel and an exclusive Web Lock for
tabs in the same profile and origin. A tab that becomes the authority can
start from the last valid snapshot it received. Epochs, sequence numbers, and
snapshot checks keep old or duplicate traffic from being applied to the
current authority. Closing every tab ends the local-tab match; state that has
not reached the other tab is not guaranteed to survive handoff.

## Two devices with WebRTC

[rtc-room.js](../dist/rtc-room.js) runs the world on the host, nominally every
50 ms. The guest sends input on an ordered data channel and renders host
snapshots. Inputs are checked for type and sequence and applied to the
guest's seat. The sector and visit number reject commands left over from a
previous visit, even when a pilot has returned to the same sector.
Under channel backpressure, ephemeral traffic such as snapshots and steering
can be skipped rather than letting an unbounded backlog grow.

### Automatic pairing

```mermaid
sequenceDiagram
    participant H as Host browser
    participant L as Worker + D1 lobby
    participant G as Guest browser
    H->>L: Open room and renew host lease
    G->>L: Request access using stable room ID
    L-->>H: Pending join attempt
    H->>L: Approve first-time guest
    H->>L: Store fresh WebRTC offer for this attempt
    G->>L: Poll for offer
    L-->>G: Return offer
    G->>L: Submit fresh answer
    L-->>H: Return answer on host poll
    H->>G: Establish direct data channel
    H->>L: Complete attempt and clear signaling payloads
    G->>H: Send inputs
    H-->>G: Send authoritative snapshots
```

The lobby scopes the room to the authenticated owner context and checks the
host key and active lease. Guest attempts are scoped by attempt and guest key.
The host lease lasts 24 seconds without renewal; a pending attempt is
short-lived. An accepted device is remembered after a successful connection,
so its browser can reconnect from the same room link if the host remains
available. Reloading still creates a new negotiation. These mechanisms are
not a public room directory or a replacement for the hosting access gate.

### Manual fallback

An invite and answer can be copied directly between players without the
Worker. A response link can also forward the answer to the host's active tab
through `BroadcastChannel` when opened in the same browser profile and
origin. Both paths still require direct network reachability. The current
configuration does not use external STUN or TURN servers.

## Persistence and recovery

Network-match checkpoints are written by the host to browser storage about
every two seconds and on relevant game events or exit. A checkpoint restores
the world by pilot seat, rather than old connection IDs. It preserves sector,
position, health, score, and cargo; time does not progress while the match
is closed. Flight orders and targets are not replayed.

A connection loss may require the guest to reconnect, or the host to reopen
the saved room. If the host's browser data is gone, the lobby cannot restore
the game. Clearing recent rooms is separate from deleting host checkpoints.
Neither action changes access to the hosted site.

Relevant tests: [local room](../tests/room.mjs), [WebRTC](../tests/rtc.mjs),
[lobby](../tests/lobby.mjs), [links](../tests/match-links.mjs), and
[cleanup](../tests/cleanup.mjs). In a physical-device smoke test, confirm the
same room restores after a tablet reload and that both ships agree on the
host's state. Node tests do not establish that direct Wi-Fi connectivity is
available on any particular network.
