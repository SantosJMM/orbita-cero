# Architecture

Órbita Cero is a two-pilot, browser-based arena. The browser runs the simulation
and renders it with Phaser. The hosted Worker serves files and helps browsers
find and connect to a room; it does not run a game loop.

## Runtime overview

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
| Hosted edge | [site.mjs](../worker/site.mjs), [lobby.mjs](../worker/lobby.mjs), [migration](../drizzle/0000_lobby.sql) | Serve assets and operate a short-lived lobby backed by D1 |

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
- **Keep game state off the Worker.** The host's local checkpoint lets a pair
  resume without cloud saves. Clearing the host browser's storage removes
  those saves; WebRTC has no host migration across devices in this prototype.
- **Keep the legacy edition separate.** This repository documents and backs up
  Phaser only.

## Build and deployment

Use Node.js 24 or newer and run `npm test` and `npm run build`.
[The build script](../scripts/build-worker.mjs) packages browser assets, the
Worker entry point, and the D1 migration. [The development server](../scripts/dev-lobby.mjs)
binds to localhost, uses in-memory SQLite, and injects a test identity. It must
not be used as a public deployment.

For a real deployment, bind the D1 database as `DB`, apply the migration, and
ensure the hosting gateway supplies the authenticated identity. Do not trust
an identity header submitted by a browser. A public read-only copy of the
source does not change access to the privately hosted game.
