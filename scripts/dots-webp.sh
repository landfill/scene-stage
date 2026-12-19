#!/bin/sh
# Encode the transparent Blender renders. Keep only a thumbnail per keyring
# on the initial page, with the two detailed views loaded by the collection.
set -eu
dest=public/street/dots
mkdir -p "$dest"
for name in jojo alfred todd felipe; do
  for view in front angle; do
    convert "$1/$name-$view.png" -resize 512x512 -quality 90 "$dest/$name-$view.webp"
  done
  convert "$1/$name-front.png" -resize 192x192 -quality 85 "$dest/$name-small.webp"
done
