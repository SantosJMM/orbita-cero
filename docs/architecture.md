# Architecture

Órbita Cero is a browser-based arena. A browser runs the simulation and renders
it with Phaser. The hosted Worker serves files and helps browsers find and
connect to each other; it does not run a game loop. There are two online modes:

| | Standard rooms | Celdas flights |
| --- | --- | --- |
| Pilots | 2 | Up to 64 |
| Access | Hosting identity, then host approval | Invitation link, then approval; no account |
| Authority | Host browser | Elected browser with a six-second lease |
| Saved state | Host browser only | Latest checkpoint in D1, for up to 48 hours after last use |
| If the authority leaves | The room waits, or its host hands it over | Another pilot takes over from the checkpoint |

The rest of this page describes the shared structure and standard rooms. See
[Public Celdas flights](cells-multiplayer.md) for the second mode.

## Runtime overview: standard rooms

```mermaid
flowchart LR
    subgraph Host["Browser: simulation authority"]
        HI["Input and HUD"]
        HS["World and sector simulation"]
        HR["Phaser renderer"]
        HP["Local match checkpoints"]
        HI --> HS
        HS --> HR
        HS --> HP
    end
    subgraph Guest["Browser: guest pilot"]
        GI["Input and HUD"]
        GR["Phaser renderer"]
    end
    GI -->|"Commands"| HS
    HS -->|"State snapshots"| GR
    HI -.->|"Presence and signaling only"| W["Worker /api/lobby"]
    GI -.->|"Join and signaling only"| W
    W --> DB[("D1: leases and pairing attempts")]
```

The solid arrows between browsers use an ordered WebRTC data channel in a
network match. In same-origin, same-profile two-tab mode they use
`BroadcastChannel`, and a Web Lock elects the authority. That mode does not
need the lobby and does not write network-match checkpoints. See
[Multiplayer and reconnection](multiplayer.md) for both flows.

## Components and ownership

| Layer | Source | Responsibility |
| --- | --- | --- |
| Browser shell and HUD | [index.html](../dist/index.html), [flight-hud.css](../dist/flight-hud.css), [game.js](../dist/game.js) | Device-adaptive controls, input-to-command translation, feedback, and view construction |
| Presentation | [phaser-arena.js](../dist/phaser-arena.js), [host-flight.js](../dist/host-flight.js), [audio.js](../dist/audio.js) | Draw the arena and radar, interpolate displayed motion, and play local effects. None of these decides game outcomes. |
| Rules | [world.js](../dist/world.js), [sim.js](../dist/sim.js), [sectors.js](../dist/sectors.js), [nav.js](../dist/nav.js) | Sector state, pilot and drone behavior, obstacles, cargo, scoring, and routes |
| Room transports | [room.js](../dist/room.js), [rtc-room.js](../dist/rtc-room.js) | Accept commands, identify the authoritative browser, and deliver snapshots |
| Pairing and persistence | [rtc-panel.js](../dist/rtc-panel.js), [lobby-client.js](../dist/lobby-client.js), [match-save.js](../dist/match-save.js) | Negotiate connections, remember the room, and resume a host checkpoint |
| Celdas flights | [cells/multi](../dist/cells/multi/transport.mjs), [cells-multi.mjs](../worker/cells-multi.mjs) | Membership, elections, checkpoints, and the N-pilot simulation |
| Hosted edge | [site.mjs](../worker/site.mjs), [lobby.mjs](../worker/lobby.mjs), [migrations](../drizzle) | Serve assets and operate the lobby, hangar, creator, and flight endpoints backed by D1 |

## Design decisions and trade-offs

- **Separate simulation from rendering.** Phaser draws the latest view. Hit
  checks, navigation, and deliverable cargo are decided by the simulation.
  Interpolation affects presentation, not combat or route outcomes.
- **Use one authoritative browser.** Guests submit inputs, not their own
  positions or scores. That keeps both players on the same rules without a
  dedicated simulation server. It does not make the host trustworthy for
  competitive rankings or public matchmaking.
- **Separate room identity from connection state.** Keep the room URL stable
  but negotiate fresh WebRTC offers and answers. A saved URL is not evidence
  that a host is online.
- **Never simulate on the Worker.** In standard rooms the host's local
  checkpoint lets a pair resume without cloud saves; clearing that browser's
  storage removes them. Celdas flights do store their latest checkpoint in D1,
  so another browser can take over. The Worker checks its shape and size, but
  never calculates a hit, a route, or a credit.
- **Keep the legacy edition separate.** This repository documents and backs up
  Phaser only.

## Build and deployment

Use Node.js 24 or newer and run `npm test` and `npm run build`.
[The build script](../scripts/build-worker.mjs) packages browser assets, the
Worker, and the D1 migrations. Worker files use normal imports, and
[a small bundler](../scripts/bundle.mjs) joins them into one deployable module. [The development server](../scripts/dev-lobby.mjs)
binds to localhost, uses in-memory SQLite, and injects a test identity. It must
not be used as a public deployment.

For a real deployment, bind the D1 database as `DB` and apply every migration
before publishing the Worker that needs it. A public read-only copy of the
source does not change access to the privately hosted game.

### Identity header

The lobby, hangar, creator, and legacy Celdas endpoints identify visitors by the
`oai-authenticated-user-id` header. The hosting gateway must set it and discard
any value sent by a browser; the Worker cannot tell the two apart. Celdas v2
does not use it. After each hosting or access change, send a forged header from
outside a signed-in session (replace the address with your site):

```sh
curl -i https://YOUR-SITE/api/lobby \
  -H 'origin: https://YOUR-SITE' -H 'content-type: application/json' \
  -H 'oai-authenticated-user-id: forged' \
  -d '{"op":"presence","room":"00000000-0000-4000-8000-000000000000"}'
```

A `401`, or a sign-in page from the gateway, is the safe result. A `200` with
`{"active":false}` means the forged identity reached the Worker: restrict the
site until the gateway removes the header.
