# Ship capability profiles

The game has three playable hulls and three NPC hulls. A role determines what a ship can do, not who hosts the session. All pilot liveries share the same performance.

| Hull | Role | Hull / shield | Distinct capabilities |
|---|---|---:|---|
| **Vigía I** | Multipurpose escort and extraction | 100 / 40 | One shield slot and one main-weapon slot. The blue shield absorbs damage before hull, then restores 12 points/s after 3.5 s without damage. Carries 8 cores. Free. Fit a quick laser (20 damage / 0.52 s) or a heavy cannon (36 damage / 1.04 s). |
| **Saeta** | Fast attack | 80 / 40 | 20% faster than the Vigía I and boost ready every 4 s instead of 6, but only 6 cores aboard. 5000 credits. |
| **Bastión** | Armored hauler | 180 / 60 | 14 cores aboard and the strongest hull, 12% slower. 12000 credits. |
| **Explorador** | Reconnaissance | 80 / — | Patrols across cells, detects at 450 world units, scans for 1.45 s and reports to spawn an Interceptor. Retaliates if provoked (5 damage); retreats at 25% hull. |
| **Guardia** | Territorial defense | 160 / — | Highest hull. Attacks first within 395 units of its post, hits for 10, and returns if pulled too far from the post. |
| **Interceptor** | Rapid response | 110 / — | Fastest NPC (211 world units/s), deployed only after a successful scout report. Searches for up to 9.5 s, hits for 8, then withdraws. |

The [player fitting](../dist/cells/ships/loadout.mjs) owns player capability data. The [PvE catalog](../dist/cells/pve/domain/profiles.mjs) owns NPC balance, art IDs, roles, and scan/search/retreat thresholds, and the [strategies](../dist/cells/pve/domain/behaviors/) decide when to use those capabilities. The selection HUD reads the same NPC profile as the simulator. No hitboxes or NPC balance changed. The [Celdas station shop](cells-economy.md) equips a reinforced shield or weapon amplifier with credits earned playing; no real-money purchases.

The handoff/snapshot design is unchanged. Images are preloaded as small textures; GLBs are for authoring and showcase, not runtime. See the [ship art kit](../art/ships/README.md).
