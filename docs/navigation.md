# Flight and navigation

## Player input

A quick click or tap on empty space in the main view selects the point under
the pointer at the start of the press. The camera can move during the gesture
without shifting that destination. The minimap has its own interactive
surface: it converts a tap inside its live bounds directly into sector
coordinates. Both send the same `waypoint` command.

Holding the main view for about 140 ms and steering takes over manually.
Releasing an active steering gesture stops that manual command; it does not
create a replacement route. Tapping a target or the portal uses its own
interaction rather than issuing a waypoint. Station and portal controls
use the same route solver with their own destination and arrival rules.

```mermaid
flowchart TD
    A["Main view: short click or tap"] --> M["World coordinates from camera"]
    B["Minimap: click or tap"] --> N["World coordinates from radar bounds"]
    M --> C["Waypoint with current sector and visit"]
    N --> C
    C --> V["Authority validates and plans route"]
    V --> D{"Safe direct leg?"}
    D -->|Yes| E["Follow the direct leg"]
    D -->|No| F["Find reachable legs around rocks"]
    F -->|Route found| E2["Follow each leg"]
    F -->|No safe route| G["Report route blocked"]
    E --> H["Report arrival"]
    E2 --> H
    I["Main view: hold and steer"] --> J["Replace route with manual steering"]
    J --> K["Release ends steering"]
```

If a requested point lies inside a rock or too close to its clearance ring,
the planner first tries nearby reachable points. The display uses an amber
marker and reports arrival at the safe edge rather than claiming the
original point was reached.

## Routing implementation

The [planner](../dist/nav.js) tests a direct segment first. If necessary,
it samples points around asteroid perimeters and searches a visibility
graph for a shortest path **within that graph**. Each edge checks clearance
against the rocks, not merely whether its endpoints are clear. The planner
limits retries for obstructed targets. Static obstacles are avoided;
moving enemies and incoming fire are not part of the route model.

[The simulation](../dist/sim.js) owns route progression and arrival.
[The renderer](../dist/phaser-arena.js) shows the resulting path and
destination in both views. Planning is not run per draw frame.

Regression checks: [flight gestures](../tests/flight-gesture.mjs),
[radar input](../tests/radar-input.mjs), [waypoints](../tests/waypoint.mjs),
and [guest commands](../tests/rtc.mjs). On an actual tablet, tap beyond an
asteroid, confirm that the ship reaches the far side, then hold and steer
during another route and confirm there is no new waypoint on release.
