# Órbita Cero · Ship design kit

| Concept sheet | Turnaround studies |
|---|---|
| [Original top-down concepts](conceptos.webp) | [Front, profile, and three-quarter sketches](perspectivas.webp) |

The four individual GLB files are editable low-poly interpretations. Download [the offline 3D hangar](hangar-3d.zip), extract it, and open the HTML in a WebGL browser to rotate the ships. The ZIP includes the editable meshes. The sketches are visual references, not exact projections of the meshes; the viewer offers true orthographic presets.

Phaser draws rasterized overhead sprites from the same mesh geometry. It does not load the GLBs or the 3D viewer during gameplay. [See the capability profiles](../../docs/ship-capabilities.md).

To regenerate, use Blender 4.x with `blender -b --python art/ships/build-models.py`, then run `python tools/render-ship-sprites.py` with NumPy and Pillow. The first command writes meshes and triangles; the second writes the PNGs with their nose facing right to match the game angle convention.
