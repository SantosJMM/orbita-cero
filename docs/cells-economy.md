# Celdas: salvage, credits and fitting

Each pilot in a resumable flight has its own progress. A finishing hit
always leaves an exclusive salvage core for that pilot. The radar marks every
core and **Ir al núcleo** plots a route to the nearest one. Fly within 58 map
units to load it. The hold takes 8 cores, and entering the station's safe
radius alive sells them all for **50 credits** each. Every core aboard lowers
the speed by the same amount, from 290 units/s with an empty hold to 200 with a
full one, slower than an Interceptor (211). Up to 6 cores wait on the map for
each pilot; past that the oldest one is lost. A destroyed ship keeps its
credits and its waiting cores, and every core aboard becomes a
[dropped core](cells-multiplayer.md#pilot-versus-pilot-combat-v91) that any
pilot can take. Progress stores them in `cores`; a single `core` from an older
checkpoint is converted on restore.

The station shop now has two independent equipment slots.

| Level | Cost | Maximum shield | Damage per shot | Fast laser | Heavy cannon |
| --- | ---: | ---: | ---: | ---: | ---: |
| None | — | 40 | — | 20 | 36 |
| 1 | 150 credits | 60 | +25% | 25 | 45 |
| 2 | 400 credits | 80 | +50% | 30 | 54 |
| 3 | 900 credits | 100 | +75% | 35 | 63 |

The cost applies to each slot separately. Levels are bought in order and each
one replaces the previous level.

The amplifier does not change range or the weapon cooldown. Buying a shield
does not immediately refill it: use normal recharge. Each level can be bought
once and stays equipped on respawn. The two slots may be upgraded in either
order and do not affect the other pilot. The shared module catalog is the
source of prices, slot identities and stat modifiers.


Each seat's simulator applies defeat, pickup, delivery and purchase. It tracks
the last credited enemy life per spawn slot, removes the cores it pays for,
and derives balance from deliveries minus the total cost of the equipped levels and those below them. There
are no client-supplied currency values and no real money. Economy travels in
the same seat snapshots, authority transfers and recovery checkpoints as HP
and equipment. A graceful departure saves the local checkpoint. Recovery of a
suddenly failed peer is limited to the last replicated snapshot, not a second
durable transaction server.

This release applies only to **Vuelo por Celdas**, with the same browser seats
and a 48-hour inactivity window for a started flight, including solo flights.
The economy does not create a permanent cross-flight
account wallet. Every pilot must reload the client, because an older one rejects the
IDs of levels 2 and 3. Existing checkpoints retain their fit and deliveries, but
count installed modules at the current prices: the balance stays at zero until
new deliveries cover the difference. Old
checkpoints without economy data start at zero. The amplifier is optional
and is never granted implicitly.
Two-pilot rooms and the creator lab do not award credits.

Run `node --test tests/cells-economy.mjs` for reward replay, dock-only buying,
cargo crossing, module pricing, checkpoint restore and a surviving simulator's takeover.

## Pilot contracts

Every pilot always has one active contract, shown in the operation panel. When
it is completed it pays at once and the next one starts, in this order:

| Contract | Pays |
| --- | ---: |
| Deliver 3 cores without losing the ship | 60 credits |
| Destroy a scout before it reports a pilot | 40 credits |
| Destroy an interceptor | 40 credits |

Only the finishing hit counts. A scout that has already called an interceptor
(`reported` on the enemy) does not count for that life. **Cambiar contrato**
moves to the next contract and discards the progress of the current one; losing
the ship resets only the delivery count. The active contract and the number of
completed ones travel with the pilot's progress, and the balance is derived
from those numbers. The rules live in `dist/cells/missions/contracts.mjs`.

## Rising danger

The danger clock starts with the first defeat after leaving the station and
goes up one level every 30 seconds, to a maximum of 3. Each further defeat adds
10 seconds, so a quick hunter meets the danger too, not only a slow one.

| Level | Enemy damage against this pilot | Guards and scouts return | Extra per defeat |
| --- | ---: | ---: | ---: |
| 1 | +50% | 20% sooner | 30 credits |
| 2 | +100% | 40% sooner | 60 credits |
| 3 | +150% | 60% sooner | 90 credits |

From level 2 an extra interceptor (slots `A4` and `B4`) leaves its base toward
the pilot's position at that moment, and again 8 seconds after it is gone.
Extras stay pending: entering the station banks them and resets the danger;
losing the ship drops them. Only the finishing hit counts. In a shared cell the
return time follows the pilot with the highest level, while damage depends on
the pilot who is hit. State travels as `progress.danger` (`ms`, `units`) and
`progress.banked`; the rules live in `dist/cells/missions/danger.mjs`.

## Cooperative contract: escorted extraction

Two pilots can choose either role on each recovery. A carrier obtains an
exclusive core using the normal rules. The escort earns 25 credits by landing
an unobstructed hit on a hostile actively scanning or aiming at the carrier.
The carrier must be alive, have a core aboard, be outside the safe area,
and be within 600 world units of the escort in the same authoritative cell.
The shot, target life, threat deadline and line of sight are all verified by
the simulator. A charged shot intercepted in this way is canceled; a scan is
interrupted as before. No credit is granted for a past or already missed
threat, firing at a non-threat, a blocked shot, or an absent pilot.

A cargo marked as escorted earns the carrier 75 credits when delivered alive
(50 normal + 25 bonus). The escort's 25-credit receipt is paid when protection
succeeds, even if the carrier later loses the cargo, because the protective
action actually occurred. Each core can only award one escort
receipt, and one interception protects one core; later protection still works without extra pay. Both records travel
with the respective ships during authority transfer, and the wallet is derived
from reward counts, not a client-supplied amount. The flight uses its existing checkpoint recovery guarantees;
there is no global wallet or promise beyond the latest replicated snapshot.

The contract panel explains the current role and individual counters. The
**Interceptar amenaza** control selects the active, unobstructed hostile
within weapon range and issues one ordinary shot on a press. It never starts
automatic fire, and final acceptance still belongs to the simulator. In two-pilot rooms and the creator lab, this panel is absent.

`node --test tests/cells-escort.mjs` covers live threat interception, independent
rewards, repeated action rejection, shipment and loss, and authority changes.


## Station supply terminal

The flight HUD uses separate instruments: hull and shield in the lower-left ship panel, the equipped weapon beside combat controls, wallet and station access in their own service card, and salvage navigation in the operation card. Cooperative mission details can be expanded independently. In playable Celdas, invitation, connection diagnostics and the graceful return to the hangar are available under the flight menu, not on the game map. 
**Tienda** is enabled only for a living pilot with a fitting, inside the
station's safe radius and with a current simulation lease. It opens a native
modal over the current Phaser scene, stops local steering and continuous fire,
and closes if the current authoritative pose leaves the safe radius or the
lease expires. The terminal displays the same real shield and amplifier catalog
and derives prices/eligibility from the existing economy. Purchases are not
optimistically applied in the UI; confirmation comes from the fitted ship
snapshot. A pending command prevents an accidental repeated press.

The Aegis capacitor, Nova pulse laser, Vector thruster and Horizon radar
are visual-only concepts: they have no purchase command, cost, effect or
persistent state. Catalog tabs filter the visible cards without affecting
the simulation. The modal supports keyboard Escape, a visible close button,
scrolling and touch input. No change to prices, rewards or wire rules.
