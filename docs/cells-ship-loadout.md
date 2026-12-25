# Celdas ship fitting

A new pilot starts with the Vigía I hull (100 hull points) and the
Blue Shield (40 points); later flights start in the last ship used. Each pilot chooses a primary weapon before creating
or joining a flight. Each seat retains its initial choice for that flight.

| Weapon | Damage per hit | Minimum time between shots |
| --- | ---: | ---: |
| Fast laser | 20 | 0.52 s |
| Heavy cannon | 36 | 1.04 s |

The shield absorbs damage before the hull. After 3.5 seconds without damage
it restores 12 points per second. Hits absorbed by the shield do not flash
the hull. Respawn restores the shield and preserves the selected weapon.

The simulator keeps hull, weapon ID, shield points, and remaining timers as
plain gameplay data. The view consumes them to show the blue field, shield
meter and reload status. Ship handoff and emergency authority takeover copy
the same state for every pilot, including a partly spent shield and
partly elapsed weapon cooldown.

Both pilots must update for the current protocol rules (15). Normal flight and the creator
laboratory are unchanged. The starting loadout is free. The [station shop](cells-economy.md) adds
three levels of ship modules (shield capacity and weapon amplification) using earned,
flight-scoped credits. It is not an account-wide inventory or real-money system.
Rules 14 added the optional amplifier field; older valid fitting checkpoints
continue to load with the original weapon damage until a module is purchased.

Validation: node --test tests/cells-ship-loadout.mjs tests/cells-multi.mjs.

## Ships

`SHIP_PROFILES` in [`loadout.mjs`](../dist/cells/ships/loadout.mjs) defines hull,
shield, hold, speed, boost cooldown and price. [The capability table](ship-capabilities.md)
compares them. The command `take-ship` buys a ship the first time and changes to
it at no cost afterwards. It needs the station, where the hold is sold first.

- Modules work in every ship. Damage and shield charge keep their percentage,
  so a change of ship never repairs.
- `fit.ships` lists the bought ships and `fit.profile` the one in use. A fitting
  with a priced ship that is not in the list is not valid.
- Both travel in the permanent career (`ships`, `ship`). Careers saved before
  ships existed stay valid and own only the Vigía I.
- A browser that still runs older code does not know these ships. Every pilot
  must reload after an update.

## Boost

**Impulso** (key E) multiplies the ship's speed by 2.4 for 0.4 seconds and is
ready again after 6 seconds (4 in the Saeta). It needs a course, works with a core aboard and
resets on respawn. Enemies aim for the cruise course, so a boost during their
charge makes the shot miss. The simulator keeps both timers in the fitting
(`boostLeft`, `boostWait`), only while they run. It exists only in Celdas.

## Protection after respawn

A ship that returns after being destroyed cannot be hurt for 3 seconds
(`guardLeft` in the fitting). Enemies do not scan, aim at or hunt it, and other
pilots cannot fire at it. Firing or picking up a dropped core ends the
protection at once; moving and boosting do not. A ring marks the ship for every
pilot. Joining a flight does not give protection. It exists only in Celdas.

## Shield presentation

`dist/render/ship-view.mjs` owns the local Phaser Container for the hull, exhaust, and shield. The shield fades with charge. An absorbed PvE hit lights an arc on the shooter's side, including the hit that consumes the last point. The charge bar and recharge status remain outside the rotating Container.

The simulator derives the hit direction from its actual NPC and victim positions and includes the optional `shieldBearing` only while the flash is active. Existing checkpoints and older clients without a bearing stay compatible: the effect falls back to a whole-ring flash. Rendering cannot spend, recharge, or equip a shield. Shield strength, recharge and hull damage are unchanged; this is the fitted shield in Celdas, not a mechanic of the two-pilot rooms.

A fully absorbed NPC shot renders to the shield rim; a hit that also damages hull can reach the hull. This changes the beam endpoint for presentation, not the collision or damage rule.

### Painted Vigía and directional glow

The game uses a painted overhead Vigía texture with separate, luminously layered exhaust images at its two nozzles. The shield has a thin blue outline at rest and a cyan halo on the struck arc. The visual contact point still comes from the simulator; hitbox, range, shield strength, timing, and network format did not change. The visual study was a close-up; the game preserves the established map scale.
