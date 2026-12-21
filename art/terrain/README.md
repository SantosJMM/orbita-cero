# Station and asteroid artwork

The [transparent terrain sheet](concept-sheet.webp) contains the orbital station and three asteroid silhouettes. Run `python tools/pack-map-art.py` with Pillow to produce the four Phaser textures. The sheet is concept art created for Órbita Cero. It is not loaded at runtime; the game only loads the four 192 × 192 textures.

The station artwork keeps the center of the existing docking zone. The green safety ring still shows the gameplay boundary. Existing rock coordinates and their collision radii are unchanged. Rock art is fitted to its radial envelope and given a deterministic variation and angle. Station indicators pulse only in the active sector, unless reduced motion is enabled.
