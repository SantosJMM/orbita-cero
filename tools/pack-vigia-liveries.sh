#!/bin/sh
# Pack the original transparent top-view painting into Phaser textures.
set -eu
cd "$(dirname "$0")/.."
src=art/ships/vigia-i-painted.png
build() {
 magick "$src" -resize 106x106 -modulate "100,100,$2" \
  -background none -gravity center -extent 128x128 -strip "PNG32:dist/art/ships/$1.png"
}
build vigia-i 100
build vigia-ambar 195
build vigia-menta 58
build vigia-violeta 126
