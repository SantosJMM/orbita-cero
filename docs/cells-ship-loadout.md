# Celdas ship fitting

A new Celdas flight starts with the Vigía I hull (100 hull points) and the
Blue Shield (40 points). Both pilots choose a primary weapon before creating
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
the same state for both P01 and P03, including a partly spent shield and
partly elapsed weapon cooldown. A browser that resumes a pre-fitting flight
does not receive new equipment mid-flight. Start a new flight to test fitting.

Both pilots must update for the current protocol rules (15). Normal flight and the creator
laboratory are unchanged. The starting loadout is free. The [station shop](cells-economy.md) adds
one-time ship modules (shield capacity and weapon amplification) using earned,
flight-scoped credits. It is not an account-wide inventory or real-money system.
Rules 14 added the optional amplifier field; older valid fitting checkpoints
continue to load with the original weapon damage until a module is purchased.

Validation: node --test tests/cells-ship-loadout.mjs tests/cells-node.mjs.

## Shield presentation

`dist/render/ship-view.mjs` owns the local Phaser Container for the hull, exhaust, and shield. The shield fades with charge. An absorbed PvE hit lights an arc on the shooter's side, including the hit that consumes the last point. The charge bar and recharge status remain outside the rotating Container.

The simulator derives the hit direction from its actual NPC and victim positions and includes the optional `shieldBearing` only while the flash is active. Existing checkpoints and older clients without a bearing stay compatible: the effect falls back to a whole-ring flash. Rendering cannot spend, recharge, or equip a shield. Shield strength, recharge and hull damage are unchanged; this is the fitted shield in Celdas, not a new mechanic in the original practice mode.

### Resuming older flights

A legacy saved seat with no fitting is upgraded when its simulator resumes it or takes authority. It receives the standard Vigía shield and the quick laser, which matches the unfitted weapon's prior behavior. This does not move, heal, resurrect, or reset the pilot; a defeated seat still waits for normal respawn. A valid saved fit is never replaced or refilled. Reopen both tabs to load the current simulator if a flight is running with earlier code.

A fully absorbed NPC shot renders to the shield rim; a hit that also damages hull can reach the hull. This changes the beam endpoint for presentation, not the collision or damage rule.

### Painted Vigía and directional glow

The game uses a painted overhead Vigía texture with separate, luminously layered exhaust images at its two nozzles. The shield has a thin blue outline at rest and a cyan halo on the struck arc. The visual contact point still comes from the simulator; hitbox, range, shield strength, timing, and network format did not change. The visual study was a close-up; the game preserves the established map scale.
