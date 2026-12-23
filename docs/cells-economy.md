# Celdas: salvage, credits and fitting

Each resumable flight has two seats, each with its own progress. A finishing hit
makes an exclusive salvage core appear for that pilot if they do not already
have one waiting or aboard. The radar marks it and **Ir al núcleo** plots a
normal route. Fly within 58 map units to recover it, then enter the station's
safe radius alive to earn **50 credits**. A destroyed ship loses unfinished
salvage, not delivered credits.

The station shop now has two independent equipment slots.

| Module | Cost | Effect |
| --- | ---: | --- |
| **Reforzar escudo** | 50 credits | Maximum shield: 40 → 60. |
| **Potenciar arma** | 100 credits | +25% damage per shot: fast laser 20 → 25, heavy cannon 36 → 45. |

The amplifier does not change range or the weapon cooldown. Buying a shield
does not immediately refill it: use normal recharge. Each module can be bought
once and stays equipped on respawn. The two purchases may be made in either
order and do not affect the other pilot. The shared module catalog is the
source of prices, slot identities and stat modifiers.


Each seat's simulator applies defeat, pickup, delivery and purchase. It tracks
the last credited enemy life per spawn slot, clears the core when paying it out,
and derives balance from deliveries minus the total cost of equipped modules. There
are no client-supplied currency values and no real money. Economy travels in
the same seat snapshots, authority transfers and recovery checkpoints as HP
and equipment. A graceful departure saves the local checkpoint. Recovery of a
suddenly failed peer is limited to the last replicated snapshot, not a second
durable transaction server.

This release applies only to **Vuelo por Celdas**, with the same browser seats
and a 48-hour inactivity window after the two seats connect. Unpaired
invitations still expire after one hour of inactivity. It does not create a permanent cross-flight
account wallet. Both pilots must update to combat rules 14; existing eligible
checkpoints retain their fit, deliveries and previous shield purchase. Old
checkpoints without economy data start at zero. The new module is optional
and is never granted implicitly.
Practice and creator lab do not award credits.

Run `node --test tests/cells-economy.mjs` for reward replay, dock-only buying,
cargo crossing, module pricing, checkpoint restore and a surviving simulator's takeover.
