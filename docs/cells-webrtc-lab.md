# First Celdas test over a real local WebRTC connection

This is the coordinator-only flight laboratory
(`arena.html?modo=laboratorio#celdas-webrtc`), not a production room. Open it
on two devices on the same local network, with creator access on both.
A creates an offer, B answers, and A applies the answer. Exchange the codes
privately; they contain connection details and are not game invitations. No
STUN/TURN service or gameplay server is required by this lab.

A advances P01, P02 and P04 using the game's simulation. B advances P03.
Both draw remote copies received over a real RTCDataChannel. When P01
crosses x=1600, A asks B to prepare, waits for readiness, retires its copy,
and sends the final position. B resumes that ship in its cell, and handles
the shot adjudicated by A. B retains a hit that arrives before the transfer
and applies I-01 only once. An acknowledgement allows A to stop retrying.
Neither a draw-time replica nor a disconnected node may acquire authority.
The round-trip indicator is measured using ping/pong between these peers.

To exercise a real disconnection, arm **Cortar al ceder** on A before
**Simular cruce**. Keep the two tabs open. P01 remains visible in its last
known position while the transfer is outstanding. Generate a new offer
from the existing A tab, answer from the existing B tab, then apply the
answer to reconnect. Re-send the impact from A and check that B shows one
hit and an additional discarded retry. Close/reload both labs to start a
new run. The test is memory-only, directional from A to B, and does not
implement failover after a browser is closed or public multiplayer cells.

## Playable opt-in (Hangar)

Open **Jugar en Celdas** in the normal hangar. This experimental flight is separate from saved rooms and needs a local pilot profile, not a creator session. Pair two browsers manually using the mode-specific offer and answer. In A, press **Iniciar vuelo**, then click/tap beyond the boundary toward the right. Browser A controls P01 before and after handoff. Browser B controls P03 and simulates P01 after handoff. Steering and waypoints use the game's native movement. The demonstration still has a single scripted attack during handoff; it is not general cross-cell combat. Transfer is A to B only; no persistence, progression, or effects on regular rooms.

## Internet invitation

**Jugar en Celdas → Crear vuelo → Copiar enlace.** The other pilot opens the link and both flights start when ready. The game mode now uses same-origin HTTPS mailboxes, so it does not need direct reachability or a TURN account. Browsers still simulate their respective cells; the Site forwards ordered messages via its existing database. This experiment trades some latency for connectivity. The creator laboratory still provides the separate direct WebRTC test. Invitation fragments are not sent in navigation requests, the Site audience is unchanged, and a link claims only one second seat. Connections are temporary and do not save normal game progress.

When both admitted pilots are tabs of the same browser profile, a room-scoped BroadcastChannel forwards the same ordered flight messages directly. The screen shows **Conexión local entre pestañas** once traffic actually arrives on it. Other devices continue to use HTTPS; both paths share one receive cursor, so switching paths cannot apply an impact twice. This does not add reverse handoffs.

### Direct WebRTC with the same invitation

On separate browsers, Celdas uses the existing authenticated mailbox for the SDP offer and answer and tries a native reliable WebRTC data channel. The browser uses Cloudflare's public STUN endpoint to discover addresses; no paid TURN relay is provisioned. Once flight exchanges arrive on the data channel, **WebRTC directo** is shown and HTTPS requests carry only signaling and acknowledgments, not flight frames. If direct UDP is unavailable or the connection stops receiving traffic, **Respaldo por Internet** carries the same pending messages using the shared sequence cursor. Same-profile tabs still use their faster local option. The regular game and the manual creator experiment are unchanged.

The eight-flight safety limit counts only rooms with a seat heard from in the last two minutes. Leaving or closing a tab attempts to retire only that seat immediately; a lost close notification falls back to the inactivity window. Flights with a second active pilot are not disrupted. The inactivity deadline is separate from the active-room count. Unpaired flights retain a one-hour window; paired flights have 48 hours.

In playable flight, Cell B prepares as the flight starts, before P01 reaches the boundary. Cell A sends the transfer immediately once it can yield. Cell B confirms with its first authoritative pose; newer movement received in transit is kept and forwarded after acceptance. Incoming packets also advance the experiment between scheduled ticks, so the transfer and continued movement do not have to wait for the off-screen renderer. This cannot keep a fully suspended browser running, and does not enable B-to-A crossing.

The simulator includes the current steering target or route in each moving ship's projected pose. A remote cockpit draws the line to that authoritative point, never to a synthesized coordinate; stopped ships and older snapshots without a valid target show no line.

## Round trips in playable Celdas

P01 can now cross A → B → A and continue crossing without starting a new flight. The latest transfer number fences delayed confirmations, poses and controls. The receiver inherits the same ship, integrity and current destination; the demonstration hit only runs on the first crossing. A small overlap at the boundary avoids switching repeatedly at the line. P03 remains the local pilot in B for this experiment, and the creator's scripted laboratory is still one-way. Both playable browsers must run the same protocol revision.

The invited pilot P03 can now cross in either direction too. P01 and P03 carry independent transfer numbers, so simultaneous crossings do not swap controls between pilots, and the playable HUD reports which cell is simulating each player's own ship. The small laboratory presets still behave as before.

### Recovery and admission

Celdas saves a per-seat recovery journal in the same browser profile. Reload directly or select **Reanudar** in the flight dialog. A closed tab can rejoin the same private flight while its seat remains recoverable with the saved seat; a different browser or cleared storage cannot recreate that authority. A Web Lock prevents the same profile from running the saved seat twice. A surviving pilot does not autonomously take over a lost pilot's cell while they are absent. Handoff confirmations require a pending transfer and a matching epoch; health checks are specific to this test (the guest cannot take damage in this preset). There is still no persistent economy.

Flight telemetry now replaces older positions and probes outside the reliable push queue. Offers and answers carry a generation ID, and the host can try fresh WebRTC negotiations after falling back to HTTPS. A late answer from the previous generation is ignored. Only the gameplay fallback forwards flight data to the server. A shared link does not grant access to the private Site: a different account must already have access to the Site and the room host must admit it. Same-account testing retains automatic pairing.

### Continued flight after a peer departs

In playable Celdas, admitted seats get a six-second simulation lease from the existing Site heartbeat. An explicit departure releases its seat immediately; loss of the direct channel alone is not departure when HTTPS still carries the heartbeats. After an exit or a missed lease, the surviving browser can take both cells in one fenced generation, using its last replicated world. It keeps its pilot identity and current route; the absent pilot parks. When the absent pilot resumes, it rejoins the surviving simulator and cannot overwrite its world with stale state. After this emergency handoff the same survivor continues simulating both cells for the current flight; the normal split resumes in a new flight. If both browsers lose the Site, leases expire and the simulation pauses rather than allowing independent authorities. No economy or game state is simulated by the Site.

### Leaving the flight without losing the seat

In playable Celdas, **Volver al hangar** saves the local seat, releases its
flight heartbeat and returns to the hangar without touching normal server
membership. The remaining pilot keeps flying. The departed ship is removed
from the live scene and minimap, but its last authoritative pose, health and
identity remain parked in the simulation. A browser shutdown that cannot send
the exit notice has the same effect once the six-second heartbeat expires.
Brief route changes do not hide a pilot while heartbeats still arrive.

**Reanudar vuelo de Celdas** in the hangar opens the latest unexpired seat in
that browser profile. The remaining simulator restores visibility for the
same ship when its seat rejoins. This is recovery within a temporary flight,
not account-wide saved progress.

### Hangar graduation: Vuelo por Celdas (Beta)

Celdas is offered as a separate two-seat online mode in the hangar. The
flight HUD no longer uses the creator-lab banner. Invitations, checkpoints,
authority transfers and existing URLs are unchanged. Normal flight and its
progress are separate from Celdas, and the creator laboratory stays available
behind its existing access controls.

### Hostile drones in Beta

The scripted escort, attacker, and scripted border hit stay in the creator
lab. The Beta has one hostile drone per cell. Drones navigate toward nearby
pilots, respect asteroids and safe areas, and respawn after six seconds with
a fresh life identifier. Pilots can target and shoot drones in their own
cell; no cross-border damage is adjudicated. A drone's health and spawn timer
are replicated with the cell snapshot, so emergency takeover normally
continues an encounter from the latest received state. Auto-attack works
with the existing Phaser desktop and touch controls. No rewards carry over
to the normal mode and no economic state is created.

### Staggered encounters

An occupied cell starts with one guard and gains a scout no sooner than 7.5
seconds after the guard spawns. The total roster is capped at four drones;
empty cells do not spawn or refill. Spawn points rotate, are checked against
asteroids and the safe zone, and must be clear of nearby ships. A guard has
160 hull and a heavier beam; the 80-hull scout is faster and backs off at
close range. Both patrol and disengage away from their home area. A beam
marks the point it will hit before firing, so pilots can move out of the
marked area or cover up behind an asteroid. Spawn delays, hull and aim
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

### Resuming a guest's browser

A restored guest requests a fresh ICE generation on its first heartbeat
instead of re-answering the host's previous cached offer. The host can start
that generation even if its old data channel still looks open. The game keeps
the same authenticated seat and replay cursors and can carry input over HTTPS
while WebRTC negotiates. A late leave or an older signaling generation does
not displace the new browser session. If a network cannot establish WebRTC,
the fallback remains available; one reload does not guarantee a direct path.

### Room expiry

The paired-flight deadline is 48 hours after its last accepted heartbeat from
an authenticated seat. An unpaired invitation retains a one-hour inactivity window. An occupied flight stays
available even with one pilot. The browser refreshes its recovery deadline
from the server. Once a flight truly expires, show a new flight action and
remove the dead recovery link; the original room is not revived.

### Distinct enemy roles

Scouts are neutral unless hit. They retaliate against the pilot that hit
them (for that pilot's current ship life only) and stop shooting at 25%
hull, cancelling any queued beam and retreating within their own cell.
Guards engage visible intruders near their marked post. They drop a
departing target and return to their post; shots from outside the marked
territory can provoke them within a bounded leash. Neither checks the
other cell for targets. Aggro, active retreat and a readied beam replicate
for browser handoff. Spawn density, countdown and asteroids are unchanged.


### Solo-first playable flights

**Jugar en Celdas → Iniciar vuelo** starts the actual PvE flight with one pilot,
including both cells, extraction, upgrades and the normal recovery checkpoint.
Invitation is optional; reopen **Invitación** to copy the second-seat link,
including after a reload. A solo-start request explicitly arms the room and
grants the first browser a six-second fenced simulation lease; the Worker
still does not simulate the world. A started solo flight is resumable for
48 hours after last use. Legacy manual labs are unchanged.

When the admitted second browser first connects, the elected simulator creates
its fresh ship from the validated ship/weapon catalog, not a client-provided
balance, position or upgraded fit. It joins the existing run and receives the
current authoritative world. It does not replace or reset the first ship.
The solo simulator remains the authority for both cells in that flight, like
the existing post-failover mode; WebRTC/local/HTTPS transport and later survivor
takeover remain available. This is not dynamic redistribution of authority.
If both browsers lose the Site, the existing lease expiration still pauses play.
