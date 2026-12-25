# Phaser flight presentation

Phaser 4 owns the flight display list. Ships, hostile drones, health bars,
target markers, scan/aim markers, and the extraction core have their own
persistent game objects. Hull artwork is baked into small textures and
reused by type, color, and damage state. The laser overlay rents objects
from a reusable pool. Cell boundaries are static geometry; the map radar
keeps its throttled update so it does not follow the render frame rate.

A scene-local EventEmitter hook drives a single bounded particle emitter
for confirmed asteroid impacts and deaths. Duplicate flight snapshots do
not repeat an impact. Phaser Tweens animate the core. A reduced-motion
preference disables these supplementary effects, not aiming warnings,
navigation, or combat. Scene shutdown releases listeners and visual objects.

The display layer consumes state; it never moves authoritative entities,
checks hits, or decides whether to create an enemy. Input keeps the existing
pointer-capture behavior on desktop and touch, and the hangar and HUD keep
their accessible HTML. The current audio mixer also remains independent.
Moving these layers into the renderer would not make the simulation more
correct and would duplicate existing input or network responsibilities.

Verification:
- Scene-object lifecycle, repeated snapshots, reduced motion and no mutation:
  `node --test tests/phaser-flight-objects.mjs`.
- Full suite: `npm test`.
- In a real browser, open Celdas and a two-pilot room, move by map, lock a target,
  and fire. Check HP, visual aim and target range. This is functional
  verification, not a device benchmark.

## Ship destruction

The hull remains an Image. Destruction is a temporary Phaser Sprite with a transparent 12-frame sheet, played once at 24 FPS. Its position is the last rendered position of the ship; unlike the hull, it stays there. The sequence moves from a compact flash through an expanding halo to fading fragments. The renderer reuses up to eight effect objects and respects reduced motion.

The renderer observes the same ship ID and life go from live to zero hull. A repeated snapshot, a spectator arriving after the kill, a vanished pilot, or an Interceptor retiring does not trigger another explosion. A respawn gets a new life, so the next actual loss can play normally. Combat and replication do not depend on the effect. Regenerate the asset with `python tools/render-explosion-sheet.py` (Pillow).

## Station and obstacle art

`map-art.mjs` preloads four small textures, draws them as persistent Phaser Images at the original coordinates, and toggles them with the active sector. The station is smaller than the safe-zone radius; rings, portal, grid, and radar remain separate from the art. The three asteroid designs never change pathfinding, obstruction, or collision rules. See [art/terrain](../art/terrain/README.md).

## Reactive combat readout

The shield, weapon, and locked target use a local VanJS component. `game.js` sends a plain presentation input at snapshot receipt and when the target changes. `combat-readout.mjs` projects it to primitive values; only changed fields update signals. `combat-hud.mjs` owns the corresponding DOM nodes and binds those signals to text and the progress bar. The arena frame loop no longer writes those nodes. The canvas, network, aiming rules, and remaining HUD panels are unchanged.

The official VanJS 1.6.2 ES module is vendored in `dist/vendor/` with its MIT license and matching editor types. It loads from the game's own origin and needs no dependency install, bundling step, runtime CDN request, or EventBus. Upstream: [VanJS Getting Started](https://vanjs.org/start).

## Reactive interface, without a build step

The static HTML defines the initial UI and accessibility semantics. VanJS binds
view updates to those existing elements; it does not replace buttons or inputs when
a label or disabled state changes. VanX provides reactive view objects and keeps
the hangar's server roster keyed by room ID. Only presentation data is reactive.

- `dist/game.js` orchestrates flight. `ui/flight-readout.mjs` projects the visible
  snapshot and local interface flags into a DOM-free HUD model. The HUD samples
  time-dependent messages on the existing bounded cadence; combat fitting
  also updates on snapshots and target changes.
- Hangar, managed pairing and Celdas connection panels each own their view model.
  Clicks still invoke explicit commands. Focus, modal operations, navigation, and
  canvas/input effects remain native interactions.
- Phaser still renders the map, ships, radar and effects. Simulation, combat,
  checkpoints and WebRTC do not import VanJS or VanX.

The pinned VanJS 1.6.2 and [VanX 0.6.4](https://vanjs.org/x) sources are served
locally under `dist/vendor` with the upstream MIT license. VanX's sole package
import is pointed at the local VanJS module. No npm install or CDN is required.
