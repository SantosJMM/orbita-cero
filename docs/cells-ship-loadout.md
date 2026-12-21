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

Both pilots must update for protocol rules 12. Normal flight and the creator
laboratory are unchanged. This is a free test loadout, not a shop, inventory,
reward, or account-wide progression system.

Validation: node --test tests/cells-ship-loadout.mjs tests/cells-node.mjs.
