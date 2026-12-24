# Cells PvE: reconnaissance and response

| NPC | Role | Backstory |
| --- | --- | --- |
| Scout (Explorador) | Surveys waypoints, scans contacts, and requests help. Only attacks after being hit. | Originally mapped safe passages for convoys. |
| Guard (Guardia) | Defends a fixed territory and returns to its post. | Was built to protect supply depots. |
| Interceptor | Sorties to a reported position, engages only after acquiring the pilot itself, and withdraws on timeout. | Was the convoy's quick-response escort. |

The scout displays a telegraph during its 1.45 s scan. An effective hit, loss of line of sight, or change of target life interrupts that scan. At critical hull it withdraws and may transmit an alert from its refuge. One reported interceptor per cell can be active at a time. It launches from a safe entry point; it does not track a hidden pilot through updates to that pilot's live position. Destroyed or withdrawn interceptors are not replenished by the normal respawn timer.

The cell authority owns scan deadlines and sorties. The replica stores the contact life, reported waypoint and relative deadlines; an authority takeover retains that state without duplicating the reinforcement. Scout patrols survey multiple points and can cross into the adjacent cell. Guards and interceptors remain local.

## Code map

```text
dist/cells/
  multi/simulation.mjs        # owns pilots, input and the PvE tick
  cells-pve.mjs               # composes domain, wire codec and replica
  pve/
    domain/
      profiles.mjs            # drone profiles, stable slot IDs and tuning
      arena.mjs               # spawn sites, collision clearance and movement
      behaviors/
        index.mjs             # explicit type-to-strategy registry
        guard.mjs             # territory, engagement and return to post
        scout.mjs             # survey, scan, report, retreat and crossing
        interceptor.mjs       # investigations and withdrawal
        shared.mjs            # shared aiming, firing and evasive movement
      combat.mjs              # tick, damage, respawns and reinforcement dispatch
    adapters/
      snapshot.mjs            # PvE payload validation and relative deadlines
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
The rules-11 handshake requires both pilots to load the new client. Checkpoints without a mobile-owner entry still start at the scout's birth cell.

Run the headless behavior, replication and authority checks with
`node --test tests/cells-pve.mjs tests/cells-pve-boundaries.mjs tests/cells-multi.mjs`.


## Mobile scout ownership (v68)

A scout keeps its enemy-A2 or enemy-B2 ID, hull and life while its
simulation cell changes. After a survey circuit it takes the lane at
y = 1280 and offers its final state once it reaches the seam. The source
stops simulating the offered scout. The destination adopts it, starts
the local survey route, and confirms in its next snapshot. Transfer
numbers fence older poses and repeated offers; both views choose one
copy. The owner resolves hits and dispatches one interceptor in the
current cell. An active scan is stationary; if a checkpoint or transfer
contains a scan, it retains its remaining time and still needs the
same pilot life and valid contact at the next tick.

If a browser leaves, the existing flight lease elects the survivor.
For each scout it resumes from the newest locally known authoritative
state or in-transit offer. A frame never received before disconnection
cannot be recovered. Once a survivor owns both cells it can adopt a
scout locally without waiting for a second browser. No additional
pilots, equipment, currencies or cross-cell firing were added.


## Strategy dispatch (v70)

The spawn roster in profiles.mjs explicitly maps each persistent slot ID to
its type, birth cell and spawn policy. For each active unit, combat.mjs
looks up that type once in the enemyStrategies registry and delegates the
tick. Each role owns its decisions. Shared mechanics (aim cancellation,
validating a charged shot, starting pursuit and evasive movement) do not
branch on role. Strategies don't know how network snapshots are encoded.

The ScoutReported event is still resolved synchronously by the cell's
authority. The receiving cell restores the same stable ID from a snapshot
and uses the same registry to choose its strategy. Rules-11 packets and
existing checkpoint formats did not change in this version.

## Spawning and roles

### Staggered encounters

An occupied cell starts with one guard and gains a scout no sooner than 7.5
seconds after the guard spawns. The regular roster is capped at four drones, plus
interceptors called by a scout or sent by [rising danger](cells-economy.md#rising-danger);
empty cells do not spawn or refill. Spawn points rotate, are checked against
asteroids and the safe zone, and must be clear of nearby ships. A guard has
160 hull and a heavier beam; the 80-hull scout is faster and backs off at
close range. Both patrol and disengage away from their home area. A beam
marks the point it will hit before firing, so pilots can move out of the
marked area or cover up behind an asteroid. Guards and interceptors mark the
point the pilot will reach on the current course (`leads` in profiles.mjs), so
flying straight is hit and changing course, stopping or boosting is not. Scouts still
mark the pilot's position at the start of the charge. Spawn delays, hull and aim
replicate with the cell snapshot. Only the hostile shot mix is louder; the
master volume and limiter are unchanged.

### Population-aware reinforcements

The simulator recalculates a defeated drone's delay using living enemies
in both cells. With no living enemies the base delays are 3.3 seconds
(guard) and 4.4 seconds (scout); each living drone in the same cell adds
2.9 seconds and each living drone across the border adds one second.
Elapsed time is retained when the count changes. No cell produces
reinforcements without an active pilot outside the safe zone, and local
arrivals are separated by at least 1.1 seconds. Replicas preserve the age
of a defeat and the spawn gap when simulation authority changes.

### Distinct enemy roles

Scouts are neutral unless hit. They retaliate against the pilot that hit
them (for that pilot's current ship life only) and stop shooting at 25%
hull, cancelling any queued beam and retreating within their own cell.
Guards engage visible intruders near their marked post. They drop a
departing target and return to their post; shots from outside the marked
territory can provoke them within a bounded leash. Neither checks the
other cell for targets. Aggro, active retreat and a readied beam replicate
for browser handoff. Spawn density, countdown and asteroids are unchanged.
