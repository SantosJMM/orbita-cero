# Celdas: salvage, credits and fitting

Each resumable flight has two seats, each with its own progress. A finishing hit
makes an exclusive salvage core appear for that pilot if they do not already
have one waiting or aboard. The radar marks it and **Ir al núcleo** plots a
normal route. Fly within 58 map units to recover it, then enter the station's
safe radius alive to earn **50 credits**. A destroyed ship loses unfinished
salvage, not delivered credits.

**Reforzar escudo** costs 50 credits and upgrades the pilot's maximum shield
from 40 to 60. Buying does not immediately refill it: use the normal recharge.
An already equipped module cannot be bought again. Respawn retains the upgrade.
The starting laser and heavy cannon are still available as before.

Each seat's simulator applies defeat, pickup, delivery and purchase. It tracks
the last credited enemy life per spawn slot, clears the core when paying it out,
and derives balance from deliveries minus the one-time fitting purchase. There
are no client-supplied currency values and no real money. Economy travels in
the same seat snapshots, authority transfers and recovery checkpoints as HP
and equipment. A graceful departure saves the local checkpoint. Recovery of a
suddenly failed peer is limited to the last replicated snapshot, not a second
durable transaction server.

This release applies only to **Vuelo por Celdas**, with the same browser seats
and a 48-hour inactivity window after the two seats connect. Unpaired
invitations still expire after one hour of inactivity. It does not create a permanent cross-flight
account wallet. Both pilots must update to combat rules 13; existing eligible
checkpoints without economy data start at zero and keep their original fit.
Practice and creator lab do not award credits.

Run `node --test tests/cells-economy.mjs` for reward replay, dock-only buying,
cargo crossing, checkpoint restore and a surviving simulator's takeover.
