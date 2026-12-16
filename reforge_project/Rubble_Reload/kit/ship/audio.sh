#!/bin/sh
# audio.sh — source clips → <out>/*.mp3, mono 96 kbps (D-029). Lifted from v2's tools/audio.sh with the clip list
# moved into arguments: each "source:name" converts <src>/source to <out>/name.mp3.
# usage: sh audio.sh <src dir> <out dir> "Use/Coins_2.wav:make-money" "Use/ding.wav:money-stack" ...
set -e
SRC="$1"; OUT="$2"; shift 2; mkdir -p "$OUT"
for pair in "$@"; do
  f="${pair%:*}"; n="${pair##*:}"
  ffmpeg -loglevel error -y -i "$SRC/$f" -ac 1 -ar 44100 -codec:a libmp3lame -b:a 96k -map_metadata -1 "$OUT/$n.mp3"
  printf '%-16s %-44s %6s KB\n' "$n" "$f" "$(( $(stat -f%z "$OUT/$n.mp3") / 1024 ))"
done
du -sh "$OUT"
