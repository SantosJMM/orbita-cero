# Órbita Cero · Ship design kit

| Concept sheet | Turnaround studies |
|---|---|
| [Original top-down concepts](conceptos.webp) | [Front, profile, and three-quarter sketches](perspectivas.webp) |

The four individual GLB files are editable low-poly interpretations. Download [the offline 3D hangar](hangar-3d.zip), extract it, and open the HTML in a WebGL browser to rotate the ships. The ZIP includes the editable meshes. The sketches are visual references, not exact projections of the meshes; the viewer offers true orthographic presets.

Phaser draws overhead sprites. The NPCs are rasterized from the mesh geometry. The Vigía uses [the painted sprite](vigia-i-painted.png), adapted from the shield study. Its liveries share the same painted silhouette. The Saeta and the Bastión are drawn directly as overhead SVG files in two liveries (`saeta.svg`, `saeta-ambar.svg`, `bastion.svg`, `bastion-ambar.svg`). Rasterize each one at 128×128 with a transparent background into `dist/art/ships/`. The hangar shows the painted sprite and the two SVG files at full size from `dist/art/hangar/`; copy them again after an edit. Phaser does not load the GLBs or the 3D viewer during gameplay. [See the capability profiles](../../docs/ship-capabilities.md).

To regenerate, use Blender 4.x with `blender -b --python art/ships/build-models.py`, then run `python tools/render-ship-sprites.py` with NumPy and Pillow. Finish with `sh tools/pack-vigia-liveries.sh` (ImageMagick) to restore the painted Vigía liveries over the generated prototype textures. The first command writes meshes and triangles; the second writes the PNGs with their nose facing right to match the game angle convention.
