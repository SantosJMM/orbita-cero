# Órbita Cero documentation

This directory describes the Phaser edition in this repository. It does not describe the original Canvas prototype. The game UI is in Spanish;
the architecture documentation is in English.

| Document | What it covers |
| --- | --- |
| [Architecture](architecture.md) | System boundaries, source layout, trade-offs, and deployment |
| [Public Celdas flights](cells-multiplayer.md) | Flights for up to 64 pilots: admission, takeover, saved state, and limits |
| [Multiplayer and reconnection](multiplayer.md) | Standard rooms: session flows, who owns game state, and what gets saved |
| [Flight and navigation](navigation.md) | Input gestures, obstacle avoidance, and route lifecycle |
| [Agreed host handoff](host-handoff.md) | Hosted prototype milestone: transferring authority without changing the room ID |
| [References](references.md) | Upstream documentation and links to project source |

When a change affects a contract, update the relevant diagram, document the
observable behavior, and add a regression test. Mark proposals as such instead
of documenting them as shipped.
- [Replicated room server](replicated-server.md): peer copies, temporary authority, and per-pilot progress.
- [Pilot profile and private hangar](pilot-hangar.md): onboarding, invitation links, and flight launch.
- [Creator console and isolated flight lab](creator-console.md): administrative access, reversible moderation, diagnostics, and audit.
- [Hangar presence and first admission](hangar-presence.md): presence, membership, and manual start.

- [Celdas economy and station modules](cells-economy.md): individual salvage, earned credits, purchases and handoff.
- [Celdas ship fitting](cells-ship-loadout.md): hull, shield, weapon and equipment rules.
