# Replicated room server

A room has a permanent ID, a creator (the original pilot in seat A), and two enrolled browser identities. Creation does not confer permanent authority. The existing lobby knows the two participants and grants one temporary simulation lease; it does not have a gameplay database. This is peer replication, not a blockchain.

```mermaid
flowchart TD
  Link["Permanent room link"] --> Lease["Existing lobby: one short-lived lease"]
  Lease --> A["First enrolled node with a local checkpoint<br/>runs the Phaser room simulation"]
  A --> LA["Local world checkpoint + both pilot seats"]
  A -->|"WebRTC: snapshots"| B["Second node: renders and saves its own local replica"]
  B -->|"Input; own newer flight position on entry"| A
  B --> LB["Local world checkpoint + both pilot seats"]
```

## Re-entry and leave

- The creator can start flying alone immediately. An enrolled node holding a local copy can start an inactive room regardless of its original role. Opening the same link when another participant is running the room joins that participant instead.
- When connected, both browsers save a world copy. During normal operation the save interval is about two seconds, with immediate saves on observed milestones and on controlled exit. Missing the latest WebRTC update or failing local storage can lose recent unreplicated changes.
- **Save and exit** makes an orderly handoff when the peer is connected. An abrupt disconnect uses the surviving copy after the old lease expires (up to roughly 24 seconds from the last renewal, plus detection and polling). Do not give two nodes the right to advance shared state. If the lobby is unavailable to both nodes, the networked room cannot take a new lease.
- If nobody is playing, the world does not advance. When going solo, the absent pilot's ship is parked: it is not targetable, does not evolve as an actor, and does not carry active cargo. The link alone cannot recover gameplay if every browser copy is gone.

## What merges now

The second node can contribute the newer **flight position of its own seat**: sector, coordinates, heading. Monotonically increasing pilot revisions avoid timestamp comparisons across devices. The current simulator keeps its active shared world (drones, delivered-core counters, and live cargo); the second browser cannot overwrite it with an older snapshot. This is not a merge of arbitrary divergent shared worlds. An offline browser with an older replica can start an older version of the shared world.

The prototype supports two enrolled browser profiles per room. Clearing a browser profile is not identity recovery; other profile/device migration is not implemented. The hosting access policy is unchanged.

## Future: personal progression and currency

Store earned rewards as per-pilot events with stable event IDs, and derive balance and inventory from the deduplicated event set. Retain parked players' progress while the active pilot earns credits. Commit reward events when the simulation validates the action, not when the browser renders a notification. For a pickup shared by two pilots, use an event linked to the source encounter under the current lease so replays cannot award both pilots the same unit of cargo. Spending, transfers, and ranked/public play will need stronger integrity rules; browser copies alone do not provide a cheat-resistant economy. No currency or token is implemented in this release.

_Deployment notes: this describes the private Phaser release; the public code snapshot may be older._
