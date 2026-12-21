# Cells PvE: reconnaissance and response

| NPC | Role | Backstory |
| --- | --- | --- |
| Scout (Explorador) | Surveys waypoints, scans contacts, and requests help. Only attacks after being hit. | Originally mapped safe passages for convoys. |
| Guard (Guardia) | Defends a fixed territory and returns to its post. | Was built to protect supply depots. |
| Interceptor | Sorties to a reported position, engages only after acquiring the pilot itself, and withdraws on timeout. | Was the convoy's quick-response escort. |

The scout displays a telegraph during its 1.45 s scan. An effective hit, loss of line of sight, or change of target life interrupts that scan. At critical hull it withdraws and may transmit an alert from its refuge. One interceptor per cell can be active at a time. It launches from a safe entry point; it does not track a hidden pilot through updates to that pilot's live position. Destroyed or withdrawn interceptors are not replenished by the normal respawn timer.

The cell authority owns scan deadlines and sorties. The replica stores the contact life, reported waypoint and relative deadlines; an authority takeover retains that state without duplicating the reinforcement. Scout patrols reach multiple points in their own cell. Mobile NPC handoff between cells is not part of this release.

## Code map

```text
dist/cells/
  cells-node.mjs              # owns authority, input routing, and transport
  cells-pve.mjs               # composes domain, wire codec and replica
  pve/
    domain/
      profiles.mjs            # drone profiles, stable slot IDs and tuning
      arena.mjs               # spawn sites, collision clearance and movement
      behaviors.mjs           # scout, guard and interceptor state transitions
      combat.mjs              # tick, damage, respawns and reinforcement dispatch
    adapters/
      snapshot.mjs            # rules-10 payload validation and relative deadlines
```

Dependencies point inward: the domain imports shared gameplay geometry, never
the DOM, Phaser, the wire codec or a transport. Combat takes time and ownership
from the caller. It can read a remote unit for population pacing but never
writes that replica. The snapshot adapter handles wire values and reconstructs
relative deadlines; it does not decide who wins a shot or when a unit spawns.

`ScoutReported` is a synchronous domain event: the scout reports a specific
pilot life and position, and combat resolves the dispatch within the same tick.
There is no shared event bus or event log. On takeover, the node restores the
translated state from the replica and continues instead of replaying the report.
The rules-10 wire and saved PvE checkpoint shapes are unchanged by this refactor.

Run the headless behavior, replication and authority checks with
`node --test tests/cells-pve.mjs tests/cells-pve-boundaries.mjs tests/cells-node.mjs`.
