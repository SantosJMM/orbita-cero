# Public Celdas flights (v2)

New flights are independent of ChatGPT identity. The profile name is local;
each flight membership has a random pilot UUID and a 256-bit browser-held key.
Only key fingerprints cross the persistence boundary. An invitation capability
permits a pending request, not motion, data access, or automatic membership.
The creator can review and decide requests from the hangar or within the
flight, independently of the simulation lease. The current simulator can
also decide in flight, allowing play to continue without the creator.
Both decisions are atomic; a resolved request cannot be processed twice.
A waiting browser refreshes its pending request while connected.
No platform login is needed. Creator/admin endpoints retain their existing authentication.

### Topology

```
                  Site (signaling + leases + checkpoint)
                   /        |       |        \
                pilot 1   pilot 2  pilot 3   ... pilot N
                   |         |       |                |
                   +---- temporary browser simulator --+
                           WebRTC star / local channels
```

A room is a dynamic membership table, not an A/B seat pair. An approved pilot
can leave, reconnect with its stored key, or take over after the current
simulator releases or loses its lease. All active pilots see the shared map.
Existing NPC cell rules operate over the two geometric halves of the map;
the starting single browser currently simulates both cells, just as a solo
v88 flight did. This version **does not yet distribute the simulation of
individual cells among multiple simultaneous browsers**. Distributed
per-cell ownership and boundary handoff remain a separate scaling step.

The Site assigns a time-limited epoch through atomic SQL updates. Only a
matching, unexpired leader and connection may persist checkpoints. The
simulation, combat, routes, shield, equipment, salvage and wallet mutations
execute in the elected browser; other browsers render replicas. A follower
can transmit its own sequence-numbered commands through the direct channel
or the HTTPS mailbox. Acknowledgements travel with the checkpoint; replay
after failover does not apply a committed command again. A crash may discard
changes newer than the most recent committed checkpoint. Disconnected ships
are parked, not removed from their saved flight progress.

Peer connections are opened between the simulator and each admitted online
pilot. Same-browser tabs can use a separate local channel. Direct WebRTC is
attempted first on separate devices; HTTPS is the fallback if ICE cannot
establish a path. No paid TURN service is added. A 50-pilot data
fixture exercises the simulation, not network throughput. The automated
transport acceptance exercises three independent clients.

The two-seat flights that preceded v2 were removed. Their `#vuelo=` and
`#reanudar=` links open the Celdas dialog with a notice, their saved seats are
deleted from the browser, and `/api/cells` answers 410. Current links use
`vuelo2`. In-game currency remains non-monetary. This is a trusted-friends simulation: an elected
browser can manipulate its own code, and there is no anti-cheat or consensus
protocol. The shared signaling database contains the last checkpoint for
recovery, not a server-side game simulation.

### Removing a pilot

Only the creator can remove an approved pilot. Any member can win the
simulation lease, so the simulator does not get this power. Removal takes
effect at once: the Worker rejects the old connection, releases the lease if
the removed pilot held it, and the next simulator drops the parked ship. The
same pilot waits two minutes before asking again, as does a refused one.
Because the invitation link still works, a removed person can request entry as
a new pilot; the creator has to refuse that request.

### Permanent careers

A flight expires 48 hours after its last activity, but a pilot's career does
not. [`career.mjs`](../dist/cells/ships/career.mjs) defines what is kept:
credits earned, defeats, cores sold, module levels, ships and PvP results. Cargo,
position and the active contract stay in the flight.

- **Identity.** The browser creates a random career id and a 256-bit key in
  `orbita-cero:career:v1`. They are sent on `create`, `join` and `resume` only,
  and other pilots never receive them. Clearing the browser data loses the
  career unless a transfer code took it to another device first.
- **One flight at a time.** `cell_careers` records the flight and seat that
  hold the career. Entering another flight raises `claim`, and saves with an
  older claim are ignored. A Web Lock also stops a second tab, and a flight
  open on another device stops with `career-elsewhere`.
- **Loading.** The Worker gives the simulator each career it has not loaded
  yet. The simulator puts the pilot in a new ship with those modules, and the
  balance starts from the credits brought.
- **Saving.** The simulator sends `careers` with each checkpoint. The Worker
  writes only the ones that changed, in the same batch as the checkpoint.

The simulator is a player's browser, so the Worker checks every save: totals
never go down, modules and ships must be affordable, and gains since entering the flight
stay under a generous pace. This limits the damage that a dishonest simulator
can do; it does not prove that a result really happened. Seats saved before
this version keep their own progress until their flight expires.

### Transfer codes

`POST /api/career` moves the credential to another browser. `share` stores it
for ten minutes and `redeem` returns it once. The 12-character code (60 random
bits) stays in the two browsers: the Worker receives one hash of it to find the
row, and the key combined with a second hash. Creating a code cancels the
previous one. Both devices then use the same career, one flight at a time.
Using a code replaces the career of that browser after a warning; the two are
not merged. A code gives full control of the pilot, and there is no way to
revoke a device.

### PvP ranking

`POST /api/ranking` returns the 20 best careers with at least one PvP kill,
sorted by points, kills and fewer deaths. A caller who sends their credential
also gets their own place and balance. Points come from bounties, so they need a
victim who sold a core since the last bounty on them. Results are saved only
while two or more pilots with a career belong to the flight. Two cooperating
browsers can still produce points; the ranking is for friendly play, not prizes.

### Checkpoint validation

[`checkpoint.mjs`](../dist/cells/multi/checkpoint.mjs) defines the shape of a
saved world. The Worker refuses a checkpoint that does not match it, or whose
sequence number jumps more than 10,000 past the last one, and keeps the
previous save. Browsers repeat the check before restoring. A flight that
already holds a broken world starts a new one instead of failing on every
takeover. Update this file, its tests, and its version together when the
simulation saves a new field with constraints. This protects the format; it
does not detect a simulator that cheats with valid values.

### Limits

| Resource | Limit |
| --- | --- |
| Live flights on the site | 256 |
| Live flights per network | 16; the oldest one without an active simulator makes room |
| Flights created | 12 per network every 10 minutes; 60 shared if the host sends no address |
| Approved pilots per flight | 64 |
| Requests waiting per flight | 16 |
| Recent requests per network and flight | 4 in two minutes, refused ones included |
| Checkpoint size | 180,000 characters |

A network is one IPv4 address or one IPv6 /64 block, taken from
`cf-connecting-ip`. The database keeps an unsalted SHA-256 fingerprint of it
with the flight or pilot row; treat it as personal data, because an IPv4
address can be recovered by trying them all. These limits stop a single
network, not an attacker with many addresses.

### Pilot-versus-pilot combat (v91)

Public Celdas flights permit direct attacks on other admitted ships. A
single click/tap locks or clears a target; a double click/tap starts
continuous fire. The selected pilot's name, shield and hull appear in the
target readout. The simulator validates both ship lives, weapon cooldown,
range, safe-station protection and obstacle intersection. Because the
current simulator owns both geometric cells, ships may engage across the
border when in range. PvP and NPC fire share the same weapon cooldown and
fitting; shield impacts and destruction use the existing effects. A
destroyed pilot may respawn after 2.5 seconds with its modules and earned
credits intact, and with [3 seconds of protection](cells-ship-loadout.md#protection-after-respawn). Individual PvP kills/deaths are persisted with pilot state,
separate from NPC rewards. Equipment is never transferred.
Defeating a pilot pays a bounty if that pilot has delivered a core since the
last bounty paid on them, so repeated defeats earn nothing. The bounty depends
on the equipment level of both pilots: shield level plus weapon level, plus 1
for the Saeta or 2 for the Bastión (0 to 8).

| Loser compared with the winner | Points | Credits |
| --- | ---: | ---: |
| 4 or more levels above | 3 | 150 |
| 2 or 3 levels above | 2 | 100 |
| From 3 levels below to 1 above | 1 | 50 |
| 4 or more levels below | 0 | 0 |

A defeat without points leaves the bounty in place for someone else. Combat
damage does not depend on the level. `pvp.bounties` stores points; each paid
defeat from older versions counts as one. Refresh every client before testing PvP.

Cores aboard a destroyed ship, whoever destroyed it, stay on the map for 55
seconds. Any living pilot with room in the hold picks them up within 58 units,
their former owner included, and earns the usual 50 credits for each. Dropped
cores do not pay escort rewards. They travel in the checkpoint (`loot`), so a
new simulator keeps them.
